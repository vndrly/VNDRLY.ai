import { useEffect, type CSSProperties } from "react";
import { useGetPublicPlatformBrand } from "@workspace/api-client-react";
import { AssistantPanel } from "@/components/assistant-panel";
import { useAuth } from "@/hooks/use-auth";
import { V_WIN_SESSION_CHANGE } from "@/lib/v-win";
import { DEFAULT_BRAND_PRIMARY, DEFAULT_BRAND_ACCENT } from "@/hooks/use-brand";
import "@/components/v-win.css";

export default function VWinPage() {
  const { user, isLoading } = useAuth();
  const { data: platformBrand } = useGetPublicPlatformBrand();
  useEffect(() => {
    document.title = "V/WIN";
    const handleSessionChange = (event: StorageEvent) => {
      if (event.key === V_WIN_SESSION_CHANGE) window.location.reload();
    };
    window.addEventListener("storage", handleSessionChange);
    return () => window.removeEventListener("storage", handleSessionChange);
  }, []);

  if (!isLoading && (!user || user.offlineOnly || user.requiresContextChoice || user.mustChangePassword)) {
    return <main className="v-win-unavailable"><h1>V/WIN</h1><p>Sign in and select your company in VNDRLY to use this window.</p></main>;
  }
  const scope = user ? [user.userId, user.role, user.activeMembershipId, user.vendorId, user.partnerId].join(":") : "pending-session";
  return (
    <main className="v-win" inert={isLoading || undefined} aria-busy={isLoading || undefined} style={{
      "--brand-primary": platformBrand?.brandPrimaryColor || DEFAULT_BRAND_PRIMARY,
      "--brand-accent": platformBrand?.brandAccentColor || DEFAULT_BRAND_ACCENT,
    } as CSSProperties}>
      <AssistantPanel key={scope} open embedded windowConversationKey={`vndrly:v-win:conversation:${scope}`} onOpenChange={() => {}} />
    </main>
  );
}
