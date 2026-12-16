import EmbeddedMeetingComposer from './EmbeddedMeetingComposer';
import EmbeddedMeetingHeader from './EmbeddedMeetingHeader';
import MeetingVideoNative from './MeetingVideoNative';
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

function MeetingScrollContent({embedded,children}:{embedded:boolean;children:React.ReactNode}){return embedded?<View>{children}</View>:<ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:0}}>{children}</ScrollView>;}
export default function MeetingWorkspace({ occurrenceId,onReturn,embedded=false,mandatoryAttendance }: { occurrenceId: string;onReturn?:()=>void;embedded?:boolean;mandatoryAttendance?:boolean }) {
  const { t } = useTranslation();
  const colors = useColors();
  const brand = useBrand();
  const workspace = useMeetingWorkspace(occurrenceId);
  const companion = useMeetingCompanion();
  useEffect(()=>{if(!embedded)return;companion?.setEmbeddedOccurrence(occurrenceId);return()=>companion?.setEmbeddedOccurrence(null);},[embedded,occurrenceId,companion?.setEmbeddedOccurrence]);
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
    if (workspace.meetingEndedAcknowledged) {if(onReturn)onReturn();else router.replace("/work-hub/chat?view=meetings");}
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


  return <><MeetingRsvp occurrenceId={occurrenceId} mandatoryAttendance={mandatoryAttendance}/><KeyboardAvoidingView behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined} style={{flex:1,backgroundColor:embedded?"#242426":"#3a3d42",...embedded?{flexGrow:0,flexShrink:0,flexBasis:'auto',borderWidth:0,borderRadius:14,padding:12}:{borderWidth:1,borderColor:brand.primary,borderRadius:10,padding:16}}}>
    <MeetingScrollContent embedded={embedded}>
      <EmbeddedMeetingHeader sourceSurface={embedded} occurrenceId={occurrenceId} workspace={workspace} audio={companion?.audio??null} onReturn={()=>{companion?.clear();if(onReturn)onReturn();else router.replace("/work-hub/chat?view=meetings");}} search={search} onSearch={setSearch} speakerUserId={speakerUserId} onSpeaker={setSpeakerUserId} onFocusComposer={()=>composerRef.current?.focus()}/>

      {<MeetingVideoNative occurrenceId={occurrenceId} data={snapshot} joined={!!companion?.audio?.joined&&!companion.audio.sourceDeviceId}/>}
      <View testID="meeting-timer" style={{gap:7,marginVertical:12}}>
        <Text selectable style={{color:"#ececec",fontFamily:"Inter_400Regular",fontSize:12,fontVariant:["tabular-nums"]}}>
          {t("meetingWorkspace.elapsed", { defaultValue: "Elapsed" })} {meetingClock(timing.elapsedMs)}
          {timing.targetMs > 0 ? ` · ${t("meetingWorkspace.target", { defaultValue: "Target" })} ${meetingClock(timing.targetMs)}` : ""}
          {timing.overtimeMs > 0 ? ` · ${t("meetingWorkspace.overtime", { defaultValue: "Overtime" })} +${meetingClock(timing.overtimeMs)}` : ""}
        </Text>
        {!embedded&&timing.targetMs > 0 && <View
          accessibilityRole="progressbar"
          accessibilityLabel={t("meetingWorkspace.duration", { defaultValue: "Meeting duration" })}
          aria-valuetext={timing.overtimeMs > 0
            ? `${t("meetingWorkspace.overtime", { defaultValue: "Overtime" })} +${meetingClock(timing.overtimeMs)}`
            : `${meetingClock(timing.elapsedMs)} ${t("meetingWorkspace.elapsed", { defaultValue: "elapsed" })}`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(timing.progress), text: timing.overtimeMs > 0
            ? `${t("meetingWorkspace.overtime", { defaultValue: "Overtime" })} +${meetingClock(timing.overtimeMs)}`
            : `${meetingClock(timing.elapsedMs)} ${t("meetingWorkspace.elapsed", { defaultValue: "elapsed" })}` }}
          testID="meeting-progress"
          style={{height:4,borderRadius:3,overflow:"hidden",backgroundColor:"#63676e",marginTop:7}}
        >
          <View style={{ width: `${timing.progress}%`, height: "100%", backgroundColor: timing.warning ? WARNING : brand.primary }} />
        </View>}
      </View>

      {ended&&<MeetingReplayWorkspace occurrenceId={occurrenceId} meeting={snapshot}/>}
      {viewOnly && !ended && <View accessibilityLiveRegion="polite" style={embedded?{backgroundColor:"#50545a",borderWidth:1,borderColor:"#f59e0b",borderRadius:5,padding:10,marginVertical:10,gap:8}:{backgroundColor:colors.card,borderRadius:14,borderCurve:"continuous",padding:14,gap:10}}>
        <Text selectable style={{ color: "#ffffff" }}>{t("meetingWorkspace.participationAuthorization", { defaultValue: "You are viewing this meeting. Accept the work participation authorization to speak, post, and share files. Transcription begins automatically under your company policy." })}</Text>
        <TogglePillButton height={32} textStyle={{fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400"}} color="brand" disabled={workspace.managementPending} onPress={() => void workspace.acceptParticipationAuthorization()}>{t("meetingWorkspace.acceptAndParticipate", { defaultValue: "Accept and participate" })}</TogglePillButton>
      </View>}
      {snapshot.occurrence.askvInvitedAt&&!ended&&!(snapshot.streamingCaptureAvailable||snapshot.nativeCaptureAvailable)&&<Text style={{padding:10,backgroundColor:'#50545a',borderWidth:1,borderColor:WARNING,borderRadius:5,marginVertical:10,color:'#ececec'}}>{t('meetingWorkspace.captureUnavailable',{defaultValue:'Transcription is unavailable. Your microphone is not being transcribed.'})}</Text>}
      {!!companion?.audio?.error&&<View style={{padding:10,borderWidth:1,borderColor:WARNING,borderRadius:6,marginVertical:10}}><Text accessibilityRole="alert" style={{color:'#ececec'}}>{companion.audio.error}</Text>{companion.audio.joined&&!companion.audio.muted&&snapshot.transcription&&<Pressable onPress={companion.audio.retryTranscription} style={{marginTop:8,minHeight:32,justifyContent:'center'}}><Text style={{color:'#ececec',textDecorationLine:'underline'}}>{t('meetingWorkspace.retryTranscription',{defaultValue:'Retry transcription'})}</Text></Pressable>}</View>}
      {companion?.audio?.failoverCountdown!==null&&companion?.audio?.failoverCountdown!==undefined&&<View accessibilityLiveRegion="assertive" style={{padding:10,backgroundColor:'#50545a',borderWidth:1,borderColor:WARNING,borderRadius:5,marginVertical:10}}><Text style={{color:'#ececec'}}>{t('meetingWorkspace.failoverCountdown',{defaultValue:'Audio device disconnected. This microphone will turn on in {{count}} seconds.',count:companion.audio.failoverCountdown})}</Text><Pressable onPress={companion.audio.cancelFailover} style={{marginTop:8,minHeight:32,justifyContent:'center'}}><Text style={{color:'#ececec',textDecorationLine:'underline'}}>{t('meetingWorkspace.cancelFailover',{defaultValue:'Keep microphone off'})}</Text></Pressable></View>}
      {!!workspace.error && <Text selectable accessibilityRole="alert" style={{ color: colors.destructive, fontWeight: "700" }}>{workspace.error}</Text>}
      {!!workspace.managementNotice && <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
        <Text selectable style={{ color: workspace.managementRefreshFailed ? WARNING : "#ffffff", fontWeight: "700" }}>{workspace.managementNotice}</Text>
        {workspace.managementRefreshFailed && <TogglePillButton color="brand" onPress={() => void workspace.refresh()}>
          {t("meetingWorkspace.refresh", { defaultValue: "Refresh" })}
        </TogglePillButton>}
      </View>}
      {latestAnswer && <View accessibilityLabel={t("meetingWorkspace.latestAnswer", { defaultValue: "V's latest answer" })} style={embedded?{backgroundColor:"#50545a",borderWidth:1,borderColor:brand.primary,borderRadius:7,paddingVertical:10,paddingHorizontal:12,marginBottom:10,gap:6}:{backgroundColor:colors.card,borderWidth:2,borderColor:brand.primary,borderRadius:14,borderCurve:"continuous",padding:14,gap:6}}>
        <View style={{flexDirection:"row",alignItems:"center",gap:12}}><Text selectable style={{color:"#fff",fontSize:12,fontFamily:"Inter_700Bold"}}>V</Text>{latestAnswer.recipientUserId!==null&&<Text style={{color:"#d2d5da",fontSize:11}}>{t("meetingWorkspace.privateWith",{defaultValue:"Private with {{name}}",name:snapshot.participants.find(person=>person.userId===(latestAnswer.userId===snapshot.userId?latestAnswer.recipientUserId:latestAnswer.userId))?.displayName})}</Text>}</View>
        <Text selectable style={{ color: "#ffffff" }}>{latestAnswer.text}</Text>
        <Text selectable style={{ color: "#d8dbe0", fontSize:11 }}>{t("meetingWorkspace.savedTranscript", { defaultValue: "Saved in the transcript" })}</Text>
      </View>}

      <MeetingTimeline
        sourceSurface={embedded}
        snapshot={snapshot}
        recipientUserId={workspace.recipientUserId}
        search={search}
        speakerUserId={speakerUserId}
        now={workspace.now}
        brandPrimary={brand.primary}
        onOpenFile={(file) => void workspace.openFile(file)}
      />


      <View accessibilityRole="summary" style={embedded?{minHeight:20,flexDirection:"row",flexWrap:"wrap",gap:14,paddingVertical:3,paddingHorizontal:4}:{minHeight:22,gap:4}}>
        {scopedActivity.map((activity) => <Text key={`${activity.userId}:${activity.recipientUserId}`} selectable style={{ color: "#ffffff" }}>
          {snapshot.participants.find((person) => person.userId === activity.userId)?.displayName ?? t("meetingWorkspace.attendee", { defaultValue: "An attendee" })} {activity.kind === "file"
            ? t("meetingWorkspace.addingFile", { defaultValue: "is adding a file…" })
            : t("meetingWorkspace.typing", { defaultValue: "is typing a message…" })}
        </Text>)}
      </View>


    </MeetingScrollContent>
      {!ended&&<EmbeddedMeetingComposer sourceSurface={embedded} workspace={workspace} inputRef={composerRef}/>}

  </KeyboardAvoidingView></>;
}
