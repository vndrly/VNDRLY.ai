import { brandIconColor } from "./lib/brand-color";
import { startInitialSessionRequest } from "./lib/session-startup";
import { embeddedIosGatePage, prepareGateDashboardSession } from "./lib/gate-dashboard-session";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./components/branded-modal.css";
import "./components/admin-portal.css";
// Every V/Win document inherits the same theme, including direct/deep links.
import "./components/vwin-admin.css";
import { installInAppNavigationTracking } from "./lib/in-app-navigation";

// Restore presentation colors before React's first paint on authenticated pages.
// Session verification still controls all identity and data access.
if (!/^\/(?:login|signup)(?:\/|$)/.test(location.pathname)) {
  try {
    const colors = JSON.parse(sessionStorage.getItem("work-hub-presentation-colors") ?? "null");
    if (/^#[0-9a-f]{6}$/i.test(colors?.primary) && /^#[0-9a-f]{6}$/i.test(colors?.accent)) {
      document.documentElement.style.setProperty("--brand-primary", colors.primary);
      document.documentElement.style.setProperty("--brand-accent", colors.accent);
      document.documentElement.style.setProperty("--brand-icon-color", brandIconColor(colors.primary));
    }
  } catch { /* Presentation storage is optional. */ }
}
installInAppNavigationTracking();

// Fonts enhance the first paint; their remote stylesheet never gates it.
// Register in the allowed app module rather than a CSP-blocked inline handler.
const interStyles = document.getElementById("inter-styles") as HTMLLinkElement | null;
if (interStyles) {
  const applyFont = () => { interStyles.media = "all"; };
  if (interStyles.sheet) applyFont();
  else interStyles.addEventListener("load", applyFont, { once: true });
}

void prepareGateDashboardSession().then(async sessionInstalled => {
  if (sessionInstalled && embeddedIosGatePage && location.pathname === "/work-hub") {
    const params = new URLSearchParams(location.search);
    if (params.get("gateNativeToday") === "1") {
      const { armWorkHubHomeReads } = await import("./lib/work-hub-startup-reads");
      armWorkHubHomeReads(["/tasks?dashboard=summary", "/channels", "/calls", "/voicemail"], params.get("gateWorkHubShifts") === "1");
    }
  }
  startInitialSessionRequest();
  const { default: App } = await import("./App");
  createRoot(document.getElementById("root")!).render(<App />);
});
