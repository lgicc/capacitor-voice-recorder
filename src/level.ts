/** Silence is minus infinity, which JSON cannot carry. Must match FrequencyAnalyser.java and FrequencyAnalyser.swift */
export const SILENCE_DB = -100;

/** The loudness in dB, 0 is the loudest. `power` is the mean of the squared samples */
export function toDecibels(power: number): number {
  return power > 0 ? Math.max(SILENCE_DB, 10 * Math.log10(power)) : SILENCE_DB;
}
