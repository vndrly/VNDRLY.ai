import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";

type HomeTask = {
  id: number | string;
  title: string;
  status: string;
  dueAt?: string | null;
  assignedAt?: string | null;
  createdAt?: string;
};

type HomeShift = {
  shift: { id: number | string; title?: string | null; startsAt: string; endsAt?: string | null; milestoneStatus: string; ownerOrgId: number };
  assignment?: { status: string; createdAt?: string } | null;
};

type HomeMeeting = {
  meeting?: { title?: string | null } | null;
  occurrence: { id: number | string; startsAt: string; endsAt?: string | null; status: string };
};

type HomeAnnouncement = {
  announcement: { id: string | number; title: string; urgency: string; acknowledgementRequired?: boolean };
  recipient?: { acknowledgedAt?: string | null } | null;
};

export type WorkHubHome = { tasks?: HomeTask[]; shifts?: HomeShift[]; meetings?: HomeMeeting[]; announcements?: HomeAnnouncement[] };
type HomeNotice = { id: number | string; title: string; type: string; isRead?: boolean; link?: string | null };

function useWorkHubHomeScope() {
  const { user, activeMembership, activeMembershipId } = useAuth();
  return {
    user,
    activeMembership,
    identity: [user?.id, activeMembershipId, user?.vendorId, user?.partnerId] as const,
  };
}

export function useWorkHubHomeOperations() {
  const { user, activeMembership, identity } = useWorkHubHomeScope();
  const operations = useQuery({
    queryKey: ["work-hub", "home-operations", ...identity],
    queryFn: ({ signal }) => apiFetch<{ categories: string[] }>("/api/company-operations", { signal }),
    enabled: Boolean(user?.vendorId), staleTime: 30000,
  });
  const gate = user?.managedSubcontractor
    ? user.managedSubcontractor.siteGrants.length > 0
    : Boolean(operations.data?.categories.includes("gate") && (
        user?.role === "admin" || user?.role === "partner" || activeMembership?.role === "admin" ||
        user?.vendorRole === "gatekeeper" || user?.vendorRole === "gate_supervisor" ||
        (user?.role === "vendor" && (user.vendorRole == null || user.vendorRole === "office" || user.vendorRole === "both"))
      ));
  return { operations, gate };
}

export function useWorkHubHomeSources() {
  const { user, identity } = useWorkHubHomeScope();
  const home = useQuery({
    queryKey: ["work-hub", "home", ...identity],
    queryFn: ({ signal }) => apiFetch<WorkHubHome>("/api/work-hub/home", { signal }),
    enabled: Boolean(user), staleTime: 15000, refetchInterval: 15000,
  });
  const notices = useQuery({
    queryKey: ["work-hub", "home-notices", ...identity],
    queryFn: async ({ signal }) => {
      const result = await apiFetch<HomeNotice[] | { items: HomeNotice[] }>("/api/notifications?limit=100", { signal });
      return Array.isArray(result) ? result : result.items;
    },
    enabled: Boolean(user), staleTime: 30000, refetchInterval: 30000,
  });
  return { user, identity, home, notices };
}
