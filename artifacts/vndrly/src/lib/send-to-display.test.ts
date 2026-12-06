import { describe, expect, it } from "vitest";
import {
  recipientDetail,
  recipientHeadline,
  recipientRole,
  selectedRecipientUserIds,
  sendToRowKey,
} from "@/lib/send-to-display";
import type { SendToRecipient } from "@/lib/ticket-send-to-api";

describe("send-to-display (web)", () => {
  it("keeps row selection independent per group", () => {
    const rows = [
      sendToRowKey("on_ticket", 750),
      sendToRowKey("vendor_poc_field", 750),
      sendToRowKey("vendor_poc_office", 750),
    ];
    const selected = new Set([rows[0], rows[2]]);
    expect(selectedRecipientUserIds(selected)).toEqual([750]);
    expect(selected.size).toBe(2);
  });

  it("shows the person's name instead of the API role headline", () => {
    const recipient: SendToRecipient = {
      userId: 1,
      displayName: "Jane Smith",
      email: null,
      group: "vendor_poc_office",
      roleLabel: "legacy",
      headline: "Vendor admin",
      detail: "Baker Hughes · vendor office / billing POC",
    };
    expect(recipientHeadline(recipient)).toBe("Jane Smith");
    expect(recipientDetail(recipient)).toBe("Baker Hughes");
    expect(recipientRole(recipient)).toBe("Vendor admin");
  });

  it("uses email when a person's name is missing", () => {
    expect(recipientHeadline({ userId: 2, displayName: " ", email: "jane@example.com", group: "vendor_office", roleLabel: "Vendor office", headline: "Vendor admin" })).toBe("jane@example.com");
  });
});
