import { createContext, useContext, type ReactNode } from "react";

// SiteCom suppresses built-in notices across its cards and portaled dialogs.
// Other screens retain their existing notices.
export const GateSurfaceNotices = createContext(true);
export function GateSurfaceNotice({ children }: { children: ReactNode }) {
  return useContext(GateSurfaceNotices) ? children : null;
}
