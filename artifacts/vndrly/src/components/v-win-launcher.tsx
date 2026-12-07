import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Copy } from "lucide-react";
import SidebarButton from "@/components/sidebar-button";
import "./v-win.css";
import desktopRelease from "../../../vwin-desktop/release.json";

const installerUrl = desktopRelease.url;

export function VWinLauncher() {
  const [fullscreen, setFullscreen] = useState(() => document.fullscreenElement);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  function launch() {
    const download = document.createElement("a");
    download.href = installerUrl;
    download.download = `VWIN-Setup-${desktopRelease.version}.exe`;
    document.body.appendChild(download);
    download.click();
    download.remove();
  }

  const control = (
    <div className="v-win-launcher" data-fullscreen={fullscreen ? "true" : undefined}>
      <SidebarButton isActive={false} onClick={launch} testId="launch-v-win">
        <Copy size={16} aria-hidden />
        V/WIN
      </SidebarButton>
    </div>
  );
  return fullscreen ? createPortal(control, fullscreen) : control;
}
