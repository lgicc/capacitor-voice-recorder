import { closeMicrophone, openMicrophone } from '../microphone';

import { inTime } from './in-time';
import { isAllowed } from './is-allowed';
import { WORKLET_CODE } from './worklet/code.generated';
import type { ProcessorMessage, ProcessorOptions } from './worklet/messages';
import { PROCESSOR } from './worklet/messages';

/** A device is there at once, or after 1.3 s when it was just switched to another rate */
const SOUND_BY_MS = 1500;
/** Some take almost 3 s to switch */
const SWITCHED_BY_MS = 4000;
const MICROPHONE_BY_MS = 8000;

/** The last two are missing in the types of TypeScript 4.4 */
const VOICE: MediaTrackConstraints & Record<'noiseSuppression' | 'autoGainControl', boolean> = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export interface LiveMicrophoneOptions {
  /** Of the PCM in Hz, whatever the device runs at. 16000 by default, what speech recognition mostly wants */
  sampleRate?: number;
  /** The length of a frame, 100 by default */
  frameMs?: number;
  /** How often the loudness is told, every 20 ms by default */
  levelMs?: number;
}

export interface LiveMicrophoneEvents {
  /** 16-bit PCM, one channel, little-endian. `level` is its loudness (RMS) in dB: 0 is the loudest, -100 silence */
  frame(pcm: ArrayBuffer, level: number): void;
  /** The loudness more often than the frames come, to show it */
  level?(level: number): void;
  /** Taken away while it ran, e.g. unplugged or by a call */
  lost?(): void;
}

/**
 * The microphone while someone speaks, by the same code in browsers and in the web view of apps. The sound runs at the
 * rate of the device and is resampled here: asked for another rate, Firefox switches the device, which can take 2 s.
 */
export class LiveMicrophone {
  private readonly _processorOptions: ProcessorOptions;
  /** Ready for the next time, suspended until then */
  private _kept: Promise<AudioContext> | null = null;

  constructor({ sampleRate = 16000, frameMs = 100, levelMs = 20 }: LiveMicrophoneOptions = {}) {
    const samples = (ms: number) => Math.round((sampleRate * ms) / 1000);
    this._processorOptions = { sampleRate, frameSamples: samples(frameMs), levelSamples: samples(levelMs) };
  }

  /** Whether it starts without asking; where that is not known it counts as asking */
  isAllowed(): Promise<boolean> {
    return isAllowed();
  }

  /**
   * Gets the sound ready while the microphone stays off, so that `open` hears at once. Has to be called right within a
   * press or key, since browsers refuse sound otherwise.
   */
  warmUp(): void {
    if (!this._kept) {
      this._keep(this._start().catch(() => this._startSwitched()));
    }
  }

  /**
   * Resolves once it hears and fails with a `RecordingError`. Aborting `signal` turns it off, and the recording light of
   * the system with it, also while it still starts.
   */
  async open(events: LiveMicrophoneEvents, signal: AbortSignal): Promise<void> {
    // First, since sound may always run while the microphone does, however long the press is ago
    const stream = await this._request();
    try {
      throwIfAborted(signal);
      signal.addEventListener('abort', () => closeMicrophone(stream), { once: true });
      stream.getAudioTracks()[0].addEventListener('ended', () => events.lost?.());
      await this._listen(stream, events, signal);
    } catch (error) {
      closeMicrophone(stream);
      throw error;
    }
  }

  /** Lets go of what is kept ready for the next time */
  release(): void {
    this._kept?.then(close, () => undefined);
    this._kept = null;
  }

  private async _request(): Promise<MediaStream> {
    const request = openMicrophone(VOICE);
    // It may fail before the next line has its answer
    request.catch(() => undefined);
    // Whoever is asked for the permission may take their time
    return (await this.isAllowed()) ? inTime(request, MICROPHONE_BY_MS, 'getUserMedia', closeMicrophone) : request;
  }

  private async _listen(stream: MediaStream, events: LiveMicrophoneEvents, signal: AbortSignal): Promise<void> {
    const context = await this._sound();
    const keep = () => this._keep(Promise.resolve(context));
    try {
      throwIfAborted(signal);
      const disconnect = this._connect(context, stream, events);
      signal.addEventListener(
        'abort',
        () => {
          disconnect();
          keep();
        },
        { once: true },
      );
    } catch (error) {
      keep();
      throw error;
    }
  }

  private async _sound(): Promise<AudioContext> {
    const kept = this._kept;
    this._kept = null;
    try {
      const context = await kept;
      if (context && isUsable(context)) {
        return await run(context, SOUND_BY_MS);
      }
      if (context) {
        close(context);
      }
      return await this._start();
    } catch {
      return this._startSwitched();
    }
  }

  private async _start(sampleRate?: number, ms = SOUND_BY_MS): Promise<AudioContext> {
    const context = new AudioContext({ sampleRate });
    return run(context, ms, context.audioWorklet.addModule(workletUrl()));
  }

  /** Sound that hangs at the rate of the device may hang again there: contexts of one rate share it in Firefox */
  private _startSwitched(): Promise<AudioContext> {
    return this._start(this._processorOptions.sampleRate, SWITCHED_BY_MS);
  }

  /** Suspended, since running it would keep the device awake */
  private _keep(context: Promise<AudioContext>): void {
    if (this._kept) {
      context.then(close, () => undefined);
      return;
    }
    this._kept = context.then((sound) => {
      // Not waited for, a device may hang here as well
      sound.suspend().catch(() => undefined);
      return sound;
    });
    // The next `open` tries again and tells
    this._kept.catch(() => undefined);
  }

  private _connect(context: AudioContext, stream: MediaStream, events: LiveMicrophoneEvents): () => void {
    const source = context.createMediaStreamSource(stream);
    const processor = new AudioWorkletNode(context, PROCESSOR, { processorOptions: this._processorOptions });
    processor.port.onmessage = ({ data: { pcm, level } }: MessageEvent<ProcessorMessage>) => {
      if (pcm) {
        events.frame(pcm, level);
      } else {
        events.level?.(level);
      }
    };
    source.connect(processor);
    return () => {
      processor.port.onmessage = null;
      // Ends the processor, which otherwise lives as long as its context
      processor.port.postMessage('end');
      source.disconnect();
    };
  }
}

let url: string | undefined;

/** Within the package, so that apps have no file to serve and nothing is loaded before the first sound */
function workletUrl(): string {
  return (url = url ?? URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'text/javascript' })));
}

async function run(context: AudioContext, ms: number, module?: Promise<void>): Promise<AudioContext> {
  try {
    await inTime(Promise.all([context.resume(), module]), ms, 'sound');
    return context;
  } catch (error) {
    close(context);
    throw error;
  }
}

/** iOS interrupts sound for calls and in the background, and may never let it go on */
function isUsable({ state }: AudioContext): boolean {
  return state === 'suspended' || state === 'running';
}

/** Fails when it is closed already */
function close(context: AudioContext): void {
  context.close().catch(() => undefined);
}

function throwIfAborted({ aborted }: AbortSignal): void {
  if (aborted) {
    throw new DOMException('The microphone was turned off', 'AbortError');
  }
}
