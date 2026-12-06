/**
 * Iterative radix-2 complex FFT with precomputed twiddle and bit-reversal
 * tables. Allocation-free after construction so it is cheap to call from the
 * audio callback many times per second.
 */
export class FFT {
  readonly size: number;
  private readonly cosTable: Float64Array;
  private readonly sinTable: Float64Array;
  private readonly reverse: Uint32Array;

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0) {
      throw new Error(`FFT size must be a power of two, got ${size}`);
    }
    this.size = size;
    const half = size >> 1;
    this.cosTable = new Float64Array(half);
    this.sinTable = new Float64Array(half);
    for (let k = 0; k < half; k++) {
      const angle = (2 * Math.PI * k) / size;
      this.cosTable[k] = Math.cos(angle);
      this.sinTable[k] = Math.sin(angle);
    }
    this.reverse = new Uint32Array(size);
    const bits = Math.log2(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.reverse[i] = r;
    }
  }

  /** In-place forward transform (e^{-2πi kn/N}). */
  forward(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    const rev = this.reverse;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i];
        re[i] = re[j];
        re[j] = t;
        t = im[i];
        im[i] = im[j];
        im[j] = t;
      }
    }
    const cosT = this.cosTable;
    const sinT = this.sinTable;
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1;
      const step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const wr = cosT[k];
          const wi = -sinT[k];
          const a = i + j;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * Linear (non-circular) autocorrelation r[τ] = Σ x[j]·x[j+τ] for τ < W,
 * computed in O(N log N) via the Wiener–Khinchin theorem with 2× zero padding.
 */
export class Autocorrelator {
  readonly windowSize: number;
  private readonly fft: FFT;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(windowSize: number) {
    this.windowSize = windowSize;
    const n = nextPowerOfTwo(windowSize * 2);
    this.fft = new FFT(n);
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
  }

  compute(x: ArrayLike<number>, out: Float64Array): void {
    const w = this.windowSize;
    const n = this.fft.size;
    const re = this.re;
    const im = this.im;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < w; i++) re[i] = x[i];
    this.fft.forward(re, im);
    for (let k = 0; k < n; k++) {
      re[k] = re[k] * re[k] + im[k] * im[k];
      im[k] = 0;
    }
    // The power spectrum is real and even, so a forward FFT equals N·IFFT.
    this.fft.forward(re, im);
    const scale = 1 / n;
    for (let t = 0; t < w; t++) out[t] = re[t] * scale;
  }
}
