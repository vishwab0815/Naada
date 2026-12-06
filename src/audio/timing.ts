/**
 * Wall-clock time (performance.now() ms) at which the middle of an analysis
 * window was sounding. Everything is measured on the detector's own clock,
 * so it holds however long the microphone ran before the detector existed.
 *
 * @param chunkWall performance.now() when the chunk holding the frame arrived
 * @param chunkEnd detector stream time (s) at the end of that chunk
 * @param frameTime detector stream time (s) at the end of the frame's window
 * @param windowSeconds analysis window length
 * @param inputLatencyMs microphone → JavaScript delay
 */
export function frameWallTime(chunkWall: number, chunkEnd: number, frameTime: number, windowSeconds: number, inputLatencyMs: number): number {
  return chunkWall - ((chunkEnd - frameTime + windowSeconds / 2) * 1000 + inputLatencyMs);
}
