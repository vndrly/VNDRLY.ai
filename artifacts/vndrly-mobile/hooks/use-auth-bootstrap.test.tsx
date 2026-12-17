import React from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(), getToken: vi.fn(), refreshAuthMe: vi.fn(),
  tokenListener: null as null | ((token: string | null) => void),
  userListener: null as null | ((user: unknown) => void),
}));
vi.mock("@/lib/auth", () => ({
  getUser: mocks.getUser, getToken: mocks.getToken,
  isTokenCacheReady: () => true,
  subscribeToken: (listener: typeof mocks.tokenListener) => { mocks.tokenListener = listener; return () => {}; },
  subscribeUser: (listener: typeof mocks.userListener) => { mocks.userListener = listener; return () => {}; },
}));
vi.mock("@/lib/api", () => ({ refreshAuthMe: mocks.refreshAuthMe, switchContext: vi.fn() }));
import { AuthProvider, useAuth } from "./use-auth";

const recovered = { id: 1054, username: "restored@example.com", role: "vendor", vendorId: 1054 };
function Account() {
  const { user, isLoading } = useAuth();
  return <div data-testid="account">{isLoading ? "restoring" : user ? `${user.id}:${user.vendorId}:${user.role}` : "signed out"}</div>;
}
function setup() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuthProvider><Account /></AuthProvider></QueryClientProvider>);
}
beforeEach(() => {
  mocks.getUser.mockReset().mockResolvedValue(null);
  mocks.getToken.mockReset().mockResolvedValue("persisted-session-token");
  mocks.refreshAuthMe.mockReset().mockResolvedValue(recovered);
  mocks.tokenListener = null; mocks.userListener = null;
});
afterEach(cleanup);

it("recovers account and organization from the server when a persisted token has no saved user", async () => {
  setup();
  await waitFor(() => expect(mocks.refreshAuthMe).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("1054:1054:vendor"));
});

it("recovers an incomplete saved identity instead of opening the authenticated shell with it", async () => {
  mocks.getUser.mockResolvedValue({role:"vendor",vendorId:1054});
  setup();
  await waitFor(() => expect(mocks.refreshAuthMe).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("1054:1054:vendor"));
});

it("recovers when reading SecureStore also notifies the token subscribers", async () => {
  mocks.getToken.mockImplementationOnce(async () => {
    mocks.tokenListener?.("persisted-session-token");
    return "persisted-session-token";
  });
  setup();
  await waitFor(() => expect(mocks.refreshAuthMe).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("1054:1054:vendor"));
});

it("keeps account restoration pending until the server returns the missing identity", async () => {
  let resolve!: (user: typeof recovered) => void;
  mocks.refreshAuthMe.mockImplementation(() => new Promise(r => { resolve = r; }));
  setup();
  await waitFor(() => expect(mocks.refreshAuthMe).toHaveBeenCalled());
  expect(screen.getByTestId("account").textContent).toBe("restoring");
  await act(async () => resolve(recovered));
  expect(screen.getByTestId("account").textContent).toBe("1054:1054:vendor");
});

it("does not fetch a protected identity when no session token exists", async () => {
  mocks.getToken.mockResolvedValue(null);
  setup();
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("signed out"));
  expect(mocks.refreshAuthMe).not.toHaveBeenCalled();
});

it("does not authenticate a saved user record when its session token is missing", async () => {
  mocks.getUser.mockResolvedValue(recovered);
  mocks.getToken.mockResolvedValue(null);
  setup();
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("signed out"));
  expect(mocks.refreshAuthMe).not.toHaveBeenCalled();
});

it("automatically restores an already signed-in account without requiring login again", async () => {
  mocks.getUser.mockResolvedValue(recovered);
  mocks.refreshAuthMe.mockResolvedValue(null);
  setup();
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("1054:1054:vendor"));
  expect(mocks.refreshAuthMe).toHaveBeenCalledTimes(1);
});

it("leaves the user signed out when the server cannot restore the identity", async () => {
  mocks.refreshAuthMe.mockResolvedValue(null);
  setup();
  await waitFor(() => expect(mocks.refreshAuthMe).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("signed out"));
});

it("handles unreadable token storage without exposing a partial account", async () => {
  mocks.getToken.mockRejectedValue(new Error("SecureStore unavailable"));
  setup();
  await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("signed out"));
  expect(mocks.refreshAuthMe).not.toHaveBeenCalled();
});

it("does not revive the old account when sign-out happens during restoration", async () => {
  let resolve!: (user: typeof recovered) => void;
  mocks.refreshAuthMe.mockImplementation(() => new Promise(r => { resolve = r; }));
  setup();
  await waitFor(() => expect(mocks.refreshAuthMe).toHaveBeenCalled());
  await act(async () => { mocks.tokenListener?.(null); mocks.userListener?.(null); });
  await act(async () => resolve(recovered));
  expect(screen.getByTestId("account").textContent).toBe("signed out");
});
