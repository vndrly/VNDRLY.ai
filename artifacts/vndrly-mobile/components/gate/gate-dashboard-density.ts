import { createContext, useContext } from "react";

export const GateDashboardCompactContext = createContext<boolean | null>(null);
export const StandardDashboardCompactContext = createContext<boolean | null>(null);
export const gateDashboardCardTitle = { color: "#ececec", fontSize: 17, lineHeight: 22, fontWeight: "700" } as const;
export const gateDashboardTitleIcon = { lineHeight: 22 } as const;
export const gateDashboardRowTitle = { color: "#ececec", fontSize: 14, fontWeight: "600" } as const;

const compactRow = { minHeight: 32, paddingVertical: 4 };
const regularRow = { minHeight: 40, paddingVertical: 8 };

export function useGateDashboardRow(fallback = regularRow) {
  const gateCompact = useContext(GateDashboardCompactContext);
  const standardCompact = useContext(StandardDashboardCompactContext);
  const compact = gateCompact ?? standardCompact;
  if (compact === null) return fallback;
  return compact ? compactRow : regularRow;
}
