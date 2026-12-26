import { DashboardProfileCard } from "@/pages/gate-profile";
import { FilesAndNotes } from "./files-and-notes";
import { lazy, Suspense } from "react";
import { useAuth } from "@/hooks/use-auth";
import { CollaborationWorkspace } from "@/components/work-hub/collaboration";
import { WorkHubCalls } from "@/components/work-hub/calls";

const MeetingsModule = lazy(() => import("@/pages/work-hub").then(module => ({ default: module.MeetingsModule })));

export function CommunicationsWorkspace({ dashboard = false, onUnreadTotalChange, siteAwarenessVisible, onToggleSiteAwareness }: { dashboard?: boolean; onUnreadTotalChange?: (count: number) => void; siteAwarenessVisible?: boolean; onToggleSiteAwareness?: () => void }) {
  const { user } = useAuth();
  const scope = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId].join(":");
  return <>
    <CollaborationWorkspace key={scope} chat profilePanel={dashboard ? <DashboardProfileCard embedded idPrefix="comms-" /> : undefined} libraryPanel={dashboard ? <FilesAndNotes embedded /> : undefined} dashboard={dashboard} onUnreadTotalChange={onUnreadTotalChange} siteAwarenessVisible={siteAwarenessVisible} onToggleSiteAwareness={onToggleSiteAwareness} callsList={user ? <WorkHubCalls listOnly /> : undefined}
      meetingsPanel={user ? <Suspense fallback={null}><MeetingsModule embedded /></Suspense> : undefined} />
  </>;
}
