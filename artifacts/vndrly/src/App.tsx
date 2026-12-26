import { AskVCompanion } from "@/components/askv-top-pane";
import { WorkHubCallSession } from "@/components/work-hub/floating-call";
import FirstLoginLanguage from "@/components/first-login-language";
import NotificationsBell from "@/components/notifications-bell";
import { embeddedGateHeader, embeddedGatePage, embeddedIosGatePage, iosPreviewParentOrigin, localGatePreviewFrame } from "@/lib/gate-dashboard-session";
import { GateOfflineUploader } from "@/components/gate-offline-saved";
import { NextStepsNavButton, NextStepsProvider } from "@/components/next-steps";
import { sampleCommentTicket } from "@/components/work-hub/sample-ticket-data";
import { demoVisitRecord } from "@/components/work-hub/demo-visit-data";
import { trainingProgressMethod } from "@/lib/training-progress-experiment";
import { Redirect, Switch, Route, Router as WouterRouter, useLocation, useRoute, useSearch } from "wouter";
import { lazy, Suspense, useEffect } from "react";
const ConversationBridge = lazy(() => import("@/pages/conversation-bridge"));
const loadVndrlyUPage = () => import("@/pages/vndrly-u");
const VndrlyUPage = lazy(loadVndrlyUPage);
const loadEquipmentTrackingPage = () => import("@/pages/equipment-tracking");
const EquipmentTrackingPage = lazy(loadEquipmentTrackingPage);
const loadWorkflowsPage = () => import("@/pages/workflows");
const WorkflowsPage = lazy(loadWorkflowsPage);
const PayrollPage = lazy(() => import("@/pages/payroll"));
const PersonalAgreements = lazy(() => import("@/pages/personal-agreements"));
const TicketSiteVisitSummaryCard = lazy(() => import("@/components/ticket-site-visit-summary-card").then(module => ({ default: module.TicketSiteVisitSummaryCard })));
const SampleTicketCommentPage = lazy(() => import("@/components/work-hub/sample-ticket-comment").then(module => ({ default: module.SampleTicketCommentPage })));
const DemoVisitRecordPage = lazy(() => import("@/components/work-hub/visitor-notification-detail").then(module => ({ default: module.DemoVisitRecordPage })));
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { fleetClient } from "@/lib/fleet-client";
import { fleetHomePath } from "@/lib/fleet-view";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { isManagedSubcontractor } from "@/lib/managed-subcontractor-access";
import { AskVVoiceBoundary } from "@/hooks/use-askv-voice-session";
import { V_WIN_PATH } from "@/lib/v-win";
import { BrandProvider, useOrganizationBrandLoading } from "@/hooks/use-brand";
import { Spinner } from "@/components/ui/spinner";
import { ThemeProvider } from "@/hooks/use-theme";
import { TAX_REPORTING_ENABLED } from "@/lib/release-features";
import { NotificationsModalProvider } from "@/components/notifications-modal-context";
import NotificationsModal from "@/components/notifications-modal";
import Layout from "@/components/layout";
import EmbeddedWorkspace from "@/components/work-hub/embedded-workspace";
import "@/components/current-theme-page.css";
import DemoGuide from "@/components/demo-guide";
import ContextPickerModal from "@/components/context-picker-modal";
import ChangePasswordModal from "@/components/change-password-modal";
const FieldPortalLayout = lazy(() => import("@/components/field-portal-layout").then(module => ({ default: module.FieldPortalLayout })));
const ForemanPortalLayout = lazy(() => import("@/components/foreman-portal-layout").then(module => ({ default: module.ForemanPortalLayout })));
const GatePortalLayout = lazy(() => import("@/components/gate-portal-layout").then(module => ({ default: module.GatePortalLayout })));
import { canUseOfficeNavigation } from "@/lib/office-navigation";
import { isForemanPersona } from "@/lib/portal-base";

