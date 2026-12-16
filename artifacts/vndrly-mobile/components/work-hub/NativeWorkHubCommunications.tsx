import React, { useEffect } from "react";
import { useCommsSeen } from "@/lib/comms-seen";
import { useWorkHubFullscreen } from "./WorkHubFullscreen";
import { activeOverviewPoll } from "../../../vndrly/src/components/work-hub/poll-visibility";
import {Text,View,ScrollView,Platform,useWindowDimensions} from "react-native";
import { communicationsCardHeight } from "@/lib/communications-card-height";
import { isIPhoneCommunications } from "../../../vndrly/src/lib/communications-device";
import {ModalPressable as Pressable} from "@/components/ModalDraft";
import {attentionItems,communicationsAttentionHref,type AttentionItem} from "@/lib/communications-attention";
import type {Message} from "../../../vndrly/src/components/work-hub/attention-items";
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FormCampaignSummarySchema } from "@workspace/api-zod";
import { z } from "zod/v4";
import { useWorkHubHomeSources } from "@/hooks/use-work-hub-home";
import { apiFetch } from "@/lib/api";
import HomeCommunicationsCard, { type CommunicationsCardRow } from "./HomeCommunicationsCard";
import type { Provider } from "./ProviderLogo";

type TitledRow = { id?: string | number; title?: string | null; name?: string | null };
export type CommunicationsChannel = TitledRow & { id: string; contextKind: string; visibility?:string; createdById?:number; contextId?: string | null; unreadCount?: number; lastMessageBody?: string | null;lastMessageAuthorName?:string|null;directContactUserId?:number };
export const isDirectChat = (row: CommunicationsChannel) => row.contextKind === "chat" && !String(row.contextId ?? "").startsWith("group:");
type Call = TitledRow & {
  incoming?: boolean;
  status?: string;
  readAt?: string | null;
  recipientName?: string | null;
  callerName?: string | null;
  senderName?: string | null;
  participants?: { displayName?: string | null }[];
};
type Account = { id: string; label: string; provider: Provider; status: string };
const campaignList = z.object({ campaigns: z.array(FormCampaignSummarySchema) });
export type CommunicationsPoll = z.infer<typeof FormCampaignSummarySchema>;
type MeetingInvitation = { item: {
  meeting: { title: string; agenda?: string | null; attendanceConfirmationRequired?: boolean; admissionMode?: string | null };
  occurrence: { id: string; startsAt?: string; endsAt?: string | null; status?: string };
} };
const missedStatuses = new Set(["missed", "declined", "busy", "unavailable"]);

