import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, type Participant } from "livekit-client";
import { workHubRequest } from "@/lib/work-hub-client";
import type { MeetingSnapshot } from "@/lib/meeting-types";
import { WorkHubMiniCardButton } from "./work-hub/chrome";
import "./meeting-video.css";

/** Camera-only SFU room. Audio remains in the existing moderated meeting session. */
export function MeetingVideo({ occurrenceId, data, joined }: { occurrenceId: string; data: MeetingSnapshot; joined: boolean }) {
  const room = useRef<Room | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [revision, redraw] = useState(0);
  const [connected, setConnected] = useState(false);
  const [video, setVideo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [lastSpeaker, setLastSpeaker] = useState<number | null>(null);
  const ended = ["ended", "cancelled"].includes(data.occurrence.status);
  const removed = !!data.participants.find(p => p.userId === data.userId)?.removedAt;
  const speaker = data.participants.find(p => p.present && p.speaking && !p.muted && !p.removedAt)?.userId;
  useEffect(() => { if (speaker) setLastSpeaker(speaker); }, [speaker]);
  useEffect(() => {
    if (!joined || ended || removed) return;
    let disposed = false;
    const current = new Room();
    room.current = current;
    const changed = () => { if (!disposed) redraw(n => n + 1); };
    current.on(RoomEvent.TrackSubscribed, changed).on(RoomEvent.TrackUnsubscribed, changed)
      .on(RoomEvent.ParticipantDisconnected, changed).on(RoomEvent.LocalTrackPublished, changed)
      .on(RoomEvent.LocalTrackUnpublished, changed)
      .on(RoomEvent.TrackMuted, changed).on(RoomEvent.TrackUnmuted, changed)
      .on(RoomEvent.Disconnected, () => { if (!disposed) { setConnected(false); setVideo(false); setError("Video disconnected. Reconnect to continue."); } });
    void (async () => {
      try {
        const credentials = await workHubRequest<{ url: string; token: string }>(`/meetings/${occurrenceId}/video`, { method: "POST" });
        if (disposed) return;
        await current.connect(credentials.url, credentials.token);
        if (disposed) { await current.disconnect(); return; }
        setConnected(true); setError(""); changed();
      } catch (cause) { if (!disposed) setError(cause instanceof Error ? cause.message : "Video could not connect."); }
    })();
    return () => { disposed = true; room.current = null; setConnected(false); setVideo(false); void current.disconnect(); };
  }, [occurrenceId, joined, ended, removed, retry]);
  const selectedId = speaker ?? lastSpeaker;
  const selectedName = data.participants.find(p => p.userId === selectedId)?.displayName;
  useEffect(() => {
    const target = stage.current, current = room.current;
    if (!target || !current) return;
    target.replaceChildren();
    const participants: Participant[] = [current.localParticipant, ...current.remoteParticipants.values()];
    const selected = selectedId ? participants.find(p => p.identity === `user-${selectedId}`) : participants.find(p => p.getTrackPublication(Track.Source.Camera)?.track);
    const track = selected?.getTrackPublication(Track.Source.Camera)?.track;
    if (!track || track.isMuted) return;
    const element = track.attach();
    element.autoplay = true; element.muted = true;
    if (element instanceof HTMLVideoElement) element.playsInline = true;
    target.append(element);
    void element.play().catch(() => undefined);
    return () => { track.detach(element); element.remove(); };
  }, [selectedId, revision, connected]);
  if (!joined || ended || removed) return null;
  const toggle = async () => {
    if (!room.current || busy) return;
    setBusy(true); setError("");
    try { await room.current.localParticipant.setCameraEnabled(!video); setVideo(!video); redraw(n => n + 1); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Camera could not start."); }
    finally { setBusy(false); }
  };
  return <section className="meeting-video" aria-label="Meeting video">
    <div className="meeting-video-toolbar">
      <span>Active speaker{selectedName ? `: ${selectedName}` : ""}</span>
      <WorkHubMiniCardButton disabled={!connected || busy} aria-pressed={video} onClick={() => void toggle()}>{video ? "Stop video" : "Start video"}</WorkHubMiniCardButton>
      {!connected && error && <WorkHubMiniCardButton onClick={() => setRetry(n => n + 1)}>Reconnect video</WorkHubMiniCardButton>}
    </div>
    <div className="meeting-video-stage" ref={stage} aria-label={selectedName ? `${selectedName} video` : "Active speaker video"} />
    <p className="meeting-video-placeholder">{selectedName ? `${selectedName} — camera appears here when enabled` : "Participant video appears here. The view follows the active speaker."}</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
