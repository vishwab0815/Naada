/**
 * Second-order Butterworth high-pass (RBJ cookbook), used to strip DC offset,
 * handling noise and room rumble before pitch analysis. A linear
 * time-invariant filter cannot change the period of a periodic signal, so it
 * has no effect on the measured pitch.
 */
export class HighPassFilter {
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(sampleRate: number, cutoffHz: number) {
    const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
    const cosw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * Math.SQRT1_2); // Q = 1/√2
    const a0 = 1 + alpha;
    this.b0 = (1 + cosw) / 2 / a0;
    this.b1 = -(1 + cosw) / a0;
    this.b2 = (1 + cosw) / 2 / a0;
    this.a1 = (-2 * cosw) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  process(x: number): number {
    const y =
      this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }

  reset(): void {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
}

/**
 * Streaming FIR low-pass + decimator (windowed-sinc, Blackman window). Feeds
 * the coarse pitch search, which only needs to find the right period and
 * octave; the fine measurement always runs on the full-rate signal.
 */
export class Decimator {
  readonly factor: number;
  private readonly taps: Float64Array;
  private readonly history: Float64Array;
  private writeIndex = 0;
  private phase = 0;

  constructor(factor: number) {
    this.factor = factor;
    const numTaps = factor === 1 ? 1 : 8 * factor + 1;
    this.taps = new Float64Array(numTaps);
    if (factor === 1) {
      this.taps[0] = 1;
    } else {
      // Cutoff at 80% of the decimated Nyquist frequency.
      const fc = 0.4 / factor; // cycles per input sample
      const m = numTaps - 1;
      let sum = 0;
      for (let i = 0; i < numTaps; i++) {
        const n = i - m / 2;
        const sinc = n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n);
        const blackman =
          0.42 - 0.5 * Math.cos((2 * Math.PI * i) / m) + 0.08 * Math.cos((4 * Math.PI * i) / m);
        this.taps[i] = sinc * blackman;
        sum += this.taps[i];
      }
      for (let i = 0; i < numTaps; i++) this.taps[i] /= sum;
    }
    this.history = new Float64Array(numTaps);
  }

  /** Feeds one input sample; returns true when `output` holds a new decimated sample. */
  push(x: number): boolean {
    const len = this.history.length;
    this.history[this.writeIndex] = x;
    this.writeIndex = (this.writeIndex + 1) % len;
    this.phase++;
    if (this.phase < this.factor) return false;
    this.phase = 0;
    let acc = 0;
    let idx = this.writeIndex; // oldest sample
    const taps = this.taps;
    for (let k = len - 1; k >= 0; k--) {
      acc += taps[k] * this.history[idx];
      idx++;
      if (idx === len) idx = 0;
    }
    this.output = acc;
    return true;
  }

  output = 0;

  reset(): void {
    this.history.fill(0);
    this.writeIndex = 0;
    this.phase = 0;
    this.output = 0;
  }
}

/**
 * Fourth-order Butterworth low-pass (two cascaded RBJ biquads) applied to a
 * whole frame. Used to re-measure a note while an inharmonic sound above it
 * (a jalra's partials sit around 2–8 kHz) is ringing.
 */
export function lowPassFrame(input: Float64Array, output: Float64Array, sampleRate: number, cutoffHz: number): void {
  output.set(input);
  for (const q of [0.5412, 1.3066]) {
    const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
    const cosw = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (1 - cosw) / 2 / a0;
    const b1 = (1 - cosw) / a0;
    const b2 = b0;
    const a1 = (-2 * cosw) / a0;
    const a2 = (1 - alpha) / a0;
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    // Prime the state with the first sample to avoid a start-up step.
    x1 = x2 = output[0];
    y1 = y2 = output[0];
    for (let i = 0; i < output.length; i++) {
      const x = output[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      output[i] = y;
    }
  }
}
