import GateWebPage from "@/components/GateWebPage";
import { useLocalSearchParams } from "expo-router";
import { useAuth } from "@/hooks/use-auth";
import VendorAdminSurface from "@/components/vendor/VendorAdminSurface";
import VendorAnalytics from "@/components/vendor/VendorAnalytics";
export default function VendorAdminRoute() {
  const { section } = useLocalSearchParams<{section?:string}>();
  const {user, activeMembershipId} = useAuth();
  const membership = user?.availableMemberships?.find(entry => entry.id === (activeMembershipId ?? user?.activeMembershipId));
  const vendorId = membership?.orgType === "vendor" ? membership.orgId : user?.vendorId;
  if (section === "analytics" && vendorId) return <VendorAdminSurface route={`/analytics/vendor/${vendorId}`}><VendorAnalytics vendorId={vendorId}/></VendorAdminSurface>;
  return <GateWebPage path={section === "reports" ? "/reports" : section === "analytics" && vendorId ? `/analytics/vendor/${vendorId}` : "/"} />;
}
