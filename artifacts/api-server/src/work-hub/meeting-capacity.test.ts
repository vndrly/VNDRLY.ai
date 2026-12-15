import { expect, it } from "vitest";
import { meetingHasSeat, upsertDevicePresence, type MeetingRuntime } from "./meeting-runtime";
it("caps new people at eighteen, allows reconnects, and counts multiple devices once", () => {
  let runtime: MeetingRuntime = {};
  for (let userId = 1; userId <= 18; userId++) runtime = upsertDevicePresence(runtime, { userId, deviceId: String(userId), connectionId: String(userId), joinedAt: 100, seenAt: 100, speaking: false });
  runtime = upsertDevicePresence(runtime, { userId: 1, deviceId: "other", connectionId: "other", joinedAt: 100, seenAt: 100, speaking: false });
  expect(meetingHasSeat(runtime, 19, 100)).toBe(false);
  expect(meetingHasSeat(runtime, 1, 100)).toBe(true);
  expect(meetingHasSeat(runtime, 19, 30101)).toBe(true);
  expect(meetingHasSeat({ admittedUserIds: Array.from({ length: 18 }, (_, i) => i + 1) }, 19, 100)).toBe(false);
});
