import { useQuery, type QueryKey } from "@tanstack/react-query";

const memory = new Map<string, unknown>();

/** Paint the last admin result immediately. The request still refreshes it. */
export function useAdminQuery<T>(options: {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
}) {
  const id = JSON.stringify(options.queryKey);
  const cached = memory.get(id) as T | undefined;
  return useQuery({
    queryKey: options.queryKey,
    enabled: options.enabled,
    queryFn: async () => {
      const data = await options.queryFn();
      memory.set(id, data);
      return data;
    },
    ...(cached === undefined ? {} : { initialData: cached }),
  });
}
