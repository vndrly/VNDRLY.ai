type Progress = {
  packetsSent: number;
  energy: number | null;
  captureEnded?: boolean;
};
/** Quiet speech/Opus DTX can stop both counters. Silence is not a dead microphone. */
export function createMicrophoneHealthCheck() {
  let last: Progress | null = null;
  let stalled = 0;
  return {
    reset() {
      last = null;
      stalled = 0;
    },
    stopped(now: Progress) {
      if (now.captureEnded) return true;
      const capturing =
        last &&
        now.energy !== null &&
        last.energy !== null &&
        now.energy > last.energy;
      stalled =
        capturing && now.packetsSent <= last!.packetsSent ? stalled + 1 : 0;
      last = now;
      return stalled >= 2;
    },
  };
}
