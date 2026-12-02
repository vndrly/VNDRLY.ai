import { expect, it } from "vitest";
import { activeOverviewPoll } from "./poll-visibility";

const poll = { kind: "poll", completed: false, state: { status: "published", deadline: "2026-12-02T12:00:00Z" } };
it("excludes drafts, paused, closed, and archived campaigns", () => {
  for (const status of ["draft", "paused", "closed"]) expect(activeOverviewPoll({ ...poll, state: { ...poll.state, status } })).toBe(false);
  expect(activeOverviewPoll({ ...poll, state: { ...poll.state, archived: true } })).toBe(false);
});
it("keeps published polls visible even when their deadline has passed", () => {
  expect(activeOverviewPoll(poll)).toBe(true);
  expect(activeOverviewPoll({ ...poll, state: { ...poll.state, deadline: "2026-11-30T12:00:00Z" } })).toBe(true);
});
it("retains unanswered published acknowledgments but never drafts", () => {
  const policy = { ...poll, kind: "acknowledgement", state: { status: "published", deadline: "2026-11-30T12:00:00Z" } };
  expect(activeOverviewPoll(policy)).toBe(true);
  expect(activeOverviewPoll({ ...policy, state: { ...policy.state, status: "draft" } })).toBe(false);
  expect(activeOverviewPoll({ ...policy, completed: true })).toBe(true);
});
it("keeps recently closed polls for seven days and removes older ones", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  const closed = { ...poll, state: { status: "closed", closedAt: "2026-11-29T12:00:00Z" } };
  expect(activeOverviewPoll(closed, now)).toBe(true);
  expect(activeOverviewPoll({ ...closed, state: { ...closed.state, closedAt: "2026-11-23T12:00:00Z" } }, now)).toBe(false);
});
