import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Redirect, useLocation, useSearch } from "wouter";
import { Award, FileText, Settings, Settings2, User } from "lucide-react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { embeddedIosGatePage } from "@/lib/gate-dashboard-session";
import { useAuth } from "@/hooks/use-auth";
import ContentPaneBackLink from "@/components/content-pane-back-link";
import { ProfileCard, ProfileRow, profileRequest } from "@/components/gate-profile-chrome";
import FieldEditProfile from "./field-edit-profile";
import GateProfileAgreements from "@/components/gate-profile-agreements";
const ProfileCredentials = lazy(() => import("@/components/profile-credentials"));
const CertificationsSection = lazy(() => import("@/components/certifications-section"));
import ProfileSubscriptions from "@/components/profile-subscriptions";
import { EmailConnectionWizard } from "@/components/work-hub/email-connection-wizard";
import { CompanyPoliciesButton } from "@/components/work-hub/company-policies";
import { PlatformAgreementsButton } from "@/components/work-hub/profile-attention";
import { CommunicationConnections } from "@/components/work-hub/communication-connections";
import { CommsUnreadIcon } from "@/components/work-hub/comms-unread-icon";
import "./gate-profile.css";
import "@/components/work-hub/profile-surface.css";

export default function GateProfile() {
  const { user } = useAuth();
  if (!embeddedIosGatePage && window.location.pathname === "/work-hub/profile") return <Redirect to={`/work-hub${window.location.search}${window.location.hash || "#profile-settings"}`} replace />;
  return <ProfileContents key={`${user?.userId}:${user?.activeMembershipId}`} />;
}

export function DashboardProfileCard({ idPrefix = "", embedded = false }: { idPrefix?: string; embedded?: boolean } = {}) {
  const { user } = useAuth();
  return <ProfileContents dashboard embedded={embedded} idPrefix={idPrefix} key={`${user?.userId}:${user?.activeMembershipId}`} />;
}

function ProfileBody({ embedded, children }: { embedded: boolean; children: ReactNode }) {
  return embedded ? <div className="hub-profile-body">{children}</div> : <>{children}</>;
}

