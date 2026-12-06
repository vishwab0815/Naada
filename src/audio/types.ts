export type MicPermission = 'granted' | 'denied' | 'undetermined';

export type SamplesCallback = (samples: Float32Array, sampleRate: number) => void;

export interface MicSession {
  stop(): Promise<void>;
}
