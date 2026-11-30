import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import { createWorkHubOperationId, workHubRequest } from "@/lib/work-hub-client";
import type { MeetingSnapshot } from "@/lib/meeting-types";
import { useMeetingTranscription } from "./use-meeting-transcription";
import { useCallTranscription, type CallTranscriptionPolicy } from "./use-call-transcription";
import { workHubDeviceIdentity } from "./use-work-hub-device-presence";

type MeetingPeer = { userId: number; deviceId: string; connectionId: string };
type MeetingIdentity = { deviceId: string; connectionId: string };
type Join = MeetingIdentity & { userId: number; startedAt: string | null; iceServers: RTCIceServer[]; peerConnections: MeetingPeer[]; participationMode?: string; authorizationRequired?: boolean; consentAccepted?: boolean };
type Signal = { sequence: number; fromUserId: number; fromDeviceId?: string; kind: "offer" | "answer" | "ice"; payload: RTCSessionDescriptionInit & RTCIceCandidateInit };
type Peer = { userId: number; connection: RTCPeerConnection; audio: HTMLAudioElement; pendingIce: RTCIceCandidateInit[] };
type OwnershipLease = { token: string; generation: number; expiresAt: string };
type OwnershipState = { deviceId: string; generation: number; active: boolean; expiresAt: string; pendingDeviceId: string | null };
type TakeoverResult = { muted: boolean; lease: OwnershipLease | null };

