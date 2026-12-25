import { startInitialSessionRequest } from "./lib/session-startup";
import { embeddedIosGatePage, prepareGateDashboardSession } from "./lib/gate-dashboard-session";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./components/branded-modal.css";
import "./components/admin-portal.css";
// Every V/Win document inherits the same theme, including direct/deep links.
import "./components/vwin-admin.css";
import { installInAppNavigationTracking } from "./lib/in-app-navigation";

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
  const publicHome = location.pathname === import.meta.env.BASE_URL && !embeddedIosGatePage;
  const { default: App } = await (publicHome ? import("./public-home") : import("./App"));
  createRoot(document.getElementById("root")!).render(<App />);
});
