import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ProcessorMessage, ProcessorOptions } from '../src/live/worklet/messages';

interface Processor {
  readonly port: { postMessage: ReturnType<typeof vi.fn>; onmessage?: () => void };
  process(inputs: Float32Array[][]): boolean;
}

const { WORKLET_CODE } = await import('../src/live/worklet/code.generated');
const OPTIONS: ProcessorOptions = { sampleRate: 16_000, frameSamples: 1600, levelSamples: 320 };
/** A sine at half the full scale */
const TONE_DB = -9.03;

/** Runs what is shipped, within the globals of a worklet */
function processorAt(deviceRate: number, options = OPTIONS): Processor {
  let processor!: new (options: object) => Processor;
  class AudioWorkletProcessor {
    readonly port = { postMessage: vi.fn() };
  }
  new Function('sampleRate', 'AudioWorkletProcessor', 'registerProcessor', WORKLET_CODE)(
    deviceRate,
    AudioWorkletProcessor,
    (_: string, registered: typeof processor) => (processor = registered),
  );
  return new processor({ processorOptions: options });
}

/** One second of a tone */
function told(deviceRate: number, tone: number, options = OPTIONS): ProcessorMessage[] {
  const processor = processorAt(deviceRate, options);
  for (let at = 0; at < deviceRate; at += 128) {
    const block = Float32Array.from(
      { length: 128 },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * tone * (at + i)) / deviceRate),
    );
    processor.process([[block]]);
  }
  return processor.port.postMessage.mock.calls.map(([message]) => message);
}

const framesOf = (messages: ProcessorMessage[]) =>
  messages.flatMap(({ pcm, level }) => (pcm ? [{ samples: new Int16Array(pcm), level }] : []));

describe('processor', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([8000, 16_000, 22_050, 24_000, 44_100, 48_000, 96_000])(
    'keeps the voice as it is from %i Hz',
    (deviceRate) => {
      const frames = framesOf(told(deviceRate, 1000));
      // The filter waits for what follows
      expect(frames.length).toBeGreaterThanOrEqual(9);
      expect(frames.length).toBeLessThanOrEqual(10);
      const { samples, level } = frames[1];
      expect(samples).toHaveLength(1600);
      expect(level).toBeCloseTo(TONE_DB, 1);
      expect(Math.max(...samples) / 0x8000).toBeCloseTo(0.5, 1);
      const rises = samples.filter((value, i) => i > 0 && samples[i - 1] < 0 && value >= 0).length;
      expect(Math.abs(rises - 100)).toBeLessThanOrEqual(1);
    },
  );

  it.each([44_100, 48_000])('drops tones that would fold into the voice from %i Hz', (deviceRate) => {
    expect(framesOf(told(deviceRate, 10_000))[1].level).toBeLessThan(-60);
  });

  it('gives other rates and lengths', () => {
    const frames = framesOf(told(48_000, 1000, { sampleRate: 24_000, frameSamples: 480, levelSamples: 480 }));
    expect(frames.length).toBeGreaterThanOrEqual(49);
    expect(frames[5].samples).toHaveLength(480);
    expect(frames[5].level).toBeCloseTo(TONE_DB, 1);
  });

  it('tells the loudness more often than it sends frames', () => {
    const levels = told(48_000, 1000).filter(({ pcm }) => !pcm);
    expect(levels.length).toBeGreaterThanOrEqual(49);
    expect(levels[10].level).toBeCloseTo(TONE_DB, 1);
  });

  it('gives a number in silence', () => {
    const processor = processorAt(16_000);
    for (let i = 0; i < 20; i++) {
      processor.process([[new Float32Array(128)]]);
    }
    expect(processor.port.postMessage.mock.calls[0][0]).toEqual({ level: -100 });
  });

  it('ends when it is told to', () => {
    const processor = processorAt(48_000);
    expect(processor.process([[]])).toBe(true);
    processor.port.onmessage!();
    expect(processor.process([[]])).toBe(false);
  });
});