const loadDashboard = () => import("@/pages/dashboard");
const Dashboard = lazy(loadDashboard);
const VendorDashboardMapHost = lazy(() => import("@/pages/vendor-dashboard-map-host"));
const Login = lazy(() => import("@/pages/login"));
const Partners = lazy(() => import("@/pages/partners"));
const PartnerDetail = lazy(() => import("@/pages/partner-detail"));
const Vendors = lazy(() => import("@/pages/vendors"));
const VendorDetail = lazy(() => import("@/pages/vendor-detail"));
const FieldEmployees = lazy(() => import("@/pages/employees"));
const FieldEmployeeDetail = lazy(() => import("@/pages/field-employee-detail"));
const GateLocations = lazy(() => import("@/pages/gate-locations"));
const SiteLocationDetail = lazy(() => import("@/pages/site-location-detail"));
const CameraCenterPage = lazy(() => import("@/pages/camera-center"));
const Tickets = lazy(() => import("@/pages/tickets"));
const TicketDetail = lazy(() => import("@/pages/ticket-detail"));
const FieldSchedule = lazy(() => import("@/pages/field-schedule"));
const FieldProfile = lazy(() => import("@/pages/field-profile"));
const loadGateProfile = () => import("@/pages/gate-profile");
const GateProfile = lazy(loadGateProfile);
const FieldEditProfile = lazy(() => import("@/pages/field-edit-profile"));
const FieldCompliance = lazy(() => import("@/pages/field-compliance"));
const FieldCrew = lazy(() => import("@/pages/field-crew"));
const Catalog = lazy(() => import("@/pages/catalog"));
const CatalogHealth = lazy(() => import("@/pages/catalog-health"));
const PartnerCatalog = lazy(() => import("@/pages/partner-catalog"));
const VendorCatalog = lazy(() => import("@/pages/vendor-catalog"));
const NotificationsInboxPage = lazy(() => import("@/pages/notifications-inbox"));
const InvoicesPage = lazy(() => import("@/pages/invoices"));
const InvoiceDetailPage = lazy(() => import("@/pages/invoice-detail"));
const BillingSettingsPage = lazy(() => import("@/pages/billing-settings"));
const BillsToPayPage = lazy(() => import("@/pages/bills-to-pay"));
const StatementPage = lazy(() => import("@/pages/statement"));
const SafetyRubricPage = lazy(() => import("@/pages/safety-rubric"));
const SafetyInboxPage = lazy(() => import("@/pages/safety-inbox"));
const SafetyEventDetailPage = lazy(() => import("@/pages/safety-event-detail"));
const SafetyReportPage = lazy(() => import("@/pages/safety-report"));
const SafetyTrainingPage = lazy(() => import("@/pages/safety-training"));
const Portal = lazy(() => import("@/pages/portal"));
const VisitPublicPage = lazy(() => import("@/pages/visit-public"));
const VerifyEmployeePage = lazy(() => import("@/pages/verify-employee"));
const VisitorEntryPage = lazy(() => import("@/pages/visitor-entry"));
const loadSiteSecurityPage = () => import("@/pages/gatekeeper");
const SiteSecurityPage = lazy(loadSiteSecurityPage);
const GateDailyBillingPage=lazy(()=>import("@/pages/gate-daily-billing"));
const GateHistoryPage = lazy(() => import("@/pages/gate-history"));
const GateChangeOverPage = lazy(() => import("@/pages/gate-change-over"));
const VWinPage = lazy(() => import("@/pages/v-win"));
const GateMapPage = lazy(() => import("@/pages/gate-map"));
const GateShiftNotesPage = lazy(() => import("@/pages/gate-change-over").then(m => ({ default: m.GateShiftNotesPage })));
const FieldHome = lazy(() => import("@/pages/field-home"));
const ForemanHome = lazy(() => import("@/pages/foreman-home"));
const ForemanCrews = lazy(() => import("@/pages/foreman-crews"));
const FieldNewTicket = lazy(() => import("@/pages/field-new-ticket"));
const AccountLocation = lazy(() => import("@/pages/account-location"));
const Signup = lazy(() => import("@/pages/signup"));
const OnboardingPartner = lazy(() => import("@/pages/onboarding-partner"));
const AcceptLeadAdmin = lazy(() => import("@/pages/accept-lead-admin"));
const OnboardingVendor = lazy(() => import("@/pages/onboarding-vendor"));
const OnboardingField = lazy(() => import("@/pages/onboarding-field"));
const ForgotPassword = lazy(() => import("@/pages/forgot-password"));
const LegalPrivacyPage = lazy(() => import("@/pages/legal-privacy"));
const LegalTermsPage = lazy(() => import("@/pages/legal-terms"));
const LegalSmsPolicyPage = lazy(() => import("@/pages/legal-sms-enrollment-policy"));
const LegalMessagingConsentPage = lazy(() => import("@/pages/legal-messaging-consent"));
const AccessibilityPage = lazy(() => import("@/pages/accessibility"));
const PlatformEulaPage = lazy(() => import("@/pages/platform-eula"));
const ResetPassword = lazy(() => import("@/pages/reset-password"));
const ActivateAccount = lazy(() => import("@/pages/activate-account"));
const NotFound = lazy(() => import("@/pages/not-found"));
const AdminVndrly = lazy(() => import("@/pages/admin-vndrly"));
const AdminRateLimits = lazy(() => import("@/pages/admin-rate-limits"));
const AdminRemovedComments = lazy(() => import("@/pages/admin-removed-comments"));
const AdminAskVAudit = lazy(() => import("@/pages/admin-askv-audit"));
const AdminCommunicationsHealth = lazy(() => import("@/pages/admin-communications-health"));
const AdminServiceMappings = lazy(() => import("@/pages/admin-service-mappings"));
const AssistantLauncher = lazy(() =>
  import("@/components/assistant-panel").then((mod) => ({
    default: mod.AssistantLauncher,
  })),
);
const VendorAnalytics = lazy(() => import("@/pages/vendor-analytics"));
const PartnerAnalytics = lazy(() => import("@/pages/partner-analytics"));
const ReportsPage = lazy(() => import("@/pages/reports"));
const OperationsDisplayViewer = lazy(() => import("@/pages/operations-display-viewer"));
const OperationsDisplayDirectory = lazy(() => import("@/pages/operations-display-directory"));
const OrganizationSubscription = lazy(() => import("@/pages/organization-subscription"));
const CrewReplayPage = lazy(() => import("@/pages/crew-replay"));
const SiteMapPage = lazy(() => import("@/pages/site-map"));
const VisitDetailPage = lazy(() => import("@/pages/visit-detail"));
const PrintVisitorQrPage = lazy(() => import("@/pages/print-visitor-qr"));
const PrintVisitorQrsPage = lazy(() => import("@/pages/print-visitor-qrs"));
const PrintTicketPage = lazy(() => import("@/pages/print-ticket"));
const PrintHotlistPage = lazy(() => import("@/pages/print-hotlist"));
const ForemanCrewMapPage = lazy(() => import("@/pages/foreman-crew-map"));
const ForemanAnalytics = lazy(() => import("@/pages/foreman-analytics"));
const Admin1099Transmitter = lazy(() => import("@/pages/admin-1099-transmitter"));
const BillingPayrollPage = lazy(() => import("@/pages/billing-payroll"));
const loadWorkHubPage = () => import("@/pages/work-hub");
const WorkHubPage = lazy(loadWorkHubPage);
// Local benchmark: load precisely the existing home UI without unrelated module imports.
const loadWorkHubHome = () => import("@/components/work-hub/home").then(module => ({ default: module.WorkHubHome }));
const WorkHubHomePage = lazy(loadWorkHubHome);
const loadWorkHubLanding = () => import("@/components/work-hub/home").then(module => ({ default: module.EmbeddedWorkHubHome }));
const WorkHubLandingPage = lazy(loadWorkHubLanding);
const EmbeddedWorkHubHome = lazy(() => import("@/components/work-hub/home").then(module => ({ default: module.EmbeddedWorkHubHome })));
const FleetPage = lazy(() => import("@/pages/fast-pass"));
const MarketingHome = lazy(() => import("@/pages/marketing-home"));

function RouteFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-500" />
    </div>
  );
}

const queryClient =
  (import.meta.hot?.data.queryClient as QueryClient | undefined) ??
  new QueryClient();

if (import.meta.hot) {
  import.meta.hot.data.queryClient = queryClient;
}

function ForemanRootRedirect() {
  const [, navigate] = useLocation();
  useEffect(() => {
    navigate("/foreman", { replace: true });
  }, [navigate]);
  return null;
}
function FormCampaignLinkRedirect(){const [,navigate]=useLocation();useEffect(()=>{const match=window.location.pathname.match(/^\/work-hub\/(form|campaign)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);if(match)navigate(`/work-hub/${match[1] === "campaign" ? "managed-crews" : "tasks"}?${match[1]}=${match[2]}`,{replace:true});},[navigate]);return null;}
function MeetingLinkRedirect(){const [,navigate]=useLocation();useEffect(()=>{const match=window.location.pathname.match(/^\/work-hub\/meetings?\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);if(match)navigate(`/work-hub/chat?view=meetings&meeting=${match[1]}`,{replace:true});},[navigate]);return null;}

function LoginRedirect() {
  const [, navigate] = useLocation();
  useEffect(() => {
    navigate("/", { replace: true });
  }, [navigate]);
  return null;
}

function GatekeeperRootRedirect() {
  const [, navigate] = useLocation();
  useEffect(() => {
    navigate("/site-security", { replace: true });
  }, [navigate]);
  return null;
}

const localDemoRoute = () => import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

function TicketDetailRoute({ id }: { id: string }) {
  if (id === sampleCommentTicket.slug) {
    return localDemoRoute()
      ? <SampleTicketCommentPage />
      : <Redirect to="/work-hub/chat" replace />;
  }
  const numeric = parseInt(id, 10);
  if (new URLSearchParams(window.location.search).get("gateVisitMap") === "1") return <TicketSiteVisitSummaryCard ticketId={numeric} mapOnly />;
  return <div className="current-theme-page current-theme-legacy"><TicketDetail id={numeric} /></div>;
}

