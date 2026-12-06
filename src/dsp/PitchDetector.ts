import { Autocorrelator, nextPowerOfTwo } from './fft';
import { Decimator, HighPassFilter, lowPassFrame } from './filters';
import { computeNsdf, LagEvaluator, parabolicPeak, pickPeriod, refinePeriod } from './mpm';
import { PowerSpectrum } from './spectrum';

export interface PitchFrame {
  /** Detected fundamental in Hz, or 0 when no stable pitch was found. */
  frequency: number;
  /** Periodicity confidence 0..1 (NSDF peak height). */
  clarity: number;
  /** Input level of the analysis window in dBFS. */
  db: number;
  /** Stream time in seconds at the end of the analysis window. */
  time: number;
  /**
   * Share of the sound's energy that sits on the harmonics of the detected
   * pitch (0..1). A bowed string is ~0.9; a cymbal such as a jalra is low
   * because its partials are not harmonic. Undefined = not measured.
   */
  harmonicity?: number;
}

export interface PitchDetectorOptions {
  sampleRate: number;
  /** Lowest fundamental to search for. Default 80 Hz (below violin G3/viola C3). */
  minFrequency?: number;
  /** Highest fundamental to search for. Default 2500 Hz. */
  maxFrequency?: number;
  /** Analysis window length. Default ~85 ms — ≥ 16 periods of violin G3. */
  windowSeconds?: number;
  /** Time between analyses. Default 30 ms (~33 readings per second). */
  hopSeconds?: number;
  /** Windows quieter than this are not analysed (saves CPU). Default −75 dBFS. */
  silenceDb?: number;
  /** MPM key-maximum threshold. Default 0.9. */
  peakThreshold?: number;
  /**
   * Analyse at every hop even inside one large input chunk (for the fast
   * gamaka graph). Default false: one analysis per chunk, at its end.
   */
  everyHop?: boolean;
}

/** Sample rate the coarse (octave-finding) search runs at. */
const COARSE_TARGET_RATE = 12000;

/** Octave check looks at harmonics up to here (where a violin dominates). */
const OCTAVE_CHECK_MAX_HZ = 1600;
/** Odd harmonics this much weaker than even ones mean "the octave above". */
const OCTAVE_ODD_RATIO = 0.1;

/**
 * Streaming pitch detector. Push raw microphone samples in any chunk size;
 * it calls back with a PitchFrame every hop.
 *
 * Pipeline: high-pass → [decimate → FFT-based MPM (robust period + octave)]
 *           → full-rate multi-period NSDF refinement (precision).
 */
export class PitchDetector {
  readonly sampleRate: number;
  readonly windowSize: number;
  readonly hopSize: number;

  private readonly decimation: number;
  private readonly coarseRate: number;
  private readonly coarseSize: number;
  private readonly minFrequency: number;
  private readonly maxFrequency: number;
  private readonly peakThreshold: number;
  silenceDb: number;

  private readonly highPass: HighPassFilter;
  private readonly decimator: Decimator;
  private readonly fullRing: Float64Array;
  private readonly coarseRing: Float64Array;
  private fullWrite = 0;
  private coarseWrite = 0;
  private filled = 0;
  private sinceLast = 0;
  private samplesSeen = 0;

  private readonly fullFrame: Float64Array;
  private readonly coarseFrame: Float64Array;
  private readonly acf: Float64Array;
  private readonly nsdf: Float64Array;
  private readonly autocorrelator: Autocorrelator;
  private readonly evaluator = new LagEvaluator();
  private readonly spectrum: PowerSpectrum;
  private fullSpectrum: PowerSpectrum | null = null;
  private filteredFrame: Float64Array | null = null;
  private readonly rescueEvaluator = new LagEvaluator();
  private readonly everyHop: boolean;

