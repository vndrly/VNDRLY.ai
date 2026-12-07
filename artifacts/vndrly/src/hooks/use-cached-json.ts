import { useQuery } from "@tanstack/react-query";

/** A read-only page projection: restored by WorkspaceSnapshot, revalidated independently. */
export function useCachedJson<T>(url: string, enabled = true, persist = true) {
  return useQuery<T, Error>({
    queryKey: ["page-read", url],
    enabled,
    staleTime: 0,
    retry: false,
    meta: { persist },
    queryFn: async ({ signal }) => {
      const response = await fetch(url, { credentials: "include", signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<T>;
    },
  });
}
