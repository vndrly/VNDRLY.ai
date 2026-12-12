import { useQuery, type QueryKey } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { captureAuthScope, subscribeUser, subscribeToken } from "./auth";

const generation = () => captureAuthScope().generation;
function subscribe(listener: () => void) {
  const user = subscribeUser(listener), token = subscribeToken(listener);
  return () => { user(); token(); };
}

/** Paint the last admin result immediately. The request still refreshes it. */
export function useAdminQuery<T>(options: {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
}) {
  const authGeneration = useSyncExternalStore(subscribe, generation, generation);
  return useQuery({
    queryKey: [...options.queryKey, "auth", authGeneration],
    enabled: options.enabled,
    queryFn: options.queryFn,
  });
}
