/** Existing embedded routes and their Expo Router counterparts. */
type WorkflowPagePath = "/workflows" | `/partners/${number}` | `/billing-settings/${number}/${number}` | `/onboarding/vendor${string}`;
export type EmbeddedPagePath = WorkflowPagePath | "/gate/vendor-dashboard-map" | "/admin/vndrly" | "/admin/billing" | "/admin/payroll" | "/reports" | `/analytics/vendor/${number}` | "/" | "/gate" | "/gate/change-over" | "/gate/map" | "/gate/history" | "/gate/shift-notes" | "/gate/header" | "/personal-agreements" | "/admin/billing-payroll" | "/admin/import-export" | "/mapping" | `/tickets/${number}` | "/work-hub" | `/work-hub/${string}` | `/field-employees/${number}`;

export function embeddedPageRoute(href: unknown): string | null {
  if (typeof href !== "string" || !href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return null;
  const url = new URL(href, "https://embedded.invalid");
  const routes: Record<string, string> = { "/workflows": "/gate-admin", "/gate": "/gate", "/gate/change-over": "/change-over", "/gate/map": "/gate-map", "/gate/history": "/gate-history", "/gate/shift-notes": "/shift-notes" };
  const path = routes[url.pathname] ?? (url.pathname === "/admin/tasks-crews" ? url.pathname : /^\/work-hub(?:\/|$)/.test(url.pathname) ? url.pathname : null);
  if (!path) return null;
  for (const key of [...url.searchParams.keys()]) if (key.startsWith("gate") && !["gateId"].includes(key)) url.searchParams.delete(key);
  return path + url.search + url.hash;
}
