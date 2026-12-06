import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import { PitchDetector, type PitchFrame } from '../dsp/PitchDetector';
import { PitchTracker, type TrackedPitch } from '../dsp/PitchTracker';
import { getMicPermission, requestMicPermission, startMicrophone, type MicSession } from './microphone';
import { frameWallTime } from './timing';

export type MicStatus = 'idle' | 'starting' | 'listening' | 'denied' | 'error';

export const IDLE_PITCH: TrackedPitch = {
  frequency: 0, rawFrequency: 0, clarity: 0, db: -120, live: false, spreadCents: 0, unpitched: false,
};

/** A fast pitch reading for the gamaka graph and lesson scoring. */
export interface FastPitch {
  /** performance.now() time (ms) at which this pitch was sounding. */
  at: number;
  /** Hz, or 0 when no clear pitch. */
  frequency: number;
  db: number;
}

export interface MicSnapshot {
  status: MicStatus;
  error: string | null;
  pitch: TrackedPitch;
  /** For an unpitched sound (e.g. a jalra): the frequency it rings at. */
  ring: number | null;
}

type SampleTap = (samples: Float32Array, sampleRate: number) => void;

const KEEP_AWAKE_TAG = 'naada-mic';
/** Typical input latency before samples reach JavaScript (ms). */
const INPUT_LATENCY_MS = 15;
const FAST_WINDOW = 0.04;
/** Fastest rate of steady-pitch updates to screens. */
const EMIT_MS = 33;
const FAST_HOP = 0.012;

/**
 * One microphone session shared by every screen.
 * - tuner detector (85 ms window) → PitchTracker → steady readings,
 * - fast detector (40 ms, every 12 ms) only while something listens to it,
 * - raw sample taps (recording, "listen for Sa").
 */
export class MicEngine {
  readonly level: SharedValue<number> = makeMutable(-120);
  private snapshot: MicSnapshot = { status: 'idle', error: null, pitch: IDLE_PITCH, ring: null };
  private listeners = new Set<() => void>();
  private fastListeners = new Set<(p: FastPitch) => void>();
  private taps = new Set<SampleTap>();

  private session: MicSession | null = null;
  private detector: PitchDetector | null = null;
  private fast: PitchDetector | null = null;
  private fastRecent: number[] = [];
  private tracker = new PitchTracker();
  private busy = false;
  private lastEmit = 0;
  wantListening = false;

  // Wall-clock time of the current chunk, and where it ends on the fast
  // detector's own clock (so a reset or late start cannot skew timestamps).
  private chunkWall = 0;
  private fastChunkEnd = 0;

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getSnapshot = () => this.snapshot;

  /** Quietest input (dBFS) that counts as a note. */
  setMinDb(db: number): void {
    this.tracker.minDb = db;
  }

  get minDb(): number {
    return this.tracker.minDb;
  }

  get running(): boolean {
    return this.session !== null;
  }

