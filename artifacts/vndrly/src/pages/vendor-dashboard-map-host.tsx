import {lazy,Suspense} from "react";
import {MapPin} from "lucide-react";
import {useAuth} from "@/hooks/use-auth";
import VendorDashboardSection from "@/components/vendor-dashboard-section";
import {Skeleton} from "@/components/ui/skeleton";
import "./dashboard-condensed.css";
import "./vendor-dashboard.css";
import "./gate-locations.css";
const GateCoverageMap=lazy(()=>import("@/components/gate-coverage-map").then(module=>({default:module.GateCoverageMap})));
const SiteLocations=lazy(()=>import("./site-locations"));
/** Authenticated presentation host for the unchanged dashboard map card. */
export default function VendorDashboardMapHost(){
 const {user}=useAuth();const isVendor=user?.role==="vendor";
 return <div className="space-y-6 [&_[data-slot=card]]:!border-[color:var(--brand-primary)] vendor-workspace-page" data-testid="dashboard-page">
      {isVendor && <div id="dashboard-map" className="current-theme-page current-theme-legacy gate-map-page" data-testid="gate-locations-page">
        <VendorDashboardSection key={`Map:${user?.userId}:${user?.activeMembershipId}`} title="Map" icon={<MapPin />} minHeight={640}><GateCoverageMap key={[user?.userId, user?.activeMembershipId, user?.vendorId].join(":")} showGateSelector showStaffLocations={false} activityInMap siteListInMap administrationInMap siteList={<Suspense fallback={<Skeleton className="h-20 w-full" />}><SiteLocations embedded /></Suspense>} /></VendorDashboardSection>
      </div>}
</div>;}
