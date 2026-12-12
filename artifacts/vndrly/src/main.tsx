import { embeddedIosGatePage, prepareGateDashboardSession } from "./lib/gate-dashboard-session";
import { armWorkHubHomeReads } from "./lib/work-hub-startup-reads";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "./components/branded-modal.css";
import "./components/admin-portal.css";
// Every V/Win document inherits the same theme, including direct/deep links.
import "./components/vwin-admin.css";
import "./lib/i18n";
import { installInAppNavigationTracking } from "./lib/in-app-navigation";

installInAppNavigationTracking();

void prepareGateDashboardSession().then(sessionInstalled => {
  if (sessionInstalled && embeddedIosGatePage && location.pathname === "/work-hub") {
    const params = new URLSearchParams(location.search);
    if (params.get("gateNativeToday") === "1") {
      armWorkHubHomeReads(["/tasks?dashboard=summary", "/channels", "/calls", "/voicemail"], params.get("gateWorkHubShifts") === "1");
    }
  }
  createRoot(document.getElementById("root")!).render(<App />);
});
