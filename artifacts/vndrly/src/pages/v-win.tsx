import { useEffect } from "react";
import { AssistantPanel } from "@/components/assistant-panel";
import { useAuth } from "@/hooks/use-auth";
import { V_WIN_SESSION_CHANGE } from "@/lib/v-win";
import "@/components/v-win.css";

export default function VWinPage() {
  const { user, isLoading } = useAuth();
  useEffect(() => {
    document.title = "V/WIN";
    const handleSessionChange = (event: StorageEvent) => {
      if (event.key === V_WIN_SESSION_CHANGE) window.location.reload();
    };
    window.addEventListener("storage", handleSessionChange);
    return () => window.removeEventListener("storage", handleSessionChange);
  }, []);

  if (isLoading) return null;
  if (!user || user.offlineOnly || user.requiresContextChoice || user.mustChangePassword) {
    return <main className="v-win-unavailable"><h1>V/WIN</h1><p>Sign in and select your company in VNDRLY to use this window.</p></main>;
  }
  const scope = [user.userId, user.role, user.activeMembershipId, user.vendorId, user.partnerId].join(":");
  return (
    <main className="v-win">
      <AssistantPanel key={scope} open embedded windowConversationKey={`vndrly:v-win:conversation:${scope}`} onOpenChange={() => {}} />
    </main>
  );
}
