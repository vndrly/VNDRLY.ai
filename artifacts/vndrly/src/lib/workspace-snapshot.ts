import { dehydrate, type DehydratedState, type QueryClient } from "@tanstack/react-query";

const owners = new WeakMap<QueryClient, string>();
const storageKey = (scope: string) => `vndrly:workspace-snapshot:v1:${scope}`;
const maxBytes = 3_000_000;

export function restoreWorkspaceSnapshot(client: QueryClient, scope: string): DehydratedState | undefined {
  if (owners.get(client) !== scope) {
    // Generic endpoint keys are shared by companies. Never hydrate over another context.
    client.clear();
    owners.set(client, scope);
  }
  if (scope === "signed-out") return;
  try {
    let saved = JSON.parse(localStorage.getItem(storageKey(scope)) ?? "null");
    // Carry forward the dashboard values already saved by the previous release.
    if (!saved && scope.startsWith("[")) {
      const previousScope = JSON.stringify(JSON.parse(scope).slice(0, 6));
      const previous = JSON.parse(localStorage.getItem(`vndrly:dashboard-snapshot:v1:${previousScope}`) ?? "null");
      if (previous?.scope === previousScope) saved = { ...previous, scope };
    }
    if (saved?.scope !== scope || !Array.isArray(saved.state?.queries)) return;
    return { mutations: [], queries: saved.state.queries.filter((query: DehydratedState["queries"][number]) => Array.isArray(query.queryKey) && query.state?.status === "success").map((query: DehydratedState["queries"][number]) => ({ ...query, state: { ...query.state, isInvalidated: true, fetchStatus: "idle" } })) };
  } catch { return; }
}

export function saveWorkspaceSnapshot(client: QueryClient, scope: string): void {
  if (owners.get(client) !== scope || scope === "signed-out") return;
  try {
    const mayPersist = (query: { meta?: Record<string, unknown>; queryKey: readonly unknown[] }) => query.meta?.persist !== false && !query.queryKey.some(part => typeof part === "string" && /^(?:auth|session)$|\/auth\//i.test(part));
    const state = dehydrate(client, { shouldDehydrateQuery: query => query.state.status === "success" && mayPersist(query) });
    // React Query can garbage-collect an unmounted page. Its last saved read
    // should still be available the next time that page is opened.
    const saved = JSON.parse(localStorage.getItem(storageKey(scope)) ?? "null");
    const retained = new Map<string, DehydratedState["queries"][number]>();
    if (saved?.scope === scope && Array.isArray(saved.state?.queries)) {
      for (const query of saved.state.queries) retained.set(query.queryHash, query);
    }
    for (const query of client.getQueryCache().getAll()) {
      const error = query.state.error as { status?: number; message?: string } | null;
      if (!mayPersist(query) || error?.status === 401 || error?.status === 403 || /HTTP (401|403|404)/.test(error?.message ?? "")) retained.delete(query.queryHash);
    }
    for (const query of state.queries) retained.set(query.queryHash, query);
    state.queries = [...retained.values()];
    // Retain the most recently used reads when a large account exceeds browser storage.
    state.queries.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
    const queries: typeof state.queries = [];
    let bytes = 0;
    for (const query of state.queries) {
      const size = JSON.stringify(query).length * 2;
      if (bytes + size > maxBytes) continue;
      bytes += size;
      queries.push(query);
    }
    localStorage.setItem(storageKey(scope), JSON.stringify({ scope, savedAt: Date.now(), state: { mutations: [], queries } }));
  } catch { /* Storage availability must never hold up rendering or network refresh. */ }
}
