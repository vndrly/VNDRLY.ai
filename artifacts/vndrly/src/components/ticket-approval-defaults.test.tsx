import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "@/lib/i18n";
import TicketApprovalDefaults from "./ticket-approval-defaults";
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 10, role: "partner", partnerId: 2, membershipRole: "admin" } }) }));
afterEach(() => vi.unstubAllGlobals());
it("configures only the active company's roles and leaves the other company's requirements intact", async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ people: [{ userId: 10, name: "Reviewer" }] })));
  const vendor = { mode: "ordered" as const, stages: [{ key: "office", label: "Vendor office", approverUserId: 11 }] };
  const change = vi.fn(), client = new QueryClient();
  render(<QueryClientProvider client={client}><TicketApprovalDefaults ticketId={42} partnerId={2} routes={{ vendor }} disabled={false} onChange={change} /></QueryClientProvider>);
  fireEvent.click(screen.getByText("Reusable approval roles"));
  fireEvent.click(screen.getByRole("checkbox"));
  expect(change).toHaveBeenCalledWith({ vendor, partner: { mode: "ordered", stages: [{ key: expect.any(String), label: expect.any(String), approverUserId: 0 }] } });
  client.clear();
});
