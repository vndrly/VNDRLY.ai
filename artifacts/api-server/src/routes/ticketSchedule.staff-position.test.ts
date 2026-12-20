import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ scheduling: false }));
vi.mock("../lib/staff-position-access", () => ({ readStaffPositionAccess: vi.fn(async () => ({ ticketScheduling: state.scheduling, capabilities: [] })) }));
vi.mock("@workspace/db", async importOriginal => {
  const original = await importOriginal<typeof import("@workspace/db")>();
  return { ...original, db: { select: () => ({ from: () => ({ where: async () => [] }) }) } };
});
import { resolveSchedulerAuth } from "./ticketSchedule";
beforeEach(() => { state.scheduling = false; });
const actor = { userId: 9, role: "vendor", vendorId: 7, partnerId: null };
it("allows a company-assigned Scheduler to schedule its company's tickets", async () => {
  state.scheduling = true;
  expect(await resolveSchedulerAuth(actor, 12, 7)).toBe(true);
});
it("denies scheduling immediately when the position grant is removed", async () => {
  expect(await resolveSchedulerAuth(actor, 12, 7)).toBe(false);
});
it("never carries scheduling authority into another company's ticket", async () => {
  state.scheduling = true;
  expect(await resolveSchedulerAuth(actor, 12, 8)).toBe(false);
});
