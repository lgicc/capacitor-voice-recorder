import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LiveMicrophone, RecordingError } from '../src/live';

const never = () => new Promise<never>(() => undefined);
const passes = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('LiveMicrophone', () => {
  /** Rates of the contexts that hang, undefined for the rate of the device */
  let hanging: (number | undefined)[];
  let contexts: { rate?: number; state: string }[];
  let ports: { onmessage: ((message: object) => void) | null; postMessage: ReturnType<typeof vi.fn> }[];
  let isGranted: boolean;
  let microphone: LiveMicrophone;
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const getUserMedia = vi.fn(async () => stream);
  const events = { frame: vi.fn(), level: vi.fn(), lost: vi.fn() };
  const rates = () => contexts.map(({ rate }) => rate);
  const states = () => contexts.map(({ state }) => state);

  const open = (off = new AbortController()) => {
    const opened = microphone.open(events, off.signal);
    opened.catch(() => undefined);
    return { opened, off };
  };
  const openAndClose = async () => {
    const { opened, off } = open();
    await opened;
    off.abort();
    await passes(0);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    hanging = [];
    contexts = [];
    ports = [];
    isGranted = true;
    microphone = new LiveMicrophone();
    const query = async () => ({ state: isGranted ? 'granted' : 'prompt' });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia }, permissions: { query } });
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        readonly port = { onmessage: null, postMessage: vi.fn() };
        constructor() {
          ports.push(this.port);
        }
      },
    );
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'suspended';
        readonly rate?: number;
        readonly audioWorklet = { addModule: async () => undefined };
        constructor({ sampleRate }: { sampleRate?: number }) {
          this.rate = sampleRate;
          contexts.push(this);
        }
        createMediaStreamSource = () => ({ connect: () => undefined, disconnect: () => undefined });
        resume = async () => (hanging.includes(this.rate) ? never() : void (this.state = 'running'));
        suspend = async () => void (this.state = 'suspended');
        close = async () => void (this.state = 'closed');
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('runs at the rate of the device and keeps the sound asleep for the next time', async () => {
    const { opened, off } = open();
    await opened;
    expect(states()).toEqual(['running']);
    off.abort();
    expect(track.stop).toHaveBeenCalled();
    await passes(0);
    expect(states()).toEqual(['suspended']);
    await open().opened;
    expect(rates()).toEqual([undefined]);
  });

  it('passes on frames and loudness until it is turned off', async () => {
    const { opened, off } = open();
    await opened;
    const pcm = new ArrayBuffer(2);
    ports[0].onmessage!({ data: { level: -30 } });
    ports[0].onmessage!({ data: { pcm, level: -20 } });
    expect(events.level).toHaveBeenCalledExactlyOnceWith(-30);
    expect(events.frame).toHaveBeenCalledExactlyOnceWith(pcm, -20);
    off.abort();
    expect(ports[0].onmessage).toBeNull();
    expect(ports[0].postMessage).toHaveBeenCalled();
  });

  it('tells when the microphone is taken away', async () => {
    await open().opened;
    track.dispatchEvent(new Event('ended'));
    expect(events.lost).toHaveBeenCalled();
  });

  it('is ready before the press, with the microphone off', async () => {
    microphone.warmUp();
    await passes(0);
    expect(states()).toEqual(['suspended']);
    expect(getUserMedia).not.toHaveBeenCalled();
    await open().opened;
    expect(contexts).toHaveLength(1);
  });

  it('finds out before the press that the sound hangs', async () => {
    hanging = [undefined];
    microphone.warmUp();
    await passes(1500);
    // No time passes: the press does not wait
    await open().opened;
    expect(rates()).toEqual([undefined, 16_000]);
    expect(states()).toEqual(['closed', 'running']);
  });

  it('switches the rate when the sound hangs on the press', async () => {
    hanging = [undefined];
    const { opened } = open();
    await passes(1500);
    await opened;
    expect(rates()).toEqual([undefined, 16_000]);
    expect(track.stop).not.toHaveBeenCalled();
  });

  it('starts anew when the system interrupted the sound that was kept', async () => {
    await openAndClose();
    contexts[0].state = 'interrupted';
    await open().opened;
    expect(states()).toEqual(['closed', 'running']);
  });

  it('fails and turns the microphone off when the sound never starts', async () => {
    hanging = [undefined, 16_000];
    const { opened } = open();
    await passes(5500);
    await expect(opened).rejects.toBe(RecordingError.UNKNOWN_ERROR);
    expect(track.stop).toHaveBeenCalled();
    expect(states()).toEqual(['closed', 'closed']);
  });

  it('gives up on a device that does not answer, and turns it off when it comes after all', async () => {
    let answer = (_: typeof stream): void => undefined;
    getUserMedia.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { opened } = open();
    await passes(8000);
    await expect(opened).rejects.toBe(RecordingError.UNKNOWN_ERROR);
    answer(stream);
    await passes(0);
    expect(track.stop).toHaveBeenCalled();
  });

  it('waits as long as someone is asked for the permission', async () => {
    isGranted = false;
    let answer = (_: typeof stream): void => undefined;
    getUserMedia.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { opened } = open();
    await passes(60_000);
    answer(stream);
    await expect(opened).resolves.toBeUndefined();
  });

  it.each([
    ['NotAllowedError', RecordingError.MISSING_MICROPHONE_PERMISSION],
    ['NotFoundError', RecordingError.DEVICE_NOT_SUPPORTED],
    ['NotReadableError', RecordingError.MICROPHONE_IN_USE],
  ])('tells why it is refused: %s', async (name, reason) => {
    await openAndClose();
    getUserMedia.mockRejectedValueOnce(new DOMException('', name));
    await expect(open().opened).rejects.toBe(reason);
    expect(states()).toEqual(['suspended']);
  });

  it('is off at once when it is aborted while the sound starts', async () => {
    hanging = [undefined];
    const { opened, off } = open();
    await passes(100);
    off.abort();
    expect(track.stop).toHaveBeenCalled();
    await passes(1500);
    await expect(opened).rejects.toMatchObject({ name: 'AbortError' });
    expect(states()).toEqual(['closed', 'suspended']);
  });

  it('is off again when it was aborted before the microphone came', async () => {
    const off = new AbortController();
    off.abort();
    await expect(open(off).opened).rejects.toMatchObject({ name: 'AbortError' });
    expect(track.stop).toHaveBeenCalled();
    expect(contexts).toHaveLength(0);
  });

  it('lets go of the sound that was kept', async () => {
    await openAndClose();
    microphone.release();
    await passes(0);
    expect(states()).toEqual(['closed']);
  });
});
