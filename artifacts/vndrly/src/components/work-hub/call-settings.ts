import { useQuery } from "@tanstack/react-query";
import { workHubRequest } from "@/lib/work-hub-client";

export type CallSettings = { available: boolean; speedDial: number[] };

export const callSettingsKey = (userId: number | undefined) => ["work-hub", "call-settings", userId] as const;

export function useCallSettings(userId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: callSettingsKey(userId),
    queryFn: () => workHubRequest<CallSettings>("/calls/settings"),
    enabled: enabled && Boolean(userId),
  });
}