function AdminRoutes() {
  const { user } = useAuth();
  return (
    <Layout>
      <Suspense fallback={<RouteFallback />}>
        <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/partners">{user?.role === "vendor" && user.vendorId ? <Redirect to={`/vendors/${user.vendorId}`} /> : <div className="current-theme-page current-theme-legacy"><Partners /></div>}</Route>
        <Route path="/partners/:id">{(params) => <div className="current-theme-page current-theme-legacy"><PartnerDetail id={parseInt(params.id)} /></div>}</Route>
        <Route path="/vendors"><div className="current-theme-page current-theme-legacy"><Vendors /></div></Route>
        <Route path="/vendors/:id">{(params) => user?.role === "vendor" ? <Redirect to="/" replace /> : <VendorDetail id={parseInt(params.id)} />}</Route>
        <Route path="/employees">{user?.role === "vendor" ? <Redirect to="/" replace /> : <FieldEmployees />}</Route>
        <Route path="/field-employees">{user?.role === "vendor" ? <Redirect to={`/${window.location.search}${window.location.hash}`} replace /> : <FieldEmployees />}</Route>
        <Route path="/field-employees/:id">{(params) => <div className="current-theme-page current-theme-legacy"><FieldEmployeeDetail id={parseInt(params.id)} /></div>}</Route>
        <Route path="/gate/vendor-dashboard-map">{user?.role === "vendor" ? <VendorDashboardMapHost /> : <Redirect to="/" replace />}</Route>
        <Route path="/mapping">{user?.role === "vendor" ? <Redirect to="/" replace /> : <div className="current-theme-page current-theme-legacy"><GateLocations /></div>}</Route>
        <Route path="/gate-locations"><Redirect to={`/mapping${window.location.search}${window.location.hash}`} replace /></Route>
        <Route path="/site-locations"><Redirect to={`/mapping${window.location.search}${window.location.hash}`} replace /></Route>
        <Route path="/crew-map"><Redirect to={`/mapping${window.location.search}${window.location.hash}`} replace /></Route>
        <Route path="/site-locations/:id/cameras">{params => <Redirect to={`/mapping/sites/${params.id}/cameras${window.location.search}`} replace />}</Route>
        <Route path="/site-locations/:id">{params => <Redirect to={`/mapping/sites/${params.id}${window.location.search}`} replace />}</Route>
        <Route path="/crew-map/:id">{params => <Redirect to={`/mapping/crew/${params.id}${window.location.search}`} replace />}</Route>
        <Route path="/mapping/sites/:id/cameras">{(params) => <CameraCenterPage siteId={parseInt(params.id)} />}</Route>
        <Route path="/mapping/sites/:id">{(params) => <SiteLocationDetail id={parseInt(params.id)} />}</Route>
        <Route path="/tickets">{user?.role === "vendor" ? <Redirect to="/" replace /> : <Tickets />}</Route>
        <Route path="/groups"><Redirect to="/field-employees#manage-groups" replace /></Route>
        <Route path="/flagged"><Redirect to="/tickets#flagged-tickets" /></Route>
        <Route path="/safety-rubric" component={SafetyRubricPage} />
        <Route path="/safety-score">{() => <Redirect to="/vndrly-u?tab=certifications" replace />}</Route>
        <Route path="/safety"><div className="current-theme-page current-theme-legacy"><SafetyInboxPage /></div></Route>
        <Route path="/safety-report"><div className="current-theme-page current-theme-legacy"><SafetyReportPage /></div></Route>
        <Route path="/safety-training"><div className="current-theme-page current-theme-legacy"><SafetyTrainingPage /></div></Route>
        <Route path="/safety/:id" component={SafetyEventDetailPage} />
        <Route path="/tickets/:id">{(params) => <TicketDetailRoute id={params.id} />}</Route>
        <Route path="/mapping/crew/:id">{(params) => <div className="current-theme-page current-theme-legacy"><CrewReplayPage employeeId={parseInt(params.id)} /></div>}</Route>
        <Route path="/site-map"><div className="current-theme-page current-theme-legacy"><SiteMapPage /></div></Route>
        <Route path="/gate-log"><Redirect to="/gate/history" /></Route>
        <Route path="/payroll"><PayrollPage /></Route>
        <Route path="/catalog"><div className="current-theme-page current-theme-legacy"><Catalog /></div></Route>
        <Route path="/catalog-health"><div className="current-theme-page current-theme-legacy"><CatalogHealth /></div></Route>
        <Route path="/partner-catalog"><div className="current-theme-page current-theme-legacy"><PartnerCatalog /></div></Route>
        <Route path="/vendor-catalog">{user?.role === "vendor" ? <Redirect to="/" replace /> : <div className="current-theme-page current-theme-legacy"><VendorCatalog /></div>}</Route>
        <Route path="/analytics/vendor/:id">{(params) => <div className="current-theme-page current-theme-legacy"><VendorAnalytics vendorId={parseInt(params.id)} /></div>}</Route>
        <Route path="/analytics/partner/:id">{(params) => <div className="current-theme-page current-theme-legacy"><PartnerAnalytics partnerId={parseInt(params.id)} /></div>}</Route>
        <Route path="/notifications/preferences"><Redirect to="/work-hub/profile?section=notifications#profile-setting-notifications" replace /></Route>
        <Route path="/notifications"><div className="current-theme-page current-theme-legacy"><NotificationsInboxPage /></div></Route>
        <Route path="/invoices"><div className="current-theme-page current-theme-legacy"><InvoicesPage /></div></Route>
        <Route path="/invoices/:id">{(params) => <div className="current-theme-page current-theme-legacy"><InvoiceDetailPage id={parseInt(params.id)} /></div>}</Route>
        <Route path="/billing-settings/:vendorId/:partnerId">{(params) => <div className="current-theme-page current-theme-legacy"><BillingSettingsPage vendorId={parseInt(params.vendorId)} partnerId={parseInt(params.partnerId)} /></div>}</Route>
        <Route path="/bills-to-pay"><div className="current-theme-page current-theme-legacy"><BillsToPayPage /></div></Route>
        <Route path="/statement"><div className="current-theme-page current-theme-legacy"><StatementPage /></div></Route>
        <Route path="/reports"><div className="current-theme-page current-theme-legacy"><ReportsPage /></div></Route>
        <Route path="/visitors"><Redirect to="/gate/history" /></Route>
        <Route path="/visits/:id">{({ id }) => id === demoVisitRecord.slug
          ? localDemoRoute() ? <DemoVisitRecordPage /> : <Redirect to="/work-hub/chat" replace />
          : <div className="current-theme-page current-theme-legacy"><VisitDetailPage id={id} /></div>}</Route>
        <Route path="/admin/vndrly"><div className="current-theme-page current-theme-legacy"><AdminVndrly /></div></Route>
        <Route path="/admin/rate-limits"><div className="current-theme-page current-theme-legacy"><AdminRateLimits /></div></Route>
        <Route path="/admin/removed-comments"><div className="current-theme-page current-theme-legacy"><AdminRemovedComments /></div></Route>
        <Route path="/admin/askv-audit"><div className="current-theme-page current-theme-legacy"><AdminAskVAudit /></div></Route>
        <Route path="/admin/communications-health"><div className="current-theme-page current-theme-legacy"><AdminCommunicationsHealth /></div></Route>
        <Route path="/admin/service-mappings"><div className="current-theme-page current-theme-legacy"><AdminServiceMappings /></div></Route>
        <Route path="/admin/1099-transmitter">{() => TAX_REPORTING_ENABLED ? <div className="current-theme-page current-theme-legacy"><Admin1099Transmitter /></div> : <NotFound />}</Route>
        <Route component={NotFound} />
        </Switch>
      </Suspense>
    </Layout>
  );
}

