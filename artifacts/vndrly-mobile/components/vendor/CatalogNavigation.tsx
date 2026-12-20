import React, { createContext, useContext } from "react";
import { openIosAdminRoute } from "@/lib/ios-admin-host";
const Navigation = createContext<(href: string) => void>(openIosAdminRoute);
export const CatalogNavigationProvider = Navigation.Provider;
export function useCatalogNavigation() { return useContext(Navigation); }
