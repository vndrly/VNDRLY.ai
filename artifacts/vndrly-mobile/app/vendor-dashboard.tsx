import "@/lib/ios-admin-host";
import React, { useMemo } from "react";
import { View } from "react-native";
import VendorDashboard from "../../vwin-admin-native/src/admin/business/VendorDashboard";
import { AdminProvider } from "../../vwin-admin-native/src/shared/context";
import type { AdminBootstrap } from "../../vwin-admin-native/src/shared/native";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { openIosAdminRoute } from "@/lib/ios-admin-host";
import { gateManager } from "@/lib/gate-release";
import { GateError, GatePage, useGateCopy } from "@/components/gate/GateChrome";
import AskVPttButton from "@/components/AskVPttButton";

export default function VendorDashboardScreen() {
  const { user, activeMembershipId } = useAuth();
  const brand = useBrand();
  const c = useGateCopy();
  const membership = user?.availableMemberships?.find(
    (entry) => entry.id === (activeMembershipId ?? user.activeMembershipId),
  );
  const bootstrap = useMemo<AdminBootstrap>(() => {
    const vendorId = user?.vendorId ?? (membership?.orgType === "vendor" ? membership.orgId : null);
    const partnerId = user?.partnerId ?? (membership?.orgType === "partner" ? membership.orgId : null);
    const membershipId = activeMembershipId ?? user?.activeMembershipId ?? null;
    return {
      route: "/dashboard",
      contextKey: `ios:${user?.id ?? 0}:${membershipId ?? 0}:${vendorId ?? 0}:${partnerId ?? 0}`,
      apiBaseUrl: typeof window === "undefined" ? "https://vndrly.ai" : window.location.origin,
      identity: {
        userId: user?.id ?? 0,
        role: user?.role ?? "vendor",
        vendorId: vendorId ?? null,
        partnerId: partnerId ?? null,
        activeMembershipId: membershipId,
        orgName: membership?.orgName || brand.name || "",
        membershipRole: membership?.role,
        displayName: user?.displayName ?? undefined,
        availableMemberships: user?.availableMemberships?.map((entry) => ({
          id: entry.id,
          orgType: entry.orgType,
          orgId: entry.orgId,
          orgName: entry.orgName,
          role: entry.role,
        })),
      },
      brand: {
        primary: brand.primary,
        accent: brand.accent,
        companyLogoUrl: brand.logoUrl ?? undefined,
        squareLogoUrl: brand.logoSquareUrl ?? undefined,
      },
      theme: { cardBackground: "#242426", cardBorder: brand.primary },
      appearance: "web",
      locale: user?.preferredLanguage || "en",
    };
  }, [activeMembershipId, brand.accent, brand.logoSquareUrl, brand.logoUrl, brand.name, brand.primary, membership, user]);
  if (!gateManager(user))
    return (
      <GatePage title={c("Admin", "Administración")} back icon="settings" standardTopSpacing right={<AskVPttButton logo testID="vendor-dashboard-askv" />}>
        <GateError
          message={c(
            "Your current role does not manage Gate operations.",
            "Tu rol actual no administra operaciones de acceso.",
          )}
        />
      </GatePage>
    );
  return (
    <View style={{ flex: 1, backgroundColor: "#3a3d42" }}>
      <AdminProvider bootstrap={bootstrap} navigate={openIosAdminRoute}>
        <VendorDashboard headerRight={<AskVPttButton logo testID="vendor-dashboard-askv" />} />
      </AdminProvider>
    </View>
  );
}
