import { expect, it } from "vitest";
import { assertTicketApprovalRouteComplete } from "./ticket-approval-gate";
const ticket = { id: 42, site_location_id: 2, vendor_id: 3, submission_revision: 4 };
it("requires each configured company and binds new stamps to the exact proof digest", async () => {
  const required = { partner: { mode: "ordered" as const, stages: [{ key: "review", label: "Review", approverUserId: 8 }] } };
  await expect(assertTicketApprovalRouteComplete({ execute: async () => ({ rows: [] }) }, ticket, "proof", required)).rejects.toThrow();
  const row = { owner_type: "partner", subject_version: 4, status: "approved", total: 1, approved: 1, definition: { routeVersion: 1, proofDigest: "old" } };
  await expect(assertTicketApprovalRouteComplete({ execute: async () => ({ rows: [row] }) }, ticket, "proof", required)).rejects.toThrow();
  await expect(assertTicketApprovalRouteComplete({ execute: async () => ({ rows: [{ ...row, definition: { ...row.definition, proofDigest: "proof" } }] }) }, ticket, "proof", required)).resolves.toBeUndefined();
});
it("allows a legacy ticket without configured requests but requires all five approvals when routed", async () => {
  await expect(assertTicketApprovalRouteComplete({ execute: async () => ({ rows: [] }) }, ticket)).resolves.toBeUndefined();
  await expect(assertTicketApprovalRouteComplete({ execute: async () => ({ rows: [{ subject_version: 4, status: "pending", total: 5, approved: 4 }] }) }, ticket)).rejects.toThrow(/every required/);
  await expect(assertTicketApprovalRouteComplete({ execute: async () => ({ rows: [{ subject_version: 4, status: "approved", total: 5, approved: 5 }] }) }, ticket)).resolves.toBeUndefined();
});
it("rejects old revision stamps, empty routes, partial approvals and either company's unfinished review", async () => {
  for (const request of [
    { subject_version: 3, status: "approved", total: 5, approved: 5 },
    { subject_version: 4, status: "approved", total: 0, approved: 0 },
    { subject_version: 4, status: "approved", total: 5, approved: 1 },
    { subject_version: 4, status: "rejected", total: 5, approved: 4 },
  ]) await expect(assertTicketApprovalRouteComplete({ execute: async () => ({ rows: [{ subject_version: 4, status: "approved", total: 1, approved: 1 }, request] }) }, ticket)).rejects.toThrow();
});
