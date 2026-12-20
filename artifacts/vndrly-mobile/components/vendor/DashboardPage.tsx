import { useGateHeaderActions } from "@/components/gate/GateHeaderActions";
import GateWebPage from "@/components/GateWebPage";
import React, {
  Component,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Platform,
  useWindowDimensions,
} from "react-native";
import { reloadAsync } from "expo-updates";
import { Feather } from "@expo/vector-icons";
import {
  useGetDashboardSummary,
  getGetDashboardSummaryQueryKey,
  useGetTicketStats,
  getGetTicketStatsQueryKey,
} from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { useRateLimitGate } from "@/hooks/use-rate-limit-gate";
import { openIosAdminRoute } from "@/lib/ios-admin-host";
import SphereBackButton from "@/components/SphereBackButton";
import SafetyTrainingBanner from "@/components/SafetyTrainingBanner";
import SafetyProgramCard from "../../../vwin-admin-native/src/admin/business/SafetyProgramCard";
import { canUseOfficeNavigation } from "../../../vndrly/src/lib/office-navigation";
import { useVendorTranslation as useTranslation } from "./VendorTranslation";
import {
  VendorDashboardSetup,
  VendorDirectAssignments,
} from "./DashboardAuxiliary";
import { VendorDashboardProfileCard } from "./ProfileVendorCard";
import { VendorPartnerApprovalsCard } from "./ProfilePartnerApprovals";
import { VendorStaffingCard } from "./StaffingWorkspace";
import { VendorServiceCatalogCard } from "./CatalogCard";
import TicketWorkspace from "./TicketWorkspace";
import { VendorHotlist } from "./TicketHotlist";
import VendorJobOfferInbox from "./TicketJobOffers";
import { Icon as DashboardIcon } from "../../../vwin-admin-native/src/shared/ui";
import { useAdmin } from "../../../vwin-admin-native/src/shared/context";
import ExistingNativeDashboard from "../../../vwin-admin-native/src/admin/business/VendorDashboard";
const text = {
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
  color: "#ececec",
} as const;
class DashboardSection extends Component<
  {
    title: string;
    icon: string;
    minHeight: number;
    primary: string;
    children: ReactNode;
  },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  shell(failed = false) {
    return (
      <View
        style={{
          minHeight: this.props.minHeight,
          borderWidth: 2,
          borderColor: this.props.primary,
          borderRadius: 14,
          padding: 6,
          gap: 8,
          backgroundColor: "#242424",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <DashboardIcon
            name={this.props.icon}
            size={20}
            color={this.props.primary}
          />
          <Text
            accessibilityRole="header"
            style={[
              text,
              {
                fontFamily: "Inter_700Bold",
                fontWeight: "700",
                fontSize: 17,
                lineHeight: 22,
              },
            ]}
          >
            {this.props.title}
          </Text>
          {failed && (
            <SphereBackButton
              size={33}
              accessibilityLabel="Reload dashboard"
              overlay={
                <Feather
                  name="refresh-cw"
                  size={16.5}
                  color="#ffffff"
                />
              }
              onPress={() => {
                if (Platform.OS === "web") window.location.reload();
                else void reloadAsync();
              }}
            />
          )}
        </View>
        {failed ? (
          <Text accessibilityRole="alert" style={text}>
            Unable to load this card. Reload to try again.
          </Text>
        ) : (
          <View
            accessibilityLabel="Loading"
            style={{ height: 80, borderRadius: 8, backgroundColor: "#414247" }}
          />
        )}
      </View>
    );
  }
  render() {
    return this.state.failed ? (
      this.shell(true)
    ) : (
      <Suspense fallback={this.shell()}>{this.props.children}</Suspense>
    );
  }
}
export default function VendorDashboard({
  headerRight,
}: {
  headerRight?: ReactNode;
}) {
  const { user, activeMembershipId } = useAuth();
  if (user?.role !== "vendor") return <ExistingNativeDashboard headerRight={headerRight} />;
  const identity = [user?.id, activeMembershipId, user?.vendorId].join(":");
  return <Dashboard key={identity} headerRight={headerRight} />;
}
function Dashboard({ headerRight }: { headerRight?: ReactNode }) {
  const { user } = useAuth(),
    { features } = useAdmin(),
    brand = useBrand(),
    { t } = useTranslation(),
    scroll = useRef<ScrollView>(null),
    sections = useRef<Record<string, number>>({});
  const [rateLimitedState, setRateLimitedState] = useState(false),
    [fullscreen, setFullscreen] = useState(false);
  const { height } = useWindowDimensions(),
    shell = useGateHeaderActions()?.setMapFullscreen,
    normalScroll = useRef(0),
    wasFullscreen = useRef(false);
  useEffect(() => {
    if (!fullscreen) return;
    shell?.(true, true);
    return () => shell?.(false);
  }, [fullscreen, shell]);
  useEffect(() => {
    if (fullscreen) {
      wasFullscreen.current = true;
      requestAnimationFrame(() =>
        scroll.current?.scrollTo({ y: 0, animated: false }),
      );
    } else if (wasFullscreen.current) {
      wasFullscreen.current = false;
      requestAnimationFrame(() =>
        scroll.current?.scrollTo({ y: normalScroll.current, animated: false }),
      );
    }
  }, [fullscreen]);
  const retry = (count: number, error: unknown) =>
    (error as { status?: number } | null)?.status === 429 ? false : count < 3;
  const summary = useGetDashboardSummary({
      query: {
        queryKey: getGetDashboardSummaryQueryKey(),
        enabled: !rateLimitedState,
        retry,
      },
    }),
    stats = useGetTicketStats({
      query: {
        queryKey: getGetTicketStatsQueryKey(),
        enabled: !rateLimitedState,
        retry,
      },
    });
  const summaryGate = useRateLimitGate(summary.error, "dashboard.rate_limited"),
    statsGate = useRateLimitGate(stats.error, "dashboard.rate_limited"),
    rateLimited = summaryGate.rateLimited || statsGate.rateLimited,
    retryAfterSeconds =
      Math.max(
        summaryGate.retryAfterSeconds ?? 0,
        statsGate.retryAfterSeconds ?? 0,
      ) || null;
  useEffect(() => setRateLimitedState(rateLimited), [rateLimited]);
  const navigate = (href: string) => {
    if (/^\/vendors\/[1-9]\d*$/.test(href) && user?.role === "vendor")
      href = "/#vendor-profile";
    if (/^\/vendor-catalog(?:\?|$)/.test(href))
      href = "/#service-catalog-finder";
    const hash = href.match(
      /^\/?(?:dashboard)?#(vendor-profile|service-catalog-finder)$/,
    )?.[1];
    if (hash) {
      scroll.current?.scrollTo({
        y: sections.current[hash] ?? 0,
        animated: true,
      });
      return;
    }
    openIosAdminRoute(href);
  };
  const vendorId = user?.role === "vendor" ? user.vendorId : null;
  return (
    <ScrollView
      ref={scroll}
      testID="dashboard-page"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: "#3a3d42" }}
      onScroll={(event) => {
        if (!fullscreen)
          normalScroll.current = event.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}
      contentContainerStyle={
        fullscreen
          ? { padding: 0, flexGrow: 1 }
          : { padding: 8, paddingBottom: 24, gap: 24 }
      }
    >
      <View style={{ display: fullscreen ? "none" : "flex", gap: 24 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <SphereBackButton
            size={40}
            onPress={() => navigate("/")}
            accessibilityLabel="Back"
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              testID="text-page-title"
              accessibilityRole="header"
              style={[
                text,
                {
                  fontFamily: "Inter_700Bold",
                  fontWeight: "700",
                  fontSize: 24,
                  lineHeight: 29,
                },
              ]}
            >
              {t(
                canUseOfficeNavigation(user)
                  ? "dashboard.adminTitle"
                  : "dashboard.title",
              )}
            </Text>
            <Text style={[text, { color: "#b3b3b3", marginTop: 4 }]}>
              {vendorId && brand.name
                ? t("dashboard.companyOperations", { company: brand.name })
                : t("dashboard.subtitle")}
            </Text>
          </View>
          {headerRight}
        </View>
        {!!vendorId && (
          <VendorDashboardSetup
            key={`vendor:${vendorId}`}
            vendorId={vendorId}
            onNavigate={navigate}
          />
        )}
        {rateLimited && (
          <View
            testID="dashboard-slow-down"
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              borderWidth: 1,
              borderColor: "#fde68a",
              backgroundColor: "#fffbeb",
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 6,
            }}
          >
            <Feather name="clock" size={14} color="#92400e" />
            <Text style={[text, { fontSize: 12, color: "#92400e" }]}>
              {retryAfterSeconds != null
                ? t("common.slowDown.retryIn", { seconds: retryAfterSeconds })
                : t("common.slowDown.brief")}
            </Text>
          </View>
        )}
        <VendorDirectAssignments
          onNavigate={navigate}
          rateLimited={rateLimitedState}
        />
        {!!vendorId && (
          <View
            onLayout={(event) => {
              sections.current["vendor-profile"] = event.nativeEvent.layout.y;
            }}
          >
            <DashboardSection
              key={`Vendor Profile:${user?.id}:${user?.activeMembershipId}`}
              title="Vendor Profile"
              icon="users"
              minHeight={640}
              primary={brand.primary}
            >
              <VendorDashboardProfileCard
                vendorId={vendorId}
                onNavigate={navigate}
              />
            </DashboardSection>
          </View>
        )}
        {!!vendorId && (
          <>
            <DashboardSection
              key={`Safety program:${user?.id}:${user?.activeMembershipId}`}
              title="Safety program"
              icon="shield-alert"
              minHeight={400}
              primary={brand.primary}
            >
              <SafetyProgramCard />
            </DashboardSection>
            <DashboardSection
              key={`Staffing:${user?.id}:${user?.activeMembershipId}`}
              title="Staffing"
              icon="user-check"
              minHeight={260}
              primary={brand.primary}
            >
              <VendorStaffingCard />
            </DashboardSection>
            <View
              onLayout={(event) => {
                sections.current["service-catalog-finder"] =
                  event.nativeEvent.layout.y;
              }}
            >
              <DashboardSection
                key={`Service Catalog Finder/Matcher:${user?.id}:${user?.activeMembershipId}`}
                title="Service Catalog Finder/Matcher"
                icon="file-text"
                minHeight={640}
                primary={brand.primary}
              >
                <VendorServiceCatalogCard onNavigate={navigate} />
              </DashboardSection>
            </View>
          </>
        )}
        <SafetyTrainingBanner />
      </View>
      {!!vendorId && (
        <View style={fullscreen ? { flex: 1, minHeight: height } : undefined}>
          <DashboardSection
            key={`Ticket history:${user?.id}:${user?.activeMembershipId}`}
            title="Ticket history"
            icon="clock"
            minHeight={640}
            primary={brand.primary}
          >
            <TicketWorkspace
              embedded
              onFullscreenChange={setFullscreen}
              onNavigate={navigate}
              hotlistPanel={
                <>
                  <DashboardSection
                    key={`Hotlist:${user?.id}:${user?.activeMembershipId}`}
                    title="Hotlist"
                    icon="flame"
                    minHeight={120}
                    primary={brand.primary}
                  >
                    <VendorHotlist onNavigate={navigate} />
                  </DashboardSection>
                  {features.semanticServiceMarketplaceEnabled &&
                    user?.availableMemberships?.some(
                      (membership) =>
                        membership.id === user.activeMembershipId &&
                        membership.orgType === "vendor" &&
                        membership.orgId === vendorId &&
                        membership.role === "admin",
                    ) && (
                      <VendorJobOfferInbox
                        vendorId={vendorId}
                        embedded
                        onNavigate={navigate}
                      />
                    )}
                </>
              }
              approvalsPanel={
                <VendorPartnerApprovalsCard
                  vendorId={vendorId}
                  onNavigate={navigate}
                />
              }
            />
          </DashboardSection>
        </View>
      )}
      {!!vendorId && <View testID="vendor-dashboard-map-layer" style={fullscreen ? {display:"none"} : {height:640,minHeight:640}}><GateWebPage path="/gate/vendor-dashboard-map" /></View>}
    </ScrollView>
  );
}
