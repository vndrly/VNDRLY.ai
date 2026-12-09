import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { pageSideInset } from "@/lib/screen-insets";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  ScrollView,
  Text,
  View,
  findNodeHandle,
} from "react-native";
import { useTranslation } from "react-i18next";
import { meetingClock, meetingTimer } from "@workspace/api-client-react/meeting-workspace";
import WorkHubAudioRoom from "@/components/WorkHubAudioRoom";
import MeetingInvitePeople from "@/components/MeetingInvitePeople";
import MeetingRsvp from "@/components/MeetingRsvp";
import MeetingAssistantInvitation from "@/components/MeetingAssistantInvitation";
import MeetingSpeakingBars from "@/components/MeetingSpeakingBars";
import MeetingTimeline, {
  authorizedThreadEntries,
  meetingTimelineEntries,
} from "@/components/meeting-timeline";
import MeetingReplayWorkspace from "@/components/meeting-replay-workspace";
import TogglePillButton from "@/components/TogglePillButton";
import { useBrand } from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";
import { useMeetingWorkspace } from "@/lib/use-meeting-workspace";
import { useMeetingCompanion } from "@/components/MeetingCompanionProvider";

const WARNING = "#f59e0b";

function currentSpeaker(snapshot: NonNullable<ReturnType<typeof useMeetingWorkspace>["snapshot"]>) {
  return snapshot.participants.find((person) =>
    person.present && !person.muted && person.speaking && !person.removedAt);
}

function recapList(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.flatMap((item) => {
    if (typeof item === "string") return [item];
    if (!item || typeof item.text !== "string") return [];
    return [[item.status, item.text, item.owner, item.due].filter(Boolean).join(" · ")];
  }).join("\n") || null;
}

function focusForAccessibility(ref: React.RefObject<any>) {
  setTimeout(() => {
    const handle = findNodeHandle(ref.current);
    if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle);
  }, 0);
}

function useMeetingAnnouncements(snapshot: ReturnType<typeof useMeetingWorkspace>["snapshot"], recipientUserId: number | null, now: number, t: (key: string, values?: any) => string) {
  const initialized = useRef(false);
  const seenEntries = useRef(new Set<string>());
  const seenActivity = useRef(new Set<string>());
  const entryWatermark = useRef<{ time: number; id: string } | null>(null);
  useEffect(() => {
    if (!snapshot) return;
    const entries = meetingTimelineEntries(snapshot);
    const visibleIds = new Set(authorizedThreadEntries(entries, snapshot.userId, recipientUserId).map((entry) => entry.id));
    const currentActivity = snapshot.activity.filter((activity) => activity.expiresAt > now && activity.userId !== snapshot.userId);
    const activityKey = (activity: typeof currentActivity[number]) => `${activity.userId}:${activity.recipientUserId}:${activity.kind}`;
    if (!initialized.current) {
      entries.forEach((entry) => seenEntries.current.add(entry.id));
      const latest = entries.at(-1);
      entryWatermark.current = latest ? { time: latest.time, id: latest.id } : null;
      currentActivity.forEach((activity) => seenActivity.current.add(activityKey(activity)));
      initialized.current = true;
      return;
    }
    const announcements: string[] = [];
    for (const entry of entries) {
      const isNew = !seenEntries.current.has(entry.id);
      seenEntries.current.add(entry.id);
      const afterWatermark = !entryWatermark.current || entry.time > entryWatermark.current.time || (entry.time === entryWatermark.current.time && entry.id > entryWatermark.current.id);
      if (isNew && afterWatermark && visibleIds.has(entry.id)) announcements.push(t("meetingWorkspace.announceEntry", { defaultValue: "{{name}}: {{message}}", name: entry.name, message: entry.text || entry.attachment?.fileName || "" }));
    }
    const latest = entries.at(-1);
    if (latest && (!entryWatermark.current || latest.time > entryWatermark.current.time || (latest.time === entryWatermark.current.time && latest.id > entryWatermark.current.id))) entryWatermark.current = { time: latest.time, id: latest.id };
    const nextActivity = new Set(currentActivity.map(activityKey));
    for (const activity of currentActivity) {
      const key = activityKey(activity);
      const scoped = recipientUserId === null ? activity.recipientUserId === null : activity.userId === recipientUserId && activity.recipientUserId === snapshot.userId;
      if (scoped && !seenActivity.current.has(key)) {
        const name = snapshot.participants.find((person) => person.userId === activity.userId)?.displayName ?? t("meetingWorkspace.attendee", { defaultValue: "An attendee" });
        announcements.push(`${name} ${activity.kind === "file" ? t("meetingWorkspace.addingFile", { defaultValue: "is adding a file…" }) : t("meetingWorkspace.typing", { defaultValue: "is typing a message…" })}`);
      }
    }
    seenActivity.current = nextActivity;
    if (announcements.length) AccessibilityInfo.announceForAccessibility(announcements.join(". "));
  }, [now, recipientUserId, snapshot, t]);
}

