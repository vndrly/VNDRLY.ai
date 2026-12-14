import { FullscreenAskV } from "@/components/gate-map-fullscreen-askv";
import CommunicationsHomeSearch from "./communications-home-search";
import { isIPhoneCommunications } from "@/lib/communications-device";
import { MeetingsTree } from "./meetings-tree";
import { CommsUnreadIcon, useCommsSeen } from "./comms-unread-icon";
import { NeedsAttention, type AttentionItem } from "./needs-attention";
import { useAccounts, useInboxCounts, useConnectorScope } from "./connector-client";
import { ConnectedWorkspace, ConnectorTree } from "./connected-workspace";
import type { Selection as ConnectedSelection } from "./connector-client";
import { CardHeading } from "@/components/ui/card-heading";
import { SavedPollsCard } from "./saved-polls-card";
import { NewPoll, PollWorkspace } from "./polls";
import { PollActionButton } from "./form-campaigns";
import { NoteEditor } from "./note-editor";
import { NoteMessage } from "./note-message";
import { ReceiptEditor } from "./receipt-editor";
import { ConversationTitle } from "./conversation-title";
import { ConversationAttachments } from "./conversation-attachments";
import { ConversationTranscript } from "./conversation-transcript";
import { NotificationTree } from "./notification-tree";
import { notificationsApi } from "@/lib/notifications-api";
import { NewChat } from "./new-chat";
import { formatCallTime, WorkHubCalls } from "./calls";
import { callSettingsKey, useCallSettings, type CallSettings } from "./call-settings";
import { NewChannel } from "./new-channel";
import { usePollCampaigns, type PollSummary } from "./use-poll-campaigns";
import { activeOverviewPoll } from "./poll-visibility";
import PollOverviewRow from "./poll-overview-row";
import { ChatParticipants } from "./chat-participants";
import { MessageReactions } from "./message-reactions";
import "./collaboration.css";
import { Fragment, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearch, useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Maximize2, Minimize2, Mail, CalendarDays, Home, MessageSquare, Hash, Star, Search, Users, Folder, StickyNote, ReceiptText, Trash2, ChevronRight, Check, Reply, Pencil, Vote, Plus, Layers3, BellRing, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import {
  canCreateWorkHubChannels,
  canModerateWorkHubMessages,
  commandEnvelope,
  createWorkHubOperationId,
  ownerForUser,
  isWorkHubAdmin,
  isWorkHubReadTimeout,
  workHubRequest,
} from "@/lib/work-hub-client";

import { ProfileActionButton } from "@/components/gate-profile-chrome";
import SphereBackButton from "@/components/sphere-back-button";
import { useHostFullscreen } from "@/components/map-viewport";
import MiniCardDialogContent from "@/components/mini-card-dialog-content";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useHubPreferences } from "./navigation";
import {
  BrandedInput,
  BrandedSelect,
  WorkHubPageHeading,
  WORK_HUB_CARD_CLASS,
} from "./chrome";

type Row = Record<string, any>;
export function conversationCategory(channel: Row): "Channels" | "Chats" {
  if (channel.contextKind === "crew" || String(channel.contextId ?? "").startsWith("group:")) return "Channels";
  return channel.contextKind === "chat" ? "Chats" : "Channels";
}
export function conversationUnreadTotals(channels: Row[], polls: Row[], notifications: Row[], now = Date.now(), additional: { calls?: number; emails?: number; polls?: number; notifications?: number } = {}) {
  const unique = [...new Map(channels.map(channel => [channel.id, channel])).values()];
  const unread = (category: string) => unique.filter(channel => conversationCategory(channel) === category).reduce((sum, channel) => sum + Math.max(0, Number(channel.unreadCount) || 0), 0);
  const counts = {
    Channels: unread("Channels"), Chats: unread("Chats"),
    Polls: polls.filter(poll => poll.instanceId && !poll.completed && poll.state.status === "published" && (!poll.state.deadline || Date.parse(poll.state.deadline) > now)).length,
    Notifications: additional.notifications ?? notifications.filter(notification => !notification.isRead).length,
  };
  return { ...counts, total: counts.Channels + counts.Chats + (additional.polls ?? counts.Polls) + counts.Notifications + (additional.calls ?? 0) + (additional.emails ?? 0) };
}
export function displayMentionText(body: string, people: Row[]) {
  return body.replace(
    /@\[(\d+)\]/g,
    (_match, id: string) =>
      `@${people.find((person) => String(person.userId ?? person.id) === id)?.displayName ?? "teammate"}`,
  );
}
export function HubError({ error }: { error: unknown }) {
  return error && !isWorkHubReadTimeout(error) ? (
    <p role="alert" className="p-3 text-sm text-red-600">
      {error instanceof Error ? error.message : "Request failed"}
    </p>
  ) : null;
}
function useRows(path: string, enabled = true, refetchInterval = 15_000) {
  const { user } = useAuth();
  return useQuery<Row[]>({
    queryKey: ["work-hub", path, user?.userId, user?.activeMembershipId],
    queryFn: () => workHubRequest(path),
    enabled: enabled && !!user,
    refetchInterval,
  });
}

const personRoleLabels: Record<string, string> = {
  admin: "Administrative Team Member",
  member: "Staff",
  office: "Staff",
  ap: "Accounts Payable",
  field_employee: "Field Employee",
  foreman: "Foreman",
  gatekeeper: "Site Security",
  gate_supervisor: "Site Security Supervisor",
  managed_company_manager: "Company Manager",
  asset_manager: "Asset Manager",
  safety_manager: "Safety Manager",
};

export type DirectoryPerson = {
  id: number;
  displayName: string;
  organizationName?: string;
  role?: string;
  operationalRole?: string;
  sameCompany?: boolean;
};

export function directoryRoleLabel(
  person: Omit<DirectoryPerson, "id" | "displayName">,
  sameCompanyFieldEmployeeLabel = personRoleLabels.field_employee,
) {
  const role = person.operationalRole ?? person.role;
  if (!role) return undefined;
  return person.sameCompany && role === "field_employee"
    ? sameCompanyFieldEmployeeLabel
    : personRoleLabels[role];
}

export function PeoplePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [search, setSearch] = useState("");
  const people = useRows(`/people?search=${encodeURIComponent(search)}`);
  return (
    <div className="grid gap-2">
      <BrandedInput
        aria-label="Find a person"
        placeholder="Search people by name or email"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <BrandedSelect
        aria-label="Person"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Select a person</option>
        {people.data?.map(person => (
          <option key={person.id} value={person.id}>
            {[person.displayName, person.organizationName, directoryRoleLabel(person)].filter(Boolean).join(" · ")}
          </option>
        ))}
      </BrandedSelect>
      <HubError error={people.error} />
    </div>
  );
}

const WorkHubFiles = lazy(() => import("./files").then(module => ({ default: module.WorkHubFiles })));

