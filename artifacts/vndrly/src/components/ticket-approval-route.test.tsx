import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "@/lib/i18n";
import TicketApprovalRoute from "./ticket-approval-route";
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 10, role: "partner", partnerId: 2, vendorId: null, activeMembershipId: 1, membershipRole: "admin" } }) }));
let route: any, commands: any[];
beforeEach(async () => {
  await i18n.changeLanguage("en"); commands = [];
  const steps = Array.from({ length: 5 }, (_, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, stepOrder: i + 1, approverUserId: 10 + i, approverName: `Reviewer ${i + 1}`, decision: null, decidedAt: null, comment: null }));
  route = { revision: 2, status: "submitted", canConfigure: true, people: [], requests: [{ id: "00000000-0000-4000-8000-000000000099", subjectVersion: 2, mode: "ordered", status: "pending", steps, definition: { stages: steps.map((s: any) => ({ key: s.id, label: `Custom role ${s.stepOrder}`, stepOrder: s.stepOrder, approverUserId: s.approverUserId, stampText: "Work verified" })) } }] };
  vi.stubGlobal("fetch", vi.fn(async (_path, init) => {
    if (init?.method === "POST") { const command = JSON.parse(init.body); commands.push(command); const step = route.requests[0].steps.find((s: any) => s.id === command.payload.stepId); step.decision = command.payload.decision; return Response.json({ resource: { status: "pending" } }); }
    return Response.json(route);
  }));
});
afterEach(() => vi.unstubAllGlobals());
it("shows five roles and sends only the signed-in person's explicit stage", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TicketApprovalRoute ticketId={42} /></QueryClientProvider>);
  await screen.findByText("Custom role 5");
  expect(screen.getAllByRole("button", { name: "Approve this stage" })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Approve this stage" }));
  await waitFor(() => expect(commands).toHaveLength(1));
  expect(commands[0]).toMatchObject({ owner: { type: "partner", id: 2 }, context: { kind: "ticket", id: 42 }, payload: { stepId: "00000000-0000-4000-8000-000000000000", decision: "approved" } });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Approve this stage" })).toBeNull());
  expect(route.requests[0].status).toBe("pending"); client.clear();
});
it("requires a correction note before returning work", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><TicketApprovalRoute ticketId={42} /></QueryClientProvider>);
  const button = await screen.findByRole("button", { name: "Return for correction" });
  expect(button.hasAttribute("disabled")).toBe(true);
  fireEvent.change(screen.getByLabelText("Review note (required when returning)"), { target: { value: "Need the completion photo" } });
  fireEvent.click(button);
  await waitFor(() => expect(commands[0]?.payload).toMatchObject({ decision: "rejected", comment: "Need the completion photo" })); client.clear();
});
