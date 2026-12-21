import { useEffect, useState } from "react";

function readDocumentVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState !== "hidden";
}

/**
 * Tracks whether this browser document is visible. Long-lived connections
 * should close while a tab is hidden so background VNDRLY tabs cannot exhaust
 * the browser's per-origin connection budget.
 */
export function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(readDocumentVisible);

  useEffect(() => {
    const handleVisibilityChange = () => setVisible(readDocumentVisible());
    document.addEventListener("visibilitychange", handleVisibilityChange);
    handleVisibilityChange();
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  return visible;
}
