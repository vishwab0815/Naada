import type { GainNode, OscillatorNode } from 'react-native-audio-api';
import { getAudioContext } from './output';

export type ToneTimbre = 'warm' | 'sine';

/** Harmonic amplitudes for a soft, bowed-string-like reference tone. */
const WARM_HARMONICS = [0, 1, 0.42, 0.26, 0.16, 0.1, 0.06, 0.035];

const LEVEL = 0.22;

/**
 * Plays a steady reference pitch (to tune by ear) with click-free fades.
 * Uses react-native-audio-api, which maps to the Web Audio API on web.
 */
class ReferenceTone {
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private timbre: ToneTimbre | null = null;
  private ctx: Awaited<ReturnType<typeof getAudioContext>> | null = null;

  get playing(): boolean {
    return this.osc !== null;
  }

  async play(frequency: number, timbre: ToneTimbre): Promise<void> {
    const ctx = await getAudioContext();
    this.ctx = ctx;
    const now = ctx.currentTime;

    if (this.osc && this.timbre === timbre) {
      this.osc.frequency.setTargetAtTime(frequency, now, 0.015);
      return;
    }
    this.stop();

    const osc = ctx.createOscillator();
    if (timbre === 'warm') {
      const real = new Float32Array(WARM_HARMONICS.length);
      const imag = Float32Array.from(WARM_HARMONICS);
      osc.setPeriodicWave(ctx.createPeriodicWave(real, imag));
    } else {
      osc.type = 'sine';
    }
    osc.frequency.setValueAtTime(frequency, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(LEVEL, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    this.osc = osc;
    this.gain = gain;
    this.timbre = timbre;
  }

  stop(): void {
    const { ctx, osc, gain } = this;
    if (!ctx || !osc || !gain) return;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.08);
    osc.stop(now + 0.1);
    this.osc = null;
    this.gain = null;
    this.timbre = null;
  }
}

export const referenceTone = new ReferenceTone();