  constructor(options: PitchDetectorOptions) {
    const fs = options.sampleRate;
    this.sampleRate = fs;
    this.minFrequency = options.minFrequency ?? 80;
    this.maxFrequency = options.maxFrequency ?? 2500;
    this.peakThreshold = options.peakThreshold ?? 0.9;
    this.silenceDb = options.silenceDb ?? -75;

    this.decimation = Math.max(1, Math.round(fs / COARSE_TARGET_RATE));
    this.coarseRate = fs / this.decimation;
    const windowSeconds = options.windowSeconds ?? 0.085;
    this.coarseSize = nextPowerOfTwo(Math.round(this.coarseRate * windowSeconds));
    this.windowSize = this.coarseSize * this.decimation;
    this.hopSize = Math.max(64, Math.round(fs * (options.hopSeconds ?? 0.03)));

    this.highPass = new HighPassFilter(fs, 45);
    this.decimator = new Decimator(this.decimation);
    this.fullRing = new Float64Array(this.windowSize);
    this.coarseRing = new Float64Array(this.coarseSize);
    this.fullFrame = new Float64Array(this.windowSize);
    this.coarseFrame = new Float64Array(this.coarseSize);
    this.acf = new Float64Array(this.coarseSize);
    this.nsdf = new Float64Array(this.coarseSize);
    this.autocorrelator = new Autocorrelator(this.coarseSize);
    this.spectrum = new PowerSpectrum(this.coarseSize);
    this.everyHop = options.everyHop ?? false;
  }

  /** Seconds of audio pushed since creation or the last reset. */
  get streamTime(): number {
    return this.samplesSeen / this.sampleRate;
  }

  reset(): void {
    this.highPass.reset();
    this.decimator.reset();
    this.fullRing.fill(0);
    this.coarseRing.fill(0);
    this.fullWrite = this.coarseWrite = this.filled = this.sinceLast = this.samplesSeen = 0;
  }

  push(samples: ArrayLike<number>, onFrame: (frame: PitchFrame) => void): void {
    const n = samples.length;
    const full = this.fullRing;
    const coarse = this.coarseRing;
    const fullLen = full.length;
    const coarseLen = coarse.length;
    for (let i = 0; i < n; i++) {
      const y = this.highPass.process(samples[i]);
      full[this.fullWrite] = y;
      if (++this.fullWrite === fullLen) this.fullWrite = 0;
      if (this.decimator.push(y)) {
        coarse[this.coarseWrite] = this.decimator.output;
        if (++this.coarseWrite === coarseLen) this.coarseWrite = 0;
      }
      if (this.filled < fullLen) this.filled++;
      if (this.everyHop) {
        this.samplesSeen++;
        if (++this.sinceLast >= this.hopSize && this.filled === fullLen) {
          this.sinceLast = 0;
          onFrame(this.analyse());
        }
      }
    }
    if (this.everyHop) return;
    this.samplesSeen += n;
    this.sinceLast += n;
    // Analyse once per chunk, at the newest position: older hops inside the
    // same chunk would already be stale by the time they were displayed.
    if (this.filled === fullLen && this.sinceLast >= this.hopSize) {
      this.sinceLast = 0;
      onFrame(this.analyse());
    }
  }

