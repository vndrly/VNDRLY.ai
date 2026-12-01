import React from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FormCampaignSummarySchema } from "@workspace/api-zod";
import { z } from "zod/v4";
import { useWorkHubHomeSources } from "@/hooks/use-work-hub-home";
import { apiFetch } from "@/lib/api";
import HomeCommunicationsCard, { type CommunicationsCardRow } from "./HomeCommunicationsCard";
import type { Provider } from "./ProviderLogo";

type TitledRow = { id?: string | number; title?: string | null; name?: string | null };
type Channel = TitledRow & { id: string; contextKind: string; contextId?: string | null };
type Call = TitledRow & {
  recipientName?: string | null;
  callerName?: string | null;
  senderName?: string | null;
  participants?: { displayName?: string | null }[];
};
type Account = { id: string; label: string; provider: Provider; status: string };
const campaignList = z.object({ campaigns: z.array(FormCampaignSummarySchema) });

export default function NativeWorkHubCommunications({ onNavigate }: { onNavigate: (href: string) => void }) {
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith("es");
  const c = (english: string, spanish: string) => es ? spanish : english;
  const { user, identity, home, notices } = useWorkHubHomeSources();
  const enabled = Boolean(user);
  const hasCompany = Boolean(user?.vendorId || user?.partnerId);
  const channels = useQuery({
    queryKey: ["work-hub", "home-channels", ...identity],
    queryFn: ({ signal }) => apiFetch<Channel[]>("/api/work-hub/channels", { signal }),
    enabled, staleTime: 15000, refetchInterval: 15000,
  });
  const calls = useQuery({
    queryKey: ["work-hub", "home-calls", ...identity],
    queryFn: ({ signal }) => apiFetch<Call[]>("/api/work-hub/calls", { signal }),
    enabled, staleTime: 30000, refetchInterval: 30000,
  });
  const voicemail = useQuery({
    queryKey: ["work-hub", "home-voicemail", ...identity],
    queryFn: ({ signal }) => apiFetch<Call[]>("/api/work-hub/voicemail", { signal }),
    enabled, staleTime: 30000, refetchInterval: 30000,
  });
  const polls = useQuery({
    queryKey: ["work-hub", "home-polls", ...identity],
    queryFn: ({ signal }) => apiFetch<unknown>("/api/work-hub/form-campaigns", { signal }),
    select: value => campaignList.parse(value).campaigns.filter(campaign => campaign.kind === "poll" || campaign.kind === "acknowledgement"),
    enabled: enabled && hasCompany, staleTime: 15000, refetchInterval: 15000, retry: false,
  });
  const accounts = useQuery({
    queryKey: ["work-hub", "home-connector-accounts", ...identity],
    queryFn: ({ signal }) => apiFetch<{ accounts: Account[] }>("/api/work-hub/connectors/accounts", { signal }),
    enabled, staleTime: 15000, retry: false,
  });
  const emailAccounts = accounts.data?.accounts.filter(account =>
    account.status === "connected" && (account.provider === "gmail" || account.provider === "outlook")) ?? [];
  const inboxes = useQueries({ queries: emailAccounts.map(account => ({
    queryKey: ["work-hub", "home-inbox-count", ...identity, account.id],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiFetch<{ total: number }>(`/api/work-hub/connectors/accounts/${encodeURIComponent(account.id)}/inbox-summary`, { signal }),
    staleTime: 30000, refetchInterval: 60000, retry: false,
  })) });
  const emailTotal = inboxes.every(inbox => typeof inbox.data?.total === "number")
    ? inboxes.reduce((sum, inbox) => sum + (inbox.data?.total ?? 0), 0)
    : undefined;

  function section(key: CommunicationsCardRow["key"], label: string, records?: TitledRow[]): CommunicationsCardRow {
    const view = key === "chats" ? "chat" : key;
    const href = `/work-hub/chat?view=${view}`;
    return {
      key, label, value: records ? String(records.length) : "…",
      empty: records?.length === 0 ? c("No items.", "No hay elementos.") : undefined,
      viewAll: `${c("View all", "Ver todos")} ${label}`,
      onViewAll: () => onNavigate(href),
      items: records?.map((row, index) => ({
        key: String(row.id ?? index),
        title: row.title || row.name || label,
        onPress: () => onNavigate(href + (key === "chats" || key === "channels" ? `&channel=${encodeURIComponent(String(row.id))}` : "")),
      })),
    };
  }

  const callRows = calls.data && [...calls.data, ...(voicemail.data ?? [])].map(row => ({
    ...row,
    title: row.recipientName || row.callerName || row.senderName ||
      row.participants?.map(person => person.displayName).filter(Boolean).join(", ") || c("Call", "Llamada"),
  }));
  const rows: CommunicationsCardRow[] = [
    section("polls", c("Polls", "Encuestas"), polls.data ?? (hasCompany ? undefined : [])),
    section("channels", c("Channels", "Canales"), channels.data?.filter(row => row.contextKind !== "chat" || String(row.contextId ?? "").startsWith("group:"))),
    section("chats", "Chats", channels.data?.filter(row => row.contextKind === "chat" && !String(row.contextId ?? "").startsWith("group:"))),
    section("calls", c("Calls", "Llamadas"), callRows),
    section("meetings", c("Meetings", "Reuniones"), home.data?.meetings?.map(({ meeting, occurrence }) => ({ id: occurrence.id, title: meeting?.title }))),
    section("notifications", c("Notifications", "Notificaciones"), notices.data),
    { key: "emails", label: c("Emails", "Correos"), value: String(emailTotal ?? "…") },
    ...emailAccounts.map((account, index): CommunicationsCardRow => ({
      key: `email:${account.id}`,
      provider: account.provider,
      label: account.label,
      value: String(inboxes[index]?.data?.total ?? "…"),
      onPress: () => onNavigate(`/work-hub/chat?view=connected&accountId=${encodeURIComponent(account.id)}`),
    })),
  ];
  return <HomeCommunicationsCard title={c("Communications", "Comunicaciones")}
    subtitle={c("Stay connected with multi-role communications", "Manténgase conectado con comunicaciones entre roles")} rows={rows} />;
}
