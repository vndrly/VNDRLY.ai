import CommunicationsHomeSearch from "@/components/work-hub/communications-home-search";
import { lazy, Suspense } from "react";
import { useAuth } from "@/hooks/use-auth";
import { CollaborationWorkspace } from "@/components/work-hub/collaboration";
import { WorkHubCalls } from "@/components/work-hub/calls";
import { WorkHubSurface } from "@/components/work-hub/chrome";

const MeetingsModule = lazy(() => import("./work-hub").then(module => ({ default: module.MeetingsModule })));

export default function WorkHubCommunicationsPage() {
  const { user } = useAuth();
  const scope = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId].join(":");
  return <WorkHubSurface>
    <CollaborationWorkspace key={scope} chat abovePanel={<CommunicationsHomeSearch/>} callsList={user ? <WorkHubCalls listOnly /> : undefined}
      meetingsPanel={user ? <Suspense fallback={null}><MeetingsModule embedded /></Suspense> : undefined} />
  </WorkHubSurface>;
}
