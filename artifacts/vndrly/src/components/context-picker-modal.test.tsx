import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ContextPickerModal from "./context-picker-modal";

const state = vi.hoisted(() => ({ switchContext: vi.fn().mockResolvedValue(undefined), logout: vi.fn(), navigate: vi.fn() }));
vi.mock("wouter", () => ({ useLocation: () => ["/", state.navigate] }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ name: "VNDRLY", primary: "#0fb0c7" }) }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ ...state, user: { requiresContextChoice: true, availableMemberships: [
  { id: 1, orgType: "vendor", orgId: 3, orgName: "Company A" },
  { id: 2, orgType: "vendor", orgId: 4, orgName: "Company B" },
] } }) }));

describe("organization context picker", () => {
  it("uses the shared modal header and preserves explicit company selection", async () => {
    render(<QueryClientProvider client={new QueryClient()}><ContextPickerModal /></QueryClientProvider>);
    const modal = screen.getByRole("dialog");
    expect(modal.contains(screen.getByTestId("text-context-picker-title"))).toBe(true);
    expect(state.switchContext).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("button-pick-context-2"));
    await waitFor(() => expect(state.switchContext).toHaveBeenCalledWith(2));
    await waitFor(() => expect(state.navigate).toHaveBeenCalledWith("/"));
    expect(state.logout).not.toHaveBeenCalled();
  });
});