  private emit(patch: Partial<MicSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  onFast(listener: (p: FastPitch) => void): () => void {
    this.fastListeners.add(listener);
    return () => {
      this.fastListeners.delete(listener);
      if (this.fastListeners.size === 0) this.fastRecent = [];
    };
  }

  tap(listener: SampleTap): () => void {
    this.taps.add(listener);
    return () => {
      this.taps.delete(listener);
    };
  }

  private onSamples = (samples: Float32Array, sampleRate: number) => {
    let d = this.detector;
    if (!d || d.sampleRate !== sampleRate) {
      d = this.detector = new PitchDetector({ sampleRate });
      this.fast = null;
      this.tracker.reset();
    }
    this.chunkWall = performance.now();

    d.push(samples, (frame) => {
      this.level.set(frame.db);
      const prev = this.snapshot.pitch;
      const next = this.tracker.update(frame);
      let ring = this.snapshot.ring;
      if (next.unpitched) {
        const peak = d!.ringPeak();
        ring = peak && peak.prominence > 15 ? peak.frequency : null;
      } else {
        ring = null;
      }
      const ringChanged = (ring === null) !== (this.snapshot.ring === null) || (ring !== null && Math.abs(ring - this.snapshot.ring!) > 2);
      // State changes go out at once; a moving pitch at most every EMIT_MS
      // (screens need ~30 updates a second, not one per audio chunk).
      const changed = prev.live !== next.live || prev.unpitched !== next.unpitched || ringChanged;
      const now = performance.now();
      if (changed || (prev.frequency !== next.frequency && now - this.lastEmit >= EMIT_MS)) {
        this.lastEmit = now;
        this.emit({ pitch: next, ring });
      }
    });

    if (this.fastListeners.size > 0) {
      if (!this.fast || this.fast.sampleRate !== sampleRate) {
        this.fast = new PitchDetector({ sampleRate, windowSeconds: FAST_WINDOW, hopSeconds: FAST_HOP, everyHop: true });
        this.fast.silenceDb = -70;
      }
      this.fastChunkEnd = this.fast.streamTime + samples.length / sampleRate;
      this.fast.push(samples, this.onFastFrame);
    }

    this.taps.forEach((t) => t(samples, sampleRate));
  };

  private onFastFrame = (frame: PitchFrame) => {
    const fast = this.fast!;
    const at = frameWallTime(this.chunkWall, this.fastChunkEnd, frame.time, fast.windowSize / fast.sampleRate, INPUT_LATENCY_MS);
    const ok =
      frame.frequency > 0 &&
      frame.clarity >= 0.8 &&
      frame.db >= this.tracker.minDb &&
      (frame.harmonicity === undefined || frame.harmonicity >= 0.35);
    let frequency = 0;
    if (ok) {
      // Median of 3 removes single-frame slips without blurring a gamaka.
      const r = this.fastRecent;
      r.push(frame.frequency);
      if (r.length > 3) r.shift();
      frequency = r.length < 3 ? frame.frequency : median3(r[0], r[1], r[2]);
    } else {
      this.fastRecent = [];
    }
    const p: FastPitch = { at, frequency, db: frame.db };
    this.fastListeners.forEach((l) => l(p));
  };

  async start(): Promise<void> {
    this.wantListening = true;
    await this.startSession();
  }

  async stop(): Promise<void> {
    this.wantListening = false;
    await this.stopSession();
    this.emit({ status: 'idle' });
  }

  /** Releases the microphone but resumes on the next startSession (app background). */
  async pause(): Promise<void> {
    await this.stopSession();
    this.emit({ status: 'idle' });
  }

  async startSession(): Promise<void> {
    if (this.busy || this.session) return;
    this.busy = true;
    this.emit({ status: 'starting', error: null });
    try {
      let permission = await getMicPermission();
      if (permission !== 'granted') permission = await requestMicPermission();
      if (permission === 'denied') {
        this.wantListening = false;
        this.emit({ status: 'denied' });
        return;
      }
      this.session = await startMicrophone(this.onSamples, (message) => {
        this.emit({ status: 'error', error: message });
        this.stopSession();
      });
      activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
      this.emit({ status: 'listening' });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const denied = /denied|not allowed|permission/i.test(message);
      this.wantListening = false;
      this.emit({ status: denied ? 'denied' : 'error', error: denied ? null : message });
    } finally {
      this.busy = false;
    }
  }

  async stopSession(): Promise<void> {
    const s = this.session;
    this.session = null;
    if (s) await s.stop().catch(() => {});
    this.detector?.reset();
    this.fast?.reset();
    this.fastRecent = [];
    this.tracker.reset();
    this.level.set(-120);
    this.emit({ pitch: IDLE_PITCH, ring: null });
    deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
  }
}

function median3(a: number, b: number, c: number): number {
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
}

const EngineContext = createContext<MicEngine | null>(null);

export function MicProvider({ minDb, children }: { minDb: number; children: ReactNode }) {
  const [engine] = useState(() => new MicEngine());

  useEffect(() => {
    engine.setMinDb(minDb);
  }, [engine, minDb]);

  // Native: start straight away when permission was granted before.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    getMicPermission()
      .then((p) => {
        if (p === 'granted') engine.start();
      })
      .catch(() => {});
  }, [engine]);

  // Release the microphone in the background; resume when back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (engine.wantListening && !engine.running) engine.startSession();
      } else if (state === 'background' && engine.running) {
        engine.pause();
      }
    });
    return () => sub.remove();
  }, [engine]);

  useEffect(() => () => void engine.stopSession(), [engine]);

  return <EngineContext.Provider value={engine}>{children}</EngineContext.Provider>;
}

export function useMicEngine(): MicEngine {
  const engine = useContext(EngineContext);
  if (!engine) throw new Error('useMicEngine must be used inside MicProvider');
  return engine;
}

const noSubscription = () => () => {};

/**
 * Microphone status and the steady (tuner) pitch. With `active` false (a
 * hidden tab) the component is not re-rendered on every pitch change.
 */
export function useMic(active = true): MicSnapshot & { engine: MicEngine } {
  const engine = useMicEngine();
  const snap = useSyncExternalStore(active ? engine.subscribe : noSubscription, engine.getSnapshot, engine.getSnapshot);
  return { ...snap, engine };
}

/** Only the microphone status: no re-render on every pitch change. */
export function useMicStatus(): { status: MicStatus; error: string | null; engine: MicEngine } {
  const engine = useMicEngine();
  const status = useSyncExternalStore(engine.subscribe, () => engine.getSnapshot().status, () => engine.getSnapshot().status);
  const error = useSyncExternalStore(engine.subscribe, () => engine.getSnapshot().error, () => engine.getSnapshot().error);
  return { status, error, engine };
}

/** Subscribes to fast pitch frames while `enabled`. */
export function useFastPitch(listener: (p: FastPitch) => void, enabled = true): void {
  const engine = useMicEngine();
  useEffect(() => (enabled ? engine.onFast(listener) : undefined), [engine, listener, enabled]);
}

/** Subscribes to raw microphone samples while `enabled`. */
export function useSampleTap(listener: SampleTap, enabled = true): void {
  const engine = useMicEngine();
  useEffect(() => (enabled ? engine.tap(listener) : undefined), [engine, listener, enabled]);
}