export default function MeetingWorkspace({ occurrenceId }: { occurrenceId: string }) {
  const { t } = useTranslation();
  const colors = useColors();
  const brand = useBrand();
  const workspace = useMeetingWorkspace(occurrenceId);
  const companion = useMeetingCompanion();
  const [rosterOpen, setRosterOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [attendeeActionId, setAttendeeActionId] = useState<number | null>(null);
  const [tool, setTool] = useState("summary");
  const [search, setSearch] = useState("");
  const [speakerUserId, setSpeakerUserId] = useState<number | null>(null);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const snapshot = workspace.snapshot;
  const rosterTriggerRef = useRef<any>(null);
  const firstRosterPersonRef = useRef<any>(null);
  const composerRef = useRef<any>(null);
  useMeetingAnnouncements(snapshot, workspace.recipientUserId, workspace.now, t);
  useEffect(() => { if (rosterOpen) focusForAccessibility(firstRosterPersonRef); }, [rosterOpen]);

  useEffect(() => {
    const selfParticipant = snapshot?.participants.find(person => person.userId === snapshot.userId);
    if (!snapshot || !["scheduled", "live"].includes(snapshot.occurrence.status) || workspace.meetingEndedAcknowledged) { if (companion?.active?.occurrenceId === occurrenceId) companion.clear(); return; }
    companion?.activate({ occurrenceId, title: snapshot.meeting.title, hostMuted: Boolean(selfParticipant?.hostMutedAt), hostMuteGeneration: selfParticipant?.hostMuteGeneration ?? 0 });
  }, [companion?.active?.occurrenceId, companion?.activate, companion?.clear, occurrenceId, snapshot, workspace.meetingEndedAcknowledged]);

  useEffect(() => {
    if (workspace.meetingEndedAcknowledged) router.replace("/work-hub/chat?view=meetings");
  }, [workspace.meetingEndedAcknowledged]);

  if (!snapshot) {
    return <View accessibilityLabel={t("meetingWorkspace.workspaceLabel", { defaultValue: "Meeting workspace" })} style={{ flex: 1, backgroundColor: colors.background, padding: 20 }}>
      <Text
        selectable
        accessibilityRole={workspace.error ? "alert" : undefined}
        style={{ color: workspace.error ? colors.destructive : "#ffffff" }}
      >
        {workspace.error || t("meetingWorkspace.opening", { defaultValue: "Opening meeting…" })}
      </Text>
    </View>;
  }

  const ended = ["ended", "cancelled"].includes(snapshot.occurrence.status);
  const viewOnly = snapshot.participationMode === "view_only" || (snapshot.myConsent !== "accepted" && !(snapshot.transcriptionAuthorization?.authorized && snapshot.transcriptionAuthorization.source === "company_policy"));
  const host = snapshot.participants.find((person) => person.role === "host");
  const selfParticipant = snapshot.participants.find((person) => person.userId === snapshot.userId);
  const speaker = ended ? undefined : currentSpeaker(snapshot);
  const present = snapshot.participants.filter((person) => person.present && !person.removedAt);
  const presentAttendeeCount = present.filter((person) => person.role !== "host").length;
  const removableParticipants = snapshot.participants.filter((person) =>
    person.userId !== snapshot.userId && person.role !== "host" && !person.removedAt);
  const moderatableParticipants = removableParticipants.filter(person => selfParticipant?.role === "host" || person.role === "participant");
  const selectedPerson = snapshot.participants.find((person) => person.userId === workspace.recipientUserId);
  const timerNow = snapshot.occurrence.endedAt ? Date.parse(snapshot.occurrence.endedAt) : workspace.now;
  const timing = meetingTimer(
    snapshot.occurrence.startedAt,
    snapshot.occurrence.startsAt,
    snapshot.occurrence.endsAt,
    timerNow,
  );
  const entries = meetingTimelineEntries(snapshot);
  const threadEntries = authorizedThreadEntries(entries, snapshot.userId, workspace.recipientUserId);
  const latestAnswer = !ended && snapshot.occurrence.askvInvitedAt
    ? threadEntries.filter((entry) => entry.type === "askv" && workspace.now >= entry.time && workspace.now - entry.time < 10_000).at(-1)
    : undefined;
  const scopedActivity = ended ? [] : snapshot.activity.filter((activity) => {
    if (activity.expiresAt <= workspace.now || activity.userId === snapshot.userId) return false;
    if (workspace.recipientUserId === null) return activity.recipientUserId === null;
    return activity.userId === workspace.recipientUserId && activity.recipientUserId === snapshot.userId;
  });
  const toolNames = ["summary", "actionItems", "decisions", "search", "agenda"];


  return <KeyboardAvoidingView behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, paddingHorizontal: pageSideInset(16), gap: 14 }}
    >
      <MeetingRsvp occurrenceId={occurrenceId} />
      <View testID="meeting-header-row" style={{ flexDirection: "column", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1, gap: 8 }}>
          <Text selectable accessibilityRole="header" style={{ color: "#ffffff", fontSize: 24, fontWeight: "800" }}>
            {snapshot.meeting.title}
          </Text>
          {snapshot.transcriptionAuthorization?.authorized && snapshot.transcriptionAuthorization.source === "company_policy" && <Text selectable style={{ color: "#ffffff" }}>Company policy: internal meeting audio is transcribed. Policy v{snapshot.transcriptionAuthorization.policyVersion}, authorized by administrator #{snapshot.transcriptionAuthorization.verifiedByUserId}.</Text>}
          {snapshot.transcriptionIndicator === "persistent" && <Text selectable accessibilityRole="text" style={{ color: WARNING, fontWeight: "800" }}>● {t("meetingWorkspace.transcriptionActiveIndicator", { defaultValue: "Transcription active" })}</Text>}
          <Text selectable style={{ color: "#e1e3e6" }}>
            {t("meetingWorkspace.presentCount", { defaultValue: "{{count}} present", count: present.length })}
          </Text>
          {["scheduled", "live"].includes(snapshot.occurrence.status) && !workspace.meetingEndedAcknowledged && !companion && !viewOnly && <WorkHubAudioRoom occurrenceId={occurrenceId} hostMuted={Boolean(selfParticipant?.hostMutedAt)} hostMuteGeneration={selfParticipant?.hostMuteGeneration ?? 0} />}
          {(selfParticipant?.hostMutedAt || workspace.canRetrySpeakRequest) && <TogglePillButton color="brand" disabled={workspace.managementPending || (Boolean(snapshot.mySpeakRequest) && !workspace.canRetrySpeakRequest)} accessibilityLabel={snapshot.mySpeakRequest && !workspace.canRetrySpeakRequest ? t("meetingWorkspace.speakRequested", { defaultValue: "Request sent" }) : t("meetingWorkspace.requestToSpeak", { defaultValue: "Request to speak" })} onPress={() => void workspace.requestToSpeak()}>{snapshot.mySpeakRequest && !workspace.canRetrySpeakRequest ? t("meetingWorkspace.speakRequested", { defaultValue: "Request sent" }) : t("meetingWorkspace.requestToSpeak", { defaultValue: "Request to speak" })}</TogglePillButton>}
          <Text selectable style={{ color: "#ffffff", fontWeight: "700" }}>
            {t("meetingWorkspace.transcriptionUnavailable", { defaultValue: "Transcription unavailable on this device." })}
          </Text>
        </View>
        <View style={{ flex: 1, alignItems: "flex-start", gap: 8 }}>
          <Text selectable style={{ color: "#ffffff", fontWeight: "700" }}>
            {host?.displayName ?? t("meetingWorkspace.host", { defaultValue: "Host" })} · {t("meetingWorkspace.host", { defaultValue: "Host" })}
          </Text>
          <MeetingAssistantInvitation occurrenceId={occurrenceId} version={snapshot.assistantInvitationVersion} canManage={snapshot.canManageAssistantInvitation === true && !ended} invited={Boolean(snapshot.occurrence.askvInvitedAt)} onSaved={workspace.refresh} />
          {snapshot.assistantParticipant?.visible && <Text selectable style={{ color: brand.primary, fontWeight: "800" }}>{snapshot.assistantParticipant.label} · {snapshot.assistantParticipant.state === "paused" ? t("meetingWorkspace.paused", { defaultValue: "Paused" }) : t("meetingWorkspace.silentAssistant", { defaultValue: "Silent unless addressed" })}</Text>}
          <View
            accessibilityLabel={speaker ? t("meetingWorkspace.speaking", { defaultValue: "{{name}} speaking", name: speaker.displayName }) : t("meetingWorkspace.noOneSpeaking", { defaultValue: "No one speaking" })}
            accessibilityLiveRegion="polite"
            style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}
          >
            <MeetingSpeakingBars active={Boolean(speaker)} color={brand.primary} />
            <Text selectable style={{ color: speaker ? brand.primary : "#ffffff", fontWeight: "800" }}>
              {speaker ? t("meetingWorkspace.speaking", { defaultValue: "{{name}} speaking", name: speaker.displayName }) : t("meetingWorkspace.noOneSpeaking", { defaultValue: "No one speaking" })}
            </Text>
          </View>
        </View>
      </View>

      {viewOnly && !ended && <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors.card, borderRadius: 14, borderCurve: "continuous", padding: 14, gap: 10 }}>
        <Text selectable style={{ color: "#ffffff" }}>{t("meetingWorkspace.participationAuthorization", { defaultValue: "You are viewing this meeting. Accept the work participation authorization to speak, post, and share files. Transcription begins automatically under your company policy." })}</Text>
        <TogglePillButton color="brand" disabled={workspace.managementPending} onPress={() => void workspace.acceptParticipationAuthorization()}>{t("meetingWorkspace.acceptAndParticipate", { defaultValue: "Accept and participate" })}</TogglePillButton>
      </View>}
      {rosterOpen && <View accessibilityLabel={t("meetingWorkspace.attendees", { defaultValue: "Attendees" })} style={{ backgroundColor: colors.card, borderRadius: 14, borderCurve: "continuous", padding: 12, gap: 8 }}>
        <Text selectable style={{ color: "#ffffff", fontWeight: "800" }}>
          {t("meetingWorkspace.choosePrivate", { defaultValue: "Choose someone to message privately" })}
        </Text>
        {snapshot.participants.filter((person) => !person.removedAt && person.userId !== snapshot.userId).map((person, index) => <Pressable
          ref={index === 0 ? firstRosterPersonRef : undefined}
          testID={`meeting-roster-person-${person.userId}`}
          key={person.userId}
          accessibilityRole="button"
          accessibilityLabel={[person.displayName, person.role === "host" ? t("meetingWorkspace.host", { defaultValue: "Host" }) : null, person.speaking ? t("meetingWorkspace.speakingState", { defaultValue: "Speaking" }) : null, person.present ? t("meetingWorkspace.present", { defaultValue: "Present" }) : t("meetingWorkspace.notConnected", { defaultValue: "Not connected" })].filter(Boolean).join(", ")}
          onPress={() => { workspace.selectRecipient(person.userId); setRosterOpen(false); focusForAccessibility(composerRef); }}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text style={{ color: brand.primary, fontWeight: "700" }}>
            {person.displayName}{person.role === "host" ? ` · ${t("meetingWorkspace.host", { defaultValue: "Host" })}` : ""} · {person.present
              ? t("meetingWorkspace.present", { defaultValue: "Present" })
              : t("meetingWorkspace.notConnected", { defaultValue: "Not connected" })}
          </Text>
        </Pressable>)}
        <Pressable accessibilityRole="button" accessibilityLabel={t("meetingWorkspace.closeAttendees", { defaultValue: "Close attendees" })} onPress={() => { setRosterOpen(false); focusForAccessibility(rosterTriggerRef); }} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: "#ffffff", fontWeight: "700" }}>{t("meetingWorkspace.close", { defaultValue: "Close" })}</Text>
        </Pressable>
      </View>}

      <View testID="meeting-divider" style={{ height: 1, backgroundColor: brand.primary, opacity: 0.7 }} />
      <View testID="meeting-timer" style={{ gap: 7 }}>
        <Text selectable style={{ color: "#ffffff", fontVariant: ["tabular-nums"] }}>
          {t("meetingWorkspace.elapsed", { defaultValue: "Elapsed" })} {meetingClock(timing.elapsedMs)}
          {timing.targetMs > 0 ? ` · ${t("meetingWorkspace.target", { defaultValue: "Target" })} ${meetingClock(timing.targetMs)}` : ""}
          {timing.overtimeMs > 0 ? ` · ${t("meetingWorkspace.overtime", { defaultValue: "Overtime" })} +${meetingClock(timing.overtimeMs)}` : ""}
        </Text>
        {timing.targetMs > 0 && <View
          accessibilityRole="progressbar"
          accessibilityLabel={t("meetingWorkspace.duration", { defaultValue: "Meeting duration" })}
          aria-valuetext={timing.overtimeMs > 0
            ? `${t("meetingWorkspace.overtime", { defaultValue: "Overtime" })} +${meetingClock(timing.overtimeMs)}`
            : `${meetingClock(timing.elapsedMs)} ${t("meetingWorkspace.elapsed", { defaultValue: "elapsed" })}`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(timing.progress), text: timing.overtimeMs > 0
            ? `${t("meetingWorkspace.overtime", { defaultValue: "Overtime" })} +${meetingClock(timing.overtimeMs)}`
            : `${meetingClock(timing.elapsedMs)} ${t("meetingWorkspace.elapsed", { defaultValue: "elapsed" })}` }}
          testID="meeting-progress"
          style={{ height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: "#27292d" }}
        >
          <View style={{ width: `${timing.progress}%`, height: "100%", backgroundColor: timing.warning ? WARNING : brand.primary }} />
        </View>}
      </View>

      <View accessibilityRole="toolbar" style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Pressable
            ref={rosterTriggerRef}
            testID="meeting-roster-trigger"
            accessibilityRole="button"
            accessibilityLabel={`${t("meetingWorkspace.privateMessage", { defaultValue: "Private Message" })} +${presentAttendeeCount}`}
            accessibilityState={{ expanded: rosterOpen }}
            onPress={() => setRosterOpen((open) => !open)}
            style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 10 }}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={22} color={brand.primary} />
          </Pressable>
        {companion?.audio && !ended && <Pressable accessibilityRole="button" accessibilityLabel={companion.audio.label} disabled={companion.audio.disabled} onPress={companion.audio.toggle} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}><Ionicons name={companion.audio.muted ? "mic-off-outline" : "mic-outline"} size={22} color={brand.primary} /></Pressable>}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("meetingWorkspace.meetingTools", { defaultValue: "Meeting Tools" })}
          accessibilityState={{ expanded: toolsOpen }}
          onPress={() => setToolsOpen((open) => !open)}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Ionicons name="construct-outline" size={22} color={brand.primary} />
        </Pressable>
        {!ended && <Pressable accessibilityRole="button" accessibilityLabel="Leave meeting" onPress={() => { companion?.audio?.leave(); companion?.clear(); router.replace("/work-hub/chat?view=meetings"); }} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}><Ionicons name="exit-outline" size={22} color={colors.destructive} /></Pressable>}
        {snapshot.canManage && !ended && <Pressable accessibilityRole="button" accessibilityLabel={t("meetingWorkspace.endMeeting", { defaultValue: "End meeting" })} onPress={workspace.requestEndConfirmation} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}><Ionicons name="stop-circle-outline" size={22} color={colors.destructive} /></Pressable>}
      </View>
      {!!workspace.error && <Text selectable accessibilityRole="alert" style={{ color: colors.destructive, fontWeight: "700" }}>{workspace.error}</Text>}
      {!!workspace.managementNotice && <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
        <Text selectable style={{ color: workspace.managementRefreshFailed ? WARNING : "#ffffff", fontWeight: "700" }}>{workspace.managementNotice}</Text>
        {workspace.managementRefreshFailed && <TogglePillButton color="brand" onPress={() => void workspace.refresh()}>
          {t("meetingWorkspace.refresh", { defaultValue: "Refresh" })}
        </TogglePillButton>}
      </View>}
      {latestAnswer && <View accessibilityLabel={t("meetingWorkspace.latestAnswer", { defaultValue: "V's latest answer" })} style={{ backgroundColor: colors.card, borderWidth: 2, borderColor: brand.primary, borderRadius: 14, borderCurve: "continuous", padding: 14, gap: 6 }}>
        <Text selectable style={{ color: "#ffffff", fontWeight: "800" }}>V</Text>
        <Text selectable style={{ color: "#ffffff" }}>{latestAnswer.text}</Text>
        <Text selectable style={{ color: "#d8dbe0", fontSize: 12 }}>{t("meetingWorkspace.savedTranscript", { defaultValue: "Saved in the transcript" })}</Text>
      </View>}

      <View style={{ gap: 10 }}>
        {toolsOpen && <View style={{ backgroundColor: colors.card, borderRadius: 14, borderCurve: "continuous", padding: 12, gap: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {toolNames.map((name) => <TogglePillButton
              key={name}
              color="brand"
              solid={tool === name}
              accessibilityLabel={t(`meetingWorkspace.tools.${name}`, { defaultValue: name })}
              accessibilityState={{ selected: tool === name }}
              onPress={() => { setTool(current => current === name ? "" : name); setManageOpen(false); }}
            >
              {t(`meetingWorkspace.tools.${name}`, { defaultValue: name })}
            </TogglePillButton>)}
            {(snapshot.canManage || snapshot.canModerate) && !ended && <TogglePillButton
              color="brand"
              solid={manageOpen}
              accessibilityLabel={t("meetingWorkspace.manageAttendees", { defaultValue: "Manage Attendees" })}
              accessibilityState={{ selected: manageOpen }}
              onPress={() => setManageOpen((open) => !open)}
            >
              {t("meetingWorkspace.manageAttendees", { defaultValue: "Manage Attendees" })}
            </TogglePillButton>}

          </ScrollView>
          {(snapshot.canManage || snapshot.canModerate) && manageOpen && <View style={{ gap: 8 }}>
            <Text selectable style={{ color: "#ffffff" }}>{t("meetingWorkspace.manageAttendeesHelp", { defaultValue: "Mute an attendee, or remove them if you are the host." })}</Text>
            {snapshot.canManage && <MeetingInvitePeople occurrenceId={occurrenceId} onSaved={workspace.refresh} />}
            {moderatableParticipants.map((person) => <View key={person.userId} style={{ gap: 6 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${person.displayName} · ${person.present ? t("meetingWorkspace.present", { defaultValue: "Present" }) : t("meetingWorkspace.notConnected", { defaultValue: "Not connected" })}`} accessibilityState={{ expanded: attendeeActionId === person.userId, disabled: !person.present || workspace.managementPending }} disabled={!person.present || workspace.managementPending} onPress={() => setAttendeeActionId(current => current === person.userId ? null : person.userId)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ color: person.present ? brand.primary : colors.destructive, fontWeight: "700", flex: 1 }}>{person.displayName} · {person.present ? t("meetingWorkspace.present", { defaultValue: "Present" }) : t("meetingWorkspace.notConnected", { defaultValue: "Not connected" })}{person.hostMutedAt ? ` · ${t("meetingWorkspace.mutedByHost", { defaultValue: "Muted by host" })}` : ""}</Text>
                <Ionicons name={attendeeActionId === person.userId ? "chevron-up" : "chevron-down"} size={16} color={person.present ? brand.primary : colors.destructive} />
              </Pressable>
              {attendeeActionId === person.userId && person.present && <View style={{ backgroundColor: colors.background, borderRadius: 8, paddingHorizontal: 12 }}>
                <Pressable accessibilityRole="button" disabled={workspace.managementPending} onPress={() => { setAttendeeActionId(null); void workspace.moderateParticipant(person.userId, Boolean(person.hostMutedAt)); }} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: "#ffffff" }}>{person.hostMutedAt ? t("meetingWorkspace.releaseHostMute", { defaultValue: "Allow to speak" }) : t("meetingWorkspace.hostMute", { defaultValue: "Mute attendee" })}</Text></Pressable>
                {snapshot.canManage && <Pressable accessibilityRole="button" disabled={workspace.managementPending} onPress={() => { setAttendeeActionId(null); workspace.requestRemoveConfirmation(person.userId); }} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: colors.destructive }}>{t("meetingWorkspace.confirmRemove", { defaultValue: "Remove {{name}}", name: person.displayName })}</Text></Pressable>}
              </View>}
            </View>)}
          </View>}
          {tool === "summary" && <Text selectable style={{ color: "#ffffff" }}>{typeof snapshot.recap?.summary === "string" ? snapshot.recap.summary : t("meetingWorkspace.emptySummary", { defaultValue: "The saved meeting summary will appear here when available." })}</Text>}
          {tool === "actionItems" && <Text selectable style={{ color: "#ffffff" }}>{recapList(snapshot.recap?.actionItems) ?? t("meetingWorkspace.emptyActionItems", { defaultValue: "No action items have been published yet." })}</Text>}
          {tool === "decisions" && <Text selectable style={{ color: "#ffffff" }}>{recapList(snapshot.recap?.decisions) ?? t("meetingWorkspace.emptyDecisions", { defaultValue: "No decisions have been published yet." })}</Text>}
          {tool === "agenda" && <Text selectable style={{ color: "#ffffff" }}>{snapshot.meeting.agenda || t("meetingWorkspace.emptyAgenda", { defaultValue: "No agenda was added." })}</Text>}
          {tool === "search" && <View style={{ gap: 10 }}>
            <TextInput accessibilityLabel={t("meetingWorkspace.search", { defaultValue: "Search meeting" })} value={search} onChangeText={setSearch} placeholder={t("meetingWorkspace.searchPlaceholder", { defaultValue: "Search text, names, or filenames" })} placeholderTextColor="#c7cbd1" style={{ color: "#ffffff", backgroundColor: colors.background, borderRadius: 10, padding: 12 }} />
            <Pressable accessibilityRole="button" accessibilityLabel={t("meetingWorkspace.everyone", { defaultValue: "Everyone" })} onPress={() => setSpeakerUserId(null)} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: speakerUserId === null ? brand.primary : "#ffffff" }}>{t("meetingWorkspace.everyone", { defaultValue: "Everyone" })}</Text></Pressable>
            {snapshot.participants.map((person) => <Pressable key={person.userId} accessibilityRole="button" accessibilityLabel={t("meetingWorkspace.filterPerson", { defaultValue: "Filter {{name}}", name: person.displayName })} onPress={() => setSpeakerUserId(person.userId)} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: speakerUserId === person.userId ? brand.primary : "#ffffff" }}>{person.displayName}</Text></Pressable>)}
          </View>}
          {tool === "attendance" && snapshot.canViewAttendance && <View style={{ gap: 8 }}>{snapshot.participants.map((person) => {
            const visits = snapshot.attendance.filter((visit) => visit.userId === person.userId);
            const status = person.removedAt
              ? t("meetingWorkspace.removedByHost", { defaultValue: "Removed by host" })
              : person.present
                ? t("meetingWorkspace.present", { defaultValue: "Present" })
                : visits.length
                  ? t("meetingWorkspace.left", { defaultValue: "Left" })
                  : t("meetingWorkspace.neverJoined", { defaultValue: "Never joined" });
            return <Text key={person.userId} selectable style={{ color: "#ffffff" }}>{person.displayName} · {status}{visits.map((visit) => ` · ${new Date(visit.joinedAt).toLocaleTimeString()} – ${visit.leftAt ? new Date(visit.leftAt).toLocaleTimeString() : t("meetingWorkspace.connected", { defaultValue: "Connected" })}`).join("")}</Text>;
          })}</View>}
        </View>}
      </View>

      <MeetingTimeline
        snapshot={snapshot}
        recipientUserId={workspace.recipientUserId}
        search={search}
        speakerUserId={speakerUserId}
        now={workspace.now}
        brandPrimary={brand.primary}
        onOpenFile={(file) => void workspace.openFile(file)}
      />

      {ended && <MeetingReplayWorkspace occurrenceId={occurrenceId} meeting={snapshot} />}

      <View accessibilityRole="summary" style={{ minHeight: 22, gap: 4 }}>
        {scopedActivity.map((activity) => <Text key={`${activity.userId}:${activity.recipientUserId}`} selectable style={{ color: "#ffffff" }}>
          {snapshot.participants.find((person) => person.userId === activity.userId)?.displayName ?? t("meetingWorkspace.attendee", { defaultValue: "An attendee" })} {activity.kind === "file"
            ? t("meetingWorkspace.addingFile", { defaultValue: "is adding a file…" })
            : t("meetingWorkspace.typing", { defaultValue: "is typing a message…" })}
        </Text>)}
      </View>


      {workspace.managementConfirmation && <View style={{ backgroundColor: colors.card, borderRadius: 14, borderCurve: "continuous", padding: 14, gap: 12 }}>
        <Text selectable style={{ color: "#ffffff", fontWeight: "800" }}>
          {workspace.managementConfirmation.kind === "remove"
            ? t("meetingWorkspace.removeTitle", { defaultValue: "Remove {{name}}?", name: workspace.managementConfirmation.displayName })
            : t("meetingWorkspace.endTitle", { defaultValue: "End this meeting?" })}
        </Text>
        <Text selectable style={{ color: "#ffffff" }}>
          {workspace.managementConfirmation.kind === "remove"
            ? t("meetingWorkspace.removeBody", { defaultValue: "Removal ends {{name}}'s live access. Their prior contributions stay in the meeting record.", name: workspace.managementConfirmation.displayName })
            : t("meetingWorkspace.endBody", { defaultValue: "This ends the meeting for everyone. The saved meeting record is retained." })}
        </Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <TogglePillButton color="brand" accessibilityLabel={t("meetingWorkspace.cancel", { defaultValue: "Cancel" })} disabled={workspace.managementPending} onPress={workspace.cancelManagement} style={{ flex: 1 }}>
            {t("meetingWorkspace.cancel", { defaultValue: "Cancel" })}
          </TogglePillButton>
          <TogglePillButton
            color="red"
            solid
            accessibilityLabel={workspace.managementConfirmation.kind === "remove"
              ? t("meetingWorkspace.confirmRemove", { defaultValue: "Remove {{name}}", name: workspace.managementConfirmation.displayName })
              : t("meetingWorkspace.confirmEnd", { defaultValue: "End meeting for everyone" })}
            disabled={workspace.managementPending}
            loading={workspace.managementPending}
            onPress={() => void workspace.confirmManagement()}
            style={{ flex: 1 }}
          >
            {workspace.managementConfirmation.kind === "remove"
              ? t("meetingWorkspace.confirmRemove", { defaultValue: "Remove {{name}}", name: workspace.managementConfirmation.displayName })
              : t("meetingWorkspace.confirmEnd", { defaultValue: "End meeting for everyone" })}
          </TogglePillButton>
        </View>
      </View>}
    </ScrollView>
      {!ended && <View style={{ backgroundColor: colors.card, borderRadius: 14, borderCurve: "continuous", padding: 12, gap: 10 }}>
        <View testID="meeting-composer-actions" style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <Text selectable style={{ color: "#ffffff", fontWeight: "800" }}>
            {workspace.recipientUserId === null ? t("meetingWorkspace.messageMeeting", { defaultValue: "Message the meeting" }) : t("meetingWorkspace.privateTo", { defaultValue: "Private message to {{name}}", name: selectedPerson?.displayName ?? t("meetingWorkspace.attendee", { defaultValue: "An attendee" }) })}
          </Text>
          {workspace.recipientUserId !== null && <Pressable accessibilityRole="button" onPress={() => workspace.selectRecipient(null)} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: brand.primary, fontWeight: "700" }}>{t("meetingWorkspace.backMeeting", { defaultValue: "Back to meeting" })}</Text>
          </Pressable>}

        </View>
        {fileMenuOpen && <View accessibilityLabel={t("meetingWorkspace.fileChoices", { defaultValue: "Choose file source" })} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(["camera", "photos", "files"] as const).map((source) => <TogglePillButton
            key={source}
            color="brand"
            accessibilityLabel={source === "camera"
              ? t("meetingWorkspace.camera", { defaultValue: "Camera" })
              : source === "photos"
                ? t("meetingWorkspace.photoLibrary", { defaultValue: "Photo Library" })
                : t("meetingWorkspace.files", { defaultValue: "Files" })}
            onPress={() => { setFileMenuOpen(false); void workspace.chooseFile(source); }}
          >{source === "camera"
            ? t("meetingWorkspace.camera", { defaultValue: "Camera" })
            : source === "photos"
              ? t("meetingWorkspace.photoLibrary", { defaultValue: "Photo Library" })
              : t("meetingWorkspace.files", { defaultValue: "Files" })}</TogglePillButton>)}
          <TogglePillButton color="brand" accessibilityLabel={t("meetingWorkspace.cancel", { defaultValue: "Cancel" })} onPress={() => setFileMenuOpen(false)}>
            {t("meetingWorkspace.cancel", { defaultValue: "Cancel" })}
          </TogglePillButton>
        </View>}
        {!!workspace.fileError && <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
          <Text selectable accessibilityRole="alert" style={{ color: colors.destructive, fontWeight: "700" }}>{workspace.fileError}</Text>
          {workspace.fileRetryAvailable && <TogglePillButton color="brand" accessibilityLabel={t("meetingWorkspace.retryFile", { defaultValue: "Retry file" })} disabled={workspace.fileBusy} loading={workspace.fileBusy} onPress={() => void workspace.retryFile()}>
            {t("meetingWorkspace.retryFile", { defaultValue: "Retry file" })}
          </TogglePillButton>}
        </View>}
        {!!workspace.fileNotice && <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
          <Text selectable style={{ color: workspace.fileRefreshFailed ? WARNING : "#ffffff", fontWeight: "700" }}>{workspace.fileNotice}</Text>
          {workspace.fileRefreshFailed && <TogglePillButton color="brand" accessibilityLabel={t("meetingWorkspace.refresh", { defaultValue: "Refresh" })} onPress={() => void workspace.refresh()}>
            {t("meetingWorkspace.refresh", { defaultValue: "Refresh" })}
          </TogglePillButton>}
        </View>}
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("meetingWorkspace.addFile", { defaultValue: "Add File" })}
            accessibilityState={{ expanded: fileMenuOpen, busy: workspace.fileBusy, disabled: workspace.fileBusy || viewOnly }}
            aria-busy={workspace.fileBusy}
            disabled={workspace.fileBusy || viewOnly}
            onPress={() => setFileMenuOpen((open) => !open)}
            style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 8 }}
          >
            <Text style={{ color: brand.primary, fontWeight: "800" }}>+</Text>
          </Pressable>
        <TextInput
          ref={composerRef}
          testID="meeting-composer-input"
          accessibilityLabel={workspace.recipientUserId === null ? t("meetingWorkspace.messageMeeting", { defaultValue: "Message the meeting" }) : t("meetingWorkspace.privateTo", { defaultValue: "Private message to {{name}}", name: selectedPerson?.displayName ?? t("meetingWorkspace.attendee", { defaultValue: "An attendee" }) })}
          value={workspace.draft}
          editable={!viewOnly}
          onChangeText={workspace.updateDraft}
          multiline
          scrollEnabled
          placeholder={workspace.recipientUserId === null ? t("meetingWorkspace.messagePlaceholder", { defaultValue: "Message the meeting…" }) : t("meetingWorkspace.privatePlaceholder", { defaultValue: "Private message to {{name}}…", name: selectedPerson?.displayName ?? t("meetingWorkspace.attendee", { defaultValue: "An attendee" }) })}
          placeholderTextColor="#c7cbd1"
          style={{ flex: 1, minHeight: 44, maxHeight: 120, color: "#ffffff", backgroundColor: colors.background, borderWidth: 1, borderColor: brand.primary, borderRadius: 12, padding: 12, textAlignVertical: "top" }}
        />
        <TogglePillButton
          solid
          color="brand"
          accessibilityLabel={t("meetingWorkspace.send", { defaultValue: "Send" })}
          disabled={viewOnly || !workspace.draft.trim() || workspace.sending}
          loading={workspace.sending}
          onPress={() => void workspace.send()}
          style={{ width: 44, minHeight: 44 }}
        >↑</TogglePillButton>
        </View>
      </View>}

  </KeyboardAvoidingView>;
}

