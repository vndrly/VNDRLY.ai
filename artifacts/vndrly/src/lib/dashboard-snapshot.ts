import { dehydrate, type DehydratedState, type QueryClient, type QueryKey } from "@tanstack/react-query";

const owners = new WeakMap<QueryClient, string>();
const heads = new Set(["ticket-journeys", "dashboard-ticket-panels", "safety-metrics", "safety-maturity", "safety-rubric"]);
export function dashboardSnapshotQuery(key: QueryKey): boolean {
  return typeof key[0] === "string" && (key[0].startsWith("/api/dashboard/") || heads.has(key[0]) || (key[0] === "hotlist" && key[1] === "list"));
}
const keyFor = (scope: string) => `vndrly:dashboard-snapshot:v1:${scope}`;
export function restoreDashboardSnapshot(client: QueryClient, scope: string): DehydratedState | undefined {
  if (owners.get(client) !== scope) {
    // These projections must never retain another signed-in company's state.
    client.removeQueries({ predicate: query => dashboardSnapshotQuery(query.queryKey) });
    owners.set(client, scope);
  }
  try {
    const saved = JSON.parse(localStorage.getItem(keyFor(scope)) ?? "null");
    if (saved?.scope !== scope || !Array.isArray(saved.state?.queries)) return;
    return { mutations: [], queries: saved.state.queries.filter((query: DehydratedState["queries"][number]) => dashboardSnapshotQuery(query.queryKey) && query.state.status === "success").map((query: DehydratedState["queries"][number]) => ({ ...query, state: { ...query.state, dataUpdatedAt: 1, fetchStatus: "idle" } })) };
  } catch { return; }
}
export function saveDashboardSnapshot(client: QueryClient, scope: string): void {
  if (owners.get(client) !== scope) return;
  try {
    const state = dehydrate(client, { shouldDehydrateQuery: query => dashboardSnapshotQuery(query.queryKey) && query.state.status === "success" });
    localStorage.setItem(keyFor(scope), JSON.stringify({ scope, savedAt: Date.now(), state }));
  } catch { /* A full or unavailable browser cache must never block the page. */ }
}
