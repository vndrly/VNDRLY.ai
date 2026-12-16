import { createContext, useContext } from "react";

export const GateDashboardCompactContext = createContext<boolean | null>(null);
export const StandardDashboardCompactContext = createContext<boolean | null>(null);
export const gateDashboardCardTitle = { color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22, fontWeight: "700" } as const;
export const gateDashboardTitleIcon = { lineHeight: 22 } as const;
export const gateDashboardRowTitle = { color: "#ececec",fontFamily:"Inter_600SemiBold", fontSize:14,lineHeight:20,fontWeight:"600" } as const;

const compactRow = { minHeight: 32, paddingVertical: 4 };
const regularRow = { minHeight: 40, paddingVertical: 8 };

export function useGateDashboardRow(fallback = regularRow) {
  const gateCompact = useContext(GateDashboardCompactContext);
  const standardCompact = useContext(StandardDashboardCompactContext);
  const compact = gateCompact ?? standardCompact;
  if (compact === null) return fallback;
  return compact ? compactRow : regularRow;
}

// Common SiteCom header inset: 6px padding + 2px card border = 8px.
export const siteSecurityCardHeader = { padding: 6, paddingBottom: 2, flexDirection: "row", alignItems: "flex-start", flexWrap: "nowrap", gap: 8 } as const;
