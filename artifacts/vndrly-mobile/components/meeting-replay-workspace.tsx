import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Audio } from "expo-av";
import { useTranslation } from "react-i18next";
import type { MeetingSnapshot } from "@workspace/api-client-react/meeting-workspace";

import TogglePillButton from "@/components/TogglePillButton";
import GateSelectField from "@/components/GateSelectField";
import NativeAudioRange from "@/components/work-hub/NativeAudioRange";
import LocalDateTimeField from "@/components/work-hub/LocalDateTimeField";
import { useBrand } from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";
import { apiFetch, getApiBase } from "@/lib/api";
import { captureAuthScope, getToken, isAuthScopeCurrent } from "@/lib/auth";
import { downloadAndShareMeetingReplayFile } from "@/lib/meeting-files";

type ReplayEvent = {
  key: string;
  type: "transcript" | "message" | "file" | "askv_answer" | "gap";
  offsetMs: number;
  endOffsetMs: number | null;
  payload: Record<string, unknown>;
};

type ReplayManifest = {
  schemaVersion: number;
  rendererVersion: number;
  status: "complete" | "incomplete";
  complete: boolean;
  occurrence: { startedAt: string; durationMs: number };
  audio: Array<{ sequence: number; startsAtMs: number; endsAtMs: number; downloadPath: string }>;
  gaps: Array<{ startsAtMs: number; endsAtMs: number; reason: string }>;
  events: ReplayEvent[];
};

type ReplayAssignment = {
  id: string;
  assigneeUserId: number;
  requirement: "optional" | "required";
  dueAt: string | null;
  status: "not_started" | "in_progress" | "completed";
  watchedMs: number;
  lastPositionMs: number;
  completedAt: string | null;
};

const VERSION_HEADERS = {
  "x-replay-renderer-version": "1",
  "x-replay-schema-version": "2",
};

export function replayEventsAt(events: ReplayEvent[], playheadMs: number) {
  return events.filter((event) => event.offsetMs <= playheadMs && !["speaker", "activity"].includes(event.type));
}

function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function absoluteUrl(path: string) {
  return path.startsWith("http") ? path : `${getApiBase()}${path}`;
}

