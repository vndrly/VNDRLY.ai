import { CollaborationWorkspace } from "@/components/work-hub/collaboration";
import { useAuth } from "@/hooks/use-auth";
import { brandStyleVars, useBrand } from "@/hooks/use-brand";

/** Shares the controlled conversation tools with the desktop's native list. */
export default function ConversationBridge() {
  const { user, isLoading } = useAuth();
  const brand = useBrand();
  const channel = new URLSearchParams(window.location.search).get("channel");
  const valid = !!channel && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(channel);
  if (!valid || (!isLoading && !user)) return <p role="alert">Sign in and select an authorized conversation.</p>;
  return <div style={brandStyleVars(brand)} inert={isLoading || undefined} aria-busy={isLoading || undefined}><CollaborationWorkspace key={[user?.userId, user?.activeMembershipId, channel].join(":")} chat conversationEmbedded /></div>;
}
