import { useEffect, useState, type ReactNode } from "react";
import { HydrationBoundary, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { restoreWorkspaceSnapshot, saveWorkspaceSnapshot } from "@/lib/workspace-snapshot";

function ScopedSnapshot({ scope, children }: { scope: string; children: ReactNode }) {
  const client = useQueryClient();
  const [state] = useState(() => restoreWorkspaceSnapshot(client, scope));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => { clearTimeout(timer); timer = undefined; saveWorkspaceSnapshot(client, scope); };
    const unsubscribe = client.getQueryCache().subscribe(event => {
      if (event.type !== "updated" && event.type !== "removed") return;
      // Only committed read results change the snapshot; fetching alone does not.
      if (event.type === "updated" && event.action.type !== "success" && event.action.type !== "error") return;
      if (!timer) timer = setTimeout(flush, 250);
    });
    window.addEventListener("pagehide", flush);
    return () => { unsubscribe(); window.removeEventListener("pagehide", flush); flush(); };
  }, [client, scope]);
  return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}

export function WorkspaceSnapshot({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const scope = user ? JSON.stringify([user.userId, user.activeMembershipId, user.role, user.vendorId, user.partnerId, user.vendorRole, user.sv]) : "signed-out";
  return <ScopedSnapshot key={scope} scope={scope}>{children}</ScopedSnapshot>;
}
