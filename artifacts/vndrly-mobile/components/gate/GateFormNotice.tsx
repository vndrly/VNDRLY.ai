import React, { createContext, useContext } from "react";

export const GateSurfaceNotices = createContext(true);
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { plainGateError } from "@workspace/gate-booth";

export function GateSurfaceNotice({ children }: { children: React.ReactNode }) {
  return useContext(GateSurfaceNotices) ? children : null;
}

/** Other pages retain notices; SiteCom suppresses them through its provider. */
export default function GateFormNotice({ message, status = false }: { message?: string | null; status?: boolean }) {
  const { t } = useTranslation();
  const showNotices = useContext(GateSurfaceNotices);
  if (!showNotices || !message?.trim()) return null;
  const fallback = t("errors.unknownError", { defaultValue: "Something went wrong. Please try again." });
  let text = plainGateError(message, fallback);
  if (/^[a-z][a-z0-9_.-]+$/.test(message)) text = t(`errors.${message}`, { defaultValue: fallback });
  else if (/HTTP\s*\d{3}|internal server error|unexpected token|ECONN(?:RESET|REFUSED)|fetch failed/i.test(text)) text = t("errors.server.internal_error", { defaultValue: "We hit a snag on our end. Please try again in a moment." });
  else if (text === "No connection. Try again.") text = t("errors.network.unreachable", { defaultValue: text });
  else if (text === "Your session has expired. Please sign in again.") text = t("errors.unauthorized", { defaultValue: text });
  else if (text === "We hit a snag on our end. Please try again in a moment.") text = t("errors.server.internal_error", { defaultValue: text });
  return <Text accessibilityRole={status ? undefined : "alert"} accessibilityLiveRegion="polite"
    style={{ color: status ? "#b3b3b3" : "#fca5a5", fontSize: 14, lineHeight: 20, flexShrink: 1 }}>{text}</Text>;
}
