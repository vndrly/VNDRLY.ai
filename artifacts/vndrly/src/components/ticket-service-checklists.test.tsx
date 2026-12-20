import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TicketServiceChecklists } from "./ticket-service-checklists";

const env = vi.hoisted(() => ({ admin: true, request: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, role: "vendor", vendorId: 1054, membershipRole: env.admin ? "admin" : "member", availableMemberships: [{ id: 1, role: env.admin ? "admin" : "member" }], activeMembershipId: 1 } }) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ name: "MidCon", logoUrl: "", logoSquareUrl: "" }) }));
vi.mock("@/lib/work-hub-client", async original => ({ ...await original<any>(), workHubRequest: env.request }));

const h2s = { workTypeId: 22, workTypeName: "H2S", vendorId: 1054, checklists: [{ id: "list-1", name: "H2S checklist", currentVersion: 1, items: [{ id: "field-1", label: "Confirm monitors" }], responses: {}, status: "open" }] };

function mount(payload = h2s) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/respond")) return { ok: true, json: async () => ({ status: "completed" }) };
    return { ok: true, json: async () => payload };
  }));
  env.request.mockReset();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TicketServiceChecklists ticketId={84} /></QueryClientProvider>);
}

it("shows the checklist for this ticket service", async () => {
  mount();
  expect(await screen.findByRole("region", { name: "H2S checklist" })).toBeTruthy();
  expect(screen.getByText("Confirm monitors")).toBeTruthy();
});

it("hides Modify from someone who is not an admin", async () => {
  env.admin = false;
  try {
    mount({ ...h2s, checklists: [] });
    expect(await screen.findByText("No checklist for this service.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add Checklist" })).toBeNull();
  } finally { env.admin = true; }
});

it("creates the missing service checklist without leaving the ticket", async () => {
  mount({ ...h2s, checklists: [] });
  expect(await screen.findByText("No checklist for this service.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Checklist" }));
  env.request.mockResolvedValue({ id: "new" });
  fireEvent.click(screen.getByRole("button", { name: "Create checklist" }));
  await waitFor(() => expect(env.request).toHaveBeenCalled());
  const [, init] = env.request.mock.calls[0];
  expect(JSON.parse(init.body).payload).toMatchObject({ name: "H2S checklist", workTypeId: 22 });
});

it("keeps existing answers attached to their items when inserting a line", async () => {
  mount();
  await screen.findByText("Confirm monitors");
  fireEvent.click(screen.getByRole("button", { name: "Add Checklist" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByLabelText("Fields (one per line)"), { target: { value: "New inspection\nConfirm monitors" } });
  env.request.mockResolvedValue({ id: "list-1" });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(env.request).toHaveBeenCalled());
  const definition = JSON.parse(env.request.mock.calls[0][1].body).payload.definition;
  expect(definition[0].id).not.toBe("field-1");
  expect(definition[1]).toMatchObject({ id: "field-1", label: "Confirm monitors" });
});

it("shows a failed response save instead of silently discarding the change", async () => {
  mount();
  await screen.findByText("Confirm monitors");
  vi.mocked(fetch).mockResolvedValueOnce({ ok: false } as Response);
  fireEvent.click(screen.getByRole("checkbox", { name: "Confirm monitors" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Checklist could not be saved. Please try again.");
});
