import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import FlaggedTicketsCard from "./flagged-tickets-card";
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 1, role: "admin" } }) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#efb81f" }) }));
afterEach(() => vi.unstubAllGlobals());
it("shows a retryable error instead of reporting no flagged tickets after a failed read", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true, json: async () => ({ tickets: [] }) });
  vi.stubGlobal("fetch", fetcher);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FlaggedTicketsCard embedded /></QueryClientProvider>);
  expect((await screen.findByRole("alert")).textContent).toContain("Flagged tickets could not be loaded");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText(/No flagged tickets/);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
