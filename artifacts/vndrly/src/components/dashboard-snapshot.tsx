import { useEffect, useState, type ReactNode } from "react";
import { HydrationBoundary, useQueryClient } from "@tanstack/react-query";
import { dashboardSnapshotQuery, restoreDashboardSnapshot, saveDashboardSnapshot } from "@/lib/dashboard-snapshot";

export function DashboardSnapshot({ scope, children }: { scope: string; children: ReactNode }) {
  const client = useQueryClient();
  const [state] = useState(() => restoreDashboardSnapshot(client, scope));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => { clearTimeout(timer); saveDashboardSnapshot(client, scope); };
    const unsubscribe = client.getQueryCache().subscribe(event => {
      if (event.type !== "updated" || !dashboardSnapshotQuery(event.query.queryKey)) return;
      clearTimeout(timer); timer = setTimeout(flush, 100);
    });
    window.addEventListener("pagehide", flush);
    return () => { unsubscribe(); window.removeEventListener("pagehide", flush); flush(); };
  }, [client, scope]);
  return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}
