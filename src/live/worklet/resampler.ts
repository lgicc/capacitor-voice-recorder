/** Of the filter to each side; more cut sharper and cost more */
const ZERO_CROSSINGS = 16;
/** Part of the band that passes, the rest is where the filter falls off */
const PASSED = 0.94;

const commonDivisor = (a: number, b: number): number => (b ? commonDivisor(b, a % b) : a);

/**
 * From any rate to another. Tones the new rate cannot hold are filtered out, or they would come back as others in the
 * middle of the voice (windowed sinc, one set of weights for each position an output takes between two inputs).
 */
export class Resampler {
  private readonly _step: number;
  private readonly _phases: number;
  private readonly _cutoff: number;
  private readonly _reach: number;
  private readonly _length: number;
  private readonly _weights: Float32Array[] = [];
  /** The last inputs twice in a row, so that they always lie side by side somewhere */
  private readonly _heard: Float32Array;
  private _count = 0;
  private _at = 0;
  private _phase = 0;

  constructor(from: number, to: number) {
    const divisor = commonDivisor(from, to);
    this._step = from / divisor;
    this._phases = to / divisor;
    this._cutoff = (PASSED * Math.min(from, to)) / from;
    this._reach = Math.ceil(ZERO_CROSSINGS / this._cutoff);
    this._length = 2 * this._reach;
    this._heard = new Float32Array(2 * this._length);
  }

  /** Calls `emit` for each sample that is complete with it: none, one, or several when the rate goes up */
  add(sample: number, emit: (sample: number) => void): void {
    const slot = this._count++ % this._length;
    this._heard[slot] = sample;
    this._heard[slot + this._length] = sample;
    while (this._at + this._reach < this._count) {
      emit(this._filtered());
      this._phase += this._step;
      this._at += Math.floor(this._phase / this._phases);
      this._phase %= this._phases;
    }
  }

  private _filtered(): number {
    const weights = (this._weights[this._phase] =
      this._weights[this._phase] ?? this._weightsAt(this._phase / this._phases));
    const oldest = this._count % this._length;
    let sum = 0;
    for (let i = 0; i < this._length; i++) {
      sum += weights[i] * this._heard[oldest + i];
    }
    return sum;
  }

  private _weightsAt(offset: number): Float32Array {
    const weights = Float32Array.from({ length: this._length }, (_, i) => {
      const distance = i - this._reach + 1 - offset;
      const x = Math.PI * distance * this._cutoff;
      const window = Math.cos((Math.PI * distance) / this._length) ** 2;
      return (x ? Math.sin(x) / x : 1) * window;
    });
    const sum = weights.reduce((total, weight) => total + weight, 0);
    return weights.map((weight) => weight / sum);
  }
}
