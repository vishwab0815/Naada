import type { MicPermission, MicSession, SamplesCallback } from './types';

export type { MicPermission, MicSession, SamplesCallback } from './types';

export async function getMicPermission(): Promise<MicPermission> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return status.state === 'granted' ? 'granted' : status.state === 'denied' ? 'denied' : 'undetermined';
  } catch {
    return 'undetermined';
  }
}

/** Browsers prompt on getUserMedia itself, so this is resolved during start. */
export async function requestMicPermission(): Promise<MicPermission> {
  return 'granted';
}

const CHUNK = 1024;

const TAP_PROCESSOR = `
class NaadaTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${CHUNK}); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === ${CHUNK}) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('naada-tap', NaadaTap);
`;

export async function startMicrophone(
  onSamples: SamplesCallback,
  onError?: (message: string) => void,
): Promise<MicSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const silent = ctx.createGain();
  silent.gain.value = 0;
  silent.connect(ctx.destination);

  let node: AudioNode;
  if (ctx.audioWorklet) {
    const url = URL.createObjectURL(new Blob([TAP_PROCESSOR], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const tap = new AudioWorkletNode(ctx, 'naada-tap', { numberOfInputs: 1, numberOfOutputs: 1 });
    tap.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(e.data, ctx.sampleRate);
    node = tap;
  } else {
    // Fallback for browsers without AudioWorklet.
    const proc = ctx.createScriptProcessor(CHUNK, 1, 1);
    proc.onaudioprocess = (e) => onSamples(e.inputBuffer.getChannelData(0).slice(0), ctx.sampleRate);
    node = proc;
  }
  source.connect(node);
  node.connect(silent);

  const track = stream.getAudioTracks()[0];
  track?.addEventListener('ended', () => onError?.('Microphone was disconnected'));

  return {
    stop: async () => {
      source.disconnect();
      node.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close();
    },
  };
}