function ProfileContents({ dashboard = false, embedded = false, idPrefix = "" }: { dashboard?: boolean; embedded?: boolean; idPrefix?: string } = {}) {
  const { user, logout, switchContext } = useAuth();
  const { i18n } = useTranslation();
  const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
  const [, navigate] = useLocation();
  const cache = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [settingsOpen,setSettingsOpen]=useState(()=>new URLSearchParams(window.location.search).has("section"));
  const search = useSearch();
  useEffect(() => { if (new URLSearchParams(search).has("section")) setSettingsOpen(true); }, [search]);
  const [complianceOpen, setComplianceOpen] = useState(false);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const membership = user?.availableMemberships.find(m => m.id === user.activeMembershipId);
  const me = useQuery({ queryKey: ["gate-profile", user?.userId, user?.activeMembershipId], enabled: Boolean(user),
    queryFn: ({ signal }) => profileRequest<{ employeeId: number | null; firstName: string; lastName: string; email: string; vendorName?: string; jobTitle?: string; profilePhotoPath?: string | null; photoUrl?: string | null }>("/field/me", { signal }) });
  const roles: Record<string,string> = { admin: c("Administrative Team", "Equipo administrativo"), office: c("Office Staff", "Personal de oficina"), gate_supervisor: c("Site Security Supervisor", "Supervisor de acceso"), gatekeeper: c("Site Security", "Guardia de acceso") };
  const role = user?.role === "admin" ? "admin" : user?.vendorRole || membership?.role || "";
  async function run(action: () => Promise<unknown>) {
    setError(""); setBusy(true);
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "Could not save."); } finally { setBusy(false); }
  }
  return <div id={dashboard ? `${idPrefix}profile-settings` : undefined} className="gate-profile-page" data-testid="gate-profile">
    {!dashboard && <div className="gate-profile-page-heading flex items-center gap-2.5">
      <ContentPaneBackLink href="/site-security" ariaLabel={c("Back", "Atrás")} />
      <User className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" aria-hidden />
      <h1>{c("My Profile", "Mi perfil")}</h1>
    </div>}
    {(error || me.error) && <>{!(typeof window !== "undefined" && /^\/work-hub\/profile\/?$/.test(window.location.pathname)) && <p role="alert">{error || me.error?.message}<button className="ml-3 underline" onClick={() => void me.refetch()}>{c("Retry", "Reintentar")}</button></p>}</>}
    {dashboard && <div id={`${idPrefix}profile-company-policies`} />}
    <section className={`${embedded ? "" : "gate-profile-card "}gate-profile-identity-card`} data-card-layout={embedded ? undefined : true}>
      <div className={embedded ? "profile-identity-heading hub-email-header relative flex min-w-0 flex-wrap items-center gap-2" : "profile-identity-heading"}>
        <h2 className={embedded ? "hub-comms-section-title hub-email-panel-heading" : undefined}>{embedded ? <CommsUnreadIcon label="profile"><User aria-hidden="true"/></CommsUnreadIcon> : <User aria-hidden="true"/>}{c("Profile & Settings", "Perfil y configuración")}</h2>
        <div className="profile-identity-actions">
          {(dashboard || window.location.pathname.startsWith("/work-hub/")) && <EmailConnectionWizard mini />}
          {dashboard ? <><CompanyPoliciesButton/><PlatformAgreementsButton open={settingsOpen} onClick={()=>setSettingsOpen(open=>!open)}/></> : <SiteComMiniButton icon={<Settings2 aria-hidden="true"/>} aria-label="Platform Agreements and Settings" title="Platform Agreements and Settings" aria-expanded={settingsOpen} aria-controls={`${idPrefix}profile-platform-settings`} onClick={()=>setSettingsOpen(open=>!open)}/>}
        </div>
      </div>
      <ProfileBody embedded={embedded}>
      <FieldEditProfile inline reservePhotoSpace={embedded} expanded={edit} onSaved={() => void cache.invalidateQueries({ queryKey: ["gate-profile"] })}
        summary={<div className="gate-profile-identity-summary min-w-0 flex-1 space-y-1 text-sm" data-testid="profile-user-info">
          <p>{me.data ? [me.data.firstName, me.data.lastName].filter(Boolean).join(" ") : user?.displayName}</p>
          <p className="text-muted-foreground break-all">{me.data?.email}</p>
          <p className="text-muted-foreground">{membership?.orgName || me.data?.vendorName}</p>
          <p className="text-muted-foreground">{roles[role] || role}</p>
        </div>}
        editToggle={<ProfileRow label={c("Edit Profile & Update Password", "Editar perfil y actualizar contraseña")} open={edit} onClick={() => setEdit(!edit)} />}
      />
      <ProfileRow label={c("My credentials and compliance card", "Mis credenciales y tarjeta de cumplimiento")} icon={Award} open={complianceOpen} onClick={() => setComplianceOpen(!complianceOpen)}>
        <Suspense fallback={null}>{me.data?.employeeId ? <ProfileCredentials employeeId={me.data.employeeId} /> : null}</Suspense>
      </ProfileRow>
      <ProfileSubscriptions />
      
      {(user?.availableMemberships.length ?? 0) > 1 && user?.availableMemberships.map(m => <ProfileRow key={m.id} label={`${m.id === user.activeMembershipId ? "✓ " : ""}${m.orgName}`} disabled={busy || m.id === user.activeMembershipId} onClick={() => void run(async () => { await switchContext(m.id); navigate("/site-security"); })} />)}
    <div id={`${idPrefix}profile-platform-settings`} hidden={!settingsOpen}>
      <ProfileCard title={c("Platform Agreements and Settings", "Acuerdos y configuración de la plataforma")} icon={FileText}>
      {user?.role === "admin" && <ProfileRow label={c("VNDRLY logo, icon and branding", "Logotipo, icono y marca de VNDRLY")} icon={Settings} onClick={() => navigate("/admin/vndrly")} />}
      <GateProfileAgreements name={me.data ? `${me.data.firstName} ${me.data.lastName}`.trim() : user?.displayName || ""}
        hasProfilePhoto={Boolean(me.data?.profilePhotoPath || me.data?.photoUrl)} profileLoading={me.isPending}
        onOpenPhoto={() => document.querySelector(".gate-profile-photo")?.scrollIntoView({ behavior: "smooth", block: "center" })} />
    </ProfileCard>
    </div>
      </ProfileBody>
    </section>
    {!dashboard && !window.location.pathname.startsWith("/work-hub/") && <ProfileCard title={c("Email accounts", "Cuentas de correo")} icon={User}>
      <CommunicationConnections enabledProviders={["outlook", "gmail"]} />
    </ProfileCard>}
    {!dashboard && embeddedIosGatePage && <button type="button" className="vendor-mini-card-button" disabled={busy} onClick={() => void run(async () => { await logout(); navigate("/"); })}>{c("Sign Out", "Cerrar sesión")}</button>}
  </div>;
}
