import { expect, it } from "vitest";
import { lockTicketApprovalSubject } from "./ticket-approval-subject";
const subject = { subjectType: "ticket", subjectId: "42", subjectVersion: 1 };
const ticket = { id: 42, partner_id: 2, vendor_id: 3, status: "submitted", submission_revision: 0 };
it("permits each owning company but rejects unrelated organization routes", async () => {
  const tx = { execute: async () => ({ rows: [ticket] }) };
  await expect(lockTicketApprovalSubject(tx, { type: "partner", id: 2 }, subject)).resolves.toBeNull();
  await expect(lockTicketApprovalSubject(tx, { type: "vendor", id: 3 }, subject)).resolves.toBeNull();
  await expect(lockTicketApprovalSubject(tx, { type: "partner", id: 9 }, subject)).rejects.toThrow(/not found/);
});
it("does not approve stale submissions or tickets still being worked", async () => {
  await expect(lockTicketApprovalSubject({ execute: async () => ({ rows: [{ ...ticket, submission_revision: 2 }] }) }, { type: "partner", id: 2 }, subject)).rejects.toThrow(/revision/);
  await expect(lockTicketApprovalSubject({ execute: async () => ({ rows: [{ ...ticket, status: "in_progress" }] }) }, { type: "partner", id: 2 }, subject)).rejects.toThrow(/revision/);
});
