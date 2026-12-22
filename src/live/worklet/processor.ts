import { toDecibels } from '../../level';

import type { ProcessorMessage, ProcessorOptions } from './messages';
import { PROCESSOR } from './messages';
import { Resampler } from './resampler';

/** The rate of the audio context, a global within a worklet */
declare const sampleRate: number;
declare const registerProcessor: (name: string, processor: unknown) => void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

/** The mean power of a stretch of sound */
class Loudness {
  private _energy = 0;
  private _samples = 0;

  add(sample: number): void {
    this._energy += sample * sample;
    this._samples++;
  }

  get samples(): number {
    return this._samples;
  }

  /** The loudness since the last time, in dB */
  take(): number {
    const level = toDecibels(this._energy / this._samples);
    this._energy = 0;
    this._samples = 0;
    return level;
  }
}

/** The microphone as frames of 16-bit PCM. Int16Array is little-endian on every platform browsers run on */
class LiveMicrophoneProcessor extends AudioWorkletProcessor {
  private readonly _options: ProcessorOptions;
  private readonly _resampler: Resampler;
  private readonly _push = (sample: number) => this._add(sample);
  private readonly _ofFrame = new Loudness();
  private readonly _ofLevel = new Loudness();
  private _frame: Int16Array;
  private _isOver = false;

  constructor({ processorOptions }: { processorOptions: ProcessorOptions }) {
    super();
    this._options = processorOptions;
    this._resampler = new Resampler(sampleRate, processorOptions.sampleRate);
    this._frame = new Int16Array(processorOptions.frameSamples);
    this.port.onmessage = () => (this._isOver = true);
  }

  process([[channel] = []]: Float32Array[][]): boolean {
    if (channel) {
      for (const sample of channel) {
        this._resampler.add(sample, this._push);
      }
    }
    return !this._isOver;
  }

  private _add(sample: number): void {
    const value = Math.max(-1, Math.min(1, sample));
    this._frame[this._ofFrame.samples] = value < 0 ? value * 0x8000 : value * 0x7fff;
    this._ofFrame.add(value);
    this._ofLevel.add(value);
    if (this._ofLevel.samples === this._options.levelSamples) {
      this._tell({ level: this._ofLevel.take() });
    }
    if (this._ofFrame.samples === this._options.frameSamples) {
      const pcm = this._frame.buffer as ArrayBuffer;
      this._tell({ pcm, level: this._ofFrame.take() }, [pcm]);
      this._frame = new Int16Array(this._options.frameSamples);
    }
  }

  private _tell(message: ProcessorMessage, transfer: Transferable[] = []): void {
    this.port.postMessage(message, transfer);
  }
}

registerProcessor(PROCESSOR, LiveMicrophoneProcessor);
