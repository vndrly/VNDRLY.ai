import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTruckDemoAudio } from "./sitecom-truck-demo-audio";

let instances: FakeAudioContext[];
class FakeAudioContext {
  state = "running"; sampleRate = 1000; currentTime = 0; destination = {};
  amplitude = vi.fn(); frequency = vi.fn();
  resume = vi.fn(async () => {});
  close = vi.fn(async () => { this.state = "closed"; });
  constructor() { instances.push(this); }
  createGain() { return { gain: { value: 0, setTargetAtTime: this.amplitude }, connect: vi.fn() }; }
  createBiquadFilter() { return { type: "", frequency: { value: 0 }, connect: vi.fn() }; }
  createOscillator() { return { type: "", frequency: { value: 0, setTargetAtTime: this.frequency }, connect: vi.fn(), start: vi.fn() }; }
  createBuffer() { return { getChannelData: () => new Float32Array(2000) }; }
  createBufferSource() { return { buffer: null, loop: false, connect: vi.fn(), start: vi.fn() }; }
}
beforeEach(() => { instances = []; vi.useFakeTimers(); vi.stubGlobal("AudioContext", FakeAudioContext); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it("creates sound only on demand, reuses one engine, and silences paused or closed playback", async () => {
  const audio = createTruckDemoAudio(); expect(instances).toHaveLength(0);
  await audio.start(false, () => 12); expect(instances).toHaveLength(1);
  const context = instances[0];
  audio.setPlaying(false); await vi.advanceTimersByTimeAsync(100);
  expect(context.amplitude).toHaveBeenLastCalledWith(0, 0, .12);
  await audio.start(true, () => 1); expect(instances).toHaveLength(1);
  await audio.dispose(); expect(context.close).toHaveBeenCalledOnce();
  const calls = context.amplitude.mock.calls.length;
  await vi.advanceTimersByTimeAsync(5000); expect(context.amplitude).toHaveBeenCalledTimes(calls);
});
it("does not resurrect sound after a pending resume is cancelled", async () => {
  const audio = createTruckDemoAudio();
  let resolve!: () => void;
  // Instance methods are overridden below so resume can be held at the browser boundary.
  const deferred = new Promise<void>(done => { resolve = done; });
  const original = FakeAudioContext.prototype.createGain;
  FakeAudioContext.prototype.createGain = function () { this.resume = vi.fn(() => deferred); return original.call(this); };
  try {
    const pending = audio.start(false, () => 12); audio.stop(); resolve();
    await expect(pending).rejects.toThrow("Audio selection changed");
    expect(instances[0].amplitude.mock.calls.every(call => call[0] === 0)).toBe(true);
    await audio.dispose();
  } finally { FakeAudioContext.prototype.createGain = original; }
});
