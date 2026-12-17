import WorkHubCallTranscript from "./WorkHubCallTranscript";
import {useAuth} from '@/hooks/use-auth';
import {useCommsSeen} from '@/lib/comms-seen';
import CommsUnreadIconNative from './work-hub/CommsUnreadIconNative';
import NativeAudioRange from './work-hub/NativeAudioRange';
import CallContactPickerNative from './work-hub/CallContactPickerNative';
import TaskActionPopover,{type TaskActionAnchor} from './work-hub/TaskActionPopover';
import {isIPhoneCommunications} from '../../vndrly/src/lib/communications-device';
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Platform,
  ScrollView,
  StyleSheet,useWindowDimensions,
  Text,
  View,
} from "react-native";
import { Audio } from "expo-av";
import { randomUUID } from "expo-crypto";
import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import { apiFetch, getApiBase } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useColors } from "@/hooks/useColors";
import { nativeWorkHubDeviceIdentity } from "@/hooks/use-work-hub-device-presence";
import WorkHubMiniCardButton from "@/components/work-hub/WorkHubMiniCardButton";
import BrandedCheckbox from '@/components/BrandedCheckbox';
import SphereBackButton from '@/components/SphereBackButton';
import WorkHubIcon,{type WorkHubIconName} from '@/components/work-hub/WorkHubIcon';
import { closeInternalCallAudio } from "@/lib/call-audio-control";
import WorkHubAudioRoom from "@/components/WorkHubAudioRoom";
import { useNativeCallCompanion } from "@/components/NativeCallCompanion";
import { useTranslation } from "react-i18next";
import { loadIncomingCall, type WorkHubCall as Call } from "@/lib/notification-destination";
type Mail = {
  id: string;
  senderUserId?: number;
  senderName: string;
  createdAt: string;
  readAt: string | null;
  transcript: string | null;
  transcriptionState?: string;
  durationMs: number;
};
type Person = { id: number; displayName: string; organizationName?: string; role?: string; operationalRole?: string };
type Settings = { available: boolean; speedDial: number[] };
type LogEntry = {
  id: string;
  name: string;
  contactId?: number;
  createdAt: string;
  label: "Outgoing" | "Incoming" | "Missed" | "Voicemail";
  call?: Call;
  voicemail?: Mail;
};
const unavailable = ["missed", "declined", "busy", "unavailable"];
type IconName = React.ComponentProps<typeof Ionicons>["name"];
const directoryRoles: Record<string, string> = {
  admin: "Administrative Team Member",
  member: "Staff",
  field_employee: "Gatekeeper",
  gatekeeper: "Gatekeeper",
  gate_supervisor: "Gate Supervisor",
  office: "Administrative Team Member",
};
function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
function playbackClock(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
export default function WorkHubCalls({ incomingCall, embedded = false }: { incomingCall?: Call; embedded?: boolean }) {
  const colors = useColors();
  const { t } = useTranslation();
  const {width:viewportWidth}=useWindowDimensions();
  const callCompanion = useNativeCallCompanion(),{user}=useAuth(),callSeen=useCommsSeen(`${user?.id}:${user?.activeMembershipId}`,"calls");
  const incomingCallId = incomingCall?.id;
  const [calls, setCalls] = useState<Call[]>(incomingCall ? [incomingCall] : []),
    [mail, setMail] = useState<Mail[]>([]),
    [people, setPeople] = useState<Person[]>([]),
    [settings, setSettings] = useState<Settings>({
      available: true,
      speedDial: [],
    });
  const [loading, setLoading] = useState(!incomingCall),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [transcriptCall, setTranscriptCall] = useState<string | null>(null);
  const [directoryOpen, setDirectoryOpen] = useState(false),[directoryAnchor,setDirectoryAnchor]=useState<TaskActionAnchor|null>(null),[contactsOpen,setContactsOpen]=useState(false);
  const directoryTrigger=useRef<View>(null);
  const [contact, setContact] = useState<Person | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selectedMail, setSelectedMail] = useState<string | null>(null);
  const [search, setSearch] = useState(""),
    [selected, setSelected] = useState<string | null>(null),
    [voicemailCall, setVoicemailCall] = useState<string | null>(null);
  const [recording, setRecording] = useState(false),
    [clip, setClip] = useState<{
      uri: string;
      durationMs: number;
      id: string;
      callId: string;
    } | null>(null),
    [playing, setPlaying] = useState<string | null>(null);
  const [playbackPosition, setPlaybackPosition] = useState(0);
  const [playbackVolume, setPlaybackVolume] = useState(1),[playbackMuted,setPlaybackMuted]=useState(false);
  const [seekWidth, setSeekWidth] = useState(0);
  const microphone = useRef<Audio.Recording | null>(null),
    sound = useRef<Audio.Sound | null>(null),
    recordingTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    mounted = useRef(true),
    polling = useRef(false),
    eventPolling = useRef(false),
    eventCursor = useRef(0),
    clipUri = useRef<string | null>(null);
  const recordingCall = useRef("");
  const loadedMail = useRef<string | null>(null);
  const startedAt = useRef(0),
    dialAttempt = useRef<{
      recipientUserId: number;
      operationId: string;
    } | null>(null);
  const load = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      if (incomingCallId) {
        const call = await loadIncomingCall(incomingCallId);
        if (mounted.current) setCalls(call ? [call] : []);
        return;
      }
      const [history, voicemail, preferences] = await Promise.all([
        apiFetch<Call[]>("/api/work-hub/calls"),
        apiFetch<Mail[]>("/api/work-hub/voicemail"),
        apiFetch<Settings>("/api/work-hub/calls/settings"),
      ]);
      if (mounted.current) {
        setCalls(history);
        setMail(voicemail);
        setSettings(preferences);
      }
    } finally {
      polling.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [incomingCallId]);
  const report = (cause: unknown) => {
    if (mounted.current)
      setError(
        cause instanceof Error
          ? cause.message
          : "Call operation failed. Please retry.",
      );
  };
  const pollCallEvents = useCallback(async () => {
    if (eventPolling.current) return;
    eventPolling.current = true;
    try {
      const page = await apiFetch<{
        gap: boolean;
        latestSequence: number | null;
        events: Array<{
          sequence: number;
          type: string;
          payload: {
            subject?: { type?: unknown; id?: unknown };
          };
        }>;
      }>(
        `/api/work-hub/events?transport=poll&after=${eventCursor.current}`,
      );
      if (typeof page.latestSequence === "number")
        eventCursor.current = Math.max(
          eventCursor.current,
          page.latestSequence,
        );
      const transitions = new Map<string, string>();
      let voicemailChanged = false;
      for (const event of page.events) {
        eventCursor.current = Math.max(eventCursor.current, event.sequence);
        const subject = event.payload.subject;
        if (subject?.type === "work_hub_voicemail") {
          voicemailChanged = true;
          continue;
        }
        if (
          subject?.type !== "work_hub_call" ||
          typeof subject.id !== "string"
        )
          continue;
        const status =
          event.type === "work_hub.call.answered"
            ? "active"
            : event.type === "work_hub.call.declined"
              ? "declined"
              : event.type === "work_hub.call.missed"
                ? "missed"
                : event.type === "work_hub.call.ended"
                  ? "ended"
                  : null;
        if (status) transitions.set(subject.id, status);
      }
      if (page.gap || voicemailChanged || transitions.size > 0) {
        if (transitions.size > 0 && mounted.current)
          setCalls((rows) =>
            rows.map((call) =>
              transitions.has(call.id)
                ? { ...call, status: transitions.get(call.id)! }
                : call,
            ),
          );
        await load();
      }
    } finally {
      eventPolling.current = false;
    }
  }, [load]);
  const stopRecording = async () => {
    if (recordingTimer.current) clearTimeout(recordingTimer.current);
    recordingTimer.current = null;
    const recorder = microphone.current;
    microphone.current = null;
    if (!recorder) return;
    try {
      await recorder.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });
      const uri = recorder.getURI();
      if (uri && mounted.current) {
        clipUri.current = uri;
        setClip({
          uri,
          durationMs: Math.max(
            1,
            Math.min(120000, Date.now() - startedAt.current),
          ),
          id: randomUUID(),
          callId: recordingCall.current,
        });
      }
    } catch (cause) {
      report(cause);
    } finally {
      if (mounted.current) setRecording(false);
    }
  };
  useEffect(() => {
    mounted.current = true;
    void load().then(pollCallEvents).catch(report);
    const interval = setInterval(() => {
      if (AppState.currentState === "active") void load().catch(report);
    }, 4000);
    const eventInterval = setInterval(() => {
      if (AppState.currentState === "active")
        void pollCallEvents().catch(report);
    }, 1000);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") void stopRecording();
      else void load().catch(report);
    });
    return () => {
      mounted.current = false;
      clearInterval(interval);
      clearInterval(eventInterval);
      subscription.remove();
      if (recordingTimer.current) clearTimeout(recordingTimer.current);
      void microphone.current?.stopAndUnloadAsync().catch(() => undefined);
      microphone.current = null;
      void sound.current?.unloadAsync().catch(() => undefined);
      sound.current = null;
      void Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(
        () => undefined,
      );
      if (clipUri.current)
        void FileSystem.deleteAsync(clipUri.current, {
          idempotent: true,
        }).catch(() => undefined);
    };
  }, [load, pollCallEvents]);
  useEffect(() => {
    if (incomingCallId || !directoryOpen) return;
    let current = true;
    const timer = setTimeout(() => {
      void apiFetch<Person[]>(
        "/api/work-hub/people?directory=calls",
      )
        .then((rows) => {
          if (current) setPeople(rows);
        })
        .catch(report);
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [directoryOpen, incomingCallId]);
  const action = async (path: string, body?: unknown, method = "POST") => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch(path, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      await load();
    } catch (cause) {
      report(cause);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const dial = async (recipientUserId: number) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (dialAttempt.current?.recipientUserId !== recipientUserId)
        dialAttempt.current = { recipientUserId, operationId: randomUUID() };
      const call = await apiFetch<Call>("/api/work-hub/calls", {
        method: "POST",
        body: JSON.stringify(dialAttempt.current),
      });
      dialAttempt.current = null;
      setDirectoryOpen(false);
      setSelected(call.id);
      setExpanded(`call-${call.id}`);
      setSelectedMail(null);
      setCalls(current => [call, ...current.filter(entry => entry.id !== call.id)]);
      callCompanion?.track(call);
      setVoicemailCall(unavailable.includes(call.status) ? call.id : null);
      await load();
    } catch (cause) {
      report(cause);
    } finally {
      setBusy(false);
    }
  };
  const respond = async (call: Call, response: string) => {
    if (callCompanion && (response === "accept" || response === "decline" || response === "end")) {
      callCompanion.respond(call, response);
      return;
    }
    try {
      if (response === "end") await closeInternalCallAudio(call.id);
      setSelected(call.id);
      setVoicemailCall(null);
      const identity = response === "accept" ? await nativeWorkHubDeviceIdentity() : null;
      await action(`/api/work-hub/calls/${call.id}/respond`, { action: response, ...(identity ?? {}) });
    } catch (cause) {
      report(cause);
    }
  };
  const saveSettings = (next: Settings) =>
    action("/api/work-hub/calls/settings", next, "PUT");
  const startRecording = async () => {
    if (busy || recording || !voicemailCall) return;
    setBusy(true);
    setError("");
    try {
      await sound.current?.unloadAsync();
      sound.current = null;
      loadedMail.current = null;
      setPlaying(null);
      const permission = await Audio.requestPermissionsAsync();
      if (permission.status !== "granted")
        throw new Error("Allow microphone access to record a voicemail.");
      if (!mounted.current) return;
      if (clipUri.current) {
        await FileSystem.deleteAsync(clipUri.current, { idempotent: true });
        clipUri.current = null;
      }
      setClip(null);
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });
      const recorder = new Audio.Recording();
      microphone.current = recorder;
      await recorder.prepareToRecordAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
      );
      await recorder.startAsync();
      if (!mounted.current) {
        await recorder.stopAndUnloadAsync();
        return;
      }
      recordingCall.current = voicemailCall;
      microphone.current = recorder;
      startedAt.current = Date.now();
      setRecording(true);
      recordingTimer.current = setTimeout(() => void stopRecording(), 120000);
    } catch (cause) {
      await microphone.current?.stopAndUnloadAsync().catch(() => undefined);
      microphone.current = null;
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(
        () => undefined,
      );
      report(cause);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const sendVoicemail = async () => {
    if (!clip || !voicemailCall || clip.callId !== voicemailCall || busy)
      return;
    setBusy(true);
    setError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Sign in again to send your voicemail.");
      const info = await FileSystem.getInfoAsync(clip.uri);
      if (!info.exists || (info.size ?? 0) > 4 * 1024 * 1024)
        throw new Error("Record a shorter message under 4 MB.");
      const uploaded = await FileSystem.uploadAsync(
        `${getApiBase()}/api/work-hub/calls/${voicemailCall}/voicemail`,
        clip.uri,
        {
          httpMethod: "POST",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: {
            Authorization: `Bearer ${token}`,
            "x-vndrly-client": "ios",
            "Content-Type": "audio/mp4",
            "x-operation-id": clip.id,
            "x-duration-ms": String(clip.durationMs),
          },
        },
      );
      if (uploaded.status < 200 || uploaded.status >= 300) {
        let message =
          "Voicemail could not be sent. Retry your saved recording.";
        try {
          const result = JSON.parse(uploaded.body);
          message = result.error?.message ?? result.message ?? message;
        } catch {
          /* preserve retry message */
        }
        throw new Error(message);
      }
      await FileSystem.deleteAsync(clip.uri, { idempotent: true });
      clipUri.current = null;
      setClip(null);
      setVoicemailCall(null);
      setNotice("Private voicemail sent.");
      await load();
    } catch (cause) {
      report(cause);
    } finally {
      setBusy(false);
    }
  };
  const play = async (item: Mail) => {
    if (busy || recording) return;
    setBusy(true);
    setError("");
    try {
      if (playing === item.id) {
        await sound.current?.pauseAsync();
        setPlaying(null);
        return;
      }
      if (loadedMail.current === item.id && sound.current) {
        await sound.current.playAsync();
        setPlaying(item.id);
        return;
      }
      await sound.current?.unloadAsync();
      sound.current = null;
      loadedMail.current = null;
      setPlaybackPosition(0);
      const token = await getToken();
      if (!token) throw new Error("Sign in again to listen.");
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });
      const source = {
        uri: `${getApiBase()}/api/work-hub/voicemail/${item.id}/audio`,
        headers: { Authorization: `Bearer ${token}`, "x-vndrly-client": "ios" },
      };
      const result = await Audio.Sound.createAsync(source);
      sound.current = result.sound;
      loadedMail.current = item.id;
      await result.sound.setVolumeAsync(playbackMuted?0:playbackVolume);
      await result.sound.playAsync();
      setPlaying(item.id);
      result.sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded) {
          setPlaybackPosition(status.didJustFinish ? 0 : (status.positionMillis ?? 0));
          if (status.didJustFinish) {
            setPlaying(null);
            void result.sound.setPositionAsync(0).catch(report);
          }
        }
      });
      await load();
    } catch (cause) {
      report(cause);
      setPlaying(null);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const removeMail = async (item: Mail) => {
    if (loadedMail.current === item.id) {
      await sound.current?.unloadAsync();
      sound.current = null;
      loadedMail.current = null;
      setPlaying(null);
    }
    await action(`/api/work-hub/voicemail/${item.id}`, undefined, "DELETE");
  };
  const stopPlayback = () => {
    const audio = sound.current;
    sound.current = null;
    loadedMail.current = null;
    setPlaying(null);
    setPlaybackPosition(0);
    void audio?.unloadAsync().catch(report);
  };
  const button = (
    label: string,
    onPress: () => void,
    disabled = busy || recording,
  ) => (
    <WorkHubMiniCardButton color={/^(Delete|Decline|End|Remove)/.test(label) ? "red" : "brand"} compactOnTablet accessibilityLabel={label} disabled={disabled} onPress={onPress}>{label}</WorkHubMiniCardButton>
  );
  const active = calls.find((c) => c.id === (incomingCallId ?? selected)) ?? calls.find((c) => c.status === "active");
  const box = {
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  };
  const callDetails = active && !(active.incoming && active.status === "ringing") && (
        <View style={box}>
          <Text style={{ color: colors.text, fontWeight: "700" }}>
            {active.incoming ? active.callerName : active.recipientName} ·{" "}
            {active.status}
          </Text>
          {active.status === "active" && (
            <View style={{gap:12}}><WorkHubAudioRoom occurrenceId={active.occurrenceId} callId={active.id} autoStartCall onEndCall={() => void respond(active, "end")} /><WorkHubCallTranscript callId={active.id} live /></View>
          )}
          {active.status === "ringing" && button("End call", () => respond(active, "end"))}
          {!active.incoming &&
            unavailable.includes(active.status) &&
            button("Leave voicemail", () => setVoicemailCall(active.id))}
        </View>
      );
  const incomingBanner = (call: Call) => (
    <View key={call.id} style={box}>
      <Text style={{ color: colors.text, fontWeight: "700" }}>
        {call.callerName} is calling
      </Text>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {button("Accept", () => respond(call, "accept"))}
        {button("Decline", () => respond(call, "decline"))}
      </View>
    </View>
  );
  if (incomingCallId)
    return (
      <View style={{ gap: 12 }}>
        {error ? <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error}</Text> : null}
        {active?.status === "ringing" ? incomingBanner(active) : active?.id !== callCompanion?.trackedId ? callDetails : null}
        {!active && !error && (
          <Text accessibilityRole="alert" style={{ color: colors.mutedForeground }}>
            {t("notifications.destinationUnavailable", { defaultValue: "This notification's destination is no longer available." })}
          </Text>
        )}
      </View>
    );
  const log: LogEntry[] = [
    ...calls.map((call): LogEntry => ({
      id: "call-" + call.id, call,
      name: (call.incoming ? call.callerName : call.recipientName) ?? "Unknown contact",
      contactId: call.incoming ? call.callerUserId : call.recipientUserId,
      createdAt: call.createdAt,
      label: !call.incoming ? "Outgoing" : unavailable.includes(call.status) ? "Missed" : "Incoming",
    })),
    ...mail.map((voicemail): LogEntry => ({
      id: "mail-" + voicemail.id, voicemail, name: voicemail.senderName,
      contactId: voicemail.senderUserId, createdAt: voicemail.createdAt, label: "Voicemail",
    })),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const words = normalizeSearch(search).split(/\s+/).filter(Boolean);
  const contacts = people.map(person => {
    const detail = [person.organizationName, directoryRoles[person.operationalRole ?? person.role ?? ""]].filter(Boolean).join(" · ");
    return { person, detail, match: normalizeSearch(person.displayName + " " + detail), saved: settings.speedDial.includes(person.id) };
  }).filter(({ match }) => words.every(word => match.includes(word) || (word.length > 3 && word.endsWith("s") && match.includes(word.slice(0, -1)))))
    .sort((a, b) => Number(b.saved) - Number(a.saved));
  const iconButton = (label: string, icon: IconName, onPress: () => void, disabled = false, size = 32) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} style={{ width: size, height: size, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.45 : 1 }}>
      <WorkHubIcon name={({"call-outline":"phone-outgoing","play-outline":"play",pause:"pause","volume-medium-outline":"volume-2","volume-mute-outline":"volume-x","expand-outline":"maximize-2"} as Partial<Record<IconName,WorkHubIconName>>)[icon]??"phone"} size={icon==="expand-outline"?20:16} color={colors.primary} />
    </Pressable>
  );
  const listenIn = (entryId: string, item: Mail) => {
    setExpanded(entryId);
    setSelectedMail(item.id);
    void play(item);
  };
  const audioBusy = busy || recording || active?.status === "active";
  const playback = (item: Mail) => {
    const position = loadedMail.current === item.id ? playbackPosition : 0;
    const fraction = item.durationMs > 0 ? Math.min(1, position / item.durationMs) : 0;
    const seconds = Math.round(item.durationMs / 1000);
    const seek = (value: number) => {
      if (loadedMail.current === item.id) void sound.current?.setPositionAsync(Math.min(item.durationMs, Math.max(0, value))).catch(report);
    };
    return (
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {iconButton(playing === item.id ? "Pause voicemail" : "Play voicemail", playing === item.id ? "pause" : "play-outline", () => void play(item), audioBusy)}
          <Text style={{ color: colors.text, fontVariant: ["tabular-nums"] }}>{playbackClock(position)}</Text>
          <NativeAudioRange label="Voicemail position" value={position} maximum={Math.max(1,item.durationMs)} onChange={seek} color={colors.primary} style={{flex:1,minWidth:0}}/>
          {iconButton(playbackMuted ? "Unmute voicemail" : "Mute voicemail", playbackMuted||!playbackVolume ? "volume-mute-outline" : "volume-medium-outline", () => {
            setPlaybackMuted(!playbackMuted);
            void sound.current?.setVolumeAsync(playbackMuted?playbackVolume:0).catch(report);
          })}
          <NativeAudioRange label="Voicemail volume" value={playbackMuted?0:playbackVolume} maximum={1} onChange={volume=>{setPlaybackMuted(false);setPlaybackVolume(volume);void sound.current?.setVolumeAsync(volume).catch(report);}} color={colors.primary} style={{width:48}}/>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete voicemail" disabled={busy || recording}
            onPress={() => void removeMail(item)} style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap:6,minHeight:32 }}>
            <Text style={{ color: colors.text }}>Delete</Text><WorkHubIcon name="trash-2" size={14} color={colors.primary} />
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{seconds} {seconds === 1 ? "second" : "seconds"}</Text>
          {item.transcript?<Text selectable style={{color:colors.text,flex:1}}>{item.transcript}</Text>:button("Transcribe",()=>void action('/api/work-hub/voicemail/'+item.id+'/transcribe',{}),busy)}
        </View>
      </View>
    );
  };
  const backdrop = { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", padding: 16, paddingTop: 76 } as const;
  const modalCard = { ...box, width: "100%", maxWidth: 540, maxHeight: "85%" } as const;
  const phone=(Platform.OS==="ios"&&!Platform.isPad)||isIPhoneCommunications();
  const directoryContent=<View style={phone?{flex:1,padding:8}:{gap:12}}><View style={phone?{...box,flex:1}:{gap:12}}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingBottom:8,borderBottomWidth:1,borderBottomColor:"#454548"}}>
            <View style={{flexDirection:"row",alignItems:"center",gap:8}}><WorkHubIcon name="phone" color={colors.primary}/><Text style={{color:colors.text,fontFamily:"Inter_700Bold",fontSize:17,lineHeight:22}}>Start a call</Text></View>
            {!phone&&iconButton("Expand start a call panel","expand-outline",()=>{setDirectoryAnchor(null);setContactsOpen(false);setDirectoryOpen(true);})}
          </View>
          <View style={{gap:8,minHeight:0,width:"100%"}}>
            <CallContactPickerNative people={people} loading={loading} value={contact?.id??null} onChange={setContact} speedDial={settings.speedDial} speedDialBusy={busy} onToggleSpeedDial={(id,saved)=>void action('/api/work-hub/calls/settings',{speedDialContact:{id,saved}},'PUT')}/>
            <View style={{alignItems:"flex-end"}}>{button("Call", () => { if (contact) void dial(contact.id); }, !contact || busy || recording)}</View>
          </View>
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error}</Text>}
          {(phone||!directoryAnchor)&&button(phone?"Back to call history":"Exit",()=>setDirectoryOpen(false))}
        </View></View>;
  if(directoryOpen&&(phone||!directoryAnchor))return directoryContent;
  return (
    <View style={{ ...box, padding: 0, gap: 0, ...(embedded ? { borderWidth: 0, borderRadius: 0, backgroundColor: "transparent" } : {}) }}>
      {!embedded && <View style={{ flexDirection: "row", paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}>
        {iconButton("New call", "call-outline", () => { setSearch(""); setContact(null); setError(""); setDirectoryOpen(true); })}
      </View>}
      <View style={{ padding: embedded ? 8 : 14, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}><CommsUnreadIconNative name="phone-incoming" compact count={mail.filter(row=>!row.readAt).length+calls.filter(row=>row.incoming&&unavailable.includes(row.status)&&!callSeen.seen.includes(row.id)).length} label="missed calls and voicemails"/><Text style={{ color: colors.text, fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,fontWeight: "700" }}>Call log</Text></View>
          <BrandedCheckbox label="Available" checked={settings.available} disabled={busy||loading} onChange={available=>void saveSettings({...settings,available})}/>
          {embedded&&<View ref={directoryTrigger}><SphereBackButton size={33} accessibilityLabel="Start a call" overlay={<WorkHubIcon name="plus" color="#fff"/>} onPress={()=>{setSearch('');setContact(null);setError('');setContactsOpen(false);if(!phone)directoryTrigger.current?.measureInWindow((x,y,width,height)=>setDirectoryAnchor({x,y,width,height}));setDirectoryOpen(true);}}/></View>}
        </View>
        {!!error && !directoryOpen && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error}</Text>}
        {!!notice && <Text accessibilityLiveRegion="polite" style={{ color: colors.primary }}>{notice}</Text>}

        {!callCompanion && calls.filter(call => call.incoming && call.status === "ringing").map(incomingBanner)}

        {loading&&<Text accessibilityLiveRegion="polite" style={{color:colors.mutedForeground,fontFamily:"Inter_400Regular",fontSize:14}}>Loading call log…</Text>}{!loading&&!log.length&&<Text style={{color:colors.mutedForeground,fontFamily:"Inter_400Regular",fontSize:14,borderWidth:1,borderColor:colors.border,borderRadius:8,padding:16}}>No calls or voicemail yet.</Text>}
        {log.map(entry => {
          const call = entry.call;
          const open = expanded === entry.id;
          const live = !!call && call.id === active?.id && call.id !== callCompanion?.trackedId && (call.status === "active" || (!call.incoming && call.status === "ringing"));
          const inProgress = !!call && (call.status === "active" || call.status === "ringing");
          const canRecord = !!call && !call.incoming && unavailable.includes(call.status);
          const recorder = !!call && voicemailCall === call.id;
          const currentMail = open ? mail.find(item => item.id === selectedMail) ?? entry.voicemail : undefined;
          const history = open ? log.filter(item => Number.isInteger(entry.contactId) ? item.contactId === entry.contactId : item.id === entry.id) : [];
          return (
            <View key={entry.id} style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}>
              <View style={{flexDirection:'row',alignItems:'center',minHeight:embedded?(viewportWidth>=768?32:40):50}}>
                <View style={{width:viewportWidth>=768?90:80,paddingHorizontal:viewportWidth>=640?12:8}}><Text style={{color:colors.text,fontFamily:'Inter_500Medium',fontSize:14,lineHeight:20}}>{entry.label}</Text></View>
                <View style={{flex:1,minWidth:0,paddingHorizontal:viewportWidth>=640?12:8,flexDirection:'row',alignItems:'center',gap:6}}><Pressable accessibilityRole="button" accessibilityLabel={'Speed dial for '+entry.name} accessibilityState={{selected:settings.speedDial.includes(entry.contactId??-1)}} disabled={busy||!Number.isInteger(entry.contactId)} onPress={()=>void action('/api/work-hub/calls/settings',{speedDialContact:{id:entry.contactId,saved:!settings.speedDial.includes(entry.contactId??-1)}},'PUT')} style={{width:24,height:32,alignItems:'center',justifyContent:'center'}}><WorkHubIcon name="star" size={14} color={colors.primary} fill={settings.speedDial.includes(entry.contactId??-1)?colors.primary:'none'}/></Pressable><Pressable accessibilityRole="button" accessibilityLabel={entry.name} accessibilityState={{expanded:open}} disabled={busy} onPress={()=>{stopPlayback();setSelectedMail(null);setExpanded(open?null:entry.id);if(call&&!open)callSeen.markSeen(call.id);}} style={{flex:1,minWidth:0,minHeight:32,justifyContent:'center'}}><Text style={{color:colors.text,fontFamily:'Inter_500Medium',fontSize:14,lineHeight:20}}>{entry.name}</Text></Pressable></View>
                <View style={{width:viewportWidth>=768?180:74,paddingHorizontal:viewportWidth>=640?12:8}}><Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18}}>{new Date(entry.createdAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</Text></View>
                <View style={{width:118,paddingHorizontal:viewportWidth>=640?12:8,flexDirection:'row',alignItems:'center',justifyContent:'flex-end',gap:6}}>{entry.voicemail&&iconButton('Listen to voicemail from '+entry.name,'play-outline',()=>listenIn(entry.id,entry.voicemail!),audioBusy,viewportWidth<=480?32:44)}{iconButton('Return call to '+entry.name,'call-outline',()=>void dial(entry.contactId!),busy||recording||inProgress||!Number.isInteger(entry.contactId),viewportWidth<=480?32:44)}</View>
              </View>
              {(open || live || recorder) && (
                <View style={{ padding:12,borderWidth:1,borderColor:"transparent",borderRadius:12,gap:8 }}>
                  {currentMail && playback(currentMail)}
                  {open && call?.transcriptAvailable && <View style={{gap:8}}>
                    {button(transcriptCall===call.id?"Close transcript":"View transcript",()=>setTranscriptCall(transcriptCall===call.id?null:call.id))}
                    {transcriptCall===call.id&&<WorkHubCallTranscript callId={call.id} viewerId={user?.id}/>}
                  </View>}
                  {live && call?.status === "ringing" && <Text style={{ color: colors.mutedForeground }}>Calling…</Text>}
                  {live && call?.status === "active" && (
                    <View style={{ gap: 8 }}><WorkHubAudioRoom inlineCallControls callExclude={[call.callerUserId,call.recipientUserId,user?.id??0]} occurrenceId={call.occurrenceId} callId={call.id} autoStartCall onEndCall={() => void respond(call, "end")} /></View>
                  )}
                  {live && call?.status === "ringing" && button("End call", () => void respond(call, "end"))}
                  {open && canRecord && <View style={{ alignItems: "flex-end" }}>{button("Leave voicemail", () => setVoicemailCall(call!.id))}</View>}
                  {recorder && (
                    <View style={{gap:12,padding:16,borderWidth:2,borderColor:colors.primary,borderRadius:14}}><Text style={{color:colors.text,fontFamily:"Inter_500Medium",fontSize:14}}>Leave a private voicemail</Text>
                      <Text style={{ color: colors.mutedForeground }}>Only the recipient can play this message. Up to two minutes.</Text>
                      {recording ? button("Stop recording", () => void stopRecording(), false)
                        : button(clip ? "Record again" : "Record message", () => void startRecording())}
                      {clip?.callId === voicemailCall && button(busy?"Sending…":"Send voicemail", () => void sendVoicemail(),busy)}{recording&&<Text accessibilityLiveRegion="polite" style={{color:colors.mutedForeground}}>Recording…</Text>}
                    </View>
                  )}
                  {open && (
                    <ScrollView nestedScrollEnabled accessibilityLabel={"Call history with " + entry.name} style={{maxHeight:240,borderTopWidth:1,borderBottomWidth:1,borderColor:"#454548"}}>
                      {history.map(item => (
                        <View key={item.id} style={{minHeight:36,flexDirection:"row",alignItems:"center",gap:16,borderTopWidth:1,borderColor:"#454548"}}>
                          <Text style={{ flex: 1, color: colors.text }}>{item.label}</Text>
                          {item.voicemail && iconButton("Listen to voicemail from " + item.name + ", " + new Date(item.createdAt).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"}), "play-outline", () => listenIn(entry.id, item.voicemail!), audioBusy, 28)}
                          <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{new Date(item.createdAt).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})}</Text>
                        </View>
                      ))}
                    </ScrollView>
                  )}
                </View>
              )}
            </View>
          );
        })}
      </View>
      <TaskActionPopover plain anchor={!phone&&directoryOpen?directoryAnchor:null} label="Start a call" busy={busy} assignmentWidth={480} edgeInset={12} padding={12} onClose={()=>{setDirectoryOpen(false);setDirectoryAnchor(null);}}>{directoryContent}</TaskActionPopover>
      <DismissibleModal contentHasCloseControl dismissLabel="close" visible={directoryOpen&&!directoryAnchor} transparent animationType="fade" onRequestClose={() => setDirectoryOpen(false)}>
        {directoryContent}
      </DismissibleModal>

    </View>
  );
}
