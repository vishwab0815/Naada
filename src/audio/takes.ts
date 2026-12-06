import { Decimator } from '../dsp/filters';
import { PitchDetector } from '../dsp/PitchDetector';

export const MAX_TAKE_SECONDS = 600;

/**
 * Collects microphone samples for a practice take: halved to 22–24 kHz
 * (plenty for a violin) and kept as 16-bit to save memory.
 */
export class TakeRecorder {
  private chunks: Int16Array[] = [];
  private length = 0;
  private decimator: Decimator | null = null;
  private inputRate = 0;
  sampleRate = 0;

  push(samples: Float32Array, sampleRate: number): void {
    if (this.inputRate !== sampleRate) {
      if (this.length > 0) return; // device rate changed mid-take: ignore
      this.inputRate = sampleRate;
      const factor = sampleRate >= 44100 ? 2 : 1;
      this.decimator = new Decimator(factor);
      this.sampleRate = sampleRate / factor;
    }
    if (this.seconds >= MAX_TAKE_SECONDS) return;
    const d = this.decimator!;
    const out = new Int16Array(Math.ceil(samples.length / d.factor) + 1);
    let n = 0;
    for (let i = 0; i < samples.length; i++) {
      if (d.push(samples[i])) {
        const s = Math.max(-1, Math.min(1, d.output));
        out[n++] = s < 0 ? s * 32768 : s * 32767;
      }
    }
    this.chunks.push(out.subarray(0, n));
    this.length += n;
  }

  get seconds(): number {
    return this.sampleRate ? this.length / this.sampleRate : 0;
  }

  finish(): { samples: Float32Array; sampleRate: number } {
    const samples = new Float32Array(this.length);
    let o = 0;
    for (const c of this.chunks) {
      for (let i = 0; i < c.length; i++) samples[o + i] = c[i] / 32768;
      o += c.length;
    }
    this.chunks = [];
    this.length = 0;
    return { samples, sampleRate: this.sampleRate };
  }
}

export interface PitchTrack {
  /** Seconds from the start of the take. */
  times: Float32Array;
  /** Hz, 0 where no clear pitch. */
  freqs: Float32Array;
}

/**
 * Pitch of a whole take for the review graph, with the fast detector
 * (40 ms window, 12 ms hop). Yields to the UI between slices.
 */
export async function analyseTake(
  samples: Float32Array,
  sampleRate: number,
  onProgress?: (fraction: number) => void,
  shouldStop?: () => boolean,
): Promise<PitchTrack | null> {
  const d = new PitchDetector({ sampleRate, windowSeconds: 0.04, hopSeconds: 0.012, everyHop: true });
  d.silenceDb = -70;
  const times: number[] = [];
  const freqs: number[] = [];
  const latency = d.windowSize / sampleRate / 2;
  const slice = Math.round(sampleRate * 2);
  for (let start = 0; start < samples.length; start += slice) {
    if (shouldStop?.()) return null;
    d.push(samples.subarray(start, Math.min(samples.length, start + slice)), (f) => {
      const ok = f.frequency > 0 && f.clarity >= 0.8 && f.db >= -55 && (f.harmonicity ?? 1) >= 0.35;
      times.push(Math.max(0, f.time - latency));
      freqs.push(ok ? f.frequency : 0);
    });
    onProgress?.(Math.min(1, (start + slice) / samples.length));
    await new Promise<void>((r) => setTimeout(r, 0));
  }
  // Median-of-3 to remove single-frame slips.
  const clean = freqs.slice();
  for (let i = 1; i < freqs.length - 1; i++) {
    const a = freqs[i - 1];
    const b = freqs[i];
    const c = freqs[i + 1];
    if (a > 0 && b > 0 && c > 0) clean[i] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
  }
  return { times: Float32Array.from(times), freqs: Float32Array.from(clean) };
}
