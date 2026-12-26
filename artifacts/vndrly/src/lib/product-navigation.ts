import { canAccessWorkflows } from "./workflows-access";
import { BookOpen, BriefcaseBusiness, Eye, LayoutDashboard, PackageSearch, Truck, Waypoints, type LucideIcon } from "lucide-react";
import { canUseOfficeNavigation } from "./office-navigation";

export type ProductNavItem = { key:string; href:string; label:string; icon:LucideIcon };
type ProductUser = (Parameters<typeof canUseOfficeNavigation>[0] & { username?: string | null }) | null | undefined;
export function productNavigation(user:ProductUser):ProductNavItem[] {
  const items:ProductNavItem[]=[
    {key:"work-hub",href:"/work-hub",label:"Work Hub",icon:BriefcaseBusiness},
    {key:"sitecom",href:"/site-security",label:"SiteCom",icon:Eye},
    {key:"fleet",href:"/fleet",label:"V/PASS",icon:Truck},
    {key:"vndrly-u",href:"/vndrly-u",label:"VNDRLY/U",icon:BookOpen},
    {key:"equipment-tracking",href:"/equipment-tracking",label:"ATLAS",icon:PackageSearch},
    ...(canAccessWorkflows(user) ? [{key:"workflows",href:"/workflows",label:"Workflows",icon:Waypoints}] : []),
  ];
  if(canUseOfficeNavigation(user))items.push({key:"admin",href:"/",label:"Admin",icon:LayoutDashboard});
  return items;
}
export function activeProduct(path:string):string {
  if(/^\/work-hub(?:\/|$)/.test(path))return "work-hub";
  if(/^\/(?:site-security|gate)(?:\/|$)/.test(path))return "sitecom";
  if(/^\/vndrly-u(?:\/|$)/.test(path))return "vndrly-u";
  if(/^\/equipment-tracking(?:\/|$)/.test(path))return "equipment-tracking";
  if(/^\/workflows(?:\/|$)/.test(path))return "workflows";
  if(/^\/fleet(?:\/|$)/.test(path))return "fleet";
  return "admin";
}