export default function NativeWorkHubCommunications({ onNavigate, overviewCounters = false, controls, panel, search, fullscreen, conversationOnly, attentionOnly=false }: {
  onNavigate: (href: string) => void;
  overviewCounters?: boolean;
  controls?: React.ReactNode;
  panel?: (sources: {
    channels: UseQueryResult<CommunicationsChannel[]>;
    polls: UseQueryResult<CommunicationsPoll[]>;
    invitations: UseQueryResult<{ meetings: MeetingInvitation[] }>;
  }) => React.ReactNode;
  search?: string;
  fullscreen?: boolean;
  conversationOnly?: boolean;
  attentionOnly?:boolean;
}) {
  const { i18n } = useTranslation();
  const { height: viewportHeight } = useWindowDimensions();
  const phone = Platform.OS === "ios" ? !Platform.isPad : Platform.OS === "web" && isIPhoneCommunications();
  const es = i18n.language.startsWith("es");
  const c = (english: string, spanish: string) => es ? spanish : english;
  const { user, identity, home, notices } = useWorkHubHomeSources();
  const frame = useWorkHubFullscreen();
  const pollSeen = useCommsSeen(`${user?.id}:${user?.activeMembershipId}`, "polls"), callSeen = useCommsSeen(`${user?.id}:${user?.activeMembershipId}`, "calls");
  const enabled = Boolean(user);
  const hasCompany = Boolean(user?.vendorId || user?.partnerId);
  const channels = useQuery({
    queryKey: ["work-hub", "home-channels", ...identity],
    queryFn: ({ signal }) => apiFetch<CommunicationsChannel[]>("/api/work-hub/channels?limit=100", { signal }),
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
    queryKey: ["work-hub", "form-campaigns", "communications", ...identity],
    queryFn: ({ signal }) => apiFetch<unknown>("/api/work-hub/form-campaigns", { signal }),
    select: value => campaignList.parse(value).campaigns.filter(campaign => campaign.kind === "poll" || campaign.kind === "acknowledgement"),
    enabled: enabled && hasCompany, staleTime: 15000, refetchInterval: 15000, retry: false,
  });
  const invitations = useQuery({
    queryKey: ["work-hub", "communications-meeting-invitations", ...identity],
    queryFn: ({ signal }) => apiFetch<{ meetings: MeetingInvitation[] }>(
      "/api/work-hub/calendar?kind=meetings&start=1970-01-01T00:00:00.000Z&end=2100-01-01T00:00:00.000Z", { signal },
    ),
    enabled: enabled && overviewCounters, staleTime: 30000, refetchInterval: 60000,
  });
  const accounts = useQuery({
    queryKey: ["work-hub", "home-connector-accounts", ...identity],
    queryFn: ({ signal }) => apiFetch<{ accounts: Account[] }>("/api/work-hub/connectors/accounts", { signal }),
    enabled, staleTime: 15000, retry: false,
  });
  const mailAccounts = accounts.data?.accounts.filter(account => account.provider === "gmail" || account.provider === "outlook");
  const emailAccounts = mailAccounts?.filter(account => account.status === "connected") ?? [];
  const inboxes = useQueries({ queries: emailAccounts.map(account => ({
    queryKey: ["work-hub", "home-inbox-count", ...identity, account.id],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiFetch<{ total: number; unread?: number }>(`/api/work-hub/connectors/accounts/${encodeURIComponent(account.id)}/inbox-summary`, { signal }),
    staleTime: 30000, refetchInterval: 60000, retry: false,
  })) });
  const attentionCalendar=useQuery({
    queryKey:["work-hub","communications-attention-calendar",...identity],
    queryFn:({signal})=>apiFetch<{meetings:MeetingInvitation[]}>(`/api/work-hub/calendar?start=${new Date().toISOString()}&end=${new Date(Date.now()+86400000).toISOString()}&workerUserId=${user?.id}`,{signal}),
    enabled:enabled&&overviewCounters,staleTime:30000,refetchInterval:60000,retry:false,
  });
  const attentionMail=useQueries({queries:overviewCounters?emailAccounts.map(account=>({
    queryKey:["work-hub","communications-attention-mail",...identity,account.id],
    queryFn:({signal}:{signal:AbortSignal})=>apiFetch<{items:Message[]}>(`/api/work-hub/connectors/accounts/${encodeURIComponent(account.id)}/messages?folder=${account.provider==='gmail'?'INBOX':'inbox'}&limit=50`,{signal}),
    staleTime:30000,refetchInterval:60000,retry:false,
  })):[]});
  const attention=attentionItems({calls:calls.data,voicemail:voicemail.data,meetings:attentionCalendar.data?.meetings,channels:channels.data,polls:polls.data,notifications:notices.data,
    emails:emailAccounts.map((account,index)=>({account,items:attentionMail[index]?.data?.items??[]}))});
  const attentionPending=[calls,voicemail,attentionCalendar,channels,polls,notices,accounts,...attentionMail].some(source=>source.isPending);
  const attentionFailed=[calls,voicemail,attentionCalendar,channels,polls,notices,accounts,...attentionMail].some(source=>source.isError);
  const openAttention=(item:AttentionItem)=>onNavigate(communicationsAttentionHref(item));
  const allInboxesAvailable = !overviewCounters || mailAccounts?.length === emailAccounts.length;
  const emailTotal = allInboxesAvailable && inboxes.every(inbox => typeof inbox.data?.total === "number")
    ? inboxes.reduce((sum, inbox) => sum + (inbox.data?.total ?? 0), 0)
    : undefined;

  function section(key: CommunicationsCardRow["key"], label: string, records?: TitledRow[], unread?: number): CommunicationsCardRow {
    const view = key === "chats" ? "chat" : key;
    const href = `/work-hub/chat?view=${view}`;
    return {
      key, label, unread, value: records ? String(records.length) : "…",
      empty: records?.length === 0 ? c("No items.", "No hay elementos.") : undefined,
      viewAll: `${c("View all", "Ver todos")} ${label}`,
      onViewAll: () => onNavigate(href),
      items: records?.map((row, index) => ({
        key: String(row.id ?? index),
        title: row.title || row.name || label,
        onPress: () => onNavigate(href + (key === "chats" || key === "channels" ? `&channel=${encodeURIComponent(String(row.id))}` : key === "meetings" && overviewCounters ? `&meeting=${encodeURIComponent(String(row.id))}` : "")),
      })),
    };
  }

  const hasCallHistory = calls.data !== undefined || (overviewCounters && voicemail.data !== undefined);
  const callRows = hasCallHistory ? [...(calls.data ?? []), ...(voicemail.data ?? [])].map(row => ({
    ...row,
    title: row.recipientName || row.callerName || row.senderName ||
      row.participants?.map(person => person.displayName).filter(Boolean).join(", ") || c("Call", "Llamada"),
  })) : undefined;
  const channelRows = channels.data?.filter(row => !isDirectChat(row));
  const chatRows = channels.data?.filter(isDirectChat);
  const unreadMessages = (rows?: CommunicationsChannel[]) => [...new Map(rows?.map(row => [row.id, row])).values()]
    .reduce((sum, row) => sum + Math.max(0, Number(row.unreadCount) || 0), 0);
  const unreadPolls = polls.data?.filter(poll => activeOverviewPoll(poll) && poll.instanceId && !pollSeen.seen.includes(poll.campaignId)).length;
  const unreadCalls = (calls.data?.filter(call => call.incoming && missedStatuses.has(call.status ?? "") && !callSeen.seen.includes(String(call.id))).length ?? 0)
    + (voicemail.data?.filter(mail => !mail.readAt).length ?? 0);
  const unreadTotal = unreadMessages(channels.data) + (unreadPolls ?? 0) + unreadCalls + (notices.data?.filter(notice => !notice.isRead).length ?? 0) + inboxes.reduce((sum, inbox) => sum + (inbox.data?.unread ?? 0), 0);
  useEffect(() => { frame?.setUnread(unreadTotal); }, [frame?.setUnread, unreadTotal]);
  const meetingRows = overviewCounters
    ? invitations.data?.meetings?.map(({ item }) => ({ id: item.occurrence.id, title: item.meeting.title }))
    : home.data?.meetings?.map(({ meeting, occurrence }) => ({ id: occurrence.id, title: meeting?.title }));
  const rows: CommunicationsCardRow[] = [
    section("polls", c("Polls", "Encuestas"), polls.data ?? (hasCompany ? undefined : []), unreadPolls),
    section("channels", c("Channels", "Canales"), channelRows, unreadMessages(channelRows)),
    section("chats", "Chats", chatRows, unreadMessages(chatRows)),
    section("calls", c("Calls", "Llamadas"), callRows, unreadCalls),
    section("meetings", c("Meetings", "Reuniones"), meetingRows),
    section("notifications", c("Notifications", "Notificaciones"), notices.data, notices.data?.filter(notice => !notice.isRead).length),
    { key: "emails", label: c("Emails", "Correos"), value: String(emailTotal ?? "…"), unread: inboxes.reduce((sum, inbox) => sum + (inbox.data?.unread ?? 0), 0),
      viewAll: overviewCounters ? c("View all Emails", "Ver todos los correos") : undefined,
      onViewAll: overviewCounters ? () => onNavigate("/work-hub/chat?view=connected") : undefined },
    ...(overviewCounters?[{key:"attention" as const,label:c("Needs Attention","Requiere atención"),value:attentionPending?"…":String(attention.length),unread:attention.length,
      empty:attentionPending?c("Loading attention items…","Cargando elementos…"):attentionFailed?c("Available communications have no attention items.","Las comunicaciones disponibles no tienen elementos pendientes."):c("Nothing needs your attention right now.","Nada requiere su atención ahora."),
      items:attention.map(item=>({key:item.id,title:item.title,detail:item.reason,onPress:()=>openAttention(item)})),
    }]:[]),
    ...emailAccounts.map((account, index): CommunicationsCardRow => ({
      key: `email:${account.id}`,
      provider: account.provider,
      label: account.label,
      value: String(inboxes[index]?.data?.total ?? "…"),
      onPress: () => onNavigate(`/work-hub/chat?view=connected&accountId=${encodeURIComponent(account.id)}`),
    })),
  ];
  return <HomeCommunicationsCard title={c("Communications", "Comunicaciones")}
    height={panel ? communicationsCardHeight(viewportHeight, phone, fullscreen) : undefined}
    subtitle={c("Stay connected with multi-role communications", "Manténgase conectado con comunicaciones entre roles")}
    rows={rows} overviewCounters={overviewCounters} controls={controls} panel={attentionOnly?<ScrollView accessibilityLabel="Needs Attention items" nestedScrollEnabled style={{flex:1,minHeight:0}} contentContainerStyle={{gap:8}}>{attention.map(item=><Pressable key={item.id} accessibilityRole="link" accessibilityLabel={item.title} onPress={()=>openAttention(item)} style={{minHeight:48,paddingVertical:12,borderTopWidth:1,borderTopColor:"#3a3a3a"}}><Text style={{color:"#ececec",fontWeight:"700"}}>{item.title}</Text><Text style={{color:"#a3a3a3"}}>{item.reason}</Text></Pressable>)}{!attention.length&&<Text style={{color:"#a3a3a3",padding:12}}>{attentionPending?c("Loading attention items…","Cargando elementos…"):c("Nothing needs your attention right now.","Nada requiere su atención ahora.")}</Text>}</ScrollView>:panel?.({ channels, polls, invitations })} search={search} fullscreen={fullscreen} conversationOnly={conversationOnly} />;
}