function PersistentWorkHub({ renderProgressMethod }: { renderProgressMethod: boolean }) {
  return <Layout><Suspense fallback={<RouteFallback />}><Switch>
        <Route path="/work-hub/calendar"><Redirect to={`/work-hub${window.location.search}`} replace /></Route>
        <Route path="/work-hub/settings"><Redirect to="/admin/billing" /></Route>
        <Route path="/work-hub/subscriptions"><Redirect to="/field-employees#employee-subscriptions" /></Route>
        <Route path="/work-hub/administration/displays"><OperationsDisplayDirectory embedded /></Route>
        <Route path="/work-hub/form/:instanceId" component={FormCampaignLinkRedirect}/>
        <Route path="/work-hub/campaign/:campaignId" component={FormCampaignLinkRedirect}/>
        <Route path="/work-hub/meeting/:occurrenceId" component={MeetingLinkRedirect}/>
        <Route path="/work-hub/meetings/:occurrenceId" component={MeetingLinkRedirect}/>
        <Route path="/work-hub/assignment/:instanceId">{params=><Redirect to={`/vndrly-u/assignment/${params.instanceId}${window.location.search}${window.location.hash}`} replace />}</Route>
        <Route path="/work-hub/course/:courseId">{params=><Redirect to={`/vndrly-u/course/${params.courseId}${window.location.search}${window.location.hash}`} replace />}</Route>
        <Route path="/work-hub/library/:itemId">{params=><Redirect to={`/vndrly-u/library/${params.itemId}${window.location.search}${window.location.hash}`} replace />}</Route>
        <Route path="/work-hub/bundle/:itemId">{params=><Redirect to={`/vndrly-u/bundle/${params.itemId}${window.location.search}${window.location.hash}`} replace />}</Route>
        <Route path="/work-hub/training/:instanceId">{params=><Redirect to={`/vndrly-u/training/${params.instanceId}${window.location.search}${window.location.hash}`} replace />}</Route>
        <Route path="/work-hub/checklist/:instanceId">{params=><Redirect to={`/vndrly-u/checklist/${params.instanceId}${window.location.search}${window.location.hash}`} replace />}</Route>
        <Route path="/work-hub/library"><Redirect to={`/vndrly-u${window.location.search}${window.location.hash}`} replace /></Route>
        <Route path="/work-hub/profile">{embeddedIosGatePage ? <div className="gate-portal-workspace"><GateProfile /></div> : <Redirect to={`/work-hub${window.location.search}${window.location.hash || "#profile-settings"}`} replace />}</Route>
        <Route path="/work-hub/profile/edit">{embeddedIosGatePage ? <div className="gate-portal-workspace"><FieldEditProfile /></div> : <Redirect to="/work-hub#profile-settings" replace />}</Route>
        <Route path="/work-hub/operations-health"><Redirect to="/work-hub" replace /></Route>
        <Route path="/work-hub/channels">{() => {
          const channel = new URLSearchParams(window.location.search).get("channel");
          return <Redirect to={channel ? `/work-hub/chat?channel=${encodeURIComponent(channel)}` : embeddedGatePage ? "/work-hub/chat?view=channels" : "/field-employees#manage-groups"} replace />;
        }}</Route>
        <Route path="/work-hub/chat"><Redirect to={`/work-hub${window.location.search}`} replace /></Route>
        <Route path="/work-hub/field-ops"><FieldHome /></Route>
        <Route path="/work-hub/stash"><WorkHubPage /></Route>
        <Route path="/work-hub/:module"><WorkHubPage /></Route>
        <Route path="/work-hub">{renderProgressMethod ? <WorkHubHomePage /> : <WorkHubLandingPage />}</Route>
  </Switch></Suspense></Layout>;
}

