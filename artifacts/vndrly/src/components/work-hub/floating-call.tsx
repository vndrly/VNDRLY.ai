import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PhoneIncoming } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { MeetingSessionProvider, useMeetingSession } from "@/components/meeting-session-provider";
import { useAuth } from "@/hooks/use-auth";
import { brandStyleVars, useBrand } from "@/hooks/use-brand";
import { registerWorkHubBrowserDevice, reportWorkHubBrowserPresence, useWorkHubDevicePresence, workHubDeviceIdentity } from "@/hooks/use-work-hub-device-presence";
import { workHubRequest } from "@/lib/work-hub-client";
import { CallPartyButtons } from "@/components/work-hub/call-controls";
import "./floating-call.css";

type LiveCall = {
  id: string;
  occurrenceId: string;
  status: "ringing" | "active";
  incoming: boolean;
  guest?: boolean;
  callerUserId?: number;
  recipientUserId?: number;
  callerName?: string;
  recipientName?: string;
};
type Caption = { id: string; speakerUserId: number; speakerName: string | null; text: string };

function allowCallAudio() {
  try {
    const request = navigator.mediaDevices?.getUserMedia?.({ audio: true });
    void request?.then((stream) => stream.getTracks().forEach((track) => track.stop())).catch(() => undefined);
    if (typeof Audio === "undefined") return;
    const audio = new Audio();
    audio.muted = true;
    audio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    void audio.play?.()?.catch?.(() => undefined);
  } catch {
    // Answering still proceeds when this browser cannot prime playback.
  }
}
const RING_BLOCKED = "Click anywhere to enable the ringtone";
const ringWaiters = new Set<() => void>();
let callAudioArmed = false;

class BrowserCallTones {
  private ctx: AudioContext | null = null;
  private timer = 0;
  private nodes: AudioNode[] = [];
  private context() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try { this.ctx = new Ctor(); } catch { return null; }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    return this.ctx;
  }
  unlock() { this.context(); }
  stop() {
    window.clearInterval(this.timer);
    this.timer = 0;
    for (const node of this.nodes) { try { node.disconnect(); } catch { /* already gone */ } }
    this.nodes = [];
  }
  ring() {
    this.stop();
    const ctx = this.context();
    if (!ctx) return false;
    const burst = () => {
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(0, now);
      master.gain.linearRampToValueAtTime(0.25, now + 0.02);
      master.gain.setValueAtTime(0.25, now + 1.98);
      master.gain.linearRampToValueAtTime(0, now + 2);
      master.connect(ctx.destination);
      const mine: AudioNode[] = [master];
      for (const freq of [440, 480]) {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        osc.connect(master);
        osc.start(now);
        osc.stop(now + 2.05);
        mine.push(osc);
        this.nodes.push(osc);
      }
      this.nodes.push(master);
      window.setTimeout(() => {
        for (const node of mine) {
          try { node.disconnect(); } catch { /* already gone */ }
          this.nodes = this.nodes.filter(item => item !== node);
        }
      }, 2200);
    };
    burst();
    this.timer = window.setInterval(burst, 5000);
    return ctx.state === "running";
  }
}
const callTones = new BrowserCallTones();

function useArmCallAudio() {
  useEffect(() => {
    if (callAudioArmed) return;
    const events = ["pointerdown", "keydown", "touchstart"] as const;
    const arm = () => {
      callAudioArmed = true;
      for (const event of events) document.removeEventListener(event, arm, true);
      callTones.unlock();
      for (const waiter of ringWaiters) waiter();
    };
    for (const event of events) document.addEventListener(event, arm, true);
    return () => { for (const event of events) document.removeEventListener(event, arm, true); };
  }, []);
}

function useIncomingRing(ringing: boolean) {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!ringing) { callTones.stop(); setBlocked(false); return; }
    const start = () => setBlocked(!callTones.ring());
    start();
    ringWaiters.add(start);
    return () => { ringWaiters.delete(start); callTones.stop(); };
  }, [ringing]);
  return blocked;
}

const buttonClass = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-sm disabled:opacity-50";
const actionClass = `${buttonClass} border-white/20 hover:bg-white/10`;
const primaryActionClass = `${buttonClass} border-transparent bg-[var(--brand-primary)] font-medium text-[var(--brand-icon-color)] hover:brightness-110`;

