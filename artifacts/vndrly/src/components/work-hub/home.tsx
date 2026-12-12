import { useAccounts, useInboxCounts } from "./connector-client";
import { usePollCampaigns } from "./use-poll-campaigns";
import { ProviderLogo } from "./provider-logo";
import { WorkspaceDisclosure } from "./workspace-panel";
import { Mail, Hash, ClipboardList } from "lucide-react";
import WorkdayControls from "@/components/workday-controls";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Bell, CalendarDays, MessageCircle, MessageSquare, Phone } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { ownerForUser, workHubRequest } from "@/lib/work-hub-client";
import { readWorkHubHome } from "@/lib/work-hub-startup-reads";
import { embeddedIosGatePage } from "@/lib/gate-dashboard-session";
import { subscribeSharedEventStream } from "@/lib/shared-notification-stream";
import { notificationReadUrl } from "@/lib/notifications-api";
import { WorkHubPageHeading, WorkHubSurface } from "./chrome";
import { WorkspacePanel as HomeCard } from "./workspace-panel";
import DashboardTasks from "./dashboard-tasks";
import CalendarTaskFlyout from "./calendar-task-flyout";
import NativeTodaySlot from "./native-today-slot";
import NativeWorkHubCardSource from "./native-work-hub-card-source";
import "./home.css";

