import { useEffect, useRef, useState } from "react";
import { Camera, Volume2, VolumeX } from "lucide-react";
import { useAskVSurfaceControls } from "@/hooks/use-askv-surface-controls";
import type { DemoPlayer } from "@/lib/youtube-demo-player";
import SiteComYouTubeVideo from "./sitecom-youtube-video";
import "./sitecom-demo-cameras.css";

export type DemoCamera = { id: string; name: string; credit: string; source: string };

/** Recorded demonstration media only; never connected to the live camera registry. */
export default function SiteComDemoCameras({ cameras }: { cameras: readonly DemoCamera[] }) {
  const [views, setViews] = useState(() => cameras.slice(0, 4).map(camera => camera.id));
  const [audio, setAudio] = useState<string | null>(null);
  const [audibleCamera, setAudibleCamera] = useState<string | null>(null);
  const [playing, setPlaying] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const videos = useRef(new Map<number, DemoPlayer>());
  const audioRequest = useRef(0);
  const allowedAudio = useRef<string | null>(null);

  useEffect(() => () => {
    ++audioRequest.current;
    allowedAudio.current = null;
    videos.current.forEach(video => { video.mute(); video.pauseVideo(); });
  }, []);

  const muteAll = () => {
    ++audioRequest.current;
    allowedAudio.current = null;
    videos.current.forEach(video => { video.mute(); });
    setAudio(null);
    setAudibleCamera(null);
  };
  const chooseAudio = async (id: string | null) => {
    setNotice("");
    muteAll();
    if (id === null) return { ok: true, message: "All recorded camera audio is muted." };
    const video = videos.current.get(views.indexOf(id));
    if (!video || !views.includes(id) || errors[id]) return { ok: false, message: "That recorded camera is not available in the current views." };
    const request = audioRequest.current;
    allowedAudio.current = id;
    try {
      video.unMute();
      video.playVideo();
      const deadline = Date.now() + 2000;
      while ((video.isMuted() || video.getPlayerState() !== 1) && Date.now() < deadline && audioRequest.current === request) await new Promise(resolve => window.setTimeout(resolve, 50));
      if (audioRequest.current !== request) { video.mute(); return { ok: false, message: "The audio selection changed." }; }
      if (video.isMuted() || video.getPlayerState() !== 1) throw new Error("Playback not acknowledged");
      setAudio(id);
      setAudibleCamera(id);
      return { ok: true, message: `Audio enabled for ${cameras.find(camera => camera.id === id)?.name}. Other views are muted.` };
    } catch {
      if (audioRequest.current === request) muteAll();
      const message = "Audio could not start. Select play in the video, then select its audio button.";
      setNotice(message);
      return { ok: false, message };
    }
  };
  const chooseView = (slot: number, id: string) => {
    if (!cameras.some(camera => camera.id === id)) return { ok: false, message: "Choose an offered recorded camera." };
    const previousSlot = views.indexOf(id);
    if (previousSlot === slot) return { ok: true, message: "That recorded camera is already selected." };
    muteAll();
    setPlaying(current => ({ ...current, [id]: false, [views[slot]]: false }));
    setViews(current => current.map((value, index) => index === slot ? id : index === previousSlot ? current[slot] : value));
    return { ok: true, message: "Recorded camera selected. Playback is still subject to the displayed loading or error state." };
  };

  useAskVSurfaceControls(() => [
    ...views.map((id, slot) => ({
      id: `demo-camera-view-${slot + 1}`, label: `Recorded camera view ${slot + 1}`, section: "Recorded demo cameras",
      kind: "choice" as const, value: cameras.find(camera => camera.id === id)?.name,
      options: cameras.map(camera => camera.name),
      run: (name: string) => chooseView(slot, cameras.find(camera => camera.name === name)?.id ?? ""),
    })),
    { id: "demo-camera-audio", label: "Recorded camera audio; only one view at a time", section: "Recorded demo cameras",
      kind: "choice" as const, value: audio === audibleCamera ? cameras.find(camera => camera.id === audio)?.name ?? "Muted" : "Muted",
      options: ["Muted", ...cameras.filter(camera => views.includes(camera.id) && !errors[camera.id]).map(camera => camera.name)],
      run: (name: string) => chooseAudio(name === "Muted" ? null : cameras.find(camera => camera.name === name)?.id ?? null),
    },
  ]);

  return <section className="sitecom-demo-cameras" aria-label="Recorded demo cameras" data-testid="sitecom-demo-cameras">
    <div className="sitecom-demo-cameras-heading"><Camera aria-hidden="true" /><h2>Camera views</h2><span>Recorded demo · looping footage</span></div>
    {notice && <p role="status" className="sitecom-demo-camera-state">{notice}</p>}
    <div className="sitecom-demo-camera-grid">{views.map((id, slot) => {
      const camera = cameras.find(camera => camera.id === id)!;
      const audible = audio === id && audibleCamera === id && playing[id] && !errors[id];
      return <div className="sitecom-demo-camera" key={slot}>
        <div className="sitecom-demo-camera-toolbar">
          <label><span className="sr-only">Camera view {slot + 1}</span><select aria-label={`Camera view ${slot + 1}`} value={id} onChange={event => chooseView(slot, event.target.value)}>{cameras.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}</select></label>
          <button type="button" className="vendor-mini-card-button" data-audio-active={audible || undefined} aria-label={`${audible ? "Mute" : "Listen to"} ${camera.name}`} aria-pressed={Boolean(audible)} disabled={Boolean(errors[id])} onClick={() => void chooseAudio(audible ? null : id)}>{audible ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}<span>{audible ? "Audio on" : "Audio"}</span></button>
        </div>
        <div className="sitecom-demo-camera-picture">
          <SiteComYouTubeVideo key={id} id={id} title={camera.name}
            attach={video => { if (video) videos.current.set(slot, video); else videos.current.delete(slot); }}
            audioAllowed={() => allowedAudio.current === id}
            onAudio={audible => setAudibleCamera(current => audible ? id : current === id ? null : current)}
            onState={active => { setPlaying(current => ({ ...current, [id]: active })); if (active) setErrors(current => ({ ...current, [id]: "" })); }}
            onError={message => { setErrors(current => ({ ...current, [id]: message })); if (allowedAudio.current === id) muteAll(); }} />
        </div>
        <span className="sitecom-demo-camera-state" role="status">{errors[id] || (playing[id] ? "Recorded demo" : "Loading or paused")}</span>
        <a className="sitecom-demo-camera-credit" href={camera.source} target="_blank" rel="noreferrer">{camera.credit}</a>
      </div>;
    })}</div>
  </section>;
}
