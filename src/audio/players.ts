import type { AudioBuffer, AudioBufferSourceNode, GainNode } from 'react-native-audio-api';
import type { TalaBeat } from '../carnatic/talas';
import { getAudioContext, makeBuffer } from './output';
import { renderTalaSound, renderTamburaPluck, type TalaSound } from './synth';

type Ctx = Awaited<ReturnType<typeof getAudioContext>>;

const LOOKAHEAD = 0.6; // seconds scheduled ahead
const TICK_MS = 120;
const SYNTH_RATE = 24000;

const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Seconds between scheduling a sound and hearing it (Bluetooth headphones
 * add 0.1–0.3 s), so lesson timing matches what the player hears.
 */
export function outputLatency(ctx: Ctx): number {
  const total = (Number(ctx.baseLatency) || 0) + (Number(ctx.outputLatency) || 0);
  return Math.min(0.5, Math.max(0, total));
}

// ── Tambura ───────────────────────────────────────────────────────────────

export type DroneFirst = 'pa' | 'ma' | 'ni';

export interface TamburaParams {
  /** Madhya Sa of the instrument (Hz); the tambura sounds an octave lower when that is high. */
  sa: number;
  first: DroneFirst;
  /** Seconds per round of four plucks. */
  cycle: number;
  volume: number;
}

/** First string ratios to Sa: mandra Pa (3/4), mandra Ma (2/3), mandra Ni (15/16). */
const FIRST_RATIO: Record<DroneFirst, number> = { pa: 3 / 4, ma: 2 / 3, ni: 15 / 16 };

/** When each string is plucked within a round (fractions of the cycle). */
const PLUCK_AT = [0, 0.22, 0.44, 0.66];

/** Tambura Sa: the madhya Sa, or an octave below it, so it sits around 125–250 Hz. */
export function tamburaSa(madhyaSa: number): number {
  let f = madhyaSa;
  while (f > 250) f /= 2;
  while (f < 125) f *= 2;
  return f;
}

class TamburaPlayer {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private params: TamburaParams | null = null;
  private nextRound = 0;
  private sources = new Set<AudioBufferSourceNode>();
  private generation = 0;
  private listeners = new Set<(playing: boolean) => void>();
  /** Who started it ('practice', 'lesson' …), so screens don't fight over it. */
  owner: string | null = null;

  get playing(): boolean {
    return this.timer !== null;
  }

