export const PROCESSOR = 'lgicc-live-microphone';

export interface ProcessorOptions {
  sampleRate: number;
  frameSamples: number;
  levelSamples: number;
}

/** What the processor tells; the loudness comes more often than the sound */
export type ProcessorMessage = { pcm: ArrayBuffer; level: number } | { pcm?: undefined; level: number };
