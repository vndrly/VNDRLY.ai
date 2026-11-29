import { createContext, useContext } from "react";

export const GateDashboardCompactContext = createContext(false);

export function useGateDashboardRow() {
  return useContext(GateDashboardCompactContext) ? { minHeight: 32, paddingVertical: 4 } : { minHeight: 40, paddingVertical: 8 };
}
