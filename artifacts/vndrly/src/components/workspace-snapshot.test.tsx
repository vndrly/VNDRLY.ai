import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { saveWorkspaceSnapshot, restoreWorkspaceSnapshot } from "@/lib/workspace-snapshot";
import { WorkspaceSnapshot } from "./workspace-snapshot";

const session = vi.hoisted(() => ({ user: { userId: 7, activeMembershipId: 1, role: "vendor", vendorId: 1054, partnerId: null, vendorRole: "office", sv: 1 } }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => session }));
beforeEach(() => { localStorage.clear(); session.user.vendorId = 1054; });
afterEach(cleanup);
const scope = () => JSON.stringify([7, 1, "vendor", session.user.vendorId, null, "office", 1]);

it.each(["admin", "work-hub", "gate"])("renders %s cached values before its delayed live response", async section => {
  const saved = new QueryClient();
  restoreWorkspaceSnapshot(saved, scope());
  saved.setQueryData([section], { count: 8 });
  saveWorkspaceSnapshot(saved, scope());
  let finish!: (value: { count: number }) => void;
  const read = vi.fn(() => new Promise<{ count: number }>(resolve => { finish = resolve; }));
  function Page() {
    const query = useQuery({ queryKey: [section], queryFn: read });
    return <div>{query.data?.count ?? "loading"}</div>;
  }
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><WorkspaceSnapshot><Page /></WorkspaceSnapshot></QueryClientProvider>);
  expect(screen.getByText("8")).toBeTruthy();
  await waitFor(() => expect(read).toHaveBeenCalledOnce());
  finish({ count: 9 });
  await screen.findByText("9");
  await waitFor(() => expect(localStorage.getItem(`vndrly:workspace-snapshot:v1:${scope()}`)).toContain('"count":9'));
  client.clear();
});

it("does not replay mutations, restore auth, or show another company's values", () => {
  const client = new QueryClient();
  restoreWorkspaceSnapshot(client, scope());
  client.setQueryData(["gate"], { count: 8 });
  client.setQueryData(["/api/auth/me"], { secret: "session" });
  saveWorkspaceSnapshot(client, scope());
  const snapshot = restoreWorkspaceSnapshot(new QueryClient(), scope());
  expect(snapshot?.mutations).toEqual([]);
  expect(snapshot?.queries.some(q => q.queryKey[0] === "/api/auth/me")).toBe(false);
  session.user.vendorId = 999;
  expect(restoreWorkspaceSnapshot(client, scope())).toBeUndefined();
  expect(client.getQueryData(["gate"])).toBeUndefined();
});
