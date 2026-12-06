import type { AudioBuffer, AudioBufferSourceNode } from 'react-native-audio-api';
import { getAudioContext, makeBuffer } from './output';

type Ctx = Awaited<ReturnType<typeof getAudioContext>>;

/** Plays a recorded take from any point; the review screen follows `position`. */
export class TakePlayer {
  private ctx: Ctx | null = null;
  private src: AudioBufferSourceNode | null = null;
  private buffer: AudioBuffer | null = null;
  private source: Float32Array | null = null;
  private startedAt = 0;
  private offset = 0;
  private onEnded: (() => void) | null = null;

  get playing(): boolean {
    return this.src !== null;
  }

  /** Called when playback reaches the end by itself. */
  setOnEnded(callback: (() => void) | null): void {
    this.onEnded = callback;
  }

  /** Seconds into the take. */
  get position(): number {
    if (!this.src || !this.ctx) return this.offset;
    return this.offset + Math.max(0, this.ctx.currentTime - this.startedAt);
  }

  async play(samples: Float32Array, sampleRate: number, from: number): Promise<void> {
    this.stop();
    const ctx = (this.ctx = await getAudioContext());
    if (this.source !== samples || !this.buffer) {
      this.buffer = makeBuffer(ctx, samples, sampleRate);
      this.source = samples;
    }
    const duration = samples.length / sampleRate;
    const start = from >= duration - 0.05 ? 0 : Math.max(0, from);
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(ctx.destination);
    const when = ctx.currentTime + 0.03;
    src.start(when, start);
    this.src = src;
    this.startedAt = when;
    this.offset = start;
    src.onended = () => {
      if (this.src !== src) return; // stopped on purpose
      this.src = null;
      this.offset = duration;
      src.disconnect();
      this.onEnded?.();
    };
  }

  /** Stops and returns the position it stopped at. */
  stop(): number {
    const pos = this.position;
    const s = this.src;
    this.src = null;
    this.offset = pos;
    if (s) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
      s.disconnect();
    }
    return pos;
  }

  seek(seconds: number): void {
    if (!this.src) this.offset = Math.max(0, seconds);
  }
}