export default function MeetingReplayWorkspace({ occurrenceId, meeting }: { occurrenceId: string; meeting: MeetingSnapshot }) {
  const colors = useColors();
  const {width,height}=useWindowDimensions();
  const [assignOpen,setAssignOpen]=useState(false);
  const { t } = useTranslation();
  const brand = useBrand();
  const [manifest, setManifest] = useState<ReplayManifest | null>(null);
  const [assignments, setAssignments] = useState<ReplayAssignment[]>([]);
  const [viewerToken, setViewerToken] = useState<string | null>(null);
  const [myAssignment, setMyAssignment] = useState<ReplayAssignment | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const playheadRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const playingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<number | null>(null);
  const [requirement, setRequirement] = useState<"optional" | "required">("required");
  const [dueAt, setDueAt] = useState("");
  const soundRef = useRef<Audio.Sound | null>(null);
  const loadedSequenceRef = useRef<number | null>(null);

  useEffect(() => { playheadRef.current = playhead; }, [playhead]);
  useEffect(() => { playingRef.current = playing; }, [playing]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch<ReplayManifest>(`/api/work-hub/meetings/${occurrenceId}/replay`, { headers: VERSION_HEADERS }),
      apiFetch<{ assignments: ReplayAssignment[] }>(`/api/work-hub/meetings/${occurrenceId}/replay/assignments`),
      apiFetch<{ assignment: ReplayAssignment | null; viewerSessionId: string | null }>(`/api/work-hub/meetings/${occurrenceId}/replay/watch/session`, { method: "POST", body: "{}" }),
    ]).then(([nextManifest, listed, watch]) => {
      if (cancelled) return;
      setManifest(nextManifest);
      setAssignments(listed.assignments);
      setMyAssignment(watch.assignment);
      setViewerToken(watch.viewerSessionId);
      setPlayhead(watch.assignment?.lastPositionMs ?? 0);
    }).catch((cause) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : t("meetingReplay.unavailable", { defaultValue: "Meeting replay is unavailable." }));
    });
    return () => {
      cancelled = true;
      const sound = soundRef.current;
      soundRef.current = null;
      loadedSequenceRef.current = null;
      if (sound) void sound.unloadAsync();
    };
  }, [occurrenceId, t]);

  const chunk = useMemo(
    () => manifest?.audio.find((item) => playhead >= item.startsAtMs && playhead < item.endsAtMs) ?? null,
    [manifest, playhead],
  );

  useEffect(() => {
    if (!playing || !manifest) return;
    if (!chunk) {
      const timer = setInterval(() => setPlayhead((value) => Math.min(manifest.occurrence.durationMs, value + 250)), 250);
      return () => clearInterval(timer);
    }
    let cancelled = false;
    void (async () => {
      if (loadedSequenceRef.current !== chunk.sequence) {
        const previous = soundRef.current;
        soundRef.current = null;
        loadedSequenceRef.current = null;
        if (previous) await previous.unloadAsync();
        const token = await getToken();
        if (!token) throw new Error(t("meetingReplay.signInRequired", { defaultValue: "Sign in again to play this meeting." }));
        const result = await Audio.Sound.createAsync(
          { uri: absoluteUrl(chunk.downloadPath), headers: { authorization: `Bearer ${token}`, ...VERSION_HEADERS } },
          { shouldPlay: false },
          (status) => {
            if (!status.isLoaded) return;
            if (typeof status.positionMillis === "number") setPlayhead(Math.min(chunk.endsAtMs, chunk.startsAtMs + status.positionMillis));
            if (status.didJustFinish) setPlayhead(chunk.endsAtMs);
          },
        );
        if (cancelled) { await result.sound.unloadAsync(); return; }
        soundRef.current = result.sound;
        loadedSequenceRef.current = chunk.sequence;
        await result.sound.setPositionAsync(Math.max(0, playheadRef.current - chunk.startsAtMs));
      }
      if (playingRef.current) await soundRef.current?.playAsync();
    })().catch((cause) => {
      if (!cancelled) {
        setPlaying(false);
        setError(cause instanceof Error ? cause.message : t("meetingReplay.unavailable", { defaultValue: "Meeting replay is unavailable." }));
      }
    });
    return () => { cancelled = true; };
  }, [chunk, manifest, playing, t]);

  useEffect(() => {
    if (!manifest || playhead < manifest.occurrence.durationMs) return;
    setPlaying(false);
  }, [manifest, playhead]);

  useEffect(() => {
    if (!playing || !viewerToken) return;
    const send = () => apiFetch<{ assignment: ReplayAssignment }>(`/api/work-hub/meetings/${occurrenceId}/replay/watch/progress`, {
      method: "POST",
      headers: { "x-replay-view-session": viewerToken },
      body: JSON.stringify({ playheadMs: Math.round(playheadRef.current) }),
    }).then((result) => {
      setMyAssignment(result.assignment);
      setAssignments((rows) => rows.map((row) => row.id === result.assignment.id ? result.assignment : row));
    }).catch(() => undefined);
    const timer = setInterval(() => void send(), 5_000);
    return () => { clearInterval(timer); void send(); };
  }, [occurrenceId, playing, viewerToken]);

  async function togglePlayback() {
    if (playing) {
      setPlaying(false);
      await soundRef.current?.pauseAsync();
      return;
    }
    setError(null);
    setPlaying(true);
  }

  async function seekReplay(next:number) {
    const position=Math.round(next/250)*250;
    playheadRef.current=position;setPlaying(false);await soundRef.current?.pauseAsync();
    if(chunk&&position>=chunk.startsAtMs&&position<chunk.endsAtMs)await soundRef.current?.setPositionAsync(Math.max(0,position-chunk.startsAtMs));
    setPlayhead(position);
  }

  async function assign() {
    if (assignee === null) return;
    try {
      const result = await apiFetch<{ assignment: ReplayAssignment }>(`/api/work-hub/meetings/${occurrenceId}/replay/assignments`, {
        method: "POST",
        body: JSON.stringify({ assigneeUserId: assignee, requirement, dueAt: dueAt ? new Date(dueAt).toISOString() : null }),
      });
      setAssignments((rows) => [...rows.filter((row) => row.id !== result.assignment.id), result.assignment]);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("meetingReplay.assignFailed", { defaultValue: "Catch-up could not be assigned." }));
    }
  }

  async function openReplayFile(event: ReplayEvent) {
    const fileName = event.payload.fileName;
    const contentType = event.payload.contentType;
    const byteSize = event.payload.byteSize;
    if (event.type !== "file" || typeof event.payload.downloadPath !== "string" || typeof fileName !== "string" || typeof contentType !== "string" || typeof byteSize !== "number") return;
    const authScope = captureAuthScope();
    const assertCurrent = () => {
      if (!isAuthScopeCurrent(authScope)) throw Object.assign(new Error("Request authorization changed"), { name: "AbortError" });
    };
    try {
      await downloadAndShareMeetingReplayFile({ occurrenceId, replayEventId: event.key, fileName, contentType, byteSize, authScope, assertCurrent });
      setError(null);
    } catch (cause) {
      if ((cause as Error | undefined)?.name !== "AbortError") setError(t("meetingReplay.fileOpenFailed", { defaultValue: "The shared file could not be opened." }));
    }
  }

  if (error && !manifest) return <Text accessibilityRole="alert" style={{ color: "#ffffff" }}>{error}</Text>;
  if (!manifest) return <Text accessibilityLiveRegion="polite" style={{ color: "#ffffff" }}>{t("meetingReplay.loading", { defaultValue: "Loading timed replay…" })}</Text>;

  const visibleEvents = replayEventsAt(manifest.events, playhead);
  const progress = myAssignment ? Math.min(100, Math.round(myAssignment.watchedMs / manifest.occurrence.durationMs * 100)) : null;
  const inGap = manifest.gaps.some((gap) => playhead >= gap.startsAtMs && playhead < gap.endsAtMs);

  return <View accessibilityLabel={t("meetingReplay.label", { defaultValue: "Timed meeting replay" })} style={{ marginTop:12,padding:12,borderWidth:1,borderColor:brand.primary,borderRadius:8,backgroundColor:"#3a3d42" }}>
    <View style={{gap:8}}>
      <Text accessibilityRole="header" selectable style={{ color: "#ffffff", fontFamily:"Inter_700Bold",fontWeight:"700",fontSize:17,lineHeight:22 }}>{t("meetingReplay.title", { defaultValue: "Watch meeting replay" })}</Text>
      <Text selectable style={{ color: "#ffffff" }}>{manifest.complete ? t("meetingReplay.completeRecording", { defaultValue: "Complete recording" }) : t("meetingReplay.hasGaps", { defaultValue: "Replay includes clearly marked gaps" })}</Text>
      {myAssignment && <Text selectable style={{ color: "#ffffff", fontWeight: "700" }}>{myAssignment.requirement === "required" ? t("meetingReplay.required", { defaultValue: "Required" }) : t("meetingReplay.optional", { defaultValue: "Optional" })} · {myAssignment.status === "completed" ? t("meetingReplay.completed", { defaultValue: "Completed" }) : `${progress}%`}</Text>}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12,marginVertical:12 }}>
        <TogglePillButton color="brand" solid accessibilityLabel={playing ? t("meetingReplay.pause", { defaultValue: "Pause" }) : t("meetingReplay.play", { defaultValue: "Play" })} onPress={() => void togglePlayback()} style={{ flex:0,height:32,minHeight:32 }}>
          {playing ? t("meetingReplay.pause", { defaultValue: "Pause" }) : t("meetingReplay.play", { defaultValue: "Play" })}
        </TogglePillButton>
        <Text selectable style={{ color: "#ffffff", fontVariant: ["tabular-nums"] }}>{clock(playhead)} / {clock(manifest.occurrence.durationMs)}</Text>
      </View>
      <NativeAudioRange label={t("meetingReplay.timeline",{defaultValue:"Replay timeline"})} value={playhead} maximum={manifest.occurrence.durationMs} color={brand.primary} onChange={next=>void seekReplay(next)}/>
      {inGap && <Text accessibilityLiveRegion="polite" selectable style={{ color: "#ffffff" }}>{t("meetingReplay.gap", { defaultValue: "This portion of the meeting has no recorded audio." })}</Text>}
      {!!error && <Text accessibilityRole="alert" selectable style={{ color: "#ffffff" }}>{error}</Text>}
    </View>

    <ScrollView accessibilityLabel={t("meetingReplay.events", { defaultValue: "Meeting replay events" })} style={{ height:Math.max(180,Math.min(height*.45,480)),minHeight:180 }} contentContainerStyle={{ gap: 8 }}>
      {visibleEvents.map((event) => {
        const name = String(event.payload.displayName ?? (event.type === "askv_answer" ? "V" : t("meetingReplay.attendee", { defaultValue: "Attendee" })));
        const text = String(event.payload.text ?? event.payload.body ?? event.payload.fileName ?? event.payload.reason ?? "");
        return <View key={event.key} style={{ backgroundColor:"#454548",borderRadius:16,paddingVertical:10,paddingHorizontal:12,maxWidth:width<=640?"95%":"88%", gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text selectable style={{ color: name === "V" ? "#ffffff" : brand.primary, fontWeight:"700",fontFamily:"Inter_700Bold",fontSize:12 }}>{name}</Text><Text selectable style={{ color:"#aeb3bb",fontSize:10 }}>{clock(event.offsetMs)}</Text></View>
          <Text selectable style={{color:"#ececec",fontSize:14,lineHeight:20.3,fontFamily:"Inter_400Regular"}}>{text}</Text>
          {event.type === "file" && typeof event.payload.downloadPath === "string" && <Pressable accessibilityRole="link" onPress={()=>void openReplayFile(event)}><Text style={{color:brand.primary,textDecorationLine:"underline"}}>{t("meetingReplay.openFile",{defaultValue:"Open shared file"})}</Text></Pressable>}
        </View>;
      })}
    </ScrollView>

    {meeting.canManage && <View style={{marginTop:12,padding:12}}><Pressable accessibilityRole="button" accessibilityState={{expanded:assignOpen}} onPress={()=>setAssignOpen(value=>!value)}><Text style={{color:'#ececec',fontFamily:'Inter_700Bold',fontSize:14}}>{assignOpen?'▾':'▸'} {t('meetingReplay.assignCatchUp',{defaultValue:'Assign catch-up'})}</Text></Pressable>{assignOpen&&<><View style={{flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:10}}><View style={{minWidth:160,flex:1}}><GateSelectField label={t('meetingReplay.assignee',{defaultValue:'Attendee'})} value={assignee===null?'':String(assignee)} onChange={value=>setAssignee(value?Number(value):null)} options={[{value:'',label:t('meetingReplay.chooseAttendee',{defaultValue:'Choose attendee'})},...meeting.participants.filter(person=>person.role!=='host'&&!person.removedAt).map(person=>({value:String(person.userId),label:person.displayName}))]}/></View><View style={{minWidth:120}}><GateSelectField label={t('meetingReplay.requirement',{defaultValue:'Requirement'})} value={requirement} onChange={value=>setRequirement(value as 'required'|'optional')} options={[{value:'required',label:t('meetingReplay.required',{defaultValue:'Required'})},{value:'optional',label:t('meetingReplay.optional',{defaultValue:'Optional'})}]}/></View><LocalDateTimeField hideLabel label={t('meetingReplay.dueDate',{defaultValue:'Due date'})} value={dueAt} onChange={setDueAt}/><TogglePillButton color="brand" solid style={{height:32,minHeight:32}} disabled={assignee===null} onPress={()=>void assign()}>{t('meetingReplay.assign',{defaultValue:'Assign'})}</TogglePillButton></View><View style={{marginTop:10}}>{assignments.map(row=><Text key={row.id} style={{color:'#e1e3e7',fontSize:12}}>• {meeting.participants.find(person=>person.userId===row.assigneeUserId)?.displayName??t('meetingReplay.attendee',{defaultValue:'Attendee'})} · {row.requirement} · {row.status}{row.dueAt?' · '+new Date(row.dueAt).toLocaleString():''}</Text>)}</View></>}</View>}
  </View>;
}
