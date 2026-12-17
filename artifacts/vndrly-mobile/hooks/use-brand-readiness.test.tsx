import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ pending: true, error: null as Error | null }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: 7, username: "account@example.invalid", role: "admin" } }) }));
vi.mock("expo-secure-store", () => ({ getItemAsync: vi.fn(async () => null), setItemAsync: vi.fn(async () => {}) }));
vi.mock("@/lib/dynamic-app-icon", () => ({ applyAppIcon: vi.fn() }));
vi.mock("@workspace/api-client-react", () => ({
  useGetPartner: () => ({ data: undefined, isFetching: false }),
  useGetVendor: () => ({ data: undefined, isFetching: false }),
  useGetPublicPlatformBrand: () => ({ data: null, isPending: state.pending, isFetching: state.pending, error: state.error }),
  getGetPartnerQueryKey: (id: number) => ["partner", id],
  getGetVendorQueryKey: (id: number) => ["vendor", id],
  getGetPublicPlatformBrandQueryKey: () => ["platform-brand"],
}));
import { BrandProvider, useBrand } from "./use-brand";
function Readiness() { const brand = useBrand(); return <div data-testid="brand-state">{brand.startupError ? "error" : brand.isLoading ? "loading" : "ready"}</div>; }
function setup() { return render(<QueryClientProvider client={new QueryClient()}><BrandProvider><Readiness /></BrandProvider></QueryClientProvider>); }
beforeEach(() => { state.pending = true; state.error = null; localStorage.clear(); });
afterEach(cleanup);

it("waits for platform branding when the authenticated account has no company", async () => {
  setup();
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(screen.getByTestId("brand-state").textContent).toBe("loading");
});
it("accepts the default brand after its query has completed", async () => {
  state.pending = false; setup();
  await waitFor(() => expect(screen.getByTestId("brand-state").textContent).toBe("ready"));
});
it("exposes a retryable startup error instead of showing an unresolved default brand", async () => {
  state.pending = false; state.error = new Error("Unavailable"); setup();
  await waitFor(() => expect(screen.getByTestId("brand-state").textContent).toBe("error"));
});