function AuthenticatedRouter() {
  const { user, isLoading } = useAuth();
  const organizationBrandLoading = useOrganizationBrandLoading();
  const [location, navigate] = useLocation();
  const search = useSearch();
  useEffect(() => {
    // Start the selected page's code alongside session verification, rather
    // than only after auth has finished and the sidebar is already painted.
    const load = location === "/work-hub/profile" ? loadGateProfile
      : ["/work-hub/calendar", "/work-hub/stash"].includes(location) ? loadWorkHubPage
      : location === "/work-hub" ? loadWorkHubLanding
      : location === "/equipment-tracking" ? loadEquipmentTrackingPage
      : location === "/workflows" ? loadWorkflowsPage
      : /^\/vndrly-u(?:\/|$)/.test(location) ? loadVndrlyUPage
      : location === "/" ? loadDashboard : undefined;
    if (load) void load().catch(() => undefined);
  }, [location]);
  const renderProgressMethod = trainingProgressMethod(search) === "render";
  useEffect(() => {
    if ((renderProgressMethod || embeddedIosGatePage) && /^\/work-hub\/?$/.test(location)) void loadWorkHubHome();
  }, [renderProgressMethod, location]);
  const standardHome = new URLSearchParams(search).get("workspace") === "standard";
  const fleetHome = useQuery({ queryKey: ["fleet", `${user?.userId}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}`], queryFn: fleetClient.homeOverview, enabled: Boolean(user?.vendorId && location === "/" && !standardHome && ["vendor", "field_employee"].includes(user?.role ?? "")), retry: false, staleTime: 30_000 });
  const homeTarget = fleetHomePath(fleetHome.data, search);
  useEffect(() => { if (location === "/" && homeTarget) navigate(homeTarget, { replace: true }); }, [location, homeTarget, navigate]);
  const officeAccess = canUseOfficeNavigation(user);
  const gateWorker = Boolean(user && !officeAccess && ((user.role === "vendor" && ["gatekeeper", "gate_supervisor"].includes(user.vendorRole ?? "")) || isManagedSubcontractor(user)));

  if (location === "/work-hub/chat" && (isLoading || user)) {
    return <Redirect to={`/work-hub${window.location.search}`} replace />;
  }

  // Keep the approved dashboard mounted while session and account reads resolve.
  if (!renderProgressMethod && !embeddedIosGatePage && location === "/work-hub" && (isLoading || user)) {
    return <Layout><div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><WorkHubLandingPage /></Suspense></div></Layout>;
  }
  if (!renderProgressMethod && embeddedIosGatePage && location === "/work-hub" && user) {
    return <EmbeddedWorkspace><Suspense fallback={null}><EmbeddedWorkHubHome /></Suspense></EmbeddedWorkspace>;
  }
  if (location === "/fleet" && (isLoading || user)) {
    return <Layout><div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><FleetPage /></Suspense></div></Layout>;
  }
  if (location === "/vndrly-u" && (isLoading || user)) {
    return <Layout><div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><VndrlyUPage /></Suspense></div></Layout>;
  }
  if (location === "/site-security" && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><GatePortalLayout returnToAdmin={!gateWorker}><SiteSecurityPage /></GatePortalLayout></Suspense></div>;
  }
  if (location === "/equipment-tracking" && (isLoading || user)) {
    return <Layout><div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><EquipmentTrackingPage /></Suspense></div></Layout>;
  }
  if (location === "/workflows" && (isLoading || user)) {
    const page = <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><WorkflowsPage /></Suspense></div>;
    return embeddedGatePage ? page : <Layout>{page}</Layout>;
  }
  if (location === "/admin/billing" && (isLoading || user)) {
    const page = <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><BillingPayrollPage page="billing" /></Suspense></div>;
    return embeddedGatePage ? page : <Layout>{page}</Layout>;
  }
  if (location === "/admin/payroll" && (isLoading || user)) {
    const page = <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><BillingPayrollPage page="payroll" /></Suspense></div>;
    return embeddedGatePage ? page : <Layout>{page}</Layout>;
  }
  if (location === "/gate/history" && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><GatePortalLayout returnToAdmin={!gateWorker}><GateHistoryPage /></GatePortalLayout></Suspense></div>;
  }
  if (location === "/gate/shift-notes" && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><GatePortalLayout returnToAdmin={!gateWorker}><GateShiftNotesPage /></GatePortalLayout></Suspense></div>;
  }
  if (location === "/gate/map" && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><GatePortalLayout returnToAdmin={!gateWorker}><GateMapPage /></GatePortalLayout></Suspense></div>;
  }
  if (location === "/gate/history/billing" && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><GatePortalLayout returnToAdmin={!gateWorker}><GateDailyBillingPage /></GatePortalLayout></Suspense></div>;
  }
  if (location === "/gate/compliance" && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><GatePortalLayout returnToAdmin={!gateWorker}><FieldCompliance /></GatePortalLayout></Suspense></div>;
  }
  if ((location === "/login" || location === "/login/") && (isLoading || !user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><Login /></Suspense></div>;
  }
  if (location === "/forgot-password") {
    return <Suspense fallback={<RouteFallback />}><ForgotPassword /></Suspense>;
  }
  if (location === "/reset-password") {
    return <Suspense fallback={<RouteFallback />}><ResetPassword /></Suspense>;
  }
  if (location === "/activate-account") {
    return <Suspense fallback={<RouteFallback />}><ActivateAccount /></Suspense>;
  }
  if (location === "/accept-lead-admin") {
    return <Suspense fallback={<RouteFallback />}><AcceptLeadAdmin /></Suspense>;
  }
  if (location === "/signup") {
    return <Suspense fallback={<RouteFallback />}><Signup /></Suspense>;
  }
  if (location === "/signup/vendor" || location === "/onboarding/vendor") {
    return <Suspense fallback={<RouteFallback />}><OnboardingVendor /></Suspense>;
  }
  if (location === "/signup/partner" || location === "/onboarding/partner") {
    return <Suspense fallback={<RouteFallback />}><OnboardingPartner /></Suspense>;
  }
  if (location === "/legal/privacy" || location === "/legal/privacy/" || location === "/es/legal/privacy/") {
    return <Suspense fallback={<RouteFallback />}><LegalPrivacyPage /></Suspense>;
  }
  if (location === "/legal/terms" || location === "/legal/terms/" || location === "/es/legal/terms/") {
    return <Suspense fallback={<RouteFallback />}><LegalTermsPage /></Suspense>;
  }
  if (location === "/legal/sms-enrollment-policy/" || location === "/es/legal/sms-enrollment-policy/") {
    return <Suspense fallback={<RouteFallback />}><LegalSmsPolicyPage /></Suspense>;
  }
  if (["/legal/messaging", "/es/legal/messaging/", "/sms", "/sms/", "/es/sms/"].includes(location)) {
    return <Suspense fallback={<RouteFallback />}><LegalMessagingConsentPage /></Suspense>;
  }
  if (["/legal/accessibility", "/legal/accessibility/", "/es/legal/accessibility", "/es/legal/accessibility/"].includes(location)) {
    return <Suspense fallback={<RouteFallback />}><AccessibilityPage /></Suspense>;
  }
  if (location === "/legal/eula") {
    return <Suspense fallback={<RouteFallback />}><PlatformEulaPage /></Suspense>;
  }
  if (location === "/operations-display") {
    return <Suspense fallback={<RouteFallback />}><OperationsDisplayDirectory /></Suspense>;
  }
  if (location === "/organization-subscription") {
    return <Suspense fallback={<RouteFallback />}><OrganizationSubscription /></Suspense>;
  }
  if (location === "/personal-agreements" && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><PersonalAgreements /></Suspense></div>;
  }
  if (["/work-hub/tasks", "/work-hub/managed-crews", "/work-hub/calendar", "/work-hub/settings", "/work-hub/stash", "/work-hub/administration/displays", "/work-hub/profile", "/work-hub/profile/edit", "/work-hub/operations-health", "/work-hub/library", "/work-hub/channels", "/work-hub/field-ops", "/work-hub/files", "/work-hub/assets", "/work-hub/finance", "/work-hub/implementation-exports", "/work-hub/administration", "/work-hub/calls", "/work-hub/meetings", "/work-hub/coverage", "/work-hub/workforce-coverage", "/work-hub/site-presence", "/work-hub/safety-response", "/work-hub/askv", "/work-hub/search", "/work-hub/activity", "/work-hub/native-work", "/work-hub/my-work"].includes(location) && (isLoading || user)) {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><PersistentWorkHub renderProgressMethod={renderProgressMethod} /></div>;
  }
  if (location === "/work-hub/subscriptions" && isLoading) {
    return <Redirect to="/field-employees#employee-subscriptions" />;
  }
  if ((location === "/field-employees" || location === "/employees") && isLoading) {
    return <Layout><div inert aria-busy><Suspense fallback={<RouteFallback />}><FieldEmployees /></Suspense></div></Layout>;
  }
  if (/^\/portal\/[^/]+$/.test(location)) {
    return <Suspense fallback={<RouteFallback />}><Route path="/portal/:siteCode">{params => <Portal siteCode={params.siteCode} />}</Route></Suspense>;
  }
  if (location === "/visitor") {
    return <Suspense fallback={<RouteFallback />}><VisitorEntryPage /></Suspense>;
  }
  if (/^\/visit\/[^/]+$/.test(location)) {
    return <Suspense fallback={<RouteFallback />}><Route path="/visit/:siteCode">{params => <VisitPublicPage siteCode={params.siteCode} />}</Route></Suspense>;
  }
  if (/^\/verify\/employee\/[^/]+$/.test(location)) {
    return <Suspense fallback={<RouteFallback />}><Route path="/verify/employee/:token">{params => <VerifyEmployeePage token={params.token} />}</Route></Suspense>;
  }
  if (/^\/onboarding\/field\/[^/]+$/.test(location)) {
    return <Suspense fallback={<RouteFallback />}><OnboardingField /></Suspense>;
  }
  if (location === "/switch-account") {
    return <div inert={isLoading || undefined} aria-busy={isLoading || undefined}><Suspense fallback={<RouteFallback />}><Login allowAccountSwitch /></Suspense></div>;
  }
  if (location === "/print-visitor-qrs") {
    return <Suspense fallback={<RouteFallback />}><PrintVisitorQrsPage /></Suspense>;
  }
  if (/^\/print-visitor-qr\/[^/]+$/.test(location)) {
    return <Suspense fallback={<RouteFallback />}><Route path="/print-visitor-qr/:id">{params => <PrintVisitorQrPage id={parseInt(params.id)} />}</Route></Suspense>;
  }
  if (/^\/print-ticket\/[^/]+$/.test(location)) {
    return <Suspense fallback={<RouteFallback />}><Route path="/print-ticket/:id">{params => <PrintTicketPage id={parseInt(params.id)} />}</Route></Suspense>;
  }
  if (location === "/print-hotlist") {
    return <Suspense fallback={<RouteFallback />}><PrintHotlistPage /></Suspense>;
  }
  if (location === "/partners" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Partners /></Suspense></div></Layout>;
  }
  if (location === "/vendors" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Vendors /></Suspense></div></Layout>;
  }
  if (/^\/partners\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/partners/:id">{params => <PartnerDetail id={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (/^\/vendors\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy><Suspense fallback={<RouteFallback />}><Route path="/vendors/:id">{params => <VendorDetail id={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (/^\/field-employees\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/field-employees/:id">{params => <FieldEmployeeDetail id={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (["/gate-locations", "/site-locations", "/crew-map"].includes(location) && isLoading) {
    return <Redirect to={`/mapping${window.location.search}${window.location.hash}`} replace />;
  }
  if (location === "/mapping" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><GateLocations /></Suspense></div></Layout>;
  }
  if (/^\/site-locations\/[^/]+$/.test(location) && isLoading) {
    return <Route path="/site-locations/:id">{params => <Redirect to={`/mapping/sites/${params.id}${window.location.search}`} replace />}</Route>;
  }
  if (/^\/mapping\/sites\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/mapping/sites/:id">{params => <SiteLocationDetail id={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (/^\/mapping\/sites\/[^/]+\/cameras$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy><Suspense fallback={<RouteFallback />}><Route path="/mapping/sites/:id/cameras">{params => <CameraCenterPage siteId={parseInt(params.id)} enabled={false} />}</Route></Suspense></div></Layout>;
  }
  if (/^\/site-locations\/[^/]+\/cameras$/.test(location) && isLoading) {
    return <Route path="/site-locations/:id/cameras">{params => <Redirect to={`/mapping/sites/${params.id}/cameras${window.location.search}`} replace />}</Route>;
  }
  if (/^\/crew-map\/[^/]+$/.test(location) && isLoading) {
    return <Route path="/crew-map/:id">{params => <Redirect to={`/mapping/crew/${params.id}${window.location.search}`} replace />}</Route>;
  }
  if (/^\/mapping\/crew\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/mapping/crew/:id">{params => <CrewReplayPage employeeId={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (location === "/tickets" && isLoading) {
    return <Layout><Suspense fallback={<RouteFallback />}><Tickets /></Suspense></Layout>;
  }
  if (/^\/tickets\/[^/]+$/.test(location) && isLoading) {
    return <Layout><Suspense fallback={<RouteFallback />}><Route path="/tickets/:id">{params => <TicketDetail id={parseInt(params.id)} />}</Route></Suspense></Layout>;
  }
  if (location === "/" && isLoading) {
    return <Suspense fallback={<RouteFallback />}><MarketingHome /></Suspense>;
  }
  if (location === "/safety-rubric" && isLoading) {
    return <Layout><div inert aria-busy><Suspense fallback={<RouteFallback />}><SafetyRubricPage /></Suspense></div></Layout>;
  }
  if (location === "/safety" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><SafetyInboxPage /></Suspense></div></Layout>;
  }
  if (location === "/foreman/safety" && isLoading) {
    return <ForemanPortalLayout><div inert aria-busy><Suspense fallback={<RouteFallback />}><SafetyInboxPage /></Suspense></div></ForemanPortalLayout>;
  }
  if (location === "/safety-report" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><SafetyReportPage enabled={false} /></Suspense></div></Layout>;
  }
  if (location === "/foreman/safety-report" && isLoading) {
    return <ForemanPortalLayout><div inert aria-busy><Suspense fallback={<RouteFallback />}><SafetyReportPage enabled={false} /></Suspense></div></ForemanPortalLayout>;
  }
  if (location === "/safety-training" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><SafetyTrainingPage /></Suspense></div></Layout>;
  }
  if (/^\/safety\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy><Suspense fallback={<RouteFallback />}><SafetyEventDetailPage /></Suspense></div></Layout>;
  }
  if (/^\/foreman\/safety\/[^/]+$/.test(location) && isLoading) {
    return <ForemanPortalLayout><div inert aria-busy><Suspense fallback={<RouteFallback />}><SafetyEventDetailPage /></Suspense></div></ForemanPortalLayout>;
  }
  if (location === "/site-map" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><SiteMapPage /></Suspense></div></Layout>;
  }
  if (location === "/payroll" && isLoading) {
    return <Layout><div inert aria-busy><Suspense fallback={<RouteFallback />}><PayrollPage /></Suspense></div></Layout>;
  }
  if (location === "/catalog" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Catalog /></Suspense></div></Layout>;
  }
  if (location === "/catalog-health" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><CatalogHealth /></Suspense></div></Layout>;
  }
  if (location === "/partner-catalog" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><PartnerCatalog /></Suspense></div></Layout>;
  }
  if (location === "/vendor-catalog" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><VendorCatalog /></Suspense></div></Layout>;
  }
  if (/^\/analytics\/vendor\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/analytics/vendor/:id">{params => <VendorAnalytics vendorId={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (/^\/analytics\/partner\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/analytics/partner/:id">{params => <PartnerAnalytics partnerId={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (location === "/notifications" && isLoading) {
    return <NotificationsModal open onOpenChange={open => { if (!open) window.history.back(); }} />;
  }
  if (location === "/invoices" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><InvoicesPage /></Suspense></div></Layout>;
  }
  if (/^\/invoices\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/invoices/:id">{params => <InvoiceDetailPage id={parseInt(params.id)} />}</Route></Suspense></div></Layout>;
  }
  if (/^\/billing-settings\/[^/]+\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/billing-settings/:vendorId/:partnerId">{params => <BillingSettingsPage vendorId={parseInt(params.vendorId)} partnerId={parseInt(params.partnerId)} />}</Route></Suspense></div></Layout>;
  }
  if (location === "/bills-to-pay" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><BillsToPayPage /></Suspense></div></Layout>;
  }
  if (location === "/statement" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><StatementPage /></Suspense></div></Layout>;
  }
  if (location === "/reports" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><ReportsPage /></Suspense></div></Layout>;
  }
  if (/^\/visits\/[^/]+$/.test(location) && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><Route path="/visits/:id">{params => params.id === demoVisitRecord.slug ? localDemoRoute() ? <DemoVisitRecordPage /> : <Redirect to="/work-hub/chat" replace /> : <VisitDetailPage id={params.id} />}</Route></Suspense></div></Layout>;
  }
  if (location === "/admin/vndrly" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><AdminVndrly /></Suspense></div></Layout>;
  }
  if (location === "/admin/rate-limits" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><AdminRateLimits /></Suspense></div></Layout>;
  }
  if (location === "/admin/removed-comments" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><AdminRemovedComments /></Suspense></div></Layout>;
  }
  if (location === "/admin/askv-audit" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><AdminAskVAudit /></Suspense></div></Layout>;
  }
  if (location === "/admin/communications-health" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><AdminCommunicationsHealth /></Suspense></div></Layout>;
  }
  if (location === "/admin/service-mappings" && isLoading) {
    return <Layout><div inert aria-busy className="current-theme-page current-theme-legacy"><Suspense fallback={<RouteFallback />}><AdminServiceMappings /></Suspense></div></Layout>;
  }
  if (/^\/operations-display\/[^/]+\/[^/]+$/.test(location) && isLoading) {
    return <Suspense fallback={<RouteFallback />}><Route path="/operations-display/:displayId/:monitorId">{params => <OperationsDisplayViewer displayId={params.displayId} monitorId={params.monitorId} />}</Route></Suspense>;
  }
  if (location === "/field" && isLoading) {
    return <Suspense fallback={<RouteFallback />}><FieldPortalLayout><FieldHome /></FieldPortalLayout></Suspense>;
  }
  if (location === "/foreman" && isLoading) {
    return <Suspense fallback={<RouteFallback />}><ForemanPortalLayout><ForemanHome /></ForemanPortalLayout></Suspense>;
  }
  if (location === "/field/schedule" && isLoading) {
    return <Suspense fallback={<RouteFallback />}><FieldPortalLayout><FieldSchedule /></FieldPortalLayout></Suspense>;
  }
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-500" />
      </div>
    );
  }

  return (
    <>
      <Suspense fallback={<RouteFallback />}>
        <Switch>
        <Route path="/portal/:siteCode">{(params) => <Portal siteCode={params.siteCode} />}</Route>
        <Route path="/visit/:siteCode">{(params) => <VisitPublicPage siteCode={params.siteCode} />}</Route>
        <Route path="/verify/employee/:token">{(params) => <VerifyEmployeePage token={params.token} />}</Route>
        <Route path="/visitor" component={VisitorEntryPage} />
        <Route path="/print-visitor-qr/:id">{(params) => <PrintVisitorQrPage id={parseInt(params.id)} />}</Route>
        <Route path="/print-visitor-qrs" component={PrintVisitorQrsPage} />
        <Route path="/print-ticket/:id">{(params) => <PrintTicketPage id={parseInt(params.id)} />}</Route>
        <Route path="/print-hotlist" component={PrintHotlistPage} />
        <Route path="/switch-account"><Login allowAccountSwitch /></Route>
        <Route path="/operations-display/:displayId/:monitorId">{params => <OperationsDisplayViewer displayId={params.displayId} monitorId={params.monitorId} />}</Route>
        <Route path="/operations-display"><OperationsDisplayDirectory /></Route>
        <Route path="/organization-subscription" component={OrganizationSubscription} />
        {user && <Route path="/admin/billing">{embeddedGatePage ? <BillingPayrollPage page="billing" /> : <Layout><BillingPayrollPage page="billing" /></Layout>}</Route>}
        {user && <Route path="/admin/payroll">{embeddedGatePage ? <BillingPayrollPage page="payroll" /> : <Layout><BillingPayrollPage page="payroll" /></Layout>}</Route>}
        {user && <Route path="/admin/billing-payroll"><Redirect to="/admin/billing" /></Route>}
        {user && <Route path="/admin/tasks-crews"><Redirect to="/work-hub" replace /></Route>}
        {user && <Route path="/admin/import-export"><Redirect to="/admin/billing" /></Route>}
        {user && <Route path="/admin/subscriptions"><Redirect to="/field-employees#employee-subscriptions" /></Route>}
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/reset-password" component={ResetPassword} />
        <Route path="/activate-account" component={ActivateAccount} />
        <Route path="/accept-lead-admin" component={AcceptLeadAdmin} />
        <Route path="/es/legal/privacy/" component={LegalPrivacyPage} />
        <Route path="/es/legal/terms/" component={LegalTermsPage} />
        <Route path="/es/legal/messaging/" component={LegalMessagingConsentPage} />
        <Route path="/es/legal/sms-enrollment-policy/" component={LegalSmsPolicyPage} />
        <Route path="/legal/sms-enrollment-policy/" component={LegalSmsPolicyPage} />
        <Route path="/es/sms/" component={LegalMessagingConsentPage} />
        <Route path="/legal/privacy" component={LegalPrivacyPage} />
        <Route path="/legal/terms" component={LegalTermsPage} />
        <Route path="/legal/messaging" component={LegalMessagingConsentPage} />
        <Route path="/sms" component={LegalMessagingConsentPage} />
        <Route path="/sms/" component={LegalMessagingConsentPage} />
        <Route path="/legal/accessibility" component={AccessibilityPage} />
        <Route path="/legal/accessibility/" component={AccessibilityPage} />
        <Route path="/es/legal/accessibility" component={AccessibilityPage} />
        <Route path="/es/legal/accessibility/" component={AccessibilityPage} />
        <Route path="/legal/eula" component={PlatformEulaPage} />
        <Route path="/signup" component={Signup} />
        <Route path="/signup/vendor" component={OnboardingVendor} />
        <Route path="/signup/partner" component={OnboardingPartner} />
        <Route path="/onboarding/partner" component={OnboardingPartner} />
        <Route path="/onboarding/vendor" component={OnboardingVendor} />
        <Route path="/onboarding/field/:token" component={OnboardingField} />
        {user && <Route path="/gate/history/billing"><GatePortalLayout returnToAdmin={!gateWorker}><GateDailyBillingPage /></GatePortalLayout></Route>}
        {user && <Route path="/gate/history"><GatePortalLayout returnToAdmin={!gateWorker}><GateHistoryPage /></GatePortalLayout></Route>}
        {user && <Route path="/gate/change-over"><Redirect to={`/site-security${window.location.search}${window.location.hash}`} replace /></Route>}
        {user && <Route path="/gate/map"><GatePortalLayout returnToAdmin={!gateWorker}><GateMapPage /></GatePortalLayout></Route>}
        {user && <Route path="/personal-agreements"><PersonalAgreements /></Route>}
        {user && <Route path="/gate/profile"><Redirect to="/work-hub/profile" replace /></Route>}
        {user && <Route path="/gate/profile/edit"><Redirect to="/work-hub/profile/edit" replace /></Route>}
        {user && <Route path="/gate/compliance"><GatePortalLayout returnToAdmin={!gateWorker}><FieldCompliance /></GatePortalLayout></Route>}
        {user && <Route path="/gate/shift-notes"><GatePortalLayout returnToAdmin={!gateWorker}><GateShiftNotesPage /></GatePortalLayout></Route>}
        {user && <Route path="/site-security"><GatePortalLayout returnToAdmin={!gateWorker}><SiteSecurityPage /></GatePortalLayout></Route>}
        {user && <Route path="/work-hub/site-security"><Redirect to={`/site-security${window.location.search}${window.location.hash}`} replace /></Route>}
        {user && <Route path="/gate"><Redirect to={`/site-security${window.location.search}${window.location.hash}`} replace /></Route>}
        {user && <Route path="/fleet/runs/:id"><Layout><FleetPage /></Layout></Route>}
        {user && <Route path="/fleet/equipment/:id"><Layout><FleetPage /></Layout></Route>}
        {user && <Route path="/fleet/:section"><Layout><FleetPage /></Layout></Route>}
        {user && <Route path="/fleet"><Layout><FleetPage /></Layout></Route>}
        {user && <Route path="/workflows">{embeddedGatePage ? <Suspense fallback={<RouteFallback />}><WorkflowsPage /></Suspense> : <Layout><Suspense fallback={<RouteFallback />}><WorkflowsPage /></Suspense></Layout>}</Route>}
        {user && <Route path="/equipment-tracking"><Layout><Suspense fallback={<RouteFallback />}><EquipmentTrackingPage /></Suspense></Layout></Route>}
        {user && <Route path={/^\/vndrly-u(?:\/.*)?$/}><Layout><Suspense fallback={<RouteFallback />}><VndrlyUPage /></Suspense></Layout></Route>}
        {user && <Route path={/^\/work-hub(?:\/.*)?$/}><PersistentWorkHub renderProgressMethod={renderProgressMethod} /></Route>}
        {!user && <Route path="/" component={MarketingHome} />}
        {!user ? (
          <>
            <Route path="/login"><Login /></Route>
            <Route path="/*splat"><Login /></Route>
          </>
        ) : gateWorker ? (
          <GatePortalLayout>
            <Switch>
              <Route path="/gate/history/billing" component={GateDailyBillingPage} />
              <Route path="/gate/history" component={GateHistoryPage} />
              <Route path="/gate/change-over"><Redirect to={`/site-security${window.location.search}${window.location.hash}`} replace /></Route>
              <Route path="/gate/map"><GateMapPage /></Route>
              <Route path="/gate/shift-notes" component={GateShiftNotesPage} />
              <Route path="/gate"><Redirect to={`/site-security${window.location.search}${window.location.hash}`} replace /></Route>
              <Route path="/">
                <GatekeeperRootRedirect />
              </Route>
              <Route path="/*splat">{() => <Redirect to="/site-security" replace />}</Route>
            </Switch>
          </GatePortalLayout>
        ) : !officeAccess && user.role === "field_employee" && isForemanPersona(user) ? (
          <ForemanPortalLayout>
            <Switch>
              <Route path="/foreman" component={ForemanHome} />
              <Route path="/foreman/schedule" component={FieldSchedule} />
              <Route path="/foreman/map" component={ForemanCrewMapPage} />
              <Route path="/foreman/crews" component={ForemanCrews} />
              <Route path="/foreman/analytics" component={ForemanAnalytics} />
              <Route path="/foreman/safety" component={SafetyInboxPage} />
              <Route path="/foreman/safety-report"><SafetyReportPage /></Route>
              <Route path="/foreman/safety/:id" component={SafetyEventDetailPage} />
              <Route path="/foreman/profile" component={FieldProfile} />
              <Route path="/foreman/profile/edit"><FieldEditProfile /></Route>
              <Route path="/foreman/compliance" component={FieldCompliance} />
              <Route path="/foreman/crew" component={FieldCrew} />
              <Route path="/foreman/new-ticket">{() => <Redirect to="/work-hub/my-work" />}</Route>
              <Route path="/foreman/scan">{() => <Redirect to="/work-hub/my-work" />}</Route>
              <Route path="/account/location" component={AccountLocation} />
              <Route path="/notifications/preferences"><Redirect to="/work-hub/profile?section=notifications#profile-setting-notifications" replace /></Route>
              <Route path="/notifications" component={NotificationsInboxPage} />
              <Route path="/tickets/:id">{(params) => <TicketDetailRoute id={params.id} />}</Route>
              <Route path="/">
                <ForemanRootRedirect />
              </Route>
              <Route path="/*splat">{() => <Redirect to="/foreman" replace />}</Route>
            </Switch>
          </ForemanPortalLayout>
        ) : !officeAccess && user.role === "field_employee" ? (
          <FieldPortalLayout>
            <Switch>
              <Route path="/field"><FieldHome /></Route>
              <Route path="/field/schedule" component={FieldSchedule} />
              <Route path="/field/profile" component={FieldProfile} />
              <Route path="/field/profile/edit"><FieldEditProfile /></Route>
              <Route path="/field/compliance" component={FieldCompliance} />
              <Route path="/field/crew" component={FieldCrew} />
              <Route path="/field/new-ticket">{() => <Redirect to="/work-hub/my-work" />}</Route>
              {/* `/field/scan` is the canonical mobile QR-scan entry the
                  bottom-nav tab points at. The flow currently reuses the
                  same FieldNewTicket component (which opens straight into
                  the QR scanner); the route alias keeps the URL stable so
                  external links / docs / tab match logic don't drift. */}
              <Route path="/field/scan">{() => <Redirect to="/work-hub/my-work" />}</Route>
              <Route path="/account/location" component={AccountLocation} />
              <Route path="/notifications/preferences"><Redirect to="/work-hub/profile?section=notifications#profile-setting-notifications" replace /></Route>
              <Route path="/notifications" component={NotificationsInboxPage} />
              <Route path="/tickets/:id">{(params) => <TicketDetailRoute id={params.id} />}</Route>
              <Route path="/*splat">{() => <Redirect to="/field" replace />}</Route>
            </Switch>
          </FieldPortalLayout>
        ) : officeAccess ? (
          <>
            <Route path="/login" component={LoginRedirect} />
            <Route path="/login/" component={LoginRedirect} />
            <Route path="/*splat" component={AdminRoutes} />
          </>
        ) : (
          <Route path="/*splat">{() => <Redirect to="/work-hub" replace />}</Route>
        )}
        </Switch>
      </Suspense>
      {/* Picker self-gates on requiresContextChoice + memberships >= 2,
          so render it for every authed user — including field-employee
          default contexts that may also have a partner/admin membership. */}
      {user && <DemoGuide />}
      {user && <ContextPickerModal />}
      {user && <ChangePasswordModal />}
      {/* Global assistant launcher: shown on every authenticated surface
          including onboarding wizards (/onboarding/*) and the field
          portal (/field, /field/*). Also mounts in token-mode on the
          unauthenticated `/onboarding/field/:token` invite page so a
          new field employee can ask for help before they have an
          account. Hidden on print/QR/portal/visitor public pages where
          the floating button would interfere with a printed layout or
          unauthenticated capture flow. */}
      <GlobalAssistantLauncher authenticated={!!user} />
    </>
  );
}

// Decide whether the floating "Ask VNDRLY" button should appear on the
// current route. The launcher mounts on every authenticated UI surface
// and additionally on the unauthenticated field-employee invite page
// (in token mode). It's suppressed on print pages (where it would show
// up in the printout), on the unauthenticated visitor/portal landing
// pages, and on the password-recovery / login / signup flows.
function GlobalAssistantLauncher({ authenticated }: { authenticated: boolean }) {
  const { user } = useAuth();
  const [location] = useLocation();
  // Token-mode: the field-employee onboarding invite link is
  // pre-login. Match the route ourselves so the launcher can pass the
  // token to the panel and use the public chat endpoint.
  const [isFieldInvite, fieldInviteParams] = useRoute("/onboarding/field/:token");
  if (isFieldInvite && fieldInviteParams?.token) {
    return (
      <Suspense fallback={null}>
        <AssistantLauncher tokenMode={{ token: fieldInviteParams.token }} />
      </Suspense>
    );
  }
  // Signup-mode: the public partner/vendor signup pages are also
  // pre-login. Mount the launcher in persona-scoped signup mode so a
  // brand-new visitor can ask for help filling out the form before
  // they have an account. These two paths are the ONLY pre-auth
  // surfaces (besides the field invite above) where the launcher is
  // intentionally visible — every other unauthenticated route still
  // hides it via the `!authenticated → null` early return below.
  const [isSignupPartner] = useRoute("/signup/partner");
  const [isSignupVendor] = useRoute("/signup/vendor");
  if (!authenticated && (isSignupPartner || isSignupVendor)) {
    const persona: "partner" | "vendor" = isSignupPartner ? "partner" : "vendor";
    return (
      <Suspense fallback={null}>
        <AssistantLauncher signupMode={{ persona }} />
      </Suspense>
    );
  }
  if (!authenticated) return null;
  // Use boundary-aware checks so e.g. `/visitors` (the authenticated
  // Visitors index) is NOT matched by the `/visitor` (singular,
  // unauthenticated visitor entry) hide rule. We only treat a prefix
  // as a match when followed by `/`, `?`, or end-of-string.
  const matches = (prefix: string): boolean => {
    if (location === prefix) return true;
    const next = location.charAt(prefix.length);
    return location.startsWith(prefix) && (next === "/" || next === "?" || next === "");
  };
  const hidden =
    matches("/portal") ||
    matches("/visit") ||
    matches("/visitor") ||
    matches("/verify") ||
    location.startsWith("/print-") ||
    matches("/forgot-password") ||
    matches("/reset-password") ||
    matches("/login") ||
    matches("/switch-account") ||
    matches("/signup") || matches("/onboarding/vendor") ||
    matches("/legal") || matches("/sms") || matches("/es/legal") || matches("/es/sms");
  if (hidden) return null;
  // Main admin/partner/vendor chrome mounts Ask V in the layout AskV pane.
  // Field ops portals (/field, /foreman) use the same AskV pane in
  // FieldOpsPortalShell. Vendor onboarding mounts the shared pane controls in its own header.
  if (user && !location.startsWith("/onboarding/")) {
    if (user.role !== "field_employee") {
      return null;
    }
    if (matches("/foreman") || matches("/field")) {
      return null;
    }
  }
  return (
    <Suspense fallback={null}>
      <AssistantLauncher placement="floating" />
    </Suspense>
  );
}

function EmbeddedGateHeader() {
  useEffect(() => {
    const native = (window as Window & { ReactNativeWebView?: { postMessage: (message: string) => void } }).ReactNativeWebView;
    const localFrame = localGatePreviewFrame;
    if (!native && !localFrame) return;
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const observer = new MutationObserver(() => {
      const expanded = Boolean(document.querySelector('[role="dialog"], [data-testid="next-steps-panel"]'));
      const message = { type: "gate-header-expanded", expanded };
      if (localFrame) window.parent.postMessage(message, iosPreviewParentOrigin());
      native?.postMessage(JSON.stringify(message));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return <div className="fixed top-0 right-0 flex h-11 items-center">{new URLSearchParams(location.search).get("control") === "next-steps" ? <NextStepsNavButton className="translate-y-[5px]" /> : <NotificationsBell showNextSteps={false} />}</div>;
}

function AppWorkspace() {
  const [conversationBridge] = useRoute("/work-hub/conversation-bridge");
  const [vWin] = useRoute(V_WIN_PATH);
  if (conversationBridge) return <Suspense fallback={null}><ConversationBridge /></Suspense>;
  if (vWin) return <Suspense fallback={null}><VWinPage /></Suspense>;
  return (
    <>
      <NextStepsProvider>
        <NotificationsModalProvider>
          {embeddedGateHeader ? <EmbeddedGateHeader /> : (
            <AskVVoiceBoundary>
              <WorkHubCallSession showPopup={!embeddedGatePage}>
                <AuthenticatedRouter />
                <AskVCompanion />
              </WorkHubCallSession>
            </AskVVoiceBoundary>
          )}
        </NotificationsModalProvider>
      </NextStepsProvider>
      {!embeddedGateHeader && !embeddedGatePage && <FirstLoginLanguage />}
    </>
  );
}

function App() {
  const standaloneVWin = window.location.pathname === `${import.meta.env.BASE_URL.replace(/\/$/, "")}${V_WIN_PATH}`;
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          {!standaloneVWin && <GateOfflineUploader />}
          <BrandProvider>
            <ThemeProvider>
              {(embeddedGateHeader || embeddedGatePage) && <style>{`@media (width < 768px) { .next-steps-avatar { display: none; } .next-steps-panel { --next-steps-avatar-gutter: 0px; } }`}</style>}
              <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                <AppWorkspace />
              </WouterRouter>
              <Toaster />
            </ThemeProvider>
          </BrandProvider>
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
