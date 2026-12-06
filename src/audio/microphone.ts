import { AudioManager, AudioRecorder } from 'react-native-audio-api';
import type { MicPermission, MicSession, SamplesCallback } from './types';

export type { MicPermission, MicSession, SamplesCallback } from './types';

const toPermission = (s: string): MicPermission =>
  s === 'Granted' ? 'granted' : s === 'Denied' ? 'denied' : 'undetermined';

export async function getMicPermission(): Promise<MicPermission> {
  return toPermission(await AudioManager.checkRecordingPermissions());
}

export async function requestMicPermission(): Promise<MicPermission> {
  return toPermission(await AudioManager.requestRecordingPermissions());
}

/**
 * Starts raw microphone capture.
 *
 * - Android: `voiceRecognition` input preset. Android's compatibility rules
 *   require this source to have no automatic gain control and no noise
 *   suppression, so the violin's waveform reaches us unaltered.
 * - iOS: `measurement` session mode and no voice processing, which disables
 *   Apple's AGC / noise suppression / EQ.
 */
export async function startMicrophone(
  onSamples: SamplesCallback,
  onError?: (message: string) => void,
): Promise<MicSession> {
  AudioManager.setSystemOptions({
    ios: {
      category: 'playAndRecord',
      mode: 'measurement',
      options: ['defaultToSpeaker', 'allowBluetoothA2DP'],
    },
  });
  await AudioManager.setAudioSessionActivity(true);

  const recorder = new AudioRecorder({ androidInputPreset: 'voiceRecognition', iosVoiceProcessing: false });
  const preferredRate = AudioManager.getDevicePreferredSampleRate() || 48000;

  const registered = recorder.onAudioReady(
    { sampleRate: preferredRate, bufferLength: 1024, channelCount: 1 },
    ({ buffer, numFrames }) => {
      const data = buffer.getChannelData(0);
      onSamples(numFrames < data.length ? data.subarray(0, numFrames) : data, buffer.sampleRate);
    },
  );
  if (registered.status === 'error') throw new Error(registered.message);
  recorder.onError((e) => onError?.(e.message));

  const started = await recorder.start();
  if (started.status === 'error') {
    recorder.clearOnAudioReady();
    recorder.clearOnError();
    throw new Error(started.message);
  }

  return {
    stop: async () => {
      recorder.clearOnAudioReady();
      recorder.clearOnError();
      if (recorder.isRecording()) await recorder.stop();
    },
  };
}
