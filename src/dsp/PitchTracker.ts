import { frequencyToMidi, midiToFrequency } from './notes';
import type { PitchFrame } from './PitchDetector';

export interface TrackerOptions {
  /** Minimum NSDF clarity for a frame to count. Default 0.85. */
  minClarity?: number;
  /** Minimum input level (dBFS). Default −52. */
  minDb?: number;
  /** How long the last reading is held after the sound stops (s). Default 1.2. */
  holdSeconds?: number;
  /**
   * Frames whose energy is mostly off the harmonics (cymbals, bells, noise)
   * are ignored. Default 0.35 — a bowed note scores ~0.9 even with wide
   * gamakas; a jalra scores below 0.2.
   */
  minHarmonicity?: number;
  /**
   * A brief dropout (a strike, a bow change) shorter than this keeps the
   * reading "live" instead of flickering to held. Default 0.15 s.
   */
  graceSeconds?: number;
}

export interface TrackedPitch {
  /** Smoothed frequency in Hz, 0 when nothing is being tracked. */
  frequency: number;
  /** Frequency of the latest accepted frame. */
  rawFrequency: number;
  clarity: number;
  db: number;
  /** True while sound is currently present (false while holding). */
  live: boolean;
  /** Spread of the recent raw readings in cents (lower = steadier). */
  spreadCents: number;
  /**
   * Sound is present but has no single pitch (e.g. a jalra or other
   * percussion, or noise) — shown instead of a note.
   */
  unpitched: boolean;
}

const IDLE: TrackedPitch = { frequency: 0, rawFrequency: 0, clarity: 0, db: -120, live: false, spreadCents: 0, unpitched: false };

/** Loud-but-pitchless frames in a row before we call the sound unpitched. */
const UNPITCHED_FRAMES = 4;

/** Cents expressed in MIDI semitone units. */
const C = 0.01;

/**
 * Turns raw detector frames into a steady, trustworthy reading:
 * - needs two agreeing frames before showing a new note (kills blips),
 * - ignores single-frame outliers (bow noise, scratches, octave slips),
 * - median + adaptive exponential smoothing: calm when you are close,
 *   quick when you turn a peg,
 * - holds the last reading briefly after the bow stops.
 */
export class PitchTracker {
  minClarity: number;
  minDb: number;
  holdSeconds: number;
  minHarmonicity: number;
  graceSeconds: number;

  private smoothed: number | null = null; // MIDI units (A4 = 69 @ 440)
  private pending: number | null = null;
  private pendingCount = 0;
  private unpitchedRun = 0;
  private recent: number[] = [];
  private lastValidTime = -Infinity;
  private last: TrackedPitch = IDLE;

  constructor(options: TrackerOptions = {}) {
    this.minClarity = options.minClarity ?? 0.85;
    this.minDb = options.minDb ?? -52;
    this.holdSeconds = options.holdSeconds ?? 1.2;
    this.minHarmonicity = options.minHarmonicity ?? 0.35;
    this.graceSeconds = options.graceSeconds ?? 0.15;
  }

  reset(): void {
    this.smoothed = null;
    this.pending = null;
    this.pendingCount = 0;
    this.unpitchedRun = 0;
    this.recent = [];
    this.lastValidTime = -Infinity;
    this.last = IDLE;
  }

  update(frame: PitchFrame): TrackedPitch {
    const loud = frame.db >= this.minDb;
    const valid =
      frame.frequency > 0 &&
      frame.clarity >= this.minClarity &&
      loud &&
      (frame.harmonicity === undefined || frame.harmonicity >= this.minHarmonicity);
    if (!valid) {
      this.pending = null;
      this.pendingCount = 0;
      this.unpitchedRun = loud ? this.unpitchedRun + 1 : 0;
      const unpitched = this.unpitchedRun >= UNPITCHED_FRAMES;
      if (this.smoothed === null || frame.time - this.lastValidTime > this.holdSeconds) {
        if (this.smoothed !== null) this.reset();
        this.unpitchedRun = loud ? Math.max(this.unpitchedRun, 1) : 0;
        return { ...IDLE, db: frame.db, unpitched };
      }
      const live = frame.time - this.lastValidTime <= this.graceSeconds;
      this.last = { ...this.last, live, db: frame.db, unpitched: unpitched && !live };
      return this.last;
    }
    this.unpitchedRun = 0;

    const m = frequencyToMidi(frame.frequency);

    if (this.smoothed === null) {
      // Acquire: need two consecutive frames that agree within 30 cents.
      if (this.pending !== null && Math.abs(m - this.pending) < 30 * C) {
        this.smoothed = m;
        this.recent = [this.pending, m];
        this.pending = null;
        this.pendingCount = 0;
      } else {
        this.pending = m;
        this.pendingCount = 1;
        return { ...IDLE, db: frame.db };
      }
    } else if (Math.abs(m - this.smoothed) > 40 * C) {
      // Big jump: a new note only once later frames confirm it. An exact
      // octave (the classic detector slip) needs more confirmation.
      const jump = Math.abs(m - this.smoothed);
      const octaveLike = Math.abs(jump - 12) < 0.6 || Math.abs(jump - 24) < 0.6;
      const needed = octaveLike ? 4 : 2;
      if (this.pending !== null && Math.abs(m - this.pending) < 30 * C) {
        this.pendingCount++;
        this.pending = m;
      } else {
        this.pending = m;
        this.pendingCount = 1;
      }
      if (this.pendingCount >= needed) {
        this.smoothed = m;
        this.recent = [m];
        this.pending = null;
        this.pendingCount = 0;
      } else {
        // Treat as an outlier for now; the current note is still sounding.
        this.last = { ...this.last, db: frame.db };
        return this.last;
      }
    } else {
      this.pending = null;
      this.pendingCount = 0;
      this.recent.push(m);
      if (this.recent.length > 8) this.recent.shift();
      const target = median3(this.recent);
      const alpha = Math.abs(target - this.smoothed) > 8 * C ? 0.5 : 0.22;
      this.smoothed += alpha * (target - this.smoothed);
    }

    this.lastValidTime = frame.time;
    this.last = {
      frequency: midiToFrequency(this.smoothed),
      rawFrequency: frame.frequency,
      clarity: frame.clarity,
      db: frame.db,
      live: true,
      spreadCents: spread(this.recent) * 100,
      unpitched: false,
    };
    return this.last;
  }
}

function median3(values: number[]): number {
  const n = values.length;
  if (n < 3) return values[n - 1];
  const a = values[n - 1];
  const b = values[n - 2];
  const c = values[n - 3];
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
}

function spread(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  return Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
}