function LiveCaptions({ callId, userId, enabled, status }: {
  callId: string;
  userId: number;
  enabled: boolean;
  status: string;
}) {
  const captions = useQuery({
    queryKey: ["work-hub", "call-transcript", callId, userId],
    queryFn: ({ signal }) => workHubRequest<{ segments: Caption[] }>(`/calls/${callId}/transcript`, { signal }),
    enabled,
    refetchInterval: 1_500,
    retry: false,
  });
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const segments = enabled ? captions.data?.segments : undefined;
  useEffect(() => {
    const log = scroll.current;
    if (log && follow.current) log.scrollTop = log.scrollHeight;
  }, [segments]);
  return (
    <div ref={scroll} role="log" aria-label="Live captions" aria-relevant="additions text"
      className="max-h-[min(45vh,22rem)] space-y-2 overflow-y-auto overscroll-contain"
      onScroll={event => {
        const log = event.currentTarget;
        follow.current = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
      }}>
      {segments?.map(segment => {
        const mine = segment.speakerUserId === userId;
        return (
          <div key={segment.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] break-words rounded-xl px-3 py-2 text-sm ${mine ? "bg-[var(--brand-primary)] text-[var(--brand-icon-color)]" : "bg-[#3a3d42] text-gray-100"}`}>
              <div className="text-xs font-semibold">{mine ? "You" : segment.speakerName ?? "Caller"}</div>
              <p className="whitespace-pre-wrap">{segment.text}</p>
            </div>
          </div>
        );
      })}
      {(!segments?.length || captions.isError) && (
        <p className="text-sm text-gray-300">{captions.isError && enabled ? "Live captions could not load." : status}</p>
      )}
    </div>
  );
}

function FloatingCall({ userId, scope }: { userId: number; scope: string }) {
  const session = useMeetingSession();
  const queryClient = useQueryClient();
  const brand = useBrand();
  const calls = useQuery({
    queryKey: ["work-hub", "calls", "live", scope],
    queryFn: ({ signal }) => workHubRequest<LiveCall[]>("/calls?filter=live", { signal }),
    refetchInterval: (query) => {
      const status = (query.state.error as { status?: number } | null)?.status;
      return status === 401 || status === 403 || status === 404 ? false : 2_500;
    },
    retry: false,
  });
  const ringing = calls.data?.find(call => call.incoming && call.status === "ringing");
  const active = calls.data?.find(call => call.id === session?.callId);
  const ringBlocked = useIncomingRing(Boolean(ringing));
  const audio = session?.audio;
  const remotePane = useRef<HTMLDivElement>(null);
  const localPane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    audio?.mountCallVideo?.(remotePane.current, localPane.current);
  }, [audio, audio?.videoOn, audio?.remoteHeld]);
  const response = useMutation({
    mutationFn: async ({ callId, action }: { callId: string; action: "accept" | "decline" | "end" }) => {
      const identity = action === "accept" ? workHubDeviceIdentity(userId) : null;
      if (action === "accept" && !identity) throw new Error("This browser could not identify its audio device.");
      if (identity) {
        await registerWorkHubBrowserDevice(identity.deviceId);
        await reportWorkHubBrowserPresence(identity);
      }
      return workHubRequest<{ occurrenceId: string; selectedAudioOwner: boolean }>(`/calls/${callId}/respond`, {
        method: "POST", body: JSON.stringify({ action, ...identity }),
      });
    },
    onSuccess: (result, { callId, action }) => {
      queryClient.setQueryData<LiveCall[]>(["work-hub", "calls", "live", scope], rows => (
        action === "accept"
          ? rows?.map(call => call.id === callId ? { ...call, status: "active" } : call)
          : rows?.filter(call => call.id !== callId)
      ));
      if (action === "accept" && result.selectedAudioOwner) session?.connect(result.occurrenceId, undefined, callId, true);
      if (action === "end") session?.clear();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["work-hub", "calls"] });
      void queryClient.invalidateQueries({ queryKey: ["work-hub", "active-audio"] });
    },
  });
  const callId = session?.callId;
  if (!callId && !ringing) return null;
  const caller = active ? (active.incoming ? active.callerName : active.recipientName) : undefined;
  const otherName = caller ?? session?.snapshot?.participants.find(person => person.userId !== userId)?.displayName;
  const captionsEnabled = session?.captionStatus === "enabled";
  const captionStatus = session?.captionStatus === "disabled" ? "Live captions are unavailable for this call."
    : session?.captionStatus === "unavailable" ? "Caption status could not load."
      : audio?.callCaptionsError ?? (audio?.joined ? captionsEnabled ? "Waiting for speech…" : "Checking caption availability…" : "Waiting for call audio…");
  const error = response.error;
  return (
    <aside aria-label={callId ? "Active call" : "Incoming call"}
      className={`work-hub-floating-call ${callId ? "work-hub-floating-call-active" : ""} fixed inset-x-3 top-14 max-h-[calc(100dvh-4.5rem)] overflow-y-auto overscroll-contain z-[70] space-y-3 rounded-xl border border-[var(--brand-primary)] bg-[#242426] p-4 text-gray-100 shadow-xl sm:left-auto ${callId ? "sm:w-[min(42rem,calc(100vw-1.5rem))]" : "sm:w-[26rem]"}`}
      style={brandStyleVars(brand)}>
      {!callId && ringing ? (
        <>
          <p role="status" className="flex items-center gap-2 font-semibold">
            <PhoneIncoming aria-hidden="true" className="size-5 shrink-0 text-[var(--brand-primary)]" />
            {ringing.guest ? `${ringing.callerName ?? "Someone"} added you to a call` : `${ringing.callerName ?? "A VNDRLY contact"} is calling`}
          </p>
          {ringBlocked && <p role="status">{RING_BLOCKED}</p>}
          <div className="flex gap-2">
            <button type="button" className={primaryActionClass} disabled={response.isPending}
              onClick={() => { allowCallAudio(); response.mutate({ callId: ringing.id, action: "accept" }); }}>Accept</button>
            <button type="button" className={actionClass} disabled={response.isPending}
              onClick={() => response.mutate({ callId: ringing.id, action: "decline" })}>Decline</button>
          </div>
        </>
      ) : callId && (
        <>
          <h2 className="font-semibold">{otherName ?? "Active call"}</h2>
          <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
            <p className="absolute inset-0 grid place-items-center px-4 text-center text-lg font-semibold">{audio?.held || audio?.remoteHeld ? "On hold" : otherName ?? "On a call"}</p>
            <div ref={remotePane} className="absolute inset-0 z-10 [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
            <div ref={localPane} className="absolute bottom-3 right-3 z-20 h-28 w-20 overflow-hidden rounded-md [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!audio?.joined && <p role="status">Connecting…</p>}
            {audio?.needsPlayback && <button type="button" className={actionClass} onClick={() => void audio.enablePlayback()}>Resume audio</button>}
            <CallPartyButtons
              joined={audio?.joined}
              connecting={audio?.connecting}
              held={audio?.held}
              videoOn={audio?.videoOn}
              onHold={() => void audio?.setHold(!audio.held)}
              onVideo={() => void audio?.setVideo(!audio.videoOn)}
              onEnd={() => response.mutate({ callId, action: "end" })}
              callId={callId}
              exclude={[userId, active?.callerUserId ?? 0, active?.recipientUserId ?? 0]}
            />
          </div>
          {audio?.error && <p role="alert" className="text-sm text-red-300">{audio.error}</p>}
          <LiveCaptions key={callId} callId={callId} userId={userId} enabled={captionsEnabled} status={captionStatus} />
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error.message}</p>}
    </aside>
  );
}

export function WorkHubCallSession({ children, showPopup = true }: { children: ReactNode; showPopup?: boolean }) {
  const { user } = useAuth();
  const [location] = useLocation();
  const scope = user?.userId ? `${user.userId}:${user.activeMembershipId ?? ""}:${user.vendorId ?? ""}:${user.partnerId ?? ""}` : undefined;
  const hasOrganization = Boolean(user?.vendorId || user?.partnerId);
  const popupUserId = showPopup ? user?.userId : undefined;
  useArmCallAudio();
  useWorkHubDevicePresence(location, hasOrganization, user?.userId, scope ?? "");
  return (
    <MeetingSessionProvider key={scope ?? "guest"} scope={scope} floatingCalls={Boolean(popupUserId)}>
      {children}
      {scope && popupUserId ? <FloatingCall userId={popupUserId} scope={scope} /> : null}
    </MeetingSessionProvider>
  );
}
