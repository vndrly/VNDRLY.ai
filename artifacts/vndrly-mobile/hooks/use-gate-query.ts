import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { captureAuthScope } from "@/lib/auth";
import { apiFetch } from "@/lib/api";

const memory = new Map<string, unknown>();

export function useGateQuery<T>(
  path: string,
  enabled = true,
  interval?: number,
) {
  const { user, activeMembershipId } = useAuth(),
    scope = captureAuthScope();
  const queryKey = [
    "gate-release",
    user?.id,
    activeMembershipId,
    scope.generation,
    path,
  ] as const;
  const id = JSON.stringify(queryKey);
  const cached = memory.get(id) as T | undefined;
  return useQuery({
    queryKey,
    queryFn: async () => {
      const data = await apiFetch<T>(path, {}, scope);
      memory.set(id, data);
      return data;
    },
    ...(cached === undefined ? {} : { initialData: cached }),
    enabled: !!user && enabled,
    retry: false,
    refetchInterval: interval,
  });
}
