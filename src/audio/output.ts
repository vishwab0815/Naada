import { AudioContext } from 'react-native-audio-api';

/**
 * One playback AudioContext for the whole app (reference tone, tambura,
 * tala, recording playback). react-native-audio-api maps it to Web Audio
 * on web.
 */
let ctx: AudioContext | null = null;

export async function getAudioContext(): Promise<AudioContext> {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') await ctx.resume();
  return ctx;
}

/** The context if one exists already (no side effects). */
export function peekAudioContext(): AudioContext | null {
  return ctx;
}

/** Copies samples into a new mono AudioBuffer. */
export function makeBuffer(context: AudioContext, samples: Float32Array, sampleRate: number) {
  const buffer = context.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  return buffer;
}
