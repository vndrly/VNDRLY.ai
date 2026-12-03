import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TicketLinkedTasks } from "./ticket-linked-tasks";

vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, vendorId: 2 } }) }));
afterEach(() => vi.unstubAllGlobals());
it("reads the selected ticket's linked tasks and shows their recorded hours", async () => {
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => [{ id: "task-one", title: "Inspect entry", description: "Recorded task", minutesWorked: 90 }] });
  vi.stubGlobal("fetch", request);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = render(<QueryClientProvider client={client}><TicketLinkedTasks ticketId={42} /></QueryClientProvider>);
  expect(await screen.findByText("Inspect entry")).toBeTruthy();
  expect(screen.getByText("Recorded task")).toBeTruthy();
  expect(request).toHaveBeenCalledWith("/api/tickets/42/linked-tasks", expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }));
  expect(screen.getByLabelText("Linked tasks").textContent).toContain("1h 30m");
  view.unmount(); client.clear();
});
