import { describe, expect, it } from 'vitest';
import { PitchDetector } from '../../dsp/PitchDetector';
import { frameWallTime } from '../timing';

describe('fast pitch timestamps', () => {
  it('match the moment each window sounded, however late the detector started', () => {
    const sr = 48000;
    const window = 0.04;
    const chunk = 2048;
    // The microphone has already run for 30 s when the graph or lesson asks
    // for fast frames; wall clock (ms) = seconds of audio captured × 1000.
    let captured = 30;
    const detector = new PitchDetector({ sampleRate: sr, windowSeconds: window, hopSeconds: 0.012, everyHop: true });
    let detectorStart = captured; // global time of the detector's sample 0
    const errors: number[] = [];
    let n = 0;
    for (let c = 0; c < 120; c++) {
      if (c === 60) {
        // Microphone restarted: the detector is reset, its clock starts again.
        detector.reset();
        detectorStart = captured;
      }
      const samples = new Float32Array(chunk);
      for (let i = 0; i < chunk; i++, n++) samples[i] = 0.5 * Math.sin((2 * Math.PI * 329.63 * n) / sr);
      captured += chunk / sr;
      const chunkWall = captured * 1000; // the chunk arrives as its last sample is captured
      const chunkEnd = detector.streamTime + chunk / sr;
      detector.push(samples, (f) => {
        const at = frameWallTime(chunkWall, chunkEnd, f.time, window, 0);
        const truth = (detectorStart + f.time - window / 2) * 1000; // centre of the window
        errors.push(Math.abs(at - truth));
      });
    }
    expect(errors.length).toBeGreaterThan(300);
    expect(Math.max(...errors)).toBeLessThan(0.01);
  });

  it('subtracts input latency', () => {
    expect(frameWallTime(1000, 2, 2, 0.04, 15)).toBeCloseTo(1000 - 20 - 15, 9);
  });
});