  onChange(l: (playing: boolean) => void): () => void {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l(this.playing));
  }

  private async buffer(ctx: Ctx, frequency: number, seed: number): Promise<AudioBuffer> {
    const key = `${frequency.toFixed(3)}:${seed}`;
    let b = this.buffers.get(key);
    if (!b) {
      await yieldToUi();
      b = makeBuffer(ctx, renderTamburaPluck({ frequency, sampleRate: SYNTH_RATE, seed }), SYNTH_RATE);
      if (this.buffers.size > 12) this.buffers.clear();
      this.buffers.set(key, b);
    }
    return b;
  }

  async start(params: TamburaParams, owner = 'practice'): Promise<void> {
    const gen = ++this.generation;
    this.owner = owner;
    const ctx = (this.ctx = await getAudioContext());
    const sa = tamburaSa(params.sa);
    // Render (or fetch) the three pitches before the first pluck.
    await this.buffer(ctx, sa * FIRST_RATIO[params.first], 1);
    await this.buffer(ctx, sa, 2);
    await this.buffer(ctx, sa, 3);
    await this.buffer(ctx, sa / 2, 4);
    if (gen !== this.generation) return; // stopped or restarted meanwhile
    this.params = params;
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
    }
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(0, now);
    this.master.gain.linearRampToValueAtTime(0.55 * params.volume, now + 0.3);
    if (!this.timer) {
      this.nextRound = now + 0.08;
      this.timer = setInterval(() => this.schedule(), TICK_MS);
      this.notify();
    }
    this.schedule();
  }

  /** Change pitch, first string, speed or volume while playing. */
  async update(params: TamburaParams): Promise<void> {
    if (!this.playing || !this.ctx || !this.master) return;
    const old = this.params;
    if (old && old.sa === params.sa && old.first === params.first) {
      this.params = params;
      this.master.gain.setTargetAtTime(0.55 * params.volume, this.ctx.currentTime, 0.08);
      return;
    }
    await this.start(params, this.owner ?? 'practice');
  }

  private schedule(): void {
    const { ctx, master, params } = this;
    if (!ctx || !master || !params) return;
    const sa = tamburaSa(params.sa);
    const pitches = [sa * FIRST_RATIO[params.first], sa, sa, sa / 2];
    const seeds = [1, 2, 3, 4];
    // The two middle Sa strings are a hair apart, like a real tambura.
    const detune = [0, 0.6, -0.4, 0];
    while (this.nextRound < ctx.currentTime + LOOKAHEAD) {
      const round = this.nextRound;
      pitches.forEach((f, i) => {
        const b = this.buffers.get(`${f.toFixed(3)}:${seeds[i]}`);
        if (!b) return;
        const src = ctx.createBufferSource();
        src.buffer = b;
        src.detune.value = detune[i];
        const g = ctx.createGain();
        g.gain.value = (i === 3 ? 0.9 : 0.75) * (0.9 + 0.2 * Math.random());
        src.connect(g);
        g.connect(master);
        const when = Math.max(ctx.currentTime, round + PLUCK_AT[i] * params.cycle + (Math.random() - 0.5) * 0.02);
        src.start(when);
        src.stop(when + b.duration);
        this.sources.add(src);
        src.onended = () => {
          this.sources.delete(src);
          g.disconnect();
        };
      });
      this.nextRound = round + params.cycle;
    }
  }

  stop(): void {
    this.generation++;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const { ctx, master } = this;
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.35);
      for (const s of this.sources) {
        try {
          s.stop(now + 0.4);
        } catch {
          // already stopped
        }
      }
      this.sources.clear();
      this.master = null;
      setTimeout(() => master.disconnect(), 500);
    }
    this.params = null;
    this.owner = null;
    this.notify();
  }
}

export const tambura = new TamburaPlayer();

// ── Tala ─────────────────────────────────────────────────────────────────

export interface TalaParams {
  beats: TalaBeat[];
  bpm: number;
  /** Subdivisions per beat (1, 2 or 4) — soft ticks for 2nd/3rd speed. */
  subdivisions: number;
  volume: number;
  /** Optional count-in beats before beat 1 of the tala. */
  countIn?: number;
}

export interface TalaTick {
  /** Beat index within the avartana (−1 during the count-in). */
  beat: number;
  /** Avartana number from 0; count-in beats are numbered −countIn…−1. */
  avartana: number;
  /** performance.now() when this beat sounds. */
  at: number;
}

function soundFor(beat: TalaBeat, index: number): TalaSound {
  if (index === 0) return 'sam';
  if (beat.kriya === 'clap') return 'clap';
  if (beat.kriya === 'wave') return 'wave';
  return 'finger';
}

class TalaPlayer {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private sounds = new Map<TalaSound, AudioBuffer>();
  private params: TalaParams | null = null;
  private nextBeat = 0;
  private beatIndex = 0;
  private generation = 0;
  private uiTimers = new Set<ReturnType<typeof setTimeout>>();
  /** Sounds scheduled but not finished, so a restart can cancel them. */
  private pending = new Map<AudioBufferSourceNode, number>();
  private tickListeners = new Set<(t: TalaTick) => void>();
  private stateListeners = new Set<(playing: boolean) => void>();
  /** performance.now() of beat 1 of the first avartana. */
  startedAt = 0;
  /** Who started it ('practice', 'lesson' …). */
  owner: string | null = null;
  private latency = 0;

  get playing(): boolean {
    return this.timer !== null;
  }

