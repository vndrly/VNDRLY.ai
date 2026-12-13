import { expect, it } from "vitest";
import { createMicrophoneHealthCheck } from "./askv-microphone-health";
it("keeps quiet and DTX recordings available through repeated background checks", () => {
  const health = createMicrophoneHealthCheck();
  expect(health.stopped({ packetsSent: 10, energy: 1 })).toBe(false);
  expect(health.stopped({ packetsSent: 20, energy: 2 })).toBe(false);
  for (let i = 0; i < 30; i++)
    expect(health.stopped({ packetsSent: 20, energy: 2 })).toBe(false);
  for (let i = 0; i < 30; i++)
    expect(health.stopped({ packetsSent: 21 + i, energy: 2 })).toBe(false);
});
it("detects an ended track and captured audio that repeatedly fails to leave the phone", () => {
  const health = createMicrophoneHealthCheck();
  expect(health.stopped({ packetsSent: 10, energy: 1 })).toBe(false);
  expect(health.stopped({ packetsSent: 10, energy: 2 })).toBe(false);
  expect(health.stopped({ packetsSent: 10, energy: 3 })).toBe(true);
  health.reset();
  expect(health.stopped({ packetsSent: 10, energy: 3 })).toBe(false);
  expect(
    health.stopped({ packetsSent: 10, energy: 3, captureEnded: true }),
  ).toBe(true);
});