  /** Analyses the most recent window. */
  analyse(): PitchFrame {
    const time = this.samplesSeen / this.sampleRate;
    unroll(this.fullRing, this.fullWrite, this.fullFrame);
    const ev = this.evaluator;
    ev.load(this.fullFrame, this.windowSize);
    const meanSquare = ev.totalEnergy / this.windowSize;
    const db = meanSquare > 0 ? 10 * Math.log10(meanSquare) : -120;
    if (db < this.silenceDb) return { frequency: 0, clarity: 0, db, time };

    // Coarse: robust period & octave on the decimated signal.
    unroll(this.coarseRing, this.coarseWrite, this.coarseFrame);
    const maxLag = Math.min(
      this.coarseSize - 2,
      Math.ceil(this.coarseRate / this.minFrequency) + 2,
    );
    const minLag = Math.max(2, Math.floor(this.coarseRate / this.maxFrequency));
    this.autocorrelator.compute(this.coarseFrame, this.acf);
    computeNsdf(this.coarseFrame, this.acf, this.nsdf, this.coarseSize, maxLag + 1);
    const coarse = pickPeriod(this.nsdf, minLag, maxLag, this.peakThreshold);
    if (coarse.period <= 0 || coarse.clarity < 0.5) {
      return { frequency: 0, clarity: coarse.clarity, db, time, harmonicity: 0 };
    }

    // Spectral checks. Strong inharmonic partials (a jalra, a bell) can
    // cancel the autocorrelation peak at the true period so that twice the
    // period wins: the reading drops an octave. If the odd harmonics of the
    // chosen pitch are missing, the real pitch is the octave above.
    this.spectrum.compute(this.coarseFrame);
    const binHz = this.coarseRate / this.coarseSize;
    let period = coarse.period;
    for (let pass = 0; pass < 2; pass++) {
      const f0 = this.coarseRate / period;
      if (2 * f0 > this.maxFrequency) break;
      const h = this.spectrum.harmonics(f0, binHz, Math.max(OCTAVE_CHECK_MAX_HZ, 3.2 * f0));
      if (h.count < 2 || h.odd >= OCTAVE_ODD_RATIO * h.even) break;
      const up = nsdfPeakNear(this.nsdf, period / 2, minLag, maxLag);
      if (!up || up.value < 0.3) break;
      period = up.lag;
    }
    const f0 = this.coarseRate / period;
    const bandTop = 0.4 * this.coarseRate;
    const harmonic = this.spectrum.harmonics(f0, binHz, bandTop).total;
    const total = this.spectrum.bandEnergy(binHz, Math.min(60, 0.5 * f0), bandTop);
    const harmonicity = total > 0 ? Math.min(1, harmonic / total) : 0;

    // Fine: full-rate, multi-period refinement.
    let fine = refinePeriod(ev, this.windowSize, period * this.decimation, this.decimation + 2);

    // Rescue: inharmonic energy above the note blurs the measurement. Re-measure
    // on a low-passed copy that keeps the note's lower harmonics only.
    if ((fine.clarity < 0.9 || harmonicity < 0.85) && harmonicity >= 0.4 && f0 < 1100) {
      if (!this.filteredFrame) this.filteredFrame = new Float64Array(this.windowSize);
      const cutoff = Math.min(1400, Math.max(500, 2.5 * f0));
      lowPassFrame(this.fullFrame, this.filteredFrame, this.sampleRate, cutoff);
      this.rescueEvaluator.load(this.filteredFrame, this.windowSize);
      const rescued = refinePeriod(this.rescueEvaluator, this.windowSize, period * this.decimation, this.decimation + 2);
      if (rescued.period > 0 && rescued.clarity > fine.clarity) fine = rescued;
    }
    if (fine.period <= 0) return { frequency: 0, clarity: 0, db, time, harmonicity };
    const frequency = this.sampleRate / fine.period;
    if (frequency < this.minFrequency * 0.97 || frequency > this.maxFrequency * 1.03) {
      return { frequency: 0, clarity: fine.clarity, db, time, harmonicity };
    }
    return { frequency, clarity: fine.clarity, db, time, harmonicity };
  }

  /**
   * For sounds without a clear pitch (cymbals, bells): the strongest
   * spectral peak of the latest window — the frequency it "rings" at — and
   * how far it stands above the rest of the spectrum (dB).
   */
  ringPeak(): { frequency: number; prominence: number } | null {
    if (this.filled < this.windowSize) return null;
    if (!this.fullSpectrum) this.fullSpectrum = new PowerSpectrum(this.windowSize);
    unroll(this.fullRing, this.fullWrite, this.fullFrame);
    this.fullSpectrum.compute(this.fullFrame);
    const binHz = this.sampleRate / this.windowSize;
    return this.fullSpectrum.peak(binHz, 150, Math.min(12000, 0.45 * this.sampleRate));
  }
}

/** Local NSDF maximum within ±2 lags of `lag`, parabolically refined. */
function nsdfPeakNear(nsdf: Float64Array, lag: number, minLag: number, maxLag: number): { lag: number; value: number } | null {
  const centre = Math.round(lag);
  let best = -1;
  for (let t = Math.max(minLag, centre - 2); t <= Math.min(maxLag, centre + 2); t++) {
    if (best < 0 || nsdf[t] > nsdf[best]) best = t;
  }
  if (best <= 0 || best >= nsdf.length - 1) return null;
  if (nsdf[best] < nsdf[best - 1] || nsdf[best] < nsdf[best + 1]) return null; // not a peak
  const p = parabolicPeak(nsdf[best - 1], nsdf[best], nsdf[best + 1]);
  return { lag: best + p.offset, value: Math.min(1, p.value) };
}

function unroll(ring: Float64Array, writeIndex: number, out: Float64Array): void {
  const len = ring.length;
  const tail = len - writeIndex;
  out.set(ring.subarray(writeIndex), 0);
  if (writeIndex > 0) out.set(ring.subarray(0, writeIndex), tail);
}
