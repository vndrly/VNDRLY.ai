import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Copy } from "lucide-react";
import SidebarButton from "@/components/sidebar-button";
import { V_WIN_PATH } from "@/lib/v-win";
import "./v-win.css";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");

export function VWinLauncher() {
  const [blocked, setBlocked] = useState(false);
  const [fullscreen, setFullscreen] = useState(() => document.fullscreenElement);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  function launch() {
    const popup = window.open("", "vndrly-v-win", "popup,width=900,height=760,resizable=yes,scrollbars=yes");
    setBlocked(!popup);
    if (!popup) return;

    const url = new URL(base + V_WIN_PATH, window.location.origin);
    let alreadyOpen = false;
    try {
      alreadyOpen = popup.location.href === url.href;
    } catch {
      // A named window can still be open after manual browser navigation.
    }
    if (!alreadyOpen) popup.location.replace(url.href);
    popup.focus();
  }

  const control = (
    <div className="v-win-launcher" data-fullscreen={fullscreen ? "true" : undefined}>
      <SidebarButton isActive={false} onClick={launch} testId="launch-v-win">
        <Copy size={16} aria-hidden />
        V/WIN
      </SidebarButton>
      {blocked && <p role="alert">Allow popups for VNDRLY, then try V/WIN again.</p>}
    </div>
  );
  return fullscreen ? createPortal(control, fullscreen) : control;
}