export function useMeetingAudio(
  occurrenceId: string,
  snapshot: MeetingSnapshot | undefined,
  userId = snapshot?.userId,
  call?: { id: string; transcriptionPolicy?: CallTranscriptionPolicy },
) {
  const [joined, setJoined] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsPlayback, setNeedsPlayback] = useState(false);
  const [audioOwnerDeviceId, setAudioOwnerDeviceId] = useState<string | null>(null);
  const [failoverCountdown, setFailoverCountdown] = useState<number | null>(null);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [held, setHeld] = useState(false);
  const [remoteHeld, setRemoteHeld] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const peers = useRef(new Map<string, Peer>());
  const liveKitRoom = useRef<Room | null>(null);
  const liveKitAudio = useRef<HTMLMediaElement[]>([]);
  const remoteVideo = useRef<HTMLMediaElement | null>(null);
  const localVideo = useRef<HTMLMediaElement | null>(null);
  const remoteStage = useRef<HTMLElement | null>(null);
  const localStage = useRef<HTMLElement | null>(null);
  const heldRef = useRef(false);
  const remoteHeldRef = useRef(false);
  const stream = useRef<MediaStream | null>(null);
  const identity = useRef<MeetingIdentity>({ deviceId: "", connectionId: createWorkHubOperationId() });
  const ownership = useRef<OwnershipLease | null>(null);
  const audioAuthorization = () => ownership.current ? { ...identity.current, token: ownership.current.token, generation: ownership.current.generation } : null;
  const transcription = useMeetingTranscription(occurrenceId, call ? undefined : snapshot, joined, muted, stream, audioAuthorization);
  const { stopTranscription } = transcription;
  const { stopCallTranscription, callCaptionsError } = useCallTranscription(call?.id, call?.transcriptionPolicy, joined && !muted, stream, audioAuthorization);
  const analyser = useRef<{ context: AudioContext; node: AnalyserNode } | null>(null);
  const lease = useRef<Join | null>(null);
  const state = useRef(snapshot); state.current = snapshot;
  const mutedRef = useRef(true);
  const cursor = useRef(0);
  const alive = useRef(true);
  const joining = useRef(false);
  const lastDeviceHeartbeat = useRef(0);
  const lastLeaseRenewal = useRef(0);
  const ownershipExpiryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failoverDeadline = useRef<{ generation: number; at: number } | null>(null);
  const failoverStarting = useRef(false);
  const failoverAttempt = useRef(0);
  const cancelledFailoverGeneration = useRef<number | null>(null);
  const fenceOwnedAudio = useCallback(() => {
    if (ownershipExpiryTimer.current) clearTimeout(ownershipExpiryTimer.current);
    ownershipExpiryTimer.current = null; ownership.current = null; mutedRef.current = true;
    setMuted(true); stopTranscription(); stopCallTranscription();
    stream.current?.getAudioTracks().forEach(track => { track.enabled = false; });
  }, [stopTranscription, stopCallTranscription]);
  const installOwnership = useCallback((next: OwnershipLease) => {
    if (ownershipExpiryTimer.current) clearTimeout(ownershipExpiryTimer.current);
    ownership.current = next;
    const delay = Math.max(0, new Date(next.expiresAt).getTime() - Date.now());
    ownershipExpiryTimer.current = setTimeout(() => {
      if (ownership.current?.token === next.token && ownership.current.generation === next.generation) fenceOwnedAudio();
    }, delay);
  }, [fenceOwnedAudio]);
  const releaseOwnership = useCallback(async (keepalive = false) => {
    const current = ownership.current; ownership.current = null;
    if (ownershipExpiryTimer.current) clearTimeout(ownershipExpiryTimer.current);
    ownershipExpiryTimer.current = null;
    if (!current) return;
    await workHubRequest(`/meetings/${occurrenceId}/audio-lease`, { method: "DELETE", body: JSON.stringify({ ...identity.current, token: current.token, generation: current.generation }), keepalive }).catch(() => undefined);
  }, [occurrenceId]);
  const closePeer = (id: string) => {
    const peer = peers.current.get(id); if (!peer) return;
    peer.connection.close(); peer.audio.pause(); peer.audio.srcObject = null; peers.current.delete(id);
  };
  const paintCallVideo = () => {
    const remote = remoteStage.current;
    const local = localStage.current;
    if (remote) {
      remote.replaceChildren();
      if (remoteVideo.current && !remoteHeldRef.current) remote.appendChild(remoteVideo.current);
    }
    if (local) {
      local.replaceChildren();
      if (localVideo.current) local.appendChild(localVideo.current);
    }
  };
  const mountCallVideo = useCallback((remote: HTMLElement | null, local: HTMLElement | null) => {
    remoteStage.current = remote;
    localStage.current = local;
    paintCallVideo();
  }, []);
  const quietRemote = (quiet: boolean) => {
    for (const element of liveKitAudio.current) element.muted = quiet;
  };
  const cleanup = useCallback(() => {
    const room = liveKitRoom.current;
    liveKitRoom.current = null;
    for (const element of liveKitAudio.current) { element.pause(); element.srcObject = null; element.remove(); }
    liveKitAudio.current = [];
    for (const element of [remoteVideo.current, localVideo.current]) { element?.pause(); element?.remove(); }
    remoteVideo.current = null;
    localVideo.current = null;
    heldRef.current = false;
    remoteHeldRef.current = false;
    setHeld(false);
    setRemoteHeld(false);
    setVideoOn(false);
    room?.removeAllListeners();
    room?.disconnect();
    void releaseOwnership(true);
    stopTranscription(); stopCallTranscription();
    lease.current = null;
    peers.current.forEach((_, id) => closePeer(id));
    stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null;
    void analyser.current?.context.close(); analyser.current = null;
    mutedRef.current = true;
    failoverAttempt.current++; failoverDeadline.current = null; failoverStarting.current = false; cancelledFailoverGeneration.current = null; setFailoverCountdown(null); setAudioOwnerDeviceId(null);
  }, [releaseOwnership, stopTranscription, stopCallTranscription]);
  const leave = useCallback(async () => {
    cleanup(); setJoined(false); setMuted(true);
    try { await workHubRequest(`/meetings/${occurrenceId}/leave`, { method: "POST", body: JSON.stringify(identity.current), keepalive: true }); }
    catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : "The connection closed."); }
  }, [cleanup, occurrenceId]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const wasJoined = Boolean(lease.current); cleanup();
      if (wasJoined) void workHubRequest(`/meetings/${occurrenceId}/leave`, { method: "POST", body: JSON.stringify(identity.current), keepalive: true }).catch(() => undefined);
    };
  }, [cleanup, occurrenceId]);

  const takeOver = async (sourceDeviceId: string) => {
    const result = await workHubRequest<TakeoverResult>(`/meetings/${occurrenceId}/audio-takeover`, {
      method: "POST", body: JSON.stringify({ ...identity.current, sourceDeviceId }),
    });
    if (result.lease) {
      installOwnership(result.lease);
      lastLeaseRenewal.current = Date.now();
    }
    setAudioOwnerDeviceId(identity.current.deviceId);
    mutedRef.current = result.muted;
    setMuted(result.muted);
    stream.current?.getAudioTracks().forEach(track => { track.enabled = !result.muted; });
  };

  const join = async (sourceDeviceId?: string, unmuteOnJoin = false) => {
    if (joining.current || lease.current) return;
    joining.current = true; setConnecting(true); setError(null);
    let joinedServer = false;
    try {
      const device = workHubDeviceIdentity(userId);
      if (!device) throw new Error("Sign in before joining meeting audio.");
      identity.current = { deviceId: device.deviceId, connectionId: createWorkHubOperationId() };
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Microphone access requires a secure connection and a supported browser.");
      const input = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (!alive.current) { input.getTracks().forEach((track) => track.stop()); return; }
      const liveCall = Boolean(call) && !sourceDeviceId;
      stream.current = input; input.getAudioTracks().forEach((track) => { track.enabled = liveCall; });
      await workHubRequest("/devices/register", { method: "POST", body: JSON.stringify({ deviceId: identity.current.deviceId, friendlyName: navigator.platform || "Web browser", deviceClass: /Mobi|Android/i.test(navigator.userAgent) ? "phone" : "desktop", capabilities: { microphone: true, speaker: true, fileSelection: true } }) });
      await workHubRequest(`/devices/${identity.current.deviceId}/heartbeat`, { method: "POST", body: JSON.stringify({ connectionId: identity.current.connectionId, foreground: document.visibilityState === "visible", microphonePermission: "granted", surface: { path: window.location.pathname, entityType: "meeting", entityId: occurrenceId, updatedAt: Date.now() } }) });
      lastDeviceHeartbeat.current = Date.now();
      const result = await workHubRequest<Join>(`/meetings/${occurrenceId}/join`, { method: "POST", body: JSON.stringify({ ...identity.current, ...(sourceDeviceId ? { audioStandby: true } : {}) }) });
      if (!call && (result.authorizationRequired === true || result.participationMode === "view_only" || !result.startedAt)) throw new Error("Accept the work participation authorization before joining meeting audio.");
      joinedServer = true;
      if (!alive.current) throw new Error("Audio connection closed.");
      const context = new AudioContext(); const node = context.createAnalyser(); node.fftSize = 256;
      context.createMediaStreamSource(input).connect(node); analyser.current = { context, node };
      mutedRef.current = !liveCall;
      setMuted(!liveCall);
      if (sourceDeviceId) {
        await takeOver(sourceDeviceId);
        if (!alive.current) throw new Error("Audio connection closed.");
      }
      if (call) {
        const creds = await workHubRequest<{ url: string; token: string }>(`/calls/${call.id}/livekit`, { method: "POST" });
        if (!alive.current) throw new Error("Audio connection closed.");
        const room = new Room();
        const attachVideo = (track: { attach: () => HTMLMediaElement }, local = false) => {
          const element = track.attach();
          element.autoplay = true;
          if (element instanceof HTMLVideoElement) element.playsInline = true;
          element.muted = local;
          if (local) localVideo.current = element;
          else remoteVideo.current = element;
          paintCallVideo();
          void element.play().catch(() => { if (alive.current && !local) setNeedsPlayback(true); });
        };
        room.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
          if (track.kind === Track.Kind.Video) { attachVideo(track); return; }
          if (track.kind !== Track.Kind.Audio) return;
          const element = track.attach();
          element.autoplay = true;
          element.muted = heldRef.current || participant.attributes?.held === "1";
          liveKitAudio.current.push(element);
          void element.play().catch(() => { if (alive.current) setNeedsPlayback(true); });
        });
        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          if (track.kind !== Track.Kind.Video) return;
          remoteVideo.current?.remove();
          remoteVideo.current = null;
          paintCallVideo();
        });
        room.on(RoomEvent.ParticipantAttributesChanged, (_changed, participant) => {
          if (participant.isLocal) return;
          const next = participant.attributes?.held === "1";
          remoteHeldRef.current = next;
          setRemoteHeld(next);
          quietRemote(heldRef.current || next);
          paintCallVideo();
        });
        await room.connect(creds.url, creds.token);
        if (!alive.current) { room.disconnect(); throw new Error("Audio connection closed."); }
        const microphone = stream.current?.getAudioTracks()[0];
        if (!microphone) throw new Error("Microphone access requires a secure connection and a supported browser.");
        await room.localParticipant.publishTrack(microphone, { source: Track.Source.Microphone });
        liveKitRoom.current = room;
      }
      lease.current = result; cursor.current = 0; setJoined(true);
      if (liveCall) {
        try {
          await workHubRequest(`/meetings/${occurrenceId}/audio-lease`, { method: "POST", body: JSON.stringify(identity.current) });
          await workHubRequest(`/meetings/${occurrenceId}/presence`, { method: "POST", body: JSON.stringify({ ...identity.current, muted: false }) });
        } catch {
          // A failed ownership note must not cut a live call.
          stream.current?.getAudioTracks().forEach((track) => { track.enabled = true; });
          mutedRef.current = false; setMuted(false);
        }
      } else if (unmuteOnJoin && !sourceDeviceId) await toggleMute();
    } catch (cause) {
      cleanup();
      if (joinedServer) void workHubRequest(`/meetings/${occurrenceId}/leave`, { method: "POST", body: JSON.stringify(identity.current), keepalive: true }).catch(() => undefined);
      if (alive.current) setError(cause instanceof Error ? cause.message : "Audio could not connect.");
    } finally {
      joining.current = false;
      if (alive.current) setConnecting(false);
    }
  };

  useEffect(() => {
    if (!joined) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sendSignal = (peer: MeetingPeer, kind: Signal["kind"], payload: unknown) => workHubRequest(`/meetings/${occurrenceId}/signal`, { method: "POST", body: JSON.stringify({ ...identity.current, toUserId: peer.userId, toDeviceId: peer.connectionId, kind, payload }) });
    function peerFor(target: MeetingPeer) {
      const existing = peers.current.get(target.connectionId); if (existing) return existing;
      const connection = new RTCPeerConnection({ iceServers: lease.current?.iceServers ?? [] });
      const audio = new Audio(); audio.autoplay = true;
      const peer: Peer = { userId: target.userId, connection, audio, pendingIce: [] };
      peers.current.set(target.connectionId, peer);
      stream.current?.getTracks().forEach((track) => connection.addTrack(track, stream.current!));
      connection.onicecandidate = (event) => { if (event.candidate && !stopped) void sendSignal(target, "ice", event.candidate.toJSON()).catch(() => undefined); };
      connection.ontrack = (event) => {
        audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
        const receiver = connection.getReceivers().find((item) => item.track?.id === event.track.id) as (RTCRtpReceiver & { playoutDelayHint?: number; jitterBufferTarget?: number }) | undefined;
        if (receiver) { receiver.playoutDelayHint = 0; receiver.jitterBufferTarget = 0; }
        void audio.play().catch(() => { if (!stopped) setNeedsPlayback(true); });
      };
      return peer;
    }
    async function poll() {
      try {
        if (!lease.current || stopped) return;
        const data = state.current;
        if (data?.occurrence.status === "ended" || data?.participants.find((p) => p.userId === lease.current!.userId)?.removedAt) {
          await leave(); return;
        }
        const samples = new Uint8Array(128); analyser.current?.node.getByteTimeDomainData(samples);
        const speaking = Boolean(analyser.current && !mutedRef.current && samples.some((value) => Math.abs(value - 128) > 8));
        if (Date.now() - lastDeviceHeartbeat.current > 15_000) {
          await workHubRequest(`/devices/${identity.current.deviceId}/heartbeat`, { method: "POST", body: JSON.stringify({ connectionId: identity.current.connectionId, foreground: document.visibilityState === "visible", microphonePermission: "granted", surface: { path: window.location.pathname, entityType: "meeting", entityId: occurrenceId, updatedAt: Date.now() } }) });
          lastDeviceHeartbeat.current = Date.now();
        }
        const audioState = await workHubRequest<{ connectionPresent?: boolean; peerConnections: MeetingPeer[]; audioOwnership: OwnershipState | null; automaticBackupDeviceId: string | null }>(`/meetings/${occurrenceId}/audio-state?deviceId=${identity.current.deviceId}&connectionId=${identity.current.connectionId}`);
        if (stopped) return;
        if (audioState.connectionPresent === false) {
          fenceOwnedAudio();
          cleanup(); setJoined(false); setMuted(true);
          return;
        }
        setAudioOwnerDeviceId(audioState.audioOwnership?.active ? audioState.audioOwnership.deviceId : null);
        if (!call && ownership.current && audioState.audioOwnership && audioState.audioOwnership.generation >= ownership.current.generation
            && (audioState.audioOwnership.deviceId !== identity.current.deviceId || audioState.audioOwnership.generation !== ownership.current.generation)) fenceOwnedAudio();
        await workHubRequest(`/meetings/${occurrenceId}/presence`, { method: "POST", body: JSON.stringify({ ...identity.current, speaking }) });
        if (ownership.current && !mutedRef.current && Date.now() - lastLeaseRenewal.current > 8_000) {
          const current = ownership.current;
          const renewed = await workHubRequest<{ generation: number; expiresAt: string }>(`/meetings/${occurrenceId}/audio-lease`, { method: "PUT", body: JSON.stringify({ ...identity.current, token: current.token, generation: current.generation }) });
          if (ownership.current === current) installOwnership({ ...current, ...renewed });
          lastLeaseRenewal.current = Date.now();
        }
        if (stopped) return;
        if (audioState.audioOwnership && !audioState.audioOwnership.active && audioState.automaticBackupDeviceId === identity.current.deviceId && cancelledFailoverGeneration.current !== audioState.audioOwnership.generation) {
          if ((!failoverDeadline.current || failoverDeadline.current.generation !== audioState.audioOwnership.generation) && !failoverStarting.current) {
            failoverStarting.current = true;
            try {
              const prepared = await workHubRequest<{ expectedGeneration: number; readyAt: string }>(`/meetings/${occurrenceId}/audio-failover/prepare`, { method: "POST", body: JSON.stringify({ ...identity.current, expectedGeneration: audioState.audioOwnership.generation }) });
              failoverDeadline.current = { generation: prepared.expectedGeneration, at: new Date(prepared.readyAt).getTime() };
            } finally { failoverStarting.current = false; }
          }
          const deadline = failoverDeadline.current;
          if (!deadline) return;
          const remaining = Math.max(0, Math.ceil((deadline.at - Date.now()) / 1_000)); setFailoverCountdown(remaining);
          if (remaining === 0 && !failoverStarting.current) {
            failoverStarting.current = true;
            const attempt = ++failoverAttempt.current;
            try {
              const acquired = await workHubRequest<OwnershipLease>(`/meetings/${occurrenceId}/audio-failover/activate`, { method: "POST", body: JSON.stringify({ ...identity.current, expectedGeneration: deadline.generation }) });
              if (attempt !== failoverAttempt.current || cancelledFailoverGeneration.current === deadline.generation) {
                installOwnership(acquired);
                await releaseOwnership();
                return;
              }
              installOwnership(acquired); lastLeaseRenewal.current = Date.now(); mutedRef.current = false; setMuted(false); setAudioOwnerDeviceId(identity.current.deviceId);
              stream.current?.getAudioTracks().forEach(track => { track.enabled = true; });
              await workHubRequest(`/meetings/${occurrenceId}/presence`, { method: "POST", body: JSON.stringify({ ...identity.current, muted: false }) });
            } finally { failoverDeadline.current = null; failoverStarting.current = false; setFailoverCountdown(null); }
          }
        } else { failoverDeadline.current = null; setFailoverCountdown(null); }
        if (!call) {
        const others = audioState.peerConnections ?? lease.current.peerConnections ?? [];
        for (const id of peers.current.keys()) if (!others.some(person => person.connectionId === id)) closePeer(id);
        for (const person of others) {
          if (!peers.current.has(person.connectionId) && lease.current.userId < person.userId) {
            const { connection } = peerFor(person);
            const offer = await connection.createOffer(); await connection.setLocalDescription(offer);
            await sendSignal(person, "offer", offer);
          }
        }
        const result = await workHubRequest<{ sequence: number; signals: Signal[] }>(`/meetings/${occurrenceId}/signals?after=${cursor.current}&deviceId=${identity.current.deviceId}&connectionId=${identity.current.connectionId}`);
        if (stopped) return;
        let deferred = false;
        for (const signal of result.signals) {
          const source = signal.fromDeviceId ? others.find((p) => p.connectionId === signal.fromDeviceId) : others.find((p) => p.userId === signal.fromUserId);
          if (!source) { cursor.current = signal.sequence; continue; }
          const peer = peerFor(source);
          if (signal.kind === "ice") {
            if (peer.connection.remoteDescription) await peer.connection.addIceCandidate(signal.payload);
            else peer.pendingIce.push(signal.payload);
          } else {
            await peer.connection.setRemoteDescription(signal.payload);
            for (const candidate of peer.pendingIce.splice(0)) await peer.connection.addIceCandidate(candidate);
            if (signal.kind === "offer") {
              const answer = await peer.connection.createAnswer(); await peer.connection.setLocalDescription(answer);
              await sendSignal(source, "answer", answer);
            }
          }
          cursor.current = signal.sequence;
        }
        if (!deferred) cursor.current = result.sequence;
        }
        setError(null);
      } catch (cause) {
        if (!stopped) {
          const message = cause instanceof Error ? cause.message : "Audio is reconnecting.";
          setError(message);
          if (/audio ownership|audio lease/i.test(message)) fenceOwnedAudio();
          if (/no longer have access|meeting has ended/i.test(message)) { cleanup(); setJoined(false); setMuted(true); return; }
        }
      } finally { if (!stopped && lease.current) timer = setTimeout(() => void poll(), call ? 250 : 1200); }
    }
    void poll();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [call, joined, occurrenceId, cleanup, leave, fenceOwnedAudio, installOwnership]);

  const toggleMute = async () => {
    const next = !mutedRef.current;
    if (next) {
      mutedRef.current = true; setMuted(true); stopTranscription(); stopCallTranscription();
      stream.current?.getAudioTracks().forEach((track) => { track.enabled = false; });
      await releaseOwnership();
      try { await workHubRequest(`/meetings/${occurrenceId}/presence`, { method: "POST", body: JSON.stringify({ ...identity.current, muted: true }) }); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update microphone."); }
      return;
    }
    try {
      const acquired = await workHubRequest<OwnershipLease>(`/meetings/${occurrenceId}/audio-lease`, { method: "POST", body: JSON.stringify(identity.current) });
      installOwnership(acquired); lastLeaseRenewal.current = Date.now();
      if (!alive.current) throw new Error("Audio connection closed.");
      await workHubRequest(`/meetings/${occurrenceId}/presence`, { method: "POST", body: JSON.stringify({ ...identity.current, muted: false }) });
      if (!alive.current || ownership.current?.token !== acquired.token) throw new Error("Audio connection closed.");
      mutedRef.current = false; setMuted(false); setError(null);
      stream.current?.getAudioTracks().forEach((track) => { track.enabled = true; });
      await analyser.current?.context.resume();
    } catch (cause) {
      await releaseOwnership();
      mutedRef.current = true; setMuted(true);
      stream.current?.getAudioTracks().forEach((track) => { track.enabled = false; });
      setError(cause instanceof Error ? cause.message : "Unable to move audio to this device.");
    }
  };
  const setHold = async (next: boolean) => {
    const room = liveKitRoom.current;
    if (!room) return;
    heldRef.current = next;
    setHeld(next);
    stream.current?.getAudioTracks().forEach((track) => { track.enabled = !next && !mutedRef.current; });
    quietRemote(next || remoteHeldRef.current);
    const publication = room.localParticipant.getTrackPublication(Track.Source.Microphone);
    if (next) await publication?.mute();
    else if (!mutedRef.current) await publication?.unmute();
    await room.localParticipant.setAttributes({ held: next ? "1" : "0" });
  };
  const setVideo = async (next: boolean) => {
    const room = liveKitRoom.current;
    if (!room) return;
    const publication = await room.localParticipant.setCameraEnabled(next);
    localVideo.current?.pause();
    localVideo.current?.remove();
    localVideo.current = null;
    if (next && publication?.track) {
      const element = publication.track.attach();
      element.autoplay = true;
      element.muted = true;
      if (element instanceof HTMLVideoElement) element.playsInline = true;
      localVideo.current = element;
      void element.play().catch(() => undefined);
    }
    setVideoOn(next);
    paintCallVideo();
  };
  const enablePlayback = async () => {
    const results = await Promise.allSettled([
      ...[...peers.current.values()].map((p) => p.audio.play()),
      ...liveKitAudio.current.map((element) => element.play()),
    ]);
    setNeedsPlayback(results.some((r) => r.status === "rejected"));
  };
  const moveAudioHere = async (sourceDeviceId = audioOwnerDeviceId) => {
    if (!sourceDeviceId || !joined || handoffBusy || sourceDeviceId === identity.current.deviceId) return;
    setHandoffBusy(true); setError(null);
    try {
      await takeOver(sourceDeviceId);
      await analyser.current?.context.resume();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to move audio to this device."); }
    finally { setHandoffBusy(false); }
  };
  const disconnect = async () => {
    if (!lease.current || disconnecting) return;
    setDisconnecting(true); setError(null);
    try {
      const current = ownership.current;
      await workHubRequest(`/meetings/${occurrenceId}/audio-disconnect`, {
        method: "POST",
        body: JSON.stringify({ ...identity.current, ...(current ? { lease: { token: current.token, generation: current.generation } } : {}) }),
      });
      fenceOwnedAudio();
      cleanup(); setJoined(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to disconnect audio. Try again.");
    } finally {
      setDisconnecting(false);
    }
  };
  const cancelFailover = () => {
    const generation = failoverDeadline.current?.generation;
    failoverAttempt.current++;
    cancelledFailoverGeneration.current = generation ?? null; failoverDeadline.current = null; setFailoverCountdown(null);
    if (generation) void workHubRequest(`/meetings/${occurrenceId}/audio-failover/cancel`, { method: "POST", body: JSON.stringify({ ...identity.current, expectedGeneration: generation }) }).catch(() => undefined);
  };
  return { joined, connecting, muted, held, remoteHeld, videoOn, setHold, setVideo, mountCallVideo, join, leave, disconnect, disconnecting, toggleMute, error, needsPlayback, enablePlayback, stream, audioOwnerDeviceId, audioOnAnotherDevice: Boolean(audioOwnerDeviceId && audioOwnerDeviceId !== identity.current.deviceId), moveAudioHere, handoffBusy, failoverCountdown, cancelFailover, callCaptionsError, ...transcription };
}
