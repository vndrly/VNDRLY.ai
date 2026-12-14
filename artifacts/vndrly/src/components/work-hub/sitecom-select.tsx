import type { SelectHTMLAttributes } from "react";
import { BrandedSelect } from "./chrome";
import "@/components/sitecom-surface.css";
/** Reuse SiteCom's customizable native picker, including its open menu. */
export function SiteComSelect({className,...props}:SelectHTMLAttributes<HTMLSelectElement>) {
 return <BrandedSelect {...props} className={`gate-native-select sitecom-calendar-select ${className??""}`} />;
}