  onTick(l: (t: TalaTick) => void): () => void {
    this.tickListeners.add(l);
    return () => {
      this.tickListeners.delete(l);
    };
  }

  onChange(l: (playing: boolean) => void): () => void {
    this.stateListeners.add(l);
    return () => {
      this.stateListeners.delete(l);
    };
  }

  /**
   * Starts the tala. Resolves with the performance.now() time of beat 1
   * (after any count-in), so lessons can align their timeline.
   */
  async start(params: TalaParams, owner = 'practice'): Promise<number> {
    const gen = ++this.generation;
    this.owner = owner;
    this.stopTimers();
    const ctx = (this.ctx = await getAudioContext());
    for (const kind of ['sam', 'clap', 'wave', 'finger', 'sub'] as const) {
      if (!this.sounds.has(kind)) this.sounds.set(kind, makeBuffer(ctx, renderTalaSound(kind, ctx.sampleRate), ctx.sampleRate));
    }
    if (gen !== this.generation) return 0;
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
    }
    this.master.gain.setValueAtTime(params.volume, ctx.currentTime);
    this.params = params;
    this.latency = outputLatency(ctx);
    const countIn = params.countIn ?? 0;
    this.beatIndex = -countIn;
    this.nextBeat = ctx.currentTime + 0.12;
    const beatSeconds = 60 / params.bpm;
    this.startedAt = performance.now() + (0.12 + countIn * beatSeconds + this.latency) * 1000;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
    this.stateListeners.forEach((l) => l(true));
    return this.startedAt;
  }

  setVolume(v: number): void {
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    if (this.params) this.params = { ...this.params, volume: v };
  }

  private play(kind: TalaSound, when: number, gain = 1): void {
    const { ctx, master } = this;
    const b = this.sounds.get(kind);
    if (!ctx || !master || !b) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(master);
    src.onended = () => {
      this.pending.delete(src);
      g.disconnect();
    };
    this.pending.set(src, when);
    src.start(when);
  }

  private schedule(): void {
    const { ctx, params } = this;
    if (!ctx || !params) return;
    const beatSeconds = 60 / params.bpm;
    const n = params.beats.length;
    while (this.nextBeat < ctx.currentTime + LOOKAHEAD) {
      const when = this.nextBeat;
      const idx = this.beatIndex;
      if (idx < 0) {
        this.play('finger', when, 1.4);
      } else {
        const b = idx % n;
        this.play(soundFor(params.beats[b], b), when);
        for (let s = 1; s < params.subdivisions; s++) this.play('sub', when + (s * beatSeconds) / params.subdivisions);
      }
      // Tell the UI when the beat is actually heard.
      const delay = Math.max(0, (when - ctx.currentTime + this.latency) * 1000);
      const tick: TalaTick = {
        beat: idx < 0 ? -1 : idx % n,
        avartana: idx < 0 ? idx : Math.floor(idx / n),
        at: performance.now() + delay,
      };
      const t = setTimeout(() => {
        this.uiTimers.delete(t);
        this.tickListeners.forEach((l) => l(tick));
      }, delay);
      this.uiTimers.add(t);
      this.nextBeat += beatSeconds;
      this.beatIndex++;
    }
  }

  private stopTimers(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.uiTimers.forEach((t) => clearTimeout(t));
    this.uiTimers.clear();
    // Cancel beats already handed to the audio clock but not yet sounding
    // (one that is sounding is a few ms long: let it finish).
    const now = this.ctx?.currentTime ?? 0;
    for (const [src, when] of this.pending) {
      if (when <= now) continue;
      try {
        src.stop(now);
      } catch {
        // already finished
      }
      this.pending.delete(src);
    }
  }

  stop(): void {
    this.generation++;
    this.stopTimers();
    if (this.ctx && this.master) {
      const m = this.master;
      m.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      this.master = null;
      setTimeout(() => m.disconnect(), 400);
    }
    this.params = null;
    this.owner = null;
    this.stateListeners.forEach((l) => l(false));
  }
}

export const tala = new TalaPlayer();