type Row = Record<string, any>;
async function read<T>(path: string): Promise<T> {
  const response = await fetch(notificationReadUrl(path), { credentials: "include", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Work Hub source unavailable");
  return response.json();
}
export function EmbeddedWorkHubHome() {
  const { user } = useAuth();
  return (
    <WorkHubSurface>
      <WorkHubHome key={`${user?.userId}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}`} />
    </WorkHubSurface>
  );
}

/** Uses the same authenticated sources as the existing modules; no company-wide data is inferred. */
export function WorkHubHome() {
  const { user } = useAuth(), { i18n } = useTranslation();
  const es = i18n.language.startsWith("es"), c = (en: string, spanish: string) => es ? spanish : en;
  const qc = useQueryClient();
  const brand = useBrand(), [failedLogos, setFailedLogos] = useState<string[]>([]);
  const companyLogo = [brand.logoUrl, brand.logoSquareUrl].find((url) => url && !failedLogos.includes(url));
  const nativeWorkday = embeddedIosGatePage && new URLSearchParams(window.location.search).get("gateNativeWorkday") === "1";
  const nativeToday = nativeWorkday && new URLSearchParams(window.location.search).get("gateNativeToday") === "1";
  const nativeCommunications = nativeWorkday && new URLSearchParams(window.location.search).get("gateNativeCommunications") === "1";
  const nativeTasks = nativeWorkday && new URLSearchParams(window.location.search).get("gateNativeTasks") === "1";
  const [, navigate] = useLocation();
  const owner = ownerForUser(user);
  const member = user?.availableMemberships?.find(m => m.id === user.activeMembershipId);
  const canManage = !user?.managedSubcontractor && (user?.role === "admin" || member?.role === "admin" || user?.vendorRole === "office" || user?.vendorRole === "both");
  const identity = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId];
  const eventStreamIdentity = user ? identity.join(":") : null;
  const dashboardRead = nativeToday ? readWorkHubHome : workHubRequest;
  const home = useQuery<Row>({ queryKey: ["work-hub", "home", ...identity], queryFn: () => dashboardRead("/home"), enabled: !!user, refetchInterval: 15000 });
  const channels = useQuery<Row[]>({ queryKey: ["work-hub", "/channels", ...identity], queryFn: () => dashboardRead("/channels"), enabled: !!user, refetchInterval: 15000 });
  const notices = useQuery({ queryKey: ["work-hub-home-notices", ...identity], queryFn: () => read<Row[] | { items: Row[]; nextCursor?: string }>("/api/notifications?limit=100"), enabled: !!user, refetchInterval: 30000 });
  const accounts = useAccounts(!nativeWorkday || Boolean(user));
  const emailAccounts = accounts.data?.accounts.filter(account => account.status === "connected" && ["gmail", "outlook"].includes(account.provider)) ?? [];
  const inbox = useInboxCounts(emailAccounts, !nativeWorkday);
  const calls = useQuery<Row[]>({ queryKey: ["work-hub", "calls", ...identity], queryFn: () => dashboardRead("/calls"), enabled: !!user, refetchInterval: 30000 });
  const voicemail = useQuery<Row[]>({ queryKey: ["work-hub", "voicemail", ...identity], queryFn: () => dashboardRead("/voicemail"), enabled: !!user, refetchInterval: 30000 });
  const polls = usePollCampaigns();

  useEffect(() => {
    if (!eventStreamIdentity || typeof EventSource === "undefined") return;
    return subscribeSharedEventStream("/api/work-hub/events", eventStreamIdentity, () => {
      void qc.invalidateQueries({ queryKey: ["work-hub"] });
      void qc.invalidateQueries({ queryKey: ["daily-my-work"] });
    }, ["message"], "work-hub-home");
  }, [qc, eventStreamIdentity]);

  const noticeRows = notices.data ? Array.isArray(notices.data) ? notices.data : notices.data.items : undefined;
  const communicationsTitle = c("Communications", "Comunicaciones");
  const communicationsSubtitle = c("Stay connected with multi-role communications", "Manténgase conectado con comunicaciones entre roles");
  const communicationSections = [
    { key: "polls", label: c("Polls", "Encuestas"), icon: ClipboardList, rows: polls.polls ?? (!user?.vendorId && !user?.partnerId ? [] : undefined) },
    { key: "channels", label: c("Channels", "Canales"), icon: Hash, rows: channels.data?.filter(row => row.contextKind !== "chat" || String(row.contextId ?? "").startsWith("group:")) },
    { key: "chat", label: c("Chats", "Chats"), icon: MessageSquare, rows: channels.data?.filter(row => row.contextKind === "chat" && !String(row.contextId ?? "").startsWith("group:")) },
    { key: "calls", label: c("Calls", "Llamadas"), icon: Phone, rows: calls.data ? [...calls.data, ...(voicemail.data ?? [])].map(row => ({ ...row, title: row.recipientName || row.callerName || row.senderName || row.participants?.map((person: Row) => person.displayName).filter(Boolean).join(", ") || c("Call", "Llamada") })) : undefined },
    { key: "meetings", label: c("Meetings", "Reuniones"), icon: CalendarDays, rows: home.data?.meetings?.map(({ meeting, occurrence }: Row) => ({ id: occurrence.id, title: meeting?.title })) as Row[] | undefined },
    { key: "notifications", label: c("Notifications", "Notificaciones"), icon: Bell, rows: noticeRows },
  ].map(({ key, label, icon, rows }) => {
    const href = `/work-hub/chat?view=${key}`;
    return { key, label, icon, value: rows ? String(rows.length) : "", href, viewAll: `${c("View all", "Ver todos")} ${label}`,
      empty: undefined,
      items: rows?.map((row: Row, index) => ({ key: String(row.id ?? index), title: row.title || row.name || label,
        href: href + (["chat", "channels"].includes(key) ? `&channel=${encodeURIComponent(row.id)}` : "") })) ?? [] };
  });
  const emailLabel = c("Emails", "Correos");
  const emailValue = String(inbox.total ?? "");
  const emailRows = emailAccounts.map(account => ({ key: `email:${account.id}`, provider: account.provider, label: account.label,
    value: String(inbox.counts[account.id] ?? ""), href: `/work-hub/chat?view=connected&accountId=${encodeURIComponent(account.id)}` }));


  return <section className="work-hub-home" aria-label="Work Hub workspace" data-testid="work-hub-activity">
    {!nativeWorkday && <WorkHubPageHeading module="activity" title="Workhub Dashboard" backFallbackHref="/" compact />}
    {!nativeWorkday && <WorkdayControls watchControl={companyLogo ? <img className="shift-card-logo" src={companyLogo} alt={brand.name ?? ""} onError={() => setFailedLogos((failed) => [...failed, companyLogo])} /> : undefined} />}
    {home.isError && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="alert">{c("Work Hub summaries are unavailable. Open a row to check its records.", "Los resúmenes no están disponibles. Abra una fila para consultar sus registros.")}</p>}</>}
    <div className="hub-home-columns" key={JSON.stringify(identity)}>

      {nativeCommunications ? <NativeTodaySlot card="communications" title={communicationsTitle} subtitle={communicationsSubtitle} onNavigate={navigate}
        rows={[...communicationSections.map(({ icon, ...row }) => ({ ...row, key: row.key === "chat" ? "chats" : row.key })),
          { key: "emails", label: emailLabel, value: emailValue }, ...emailRows]} />
      : <HomeCard title={communicationsTitle} subtitle={communicationsSubtitle} icon={MessageCircle}>
        {communicationSections.map(({ key, label, icon, value, href, viewAll, empty, items }) => <WorkspaceDisclosure key={key} icon={icon} label={label} value={value}>
          {items.map(item => <Link className="hub-record" key={item.key} href={item.href}>{item.title}</Link>)}
          {empty && <p>{empty}</p>}
          <Link className="hub-text-link" href={href}>{viewAll}</Link>
        </WorkspaceDisclosure>)}
        <WorkspaceDisclosure icon={Mail} label={emailLabel} value={emailValue}>
          {emailRows.map(account => <Link className="hub-home-row" key={account.key} href={account.href}><ProviderLogo provider={account.provider} /><span className="hub-row-label">{account.label}</span><span className="hub-row-value">{account.value}</span></Link>)}
        </WorkspaceDisclosure>
      </HomeCard>}
      {nativeTasks ? <NativeWorkHubCardSource card="tasks"><DashboardTasks taskPath="/work-hub/managed-crews" startupRead={dashboardRead} /></NativeWorkHubCardSource> : <DashboardTasks actions={canManage && owner ? <CalendarTaskFlyout key={JSON.stringify(identity)} owner={owner} canAssign triggerLabel={c("Create task", "Crear tarea")} /> : undefined} />}
    </div>

  </section>;
}