export function CollaborationWorkspace({ chat = false, groupsEmbedded = false, callsList, meetingsPanel, conversationEmbedded = false, dashboard = false, onUnreadTotalChange, abovePanel }: { onUnreadTotalChange?: (count: number) => void; dashboard?: boolean; abovePanel?:ReactNode; chat?: boolean; groupsEmbedded?: boolean; callsList?: ReactNode; meetingsPanel?: ReactNode; conversationEmbedded?: boolean }) {
  const [,navigateAttention]=useLocation();
  const [attentionNotification,setAttentionNotification]=useState<number | undefined>();
  function openAttention(item:AttentionItem){
    if(item.kind==="conversation"){selectConversation(String(item.source.id));return;}
    if(item.kind==="poll"){selectPoll(item.source.campaignId);return;}
    setConnectedActive(false);setChooserOpen(false);setCreateOpen(false);setPollsActive(false);setSelectedPollId("");
    setCallsActive(item.kind==="call"||item.kind==="voicemail");setMeetingsActive(item.kind==="meeting");setNotificationsActive(item.kind==="notification");
    if(item.kind==="notification")setAttentionNotification(item.source.id);
    else navigateAttention(`/work-hub/chat?view=${item.kind==="meeting"?"meetings":"calls"}&${item.kind==="meeting"?"meeting":item.kind==="voicemail"?"voicemailId":"callId"}=${encodeURIComponent(item.source.id)}`);
  }
  const [callsActive, setCallsActive] = useState(() => new URLSearchParams(window.location.search).get("view") === "calls");
  const [meetingsActive, setMeetingsActive] = useState(() => new URLSearchParams(window.location.search).get("view") === "meetings");
  const [pollsActive, setPollsActive] = useState(() => new URLSearchParams(window.location.search).get("view") === "polls");
  const [createOpen, setCreateOpen] = useState(false);
  const pollsOnly = pollsActive && !createOpen;
  const [notificationsActive, setNotificationsActive] = useState(false);
  const connectorScope = useConnectorScope();
  useEffect(() => { setConnectedActive(false); setConnectedSelection(null); }, [connectorScope]);
  const [connectedActive, setConnectedActive] = useState(false);
  const [connectedSelection, setConnectedSelection] = useState<ConnectedSelection | null>(null);
  function selectConnected(value: ConnectedSelection | null) { setConnectedSelection(value); setConnectedActive(true); setChooserOpen(false); setCallsActive(false); setMeetingsActive(false); setPollsActive(false); setNotificationsActive(false); setCreateOpen(false); }
  const [workspaceCategory, setWorkspaceCategory] = useState<"Channels" | "Chats">("Chats");
  const nativePhone = isIPhoneCommunications();
  const [phoneConversationOpen,setPhoneConversationOpen] = useState(() => Boolean(new URLSearchParams(window.location.search).get("channel")));
  const [sidebarVisible, setSidebarVisible] = useState({ Channels: true, Chats: true });
  const categoryList = useRef<HTMLElement | null>(null);
  const [categoryRequest, setCategoryRequest] = useState<{ name: string } | null>(null);
  useEffect(() => {
    if (!categoryRequest || !categoryList.current) return;
    const entries = categoryList.current.querySelectorAll<HTMLDetailsElement>(":scope > details, :scope > div > details");
    for (const entry of entries) {
      const label = Array.from(entry.querySelector(":scope > summary")?.childNodes ?? []).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join("").trim();
      entry.open = label.startsWith(categoryRequest.name);
    }
  }, [categoryRequest]);
  const { user } = useAuth();
  const brand = useBrand();
  const owner = ownerForUser(user);
  const qc = useQueryClient();
  const { preferences, save } = useHubPreferences();
  const personFavorites = useCallSettings(user?.userId, chat && !pollsOnly);
  const favoritesClient = useQueryClient();
  const savePersonFavorite = useMutation({
    mutationFn: (speedDialContact: { id: number; saved: boolean }) =>
      workHubRequest<CallSettings>("/calls/settings", {
        method: "PUT",
        body: JSON.stringify({ speedDialContact }),
      }),
    onSuccess: result => favoritesClient.setQueryData(callSettingsKey(user?.userId), result),
  });
  const renderFavorite = (conversation: Row) => {
    const { id, name, directContactUserId } = conversation;
    const isPerson = Number.isSafeInteger(directContactUserId) && directContactUserId > 0;
    const favorite = isPerson
      ? Boolean(personFavorites.data?.speedDial.includes(directContactUserId))
      : preferences.favorites.includes(id);
    return (
      <button
        type="button"
        className="hub-overview-conversation-favorite"
        aria-label={`${favorite ? "Unfavorite" : "Favorite"} ${name}`}
        aria-pressed={favorite}
        disabled={isPerson ? !personFavorites.data || savePersonFavorite.isPending : save.isPending}
        onClick={() => {
          if (isPerson) {
            savePersonFavorite.mutate({ id: directContactUserId, saved: !favorite });
          } else {
            save.mutate({
              favorites: favorite
                ? preferences.favorites.filter(current => current !== id)
                : [...preferences.favorites, id],
            });
          }
        }}
      >
        <Star aria-hidden="true" />
      </button>
    );
  };
  const channels = useRows("/channels?limit=100", chat && !pollsOnly);
  const crews = useRows("/crews", !pollsOnly);
  const invitations = useRows("/invitations", chat && !pollsOnly);
  const [selected, setSelected] = useState(
    () => new URLSearchParams(window.location.search).get("channel") ?? "",
  );
  const searchParams = useSearch();
  const linkedChannelId = new URLSearchParams(searchParams).get("channel");
  const linkedChannels = useRows("/channels?limit=100", chat && !!linkedChannelId);
  useEffect(() => {
    if (linkedChannelId) setSelected(linkedChannelId);
    else { setSelected(""); setChooserOpen(true); }
  }, [linkedChannelId]);
  const [crew, setCrew] = useState("");
  const [crewEditor, setCrewEditor] = useState<Row | null>(null);
  const [crewName, setCrewName] = useState("");
  const [channelName, setChannelName] = useState("");
  const [memberRole, setMemberRole] = useState("member");
  const crewChannels = useRows(`/crews/${crew}/channels`, false);
  const [search, setSearch] = useState("");
  const [overviewSearchOpen, setOverviewSearchOpen] = useState(false);
  const [name, setName] = useState("");
  const [person, setPerson] = useState(() => chat ? new URLSearchParams(window.location.search).get("person") ?? "" : "");
  const [memberEmail, setMemberEmail] = useState("");
  const [visibility, setVisibility] = useState("crew");
  const [tab, setTab] = useState(() => {
    const tool = new URLSearchParams(window.location.search).get("conversationTool");
    return conversationEmbedded && tool && ["shared", "notes", "receipts", "people"].includes(tool) ? tool : "conversation";
  });
  const linkedReceiptId = new URLSearchParams(searchParams).get("receipt");
  useEffect(() => { if (linkedReceiptId) setTab("receipts"); }, [linkedReceiptId]);
  const [attachment, setAttachment] = useState<{ channelId: string; file: File } | null>(null);
  const [thread, setThread] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Row | null>(null);
  const [createPanel, setCreatePanel] = useState<"channel" | "chat" | "poll" | "call">("chat");
  const [chooserOpen, setChooserOpen] = useState(!linkedChannelId);
  const [controlsExpanded, setControlsExpanded] = useState(true);
  const [commsExpanded, setCommsExpanded] = useState(false);
  useHostFullscreen(commsExpanded, () => setCommsExpanded(false));
  useEffect(() => {
    if (!commsExpanded) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setCommsExpanded(false); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [commsExpanded]);
  const [selectedPollId, setSelectedPollId] = useState("");
  const [selectedPollSnapshot, setSelectedPollSnapshot] = useState<PollSummary>();
  const restoreBeforePoll = useRef<(() => void) | null>(null);
  const pollCampaigns = usePollCampaigns();
  const notifications = useQuery({ queryKey: ["notifications", "list", user?.userId], queryFn: () => notificationsApi.list(), enabled: chat && !!user && !pollsOnly, refetchInterval: 15_000, retry: false });
  const pollSeen = useCommsSeen(String(user?.userId), "polls");
  const [callUnread, setCallUnread] = useState(0);
  const [notificationUnread, setNotificationUnread] = useState<number | null>(null);
  const connectedAccounts = useAccounts(!!user);
  const linkedAccount = connectedAccounts.data?.accounts.find(item => item.id === new URLSearchParams(searchParams).get("accountId"));
  useEffect(() => {
    const params = new URLSearchParams(searchParams);
    const view = params.get("view");
    if (!["meetings", "calls", "polls", "notifications", "channels", "chat", "connected"].includes(view ?? "")) return;
    const account = linkedAccount;
    setConnectedActive(view === "connected");
    setConnectedSelection(account ? { account, kind: "email" } : null);
    setMeetingsActive(view === "meetings"); setCallsActive(view === "calls");
    setPollsActive(view === "polls"); setNotificationsActive(view === "notifications");
    const sampleId=Number(params.get("sampleNotification"));if(view === "notifications" && Number.isSafeInteger(sampleId) && sampleId < 0)setAttentionNotification(sampleId);
    setCreateOpen(false); setChooserOpen(false); setSelectedPollId("");
    if (view === "channels" || view === "chat") setWorkspaceCategory(view === "channels" ? "Channels" : "Chats");
  }, [searchParams, linkedAccount?.id, connectorScope]);
  const inboxCounts = useInboxCounts(connectedAccounts.data?.accounts ?? [], false);
  const activePolls = (pollCampaigns.polls ?? []).filter(p => activeOverviewPoll(p));
  const pollUnread = activePolls.filter(p => p.instanceId && !pollSeen.seen.includes(p.campaignId)).length;
  const unreadCounts = conversationUnreadTotals(channels.data ?? [], pollCampaigns.polls ?? [], notifications.data ?? [], Date.now(), { calls: callUnread, emails: inboxCounts.unread, polls: pollUnread, notifications: notificationUnread ?? undefined });
  useEffect(() => { onUnreadTotalChange?.(unreadCounts.total); }, [onUnreadTotalChange, unreadCounts.total]);
  useEffect(() => {
    if (linkedChannelId) setChooserOpen(false);
  }, [linkedChannelId]);


  const list = !chat && crew ? crewChannels.data : channels.data;
  const active = selected;
  const channel =
    list?.find((c) => c.id === active) ??
    channels.data?.find((c) => c.id === active);
  const channelOwner = channel
    ? { type: channel.ownerOrgType, id: channel.ownerOrgId }
    : owner;
  const messages = useRows(`/channels/${active}/messages`, !!active, 5_000);
  const threadUpdatedAt = thread
    ? messages.data?.find(message => message.id === thread || message.rootMessageId === thread)?.threadUpdatedAt
    : null;
  const notes = useRows(`/channels/${active}/notes`, !!active);
  const members = useRows(`/channels/${active}/members`, !!active);
  const crewMembers = useRows(`/crews/${crew}/members`, !chat && !!crew);
  const body = drafts[active] ?? preferences.drafts[active] ?? "";
  const desktopConversation = conversationEmbedded ? (window as Window & { chrome?: { webview?: {
    postMessage(value: object): void;
    addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
    removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  } } }).chrome?.webview : undefined;
  useEffect(() => {
    if (!desktopConversation || !active) return;
    const receive = (event: MessageEvent) => {
      if (event.data?.type === "conversation-draft" && event.data.channel === active && typeof event.data.body === "string")
        setDrafts(d => ({ ...d, [active]: event.data.body }));
    };
    desktopConversation.addEventListener("message", receive);
    desktopConversation.postMessage({ type: "conversation-ready", channel: active });
    return () => desktopConversation.removeEventListener("message", receive);
  }, [desktopConversation, active]);
  useEffect(() => {
    if (channel?.name) desktopConversation?.postMessage({ type: "conversation-title-changed", channel: active, name: channel.name });
  }, [desktopConversation, active, channel?.name]);
  const canManageCrew = ["admin", "owner"].includes(
    crews.data?.find((c) => c.id === crew)?.role,
  );
  const canManageChannel =
    isWorkHubAdmin(user) ||
    canManageCrew ||
    channel?.createdById === user?.userId ||
    members.data?.some(
      (member) => member.userId === user?.userId && member.mode === "owner",
    );
  const canAdministerChannels = isWorkHubAdmin(user);
  const canCreateChannels = canCreateWorkHubChannels(user);
  const canModerateMessages = canModerateWorkHubMessages(user);
  const retryOperations = useRef(new Map<string, string>());
  const mutation = useMutation({
    mutationFn: async ({
      path,
      method = "POST",
      data,
    }: {
      path: string;
      method?: string;
      data: unknown;
    }) => {
      const { operationId: _discarded, ...payload } = data as Row;
      const key = `${method}:${path}:${JSON.stringify(payload)}`;
      if (!retryOperations.current.has(key))
        retryOperations.current.set(key, createWorkHubOperationId());
      const result = await workHubRequest<Row>(path, {
        method,
        body: JSON.stringify({
          ...payload,
          operationId: retryOperations.current.get(key),
        }),
      });
      retryOperations.current.delete(key);
      return result;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["work-hub"] });
    },
  });
  useEffect(() => {
    setThread(null);
    setEditing(null);
  }, [active]);
  useEffect(() => {
    if (!active || !messages.data?.[0]?.id) return;
    void workHubRequest(`/channels/${active}/read-cursor`, {
      method: "PUT",
      body: JSON.stringify({ lastMessageId: messages.data[0].id }),
    }).catch(() => undefined);
  }, [active, messages.data?.[0]?.id]);
  async function send() {
    if (!channelOwner || !body.trim()) return;
    await mutation.mutateAsync({
      path: `/channels/${active}/messages${editing ? `/${editing.id}` : ""}`,
      method: editing ? "PATCH" : "POST",
      data: commandEnvelope(
        channelOwner,
        {
          body,
          mentionUserIds: [],
          ...(thread && !editing
            ? { rootMessageId: thread, parentMessageId: thread }
            : {}),
        },
        undefined,
        editing?.version,
      ),
    });
    setDrafts((d) => ({ ...d, [active]: "" }));
    desktopConversation?.postMessage({ type: "conversation-draft-changed", channel: active, body: "" });
    setEditing(null);
    save.mutate({ drafts: { ...preferences.drafts, [active]: "" } });
  }
  function selectConversation(channelId: string) {
    if(nativePhone)setPhoneConversationOpen(true);
    setConnectedActive(false);
    setPollsActive(false); setNotificationsActive(false);
    const selectedConversation = list?.find(c => c.id === channelId);
    if (selectedConversation) setWorkspaceCategory(conversationCategory(selectedConversation));
    setConnectedActive(false); setCallsActive(false); setMeetingsActive(false);
    setTab("conversation");
    setSelected(channelId);
    setSelectedPollId("");
    setChooserOpen(false);
    setCreateOpen(false);
    save.mutate({ lastConversationId: channelId });
  }
  function selectPoll(campaignId: string) {
    if (!selectedPollId) {
      restoreBeforePoll.current = createOpen ? null : () => {
        setConnectedActive(connectedActive);
        setCallsActive(callsActive);
        setMeetingsActive(meetingsActive);
        setPollsActive(pollsActive);
        setNotificationsActive(notificationsActive);
        setChooserOpen(chooserOpen);
      };
    }
    pollSeen.markSeen(campaignId);
    setConnectedActive(false); setCallsActive(false); setMeetingsActive(false);
    setPollsActive(true); setNotificationsActive(false);
    setSelectedPollId(campaignId);
    setSelectedPollSnapshot(pollCampaigns.polls?.find(poll => poll.campaignId === campaignId));
    setChooserOpen(false);
    setCreateOpen(false);
  }

  function closePoll() {
    setSelectedPollId("");
    restoreBeforePoll.current?.();
    restoreBeforePoll.current = null;
  }
  const pollBackAction = <PollActionButton aria-label="Back from poll detail" onClick={closePoll}>Back</PollActionButton>;
  const visible = list?.filter(
    (c) =>
      `${c.name}`.toLowerCase().includes(search.toLowerCase()),
  );
  const visiblePolls = (pollCampaigns.polls ?? []).filter(
    (poll) => poll.title.toLowerCase().includes(search.toLowerCase()),
  );
  const overviewPolls = visiblePolls.filter(poll => activeOverviewPoll(poll));
  const selectedPoll = pollCampaigns.polls?.find(
    (poll) => poll.campaignId === selectedPollId,
  ) ?? (selectedPollSnapshot?.campaignId === selectedPollId ? selectedPollSnapshot : undefined);
  const shownMessages = [...(messages.data ?? [])]
    .reverse()
    .filter((m) =>
      thread ? m.id === thread || m.rootMessageId === thread : !m.rootMessageId,
    );
  if (!chat) {
    return (
      <section className="hub-chat-page hub-groups-page w-full space-y-4 p-4" data-testid="work-hub-channels">
        {!groupsEmbedded && <WorkHubPageHeading
          module="channels"
          title="Groups"
          backFallbackHref="/"
          description="Create groups, assign members and owners, and manage each group lifecycle."
          compact
        />}
        <section
          id="manage-groups"
          role="region"
          aria-label="Manage groups"
          data-work-hub-card
          className={`grid w-full gap-4 p-4 md:p-6 ${WORK_HUB_CARD_CLASS}`}
        >
          <div className="hub-manage-groups-heading"><Users aria-hidden="true" /><h2>Manage Groups</h2></div>
          <div className="hub-group-create-row">
            <BrandedInput
              aria-label="New group name"
              placeholder="New group name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {isWorkHubAdmin(user) && (
              <ProfileActionButton
                disabled={!name.trim() || !owner || mutation.isPending}
                onClick={() =>
                  mutation
                    .mutateAsync({ path: "/crews", data: { owner, name } })
                    .then(() => setName(""))
                    .catch(() => undefined)
                }
              >
                Create Group
              </ProfileActionButton>
            )}
          </div>
          <div className="hub-group-list">
            {crews.data?.map((item) => (
              <ProfileActionButton
                key={item.id}
                type="button"
                aria-label={`Edit ${item.name}`}
                className="hub-group-card justify-start text-left text-sm"
                onClick={() => {
                  setCrew(item.id);
                  setCrewEditor(item);
                  setCrewName(item.name);
                }}
              >
                {item.name}
              </ProfileActionButton>
            ))}
            {!crews.isLoading && !crews.data?.length && (
              <p data-communications-notice className="text-sm text-muted-foreground">No groups have been created yet.</p>
            )}
          </div>
          <HubError error={crews.error ?? mutation.error} />
        </section>
        <Dialog
          open={Boolean(crewEditor)}
          onOpenChange={(open) => {
            if (!open) setCrewEditor(null);
          }}
        >
          {crewEditor && (
            <MiniCardDialogContent
              icon={Users}
              label={`Edit ${crewEditor.name}`}
              definition="Rename this group, manage member roles, archive it, or delete it."
              iconColor="var(--brand-primary)"
              className="hub-groups-dialog hub-form-dialog max-h-[86vh] sm:max-w-2xl"
            >
              <section className="grid gap-3 rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-4">
                <label className="text-sm font-semibold" htmlFor="group-name">Group name</label>
                <BrandedInput
                  id="group-name"
                  aria-label="Group name"
                  value={crewName}
                  onChange={(event) => setCrewName(event.target.value)}
                />
                <ProfileActionButton
                  disabled={!crewName.trim() || mutation.isPending}
                  onClick={() =>
                    mutation
                      .mutateAsync({
                        path: `/crews/${crewEditor.id}`,
                        method: "PATCH",
                        data: { name: crewName },
                      })
                      .then(() => setCrewEditor({ ...crewEditor, name: crewName }))
                      .catch(() => undefined)
                  }
                >
                  Save group name
                </ProfileActionButton>
              </section>
              <section data-card-layout className="grid gap-3 rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-4">
                <CardHeading as="h3" className="font-semibold">Members and owners</CardHeading>
                {crewMembers.data?.map((member) => (
                  <div key={member.userId} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_150px] sm:items-center">
                    <span className="text-sm">{member.displayName}</span>
                    <BrandedSelect
                      aria-label={`Role for ${member.displayName}`}
                      value={member.mode}
                      onChange={(event) =>
                        mutation.mutate({
                          path: `/crews/${crewEditor.id}/members`,
                          data: { userId: Number(member.userId), mode: event.target.value },
                        })
                      }
                    >
                      <option value="member">Member</option>
                      <option value="owner">Owner</option>
                    </BrandedSelect>
                    <ProfileActionButton
                      className="hub-group-destructive"
                      aria-label={`Remove ${member.displayName}`}
                      disabled={mutation.isPending}
                      onClick={() =>
                        mutation.mutate({
                          path: `/crews/${crewEditor.id}/members/${member.userId}`,
                          method: "DELETE",
                          data: {},
                        })
                      }
                    >
                      Remove member
                    </ProfileActionButton>
                  </div>
                ))}
                <PeoplePicker value={person} onChange={setPerson} />
                <BrandedSelect
                  aria-label="New member role"
                  value={memberRole}
                  onChange={(event) => setMemberRole(event.target.value)}
                >
                  <option value="member">Member</option>
                  <option value="owner">Owner</option>
                </BrandedSelect>
                <ProfileActionButton
                  disabled={!person || mutation.isPending}
                  onClick={() =>
                    mutation.mutate({
                      path: `/crews/${crewEditor.id}/members`,
                      data: { userId: Number(person), mode: memberRole },
                    })
                  }
                >
                  Add or update member
                </ProfileActionButton>
              </section>
              {isWorkHubAdmin(user) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <ProfileActionButton
                    disabled={mutation.isPending}
                    onClick={() =>
                      mutation
                        .mutateAsync({ path: `/crews/${crewEditor.id}/archive`, data: {} })
                        .then(() => { setCrewEditor(null); setCrew(""); })
                        .catch(() => undefined)
                    }
                  >
                    Archive group
                  </ProfileActionButton>
                  <ProfileActionButton
                    className="hub-group-destructive"
                    disabled={mutation.isPending}
                    onClick={() => {
                      if (window.confirm("Delete this group? It will be removed from active group lists. Its audit history will be retained."))
                        mutation
                          .mutateAsync({ path: `/crews/${crewEditor.id}`, method: "DELETE", data: {} })
                          .then(() => { setCrewEditor(null); setCrew(""); })
                          .catch(() => undefined);
                    }}
                  >
                    Delete group
                  </ProfileActionButton>
                </div>
              )}
              <HubError error={mutation.error} />
            </MiniCardDialogContent>
          )}
        </Dialog>
      </section>
    );
  }
  return (
    <section aria-label={dashboard ? "Communications" : undefined} className={`hub-chat-page hub-communications-page${conversationEmbedded ? " hub-native-conversation" : ""}`} data-iphone={nativePhone} data-phone-conversation={nativePhone && !connectedActive && !chooserOpen && !meetingsActive && !pollsActive && !notificationsActive && !selectedPollId && !callsActive && !createOpen ? phoneConversationOpen ? "detail" : "list" : undefined} data-testid={chat ? "work-hub-chat" : "work-hub-channels"}>
      {!dashboard && <WorkHubPageHeading module="chat" title="Communications" compact actions={<span className="hub-new-message-total" aria-live="polite"><MessageSquare aria-hidden="true" /><strong>{unreadCounts.total} New Messages</strong></span>} />}
      {abovePanel}
      <div className="hub-conversation-layout" data-controls-collapsed={!controlsExpanded}>
      <aside
        aria-label="Communications panel"
        data-fullscreen={commsExpanded}
        data-work-hub-card
        className="hub-conversations-panel"
        style={{ paddingTop: "8px", paddingLeft: "8px", paddingBottom: connectedActive && (!connectedSelection || connectedSelection.kind === "email") ? undefined : "9.6px" }}
      >
        {commsExpanded && <header className="hub-comms-fullscreen-assistant" aria-label="Communications fullscreen header">
          <CardHeading as="h2" icon={<MessageSquare aria-hidden="true" />}>Communications</CardHeading>
          <FullscreenAskV />
        </header>}
        <div
          className="hub-conversation-header"
          style={{ position: "absolute", top: "8px", left: "8px", right: "16px", zIndex: 20 }}
        >
          <button
            type="button"
            className="hub-conversation-drawer-toggle"
            aria-expanded={controlsExpanded}
            aria-label={controlsExpanded ? "Collapse conversation controls" : "Expand conversation controls"}
            title={controlsExpanded ? "Collapse conversation controls" : "Expand conversation controls"}
            onClick={() => {
              setControlsExpanded((expanded) => !expanded);
            }}
          >
            <SphereBackButton size={40} overlay={<Layers3 className="lucide-layers-3 hub-icon-medium" />} />
          </button>
          {(
            <div
              role="toolbar"
              style={{ display: controlsExpanded ? undefined : "none" }}
              aria-label="Conversation controls drawer"
              aria-orientation="horizontal"
              className="hub-conversation-drawer"
            >
              <div className="hub-conversation-toolbar-group">
                <button type="button" className="hub-conversation-tool hub-category-tool" aria-label="Home" title="Home"
                  onClick={() => {
                    setConnectedActive(false); setCallsActive(false); setMeetingsActive(false);
                    setPollsActive(false); setNotificationsActive(false);
                    setSelectedPollId("");
                    setSelected("");
                    setSearch("");
                    setCreateOpen(false);
                    setTab("conversation");
                    setChooserOpen(true);
                    setCategoryRequest({ name: "Home" });
                  }}>
                  <Home className="hub-icon-medium" aria-hidden="true" />
                </button>
                <button type="button" className="hub-conversation-tool hub-category-tool" aria-label="Email" title="Email" onClick={() => selectConnected(nativePhone && connectedSelection?.kind === "email" ? connectedSelection : null)}><Mail className="hub-icon-medium" /></button>
                {([["Polls", Vote], ["Channels", Hash], ["Chats", MessageSquare], ["Meetings", CalendarDays], ["Notifications", BellRing]] as const).map(([name, Icon]) => (
                  <Fragment key={name}>
                  {chat && name === "Meetings" && <div id="conversation-calls-toolbar" className="flex items-center" />}
                  <button type="button" className="hub-conversation-tool hub-category-tool" aria-label={name} title={name}
                    onClick={() => {
                      setConnectedActive(false); setCallsActive(false); setMeetingsActive(false);
                      setMeetingsActive(name === "Meetings");
                      setPollsActive(name === "Polls");
                      setNotificationsActive(name === "Notifications");
                      setSelectedPollId("");
                      setChooserOpen(false);
                      if (name === "Chats" || name === "Channels") {
                        if(nativePhone)setPhoneConversationOpen(false);
                        setWorkspaceCategory(name);
                        if (channel && conversationCategory(channel) !== name) setSelected("");
                      }
                      setCreateOpen(false);
                      setTab("conversation");
                      setCategoryRequest({ name });
                    }}>
                    <Icon className="hub-icon-medium" aria-hidden="true" />
                  </button>
                  </Fragment>
                ))}
                <button
                  type="button"
                  className="hub-conversation-tool hub-category-tool"
                  aria-label="Create new"
                  title="Create new"
                  aria-expanded={createOpen}
                  onClick={() => {
                    setConnectedActive(false); setCallsActive(false); setMeetingsActive(false);
                    setCreateOpen((open) => !open);
                    setChooserOpen(false);
                    setTab("conversation");
                  }}
                >
                  <Plus className="hub-icon-medium" aria-hidden="true" />
                </button>
{active && (
                  <button
                    type="button"
                    role="tab"
                    className="hub-conversation-tool"
                    aria-label={channel?.contextKind === "chat" ? "People" : "People and groups"}
                    title={channel?.contextKind === "chat" ? "People" : "People and groups"}
                    aria-selected={tab === "people"}
                    onClick={() => {
                      setChooserOpen(false);
                      setCreateOpen(false);
                      setTab((current) => current === "people" ? "conversation" : "people");
                    }}
                  >
                    <Users className="hub-icon-small" aria-hidden="true" />
                  </button>
                )}
                {active && channel?.contextKind !== "chat" && canAdministerChannels && (
                  <button
                    type="button"
                    className="hub-conversation-tool"
                    aria-label="Delete channel"
                    title="Delete channel"
                    disabled={mutation.isPending}
                    onClick={() => {
                      if (!window.confirm("Delete this channel? It will be removed from participant views. Audit history is retained.")) return;
                      mutation
                        .mutateAsync({
                          path: `/channels/${active}`,
                          method: "DELETE",
                          data: commandEnvelope(channelOwner!, {}),
                        })
                        .then(() => {
                          setSelected("");
                          setChooserOpen(true);
                          save.mutate({ lastConversationId: null });
                        })
                        .catch(() => undefined);
                    }}
                  >
                    <Trash2 className="hub-icon-small" aria-hidden="true" />
                  </button>
                )}
              </div>
              {active && (
                <>
                  <div
                    role="separator"
                    aria-label="Conversation control groups"
                    aria-orientation="vertical"
                    className="hub-conversation-tool-divider"
                  />
                  <div className="hub-conversation-toolbar-group">
                    <ConversationTranscript key={active} channelId={active} autoDownload={conversationEmbedded && new URLSearchParams(window.location.search).get("conversationTool") === "transcript"} />
                    <div className="hub-conversation-toolbar-group" role="tablist" aria-label="Conversation tools">
                      {([{ id: "conversation", label: "History", icon: MessageSquare }, { id: "shared", label: "Files", icon: Folder },
                        { id: "notes", label: "Notes", icon: StickyNote }, { id: "receipts", label: "Receipts", icon: ReceiptText }]).map(({ id, label, icon: Icon }) => (
                        <button key={id} type="button" role="tab" aria-label={label} title={label} aria-selected={tab === id}
                          className="hub-conversation-tool" onClick={() => {
                            setChooserOpen(false);
                            setCreateOpen(false);
                            setTab((current) => current === id ? "conversation" : id);
                          }}>
                          <Icon className="hub-icon-small" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
          {chooserOpen && <button type="button" className="hub-conversation-tool hub-conversation-global-search group"
            aria-label={overviewSearchOpen ? "Hide Work Hub search" : "Show Work Hub search"}
            title={overviewSearchOpen ? "Hide Work Hub search" : "Search Work Hub"}
            aria-expanded={overviewSearchOpen} aria-controls="comms-overview-search"
            onClick={() => setOverviewSearchOpen(open => !open)}>
            <SphereBackButton size={32} backStyle overlay={<Search className="hub-icon-medium" />} />
          </button>}
          <button type="button" className="hub-conversation-tool hub-conversation-fullscreen group" aria-label={commsExpanded ? "Exit full screen" : "Expand Communications to full screen"} title={commsExpanded ? "Exit full screen" : "Expand Communications to full screen"} aria-pressed={commsExpanded} onClick={() => setCommsExpanded(value => !value)}>
            <SphereBackButton size={32} backStyle overlay={commsExpanded ? <Minimize2 className="hub-icon-medium" /> : <Maximize2 className="hub-icon-medium" />} />
          </button>
        </div>
        {!chat && (
          <>
            <section data-card-layout
              role="region"
              aria-label="Manage crews and channels"
              className="grid gap-3 rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-3"
            >
              <CardHeading as="h2" className="text-sm font-semibold">Manage Crews & channels</CardHeading>
              <BrandedSelect
                aria-label="Manage selected crew"
                value={crew}
                onChange={(event) => {
                  const crewId = event.target.value;
                  const selectedCrew = crews.data?.find((item) => item.id === crewId) ?? null;
                  setCrew(crewId);
                  setSelected("");
                  setCrewEditor(selectedCrew);
                  setCrewName(selectedCrew?.name ?? "");
                }}
              >
                <option value="">Select a crew to manage</option>
                {crews.data?.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </BrandedSelect>
              <BrandedInput
                aria-label="New crew name"
                placeholder="New crew name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              {isWorkHubAdmin(user) && (
                <ProfileActionButton
                  color="blue"
                  disabled={!name.trim() || !owner || mutation.isPending}
                  onClick={() =>
                    mutation
                      .mutateAsync({ path: "/crews", data: { owner, name } })
                      .then(() => setName(""))
                      .catch(() => undefined)
                  }
                >
                  Create Crew
                </ProfileActionButton>
              )}
              <div className="grid gap-2">
                {crews.data?.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`Edit ${item.name}`}
                    className="rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-3 text-left text-sm font-semibold hover:bg-[color-mix(in_srgb,var(--brand-primary)_10%,white)]"
                    onClick={() => {
                      setCrew(item.id);
                      setSelected("");
                      setCrewEditor(item);
                      setCrewName(item.name);
                    }}
                  >
                    {item.name}
                  </button>
                ))}
                {!crews.isLoading && !crews.data?.length && (
                  <p data-communications-notice className="text-sm text-muted-foreground">No crews have been created yet.</p>
                )}
              </div>
            </section>
            <Dialog open={Boolean(crewEditor)} onOpenChange={(open) => { if (!open) setCrewEditor(null); }}>
              {crewEditor && (
                <MiniCardDialogContent
                  icon={Users}
                  label={`Edit ${crewEditor.name}`}
                  definition="Rename this crew, manage its channels and member roles, or archive or delete it."
                  iconColor="var(--brand-primary)"
                  className="hub-groups-dialog hub-form-dialog max-h-[86vh] sm:max-w-2xl"
                >
                  <section className="grid gap-3 rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-4">
                    <label className="text-sm font-semibold" htmlFor="crew-name">Crew name</label>
                    <BrandedInput id="crew-name" aria-label="Crew name" value={crewName} onChange={(event) => setCrewName(event.target.value)} />
                    <ProfileActionButton
                      color="blue"
                      disabled={!crewName.trim() || mutation.isPending}
                      onClick={() => mutation.mutateAsync({ path: `/crews/${crewEditor.id}`, method: "PATCH", data: { name: crewName } }).then(() => setCrewEditor({ ...crewEditor, name: crewName })).catch(() => undefined)}
                    >
                      Save crew name
                    </ProfileActionButton>
                  </section>

                  <section data-card-layout className="grid gap-3 rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-4">
                    <CardHeading as="h3" className="font-semibold">Channels</CardHeading>
                    {crewChannels.data?.map((item) => (
                      <button key={item.id} type="button" className="rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-3 text-left" onClick={() => { setSelected(item.id); setCrewEditor(null); }}>{item.name}</button>
                    ))}
                    {!crewChannels.data?.length && <p data-communications-notice className="text-sm text-muted-foreground">No channels in this crew.</p>}
                    {canAdministerChannels && (
                      <>
                    <BrandedInput aria-label="New channel name" placeholder="New channel name" value={channelName} onChange={(event) => setChannelName(event.target.value)} />
                    <BrandedSelect aria-label="Channel visibility" value={visibility} onChange={(event) => setVisibility(event.target.value)}>
                      <option value="crew">Entire Crew</option>
                      <option value="private">Private</option>
                      <option value="shared">Shared</option>
                    </BrandedSelect>
                    <ProfileActionButton color="blue" disabled={!channelName.trim() || mutation.isPending} onClick={() => mutation.mutateAsync({ path: `/crews/${crewEditor.id}/channels`, data: { name: channelName, visibility } }).then(() => setChannelName("")).catch(() => undefined)}>Add channel</ProfileActionButton>
                      </>
                    )}
                  </section>

                  <section data-card-layout className="grid gap-3 rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-4">
                    <CardHeading as="h3" className="font-semibold">Members and roles</CardHeading>
                    {crewMembers.data?.map((member) => (
                      <div key={member.userId} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_150px] sm:items-center">
                        <span className="text-sm">{member.displayName}</span>
                        <BrandedSelect aria-label={`Role for ${member.displayName}`} value={member.mode} onChange={(event) => mutation.mutate({ path: `/crews/${crewEditor.id}/members`, data: { userId: Number(member.userId), mode: event.target.value } })}>
                          <option value="member">Member</option>
                          <option value="owner">Owner</option>
                        </BrandedSelect>
                        <ProfileActionButton
                          color="red"
                          aria-label={`Remove ${member.displayName}`}
                          disabled={mutation.isPending}
                          onClick={() => mutation.mutate({ path: `/crews/${crewEditor.id}/members/${member.userId}`, method: "DELETE", data: {} })}
                        >
                          Remove member
                        </ProfileActionButton>
                      </div>
                    ))}
                    <PeoplePicker value={person} onChange={setPerson} />
                    <BrandedSelect aria-label="New member role" value={memberRole} onChange={(event) => setMemberRole(event.target.value)}>
                      <option value="member">Member</option>
                      <option value="owner">Owner</option>
                    </BrandedSelect>
                    <ProfileActionButton color="blue" disabled={!person || mutation.isPending} onClick={() => mutation.mutate({ path: `/crews/${crewEditor.id}/members`, data: { userId: Number(person), mode: memberRole } })}>Add or update member</ProfileActionButton>
                  </section>

                  {isWorkHubAdmin(user) && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <ProfileActionButton color="brand" disabled={mutation.isPending} onClick={() => mutation.mutateAsync({ path: `/crews/${crewEditor.id}/archive`, data: {} }).then(() => { setCrewEditor(null); setCrew(""); }).catch(() => undefined)}>Archive crew</ProfileActionButton>
                      <ProfileActionButton color="red" disabled={mutation.isPending} onClick={() => { if (window.confirm("Delete this crew? It will be removed from active crew lists. Its audit history will be retained.")) mutation.mutateAsync({ path: `/crews/${crewEditor.id}`, method: "DELETE", data: {} }).then(() => { setCrewEditor(null); setCrew(""); }).catch(() => undefined); }}>Delete crew</ProfileActionButton>
                    </div>
                  )}
                  <HubError error={mutation.error} />
                </MiniCardDialogContent>
              )}
            </Dialog>
          </>
        )}
        {createOpen && (
        <section
          role="region"
          aria-label="Create a channel, chat, or poll"
          className="hub-create-panel"
        >
          <div className="hub-create-heading">
            <p className="text-sm font-semibold">Create New</p>
          </div>
          <div className="hub-create-tabs" role="tablist" aria-label="Create new">
            {(["poll", "channel", "chat", "call"] as const).map((kind) => {
              const disabled = kind === "channel" && !canCreateChannels;
              return (
                <ProfileActionButton
                  key={kind}
                  type="button"
                  role="tab"
                  disabled={disabled}
                  aria-selected={createPanel === kind}
                  className="hub-create-tab"
                  title={disabled ? "Only an administrator or office user can create channels" : undefined}
                  onClick={() => setCreatePanel(kind)}
                >
                  {kind[0].toUpperCase() + kind.slice(1)}
                </ProfileActionButton>
              );
            })}
          </div>
          <div
            role="tabpanel"
            aria-label={`New ${createPanel}`}
            className="hub-create-content"
          >
            {createPanel === "call" && <WorkHubCalls embedded dialOnly />}
            {createPanel === "channel" && canCreateChannels && (
              <NewChannel onCreated={id => { setWorkspaceCategory("Channels"); selectConversation(id); }} onCancel={() => {
                setCreateOpen(false);
                setChooserOpen(true);
                setTab("conversation");
              }} />
            )}
            {createPanel === "chat" && (
              <NewChat onCreated={id => { setWorkspaceCategory("Chats"); selectConversation(id); }} onCancel={() => {
                setCreateOpen(false);
                setChooserOpen(true);
                setTab("conversation");
              }} />
            )}
            {createPanel === "poll" && (
              <Suspense fallback={null}><NewPoll
                onCancel={() => { setCreateOpen(false); setChooserOpen(true); }}
                onCreated={selectPoll}
              /></Suspense>
            )}
            {createPanel === "chat" && invitations.data
              ?.filter(
                (invitation) =>
                  invitation.status === "pending" &&
                  invitation.recipientUserId === user?.userId,
              )
              .map((invitation) => (
                <div key={invitation.id} className="rounded border p-2 text-sm">
                  Chat invitation from {invitation.senderName ?? `user ${invitation.senderUserId}`}
                  <div className="mt-2 flex gap-2">
                    {[true, false].map((accept) => (
                      <ProfileActionButton
                        key={String(accept)}
                        color={accept ? "green" : "red"}
                        onClick={() =>
                          mutation.mutate({
                            path: `/invitations/${invitation.id}/respond`,
                            data: { accept },
                          })
                        }
                      >
                        {accept ? "Accept" : "Decline"}
                      </ProfileActionButton>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        </section>
        )}
        <HubError error={mutation.error ?? save.error} />
      <main
        aria-label="Selected conversation workspace"
        className="hub-selected-workspace"
        data-chat-split={!nativePhone && !connectedActive && !chooserOpen && !meetingsActive && !pollsActive && !notificationsActive && !selectedPollId && !callsActive && sidebarVisible[workspaceCategory]}
        style={{ visibility: createOpen ? "hidden" : undefined }}
      >
        {!connectedActive && !chooserOpen && !meetingsActive && !pollsActive && !notificationsActive && !selectedPollId && !callsActive && (nativePhone || sidebarVisible[workspaceCategory]) && <nav aria-label={workspaceCategory === "Channels" ? "Channel list" : "Chat list"} className="hub-chat-sidebar">
          <h2 className="mb-3">{workspaceCategory}</h2>
          <ConnectorTree kind={workspaceCategory === "Chats" ? "chats" : "channels"} onSelect={selectConnected} />
          <BrandedInput aria-label={`Search ${workspaceCategory.toLowerCase()}`} placeholder={`Search ${workspaceCategory.toLowerCase()}`} value={search} onChange={event => setSearch(event.target.value)} />
          {visible?.filter(c => conversationCategory(c) === workspaceCategory).map(c => (
            workspaceCategory === "Channels" ? (
              <button
                key={c.id}
                type="button"
                className="hub-chat-list-item hub-channel-list-item"
                aria-label={String(c.name)}
                data-selected={active === c.id}
                aria-current={active === c.id ? "true" : undefined}
                onClick={() => selectConversation(c.id)}
              >
                <Hash aria-hidden="true" />
                <span className="hub-conversation-list-copy"><span className="hub-conversation-list-title"><span>{c.name}</span><small>{Number(c.unreadCount ?? 0)} unread</small></span><small className="hub-conversation-last-poster">{c.lastMessageAuthorName || "No messages yet"}</small></span>
              </button>
            ) : (
              <div key={c.id} className="hub-chat-sidebar-row">
                {renderFavorite(c)}
                <button
                  type="button"
                  className="hub-chat-list-item hub-chat-sidebar-name"
                  aria-label={String(c.name)}
                  data-selected={active === c.id}
                  aria-current={active === c.id ? "true" : undefined}
                  onClick={() => selectConversation(c.id)}
                >
                  <span className="hub-conversation-list-copy"><span className="hub-conversation-list-title"><span>{c.name}</span><small>{Number(c.unreadCount ?? 0)} unread</small></span><small className="hub-conversation-last-poster">{c.lastMessageAuthorName || "No messages yet"}</small></span>
                </button>
              </div>
            )
          ))}
          {!visible?.some(c => conversationCategory(c) === workspaceCategory) && <p data-communications-notice className="hub-chat-list-empty">No {workspaceCategory.toLowerCase()} in this view.</p>}
        </nav>}
        <div className="hub-conversation-active" style={{ display: callsActive || meetingsActive ? "none" : undefined }}>
        {connectedActive ? <ConnectedWorkspace compact={!commsExpanded} selection={connectedSelection} onSelect={selectConnected} onBack={() => { setConnectedActive(false); if(nativePhone && connectedSelection && connectedSelection.kind !== "email") {setChooserOpen(false);setPhoneConversationOpen(false);setWorkspaceCategory(connectedSelection.kind === "channels" ? "Channels" : "Chats");}else setChooserOpen(true); }} /> : notificationsActive && !chooserOpen ? (
          <section aria-label="Notifications panel" className="hub-notifications-pane">
            <NotificationTree standalone initialSelectedId={attentionNotification} onUnreadChange={setNotificationUnread} />
          </section>
        ) : pollsActive && !chooserOpen && !selectedPollId ? (
          <section aria-label="Polls panel" className="hub-poll-workspace hub-saved-polls">
            <SavedPollsCard polls={visiblePolls} search={search} onSearch={setSearch} onSelect={selectPoll}>
              <HubError error={pollCampaigns.query.error} />
              {pollCampaigns.polls !== undefined && visiblePolls.length === 0 && <p data-communications-notice className="hub-saved-poll-status">No saved polls or policies in this view.</p>}
            </SavedPollsCard>
          </section>
        ) : chooserOpen ? (
          <section aria-label="Channel content" data-work-hub-card className="hub-conversation-browser-frame">
        <section role="region" aria-label="Conversation chooser" className="hub-conversation-chooser-card">
          <div className="hub-conversation-chooser-scroll">
            {overviewSearchOpen && <div id="comms-overview-search" className="relative">
              <CommunicationsHomeSearch />
            </div>}
        {!chat && (
          <BrandedSelect
            aria-label="Crew"
            value={crew}
            onChange={(e) => {
              const crewId = e.target.value;
              const selectedCrew = crews.data?.find((item) => item.id === crewId) ?? null;
              setCrew(crewId);
              setSelected("");
              setCrewEditor(selectedCrew);
              setCrewName(selectedCrew?.name ?? "");
            }}
          >
            <option value="">All channels</option>
            {crews.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </BrandedSelect>
        )}
        <HubError error={channels.error ?? crews.error} />
        <nav ref={categoryList} aria-label="Communications">
          <details className="hub-conversation-category">
            <summary>
              <CommsUnreadIcon count={pollUnread} label="polls"><Vote className="hub-poll-overview-icon" aria-hidden="true" /></CommsUnreadIcon>
              Polls
              <span aria-label="Total polls">{activePolls.length}</span>
            </summary>
            <div className="hub-overview-poll-cards">
              {pollCampaigns.polls && overviewPolls.length === 0 && <p data-communications-notice className="hub-saved-poll-status">No active polls or policies in this view.</p>}
              {overviewPolls.map(poll => <PollOverviewRow key={poll.campaignId} poll={poll} />)}
            </div>
          </details>
          {(["Channels", "Chats"] as const).map(category => {
            const entries = visible?.filter(c => conversationCategory(c) === category) ?? [];
            const Icon = category === "Chats" ? MessageSquare : Hash;
            return <details key={category} className="hub-conversation-category">
              <summary><CommsUnreadIcon count={unreadCounts[category]} label={category.toLowerCase()+" messages"}><Icon className="h-4 w-4 text-[color:var(--brand-primary)]" aria-hidden="true" /></CommsUnreadIcon>{category}<span aria-label={`Total ${category.toLowerCase()}`}>{(channels.data ?? []).filter(c => conversationCategory(c) === category).length}</span></summary>
              <ConnectorTree kind={category === "Chats" ? "chats" : "channels"} onSelect={selectConnected} />
              {entries.length === 0 && <p data-communications-notice className="pb-3 text-xs text-muted-foreground">No {category.toLowerCase()} in this view.</p>}
              {entries.map((c) => (
            <div
              key={c.id}
              data-selected={!selectedPollId && active === c.id}
              data-unread={Boolean(c.unreadCount)}
              className="hub-chat-conversation hub-overview-conversation"
            >
              <span className="hub-overview-conversation-status">
                {c.unreadCount ? "Unread" : "Read"}
              </span>
              <button
                className="hub-overview-conversation-link"
                onClick={() => selectConversation(c.id)}
              >
                <span className="hub-overview-conversation-title">
                  <Icon className="hub-icon-small" aria-label={category === "Chats" ? "Chat" : "Channel"} />
                  {c.name}
                </span>
                <span className="hub-overview-conversation-draft">
                  {(drafts[c.id] ?? preferences.drafts[c.id])
                    ? "Draft saved"
                    : c.unreadCount
                      ? `${c.unreadCount} unread messages`
                      : (c.lastMessageBody ?? "Open conversation")}
                </span>
              </button>
              {renderFavorite(c)}
              {c.lastMessageAt && (
                <time className="hub-overview-conversation-time" dateTime={c.lastMessageAt}>
                  {formatCallTime(c.lastMessageAt)}
                </time>
              )}
            </div>
              ))}
            </details>;
          })}
          {callsList}
          <MeetingsTree onOpen={id => openAttention({id:`meeting:${id}`,kind:"meeting",title:"",reason:"",score:0,time:0,source:{id}})} />
          <NotificationTree onUnreadChange={setNotificationUnread} />
          <ConnectorTree kind="email" onSelect={selectConnected} />
        </nav>
        <NeedsAttention channels={channels.data ?? []} polls={pollCampaigns.polls ?? []} notifications={notifications.data ?? []} search={search} onOpen={openAttention} onEmail={selectConnected}/>
        </div>
        </section>

          </section>
        ) : selectedPollId ? (
          <PollWorkspace key={selectedPollId} campaignId={selectedPollId} poll={selectedPoll} backAction={pollBackAction} onSelect={selectPoll} onDeleted={closePoll} />
        ) : active ? (
          <div className="hub-communications-window" style={{ borderWidth: 0 }}>
            <section
              aria-label="Selected channel"
              data-work-hub-card
              className="hub-chat-heading"
            >
              {nativePhone && <button type="button" className="group hub-phone-pane-back" aria-label={workspaceCategory === "Chats" ? "Back to chats" : "Back to channels"} onClick={() => setPhoneConversationOpen(false)}><SphereBackButton size={28} /><span>Back</span></button>}
              {channel ? <ConversationTitle key={active} channel={{ id: channel.id, name: channel.name, version: channel.version }} canRename={channel.contextKind === "chat" ? (channel.createdById === user?.userId || canAdministerChannels) : canAdministerChannels} /> : <h2>Conversation</h2>}
              {!!members.data?.length && <p className="hub-conversation-recipients">{members.data.map(member => String(member.displayName || member.email || "")).filter(Boolean).join(", ")}</p>}
            </section>
            <div className="hub-conversation-content">
              <HubError error={messages.error ?? notes.error} />
              {tab === "conversation" && (
                <>
                  <section
                    aria-label="Channel content"
                    data-work-hub-card
                    className="hub-chat-channel-content"
                  >
                  {thread && (
                    <div className="hub-chat-thread-header">
                      <strong>Thread</strong>
                      {threadUpdatedAt && (
                        <time className="hub-chat-time" dateTime={threadUpdatedAt}>
                          Updated {formatCallTime(threadUpdatedAt)}
                        </time>
                      )}
                      <ProfileActionButton
                        color="blue"
                        onClick={() => setThread(null)}
                      >
                        Back to conversation
                      </ProfileActionButton>
                    </div>
                  )}
                  <div className="hub-chat-history">
                    {shownMessages.map((m) => (
                      <article key={m.id} data-message-tone={m.kind === "askv_answer" ? "other" : m.authorUserId === user?.userId ? "self" : m.authorIsAdmin ? "admin" : "other"} className="hub-chat-message">
                        <div className="hub-chat-bubble">
                          <header className="hub-chat-message-header">
                            <div className="hub-chat-avatar">
                              {String(m.authorName ?? m.authorUserId).slice(0, 2)}
                            </div>
                            <div className="hub-chat-identity">
                              <p className="hub-chat-author">{m.authorName ?? `User ${m.authorUserId}`}</p>
                              <time dateTime={m.editedAt ?? m.createdAt} className="hub-chat-time">
                                {formatCallTime(m.editedAt ?? m.createdAt)}
                                {m.editedAt ? " · Edited" : ""}
                              </time>
                              {!thread && m.threadUpdatedAt && m.threadUpdatedAt > (m.editedAt ?? m.createdAt) && (
                                <time dateTime={m.threadUpdatedAt} className="hub-chat-time">
                                  Thread updated {formatCallTime(m.threadUpdatedAt)}
                                </time>
                              )}
                            </div>
                          {!m.deletedAt && (
                            <div className="hub-chat-message-actions">

                              {m.authorUserId === user?.userId && m.kind !== "askv_answer" && (
                                <button type="button" className="hub-message-action" title="Edit" aria-label="Edit"
                                  onClick={() => {
                                    setEditing(m);
                                    setDrafts((d) => ({
                                      ...d,
                                      [active]: m.body,
                                    }));
                                  }}
                                ><Pencil className="hub-icon-small" aria-hidden="true" /></button>
                              )}
                              {(m.authorUserId === user?.userId || canModerateMessages) && (
                                <button type="button" className="hub-message-action" title="Delete" aria-label="Delete"
                                  onClick={() =>
                                    mutation.mutate({
                                      path: `/channels/${active}/messages/${m.id}`,
                                      method: "DELETE",
                                      data: commandEnvelope(
                                        channelOwner!,
                                        {},
                                        undefined,
                                        m.version,
                                      ),
                                    })
                                  }
                                ><Trash2 className="hub-icon-small" aria-hidden="true" /></button>
                              )}
                            </div>
                          )}
                          </header>
                          <p className="hub-chat-message-body">
                            {m.deletedAt
                              ? "Message deleted"
                              : <NoteMessage body={displayMentionText(m.body, members.data ?? [])} />}
                          </p>
                          {!m.deletedAt && channel && (
                            <div className="hub-chat-message-reactions">
                              <button type="button" className="hub-message-action" title="Reply in thread" aria-label="Reply in thread"
                                onClick={() =>
                                  setThread(m.rootMessageId ?? m.id)
                                }
                              ><Reply className="hub-icon-small" aria-hidden="true" /></button>
                              {channel && <MessageReactions channel={channel} message={m} onSaved={() => qc.invalidateQueries({ queryKey: ["work-hub"] })} />}
                            </div>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                  </section>
                  <form
                    aria-label="Message composer"
                    data-work-hub-card
                    className="hub-chat-composer"
                    style={{ paddingTop: 0, paddingBottom: "9.6px" }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send().catch(() => undefined);
                    }}
                  >
                    {editing && (
                      <p className="text-sm">
                        Editing message{" "}
                        <button
                          type="button"
                          className="hub-chat-cancel-edit"
                          onClick={() => {
                            setEditing(null);
                            setDrafts((d) => ({ ...d, [active]: "" }));
                          }}
                        >
                          Cancel
                        </button>
                      </p>
                    )}
                    <div className="hub-inline-composer">
                      <ConversationAttachments key={active} initialOpen={conversationEmbedded && new URLSearchParams(window.location.search).get("conversationTool") === "attachment"} onSelect={file => { setAttachment({ channelId: active, file }); setTab("shared"); }} />
                    <textarea
                      className="hub-chat-input"
                      aria-label="Message"
                      placeholder={
                        thread ? "Reply in thread…" : "Write a message…"
                      }
                      value={displayMentionText(body, members.data ?? [])}
                      onChange={(e) => {
                        setDrafts((d) => ({ ...d, [active]: e.target.value }));
                        desktopConversation?.postMessage({ type: "conversation-draft-changed", channel: active, body: e.target.value });
                      }}
                      onBlur={() => {
                        if (!editing)
                          save.mutate({
                            drafts: { ...preferences.drafts, [active]: body },
                          });
                      }}
                    />
                      <button
                        className="hub-conversation-tool hub-chat-send"
                        type="submit"
                        aria-label={editing ? "Save edit" : conversationEmbedded ? "Submit" : "Send message"}
                        title={editing ? "Save edit" : conversationEmbedded ? "Submit" : "Send message"}
                        disabled={!body.trim() || mutation.isPending}
                      >
                        {editing ? <Check className="h-5 w-5" aria-hidden="true" /> : <ChevronRight className="h-5 w-5" aria-hidden="true" />}
                      </button>
                    </div>
                  </form>
                </>
              )}
              {tab === "receipts" && channelOwner && <div role="region" aria-label="Channel content" className="hub-chat-channel-content hub-chat-receipts">
                <ReceiptEditor key={active} channelId={active} owner={channelOwner} initialReceiptId={linkedChannelId === active ? linkedReceiptId : null} onCancel={() => setTab("conversation")} />
              </div>}
              {tab === "notes" && (
                <div
                  role="region"
                  aria-label="Channel content"
                  data-work-hub-card
                  className="hub-chat-channel-content hub-chat-notes"
                >
                  {channelOwner && <NoteEditor key={active} channelId={active} owner={channelOwner} legacyNotes={notes.data?.map(n => ({ id: String(n.id), title: String(n.title ?? ""), body: String(n.body ?? "") }))} />}
                </div>
              )}
              {tab === "shared" && (
                <div
                  role="region"
                  aria-label="Channel content"
                  data-work-hub-card
                  className="hub-chat-channel-content hub-chat-files"
                >
                  <Suspense fallback={null}>
                    <WorkHubFiles key={active} fixedChannelId={active} initialFile={attachment && attachment.channelId === active ? attachment.file : undefined} onInitialFileConsumed={() => setAttachment(null)} />
                  </Suspense>
                </div>
              )}
              {tab === "people" && (
                <div
                  role="region"
                  aria-label="Channel content"
                  data-work-hub-card
                  className="hub-chat-channel-content hub-chat-members"
                >
                  {channel?.contextKind === "chat" ? <ChatParticipants key={active} channelId={active} creatorId={channel.createdById} members={(members.data ?? []).map(m => ({ userId: m.userId, displayName: m.displayName, mode: m.mode }))} /> : members.data?.map((m) => (
                    <div key={m.userId ?? m.id} className="py-3">
                      <strong>{m.displayName}</strong>
                      <p className="text-sm text-muted-foreground">
                        {m.email} · {m.mode ?? "Member"}
                      </p>
                    </div>
                  ))}
                  <HubError error={members.error} />
                  {channel?.contextKind !== "chat" && canAdministerChannels && (
                    <div className="space-y-4 pt-4">
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold">Manage groups</summary>
                      <CollaborationWorkspace />
                    </details>
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold">
                        Manage channel participants
                      </summary>
                      <div className="mt-3 grid max-w-md gap-3">
                        {channel?.visibility === "shared" ? (
                          <>
                            <PeoplePicker value={person} onChange={setPerson} />
                            <ProfileActionButton
                              color="blue"
                              disabled={!person || mutation.isPending}
                              onClick={() =>
                                mutation.mutate({
                                  path: `/channels/${active}/invitations`,
                                  data: { recipientUserId: Number(person) },
                                })
                              }
                            >
                              Invite to shared channel
                            </ProfileActionButton>
                          </>
                        ) : (
                          <>
                            <Input
                              aria-label="Participant email"
                              type="email"
                              placeholder="Participant email"
                              value={memberEmail}
                              onChange={(e) => setMemberEmail(e.target.value)}
                            />
                            <ProfileActionButton
                              color="blue"
                              disabled={!memberEmail || mutation.isPending}
                              onClick={() =>
                                mutation.mutate({
                                  path: `/channels/${active}/members`,
                                  data: { email: memberEmail },
                                })
                              }
                            >
                              Add channel participant
                            </ProfileActionButton>
                          </>
                        )}
                        <p className="text-xs text-muted-foreground">
                          Company administrators manage
                          participants. Shared invitations require acceptance.
                        </p>
                      </div>
                    </details>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <section
            aria-label="Channel content"
            data-work-hub-card
          >
            <MessageSquare aria-hidden="true" />
            <h2>Choose a conversation</h2>
            <p>
              Your company conversations and shared work live here.
            </p>
          </section>
        )}
        </div>
        {meetingsActive && <section aria-label="Meetings panel" className="hub-meetings-pane">{meetingsPanel}</section>}
        {chat && !conversationEmbedded && <div className="hub-calls-active current-theme-page current-theme-legacy" style={{ display: callsActive ? undefined : "none" }}>
          <WorkHubCalls embedded deferData={pollsOnly && !callsActive} onUnreadChange={setCallUnread} toolbarTargetId="conversation-calls-toolbar" onActivate={() => { setConnectedActive(false); setMeetingsActive(false); setPollsActive(false); setCallsActive(true); setCreateOpen(false); }} />
        </div>}
                {!conversationEmbedded && !nativePhone && !connectedActive && !chooserOpen && !meetingsActive && !pollsActive && !notificationsActive && !selectedPollId && !callsActive && !createOpen && (
                  <button type="button" className="hub-text-link hub-list-visibility"
                    aria-label={`${sidebarVisible[workspaceCategory] ? "Hide" : "Show"} ${workspaceCategory === "Channels" ? "channel" : "chat"} list`}
                    title={`${sidebarVisible[workspaceCategory] ? "Hide" : "Show"} ${workspaceCategory.toLowerCase()} list`}
                    aria-expanded={sidebarVisible[workspaceCategory]}
                    onClick={() => setSidebarVisible(current => ({ ...current, [workspaceCategory]: !current[workspaceCategory] }))}>
                    {sidebarVisible[workspaceCategory] ? <PanelLeftClose className="hub-icon-medium" aria-hidden="true" /> : <PanelLeftOpen className="hub-icon-medium" aria-hidden="true" />}
                    {`${sidebarVisible[workspaceCategory] ? "Hide" : "Show"} ${workspaceCategory === "Channels" ? "channel" : "chat"} list`}
                  </button>
                )}
      </main>
      </aside>
      </div>
    </section>
  );
}


