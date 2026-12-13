import { beforeEach, expect, it, vi } from "vitest";
import { emptyTicketRouting } from "@workspace/gate-booth";
const m = vi.hoisted(() => ({
  query: vi.fn(),
  release: vi.fn(),
  read: vi.fn(),
  render: vi.fn(),
  send: vi.fn(),
  audits: [] as any[],
  view: null as any,
}));
vi.mock("@workspace/db", () => ({
  pool: {
    connect: async () => ({ query: m.query, release: m.release }),
    query: m.query,
  },
}));
vi.mock("./ticket-routing", async () => {
  const actual =
    await vi.importActual<typeof import("./ticket-routing")>(
      "./ticket-routing",
    );
  return { ...actual, readTicketRouting: m.read };
});
vi.mock("./ticket-routing-report", () => ({
  renderTicketRoutingReport: m.render,
}));
vi.mock("../lib/sendgrid", () => ({ sendGateReportAttachmentEmail: m.send }));
import { emailTicketSummary } from "./ticket-summary-email";
const actor = { userId: 7, role: "vendor", vendorId: 3, sv: 1 };
const input = {
  operationId: "00000000-0000-4000-8000-000000000001",
  expectedVersion: 0,
};
beforeEach(() => {
  vi.clearAllMocks();
  m.audits = [];
  const document = emptyTicketRouting();
  document.profile.channel = "email";
  document.profile.destination = "ap@example.test";
  m.view = { ticketId: 9, vendorId: 3, partnerId: 2, document };
  m.read.mockImplementation(async () => m.view);
  m.render.mockResolvedValue({
    body: Buffer.from("fixture-summary"),
    filename: "summary.pdf",
    contentType: "application/pdf",
  });
  m.send.mockResolvedValue({ messageId: "provider-1" });
  m.query.mockImplementation(async (sql: string, args: any[] = []) => {
    if (sql.startsWith("SELECT id,tool_input"))
      return { rows: m.audits.filter((a) => a.target === args[1]) };
    if (sql.startsWith("SELECT id FROM assistant_action_audit"))
      return {
        rows: m.audits.filter(
          (a) =>
            String(a.tool_input.ticketId) === args[0] &&
            String(a.tool_output.version) === args[1] &&
            a.tool_output.destination === args[2] &&
            ["pending", "unconfirmed"].includes(a.result_status),
        ),
      };
    if (sql.startsWith("INSERT INTO assistant_action_audit")) {
      const a = {
        id: m.audits.length + 1,
        target: args[4],
        tool_input: JSON.parse(args[5]),
        tool_output: JSON.parse(args[6]),
        result_status: "pending",
      };
      m.audits.push(a);
      return { rows: [{ id: a.id }] };
    }
    if (sql.startsWith("UPDATE assistant_action_audit")) {
      const a = m.audits.find((a) => a.id === args[0]);
      if (sql.includes("result_status='completed'")) {
        a.result_status = "completed";
        a.tool_output = JSON.parse(args[1]);
      } else {
        a.result_status = args[1];
        a.tool_output = JSON.parse(args[2]);
      }
    }
    return { rows: [] };
  });
});
it("emails the authorized snapshot once and replays the accepted receipt without resending", async () => {
  const first = await emailTicketSummary(actor, 9, input);
  expect(first.message).toContain("accepted");
  expect(first.receipt.providerMessageId).toBe("provider-1");
  m.view.document = { ...m.view.document, version: 1 };
  expect(await emailTicketSummary(actor, 9, input)).toEqual(first);
  expect(m.send).toHaveBeenCalledOnce();
  expect(m.read).toHaveBeenCalledTimes(2);
  expect(m.send.mock.calls[0][0]).toMatchObject({
    to: "ap@example.test",
    body: Buffer.from("fixture-summary"),
  });
});
it("does not resend a lost provider response, even with another operation ID", async () => {
  m.send.mockRejectedValueOnce(new Error("Provider response lost"));
  await expect(emailTicketSummary(actor, 9, input)).rejects.toMatchObject({
    code: "ticket_routing.delivery_unconfirmed",
  });
  await expect(emailTicketSummary(actor, 9, input)).rejects.toMatchObject({
    code: "ticket_routing.delivery_unconfirmed",
  });
  await expect(
    emailTicketSummary(actor, 9, {
      ...input,
      operationId: "00000000-0000-4000-8000-000000000002",
    }),
  ).rejects.toMatchObject({ code: "ticket_routing.delivery_unconfirmed" });
  expect(m.send).toHaveBeenCalledOnce();
  expect(m.audits[0].result_status).toBe("unconfirmed");
});
it("keeps MidCon held even when an owning partner initiated the report", async () => {
  m.view.vendorId = 1054;
  await expect(
    emailTicketSummary(
      { ...actor, role: "partner", vendorId: null, partnerId: 2 },
      9,
      input,
    ),
  ).rejects.toMatchObject({ code: "ticket_routing.company_notification_hold" });
  expect(m.send).not.toHaveBeenCalled();
  expect(m.audits).toHaveLength(0);
});
it("never sends stale, unconfigured or unauthorized report requests", async () => {
  await expect(
    emailTicketSummary(actor, 9, { ...input, expectedVersion: 2 }),
  ).rejects.toMatchObject({ code: "ticket_routing.version_changed" });
  m.view.document.profile.destination = "not-an-email";
  await expect(emailTicketSummary(actor, 9, input)).rejects.toMatchObject({
    code: "ticket_routing.email_destination_required",
  });
  m.read.mockRejectedValueOnce(
    Object.assign(new Error("Forbidden"), { status: 403 }),
  );
  await expect(emailTicketSummary(actor, 9, input)).rejects.toMatchObject({
    status: 403,
  });
  expect(m.send).not.toHaveBeenCalled();
});
it("records a known provider configuration failure as not sent", async () => {
  m.send.mockRejectedValueOnce(new Error("SendGrid is not configured"));
  await expect(emailTicketSummary(actor, 9, input)).rejects.toMatchObject({
    code: "ticket_routing.email_unavailable",
  });
  expect(m.audits[0].result_status).toBe("failed");
});
