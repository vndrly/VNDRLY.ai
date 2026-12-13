import { useEffect, useRef } from "react";
import { loadYouTubeDemoAPI, type DemoPlayer } from "@/lib/youtube-demo-player";

export default function SiteComYouTubeVideo({ id, title, attach, audioAllowed, onAudio, onState, onError }: {
  id: string; title: string; attach: (player: DemoPlayer | null) => void;
  audioAllowed: () => boolean; onAudio: (audible: boolean) => void; onState: (playing: boolean) => void; onError: (message: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ attach, audioAllowed, onAudio, onState, onError });
  callbacks.current = { attach, audioAllowed, onAudio, onState, onError };
  useEffect(() => {
    let closed = false, player: DemoPlayer | undefined, timer: number | undefined;
    const mount = document.createElement("div");
    host.current?.appendChild(mount);
    void loadYouTubeDemoAPI().then(api => {
      if (closed) return;
      player = new api.Player(mount, {
        host: "https://www.youtube-nocookie.com", videoId: id, width: "100%", height: "100%",
        playerVars: { autoplay: 1, mute: 1, loop: 1, playlist: id, playsinline: 1, controls: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: event => {
            if (closed) return;
            event.target.mute();
            const frame = host.current?.querySelector("iframe");
            if (frame) { frame.title = `${title} recorded demo`; frame.referrerPolicy = "strict-origin-when-cross-origin"; }
            callbacks.current.attach(event.target);
            event.target.playVideo();
            // Enforce exclusive audio even if a viewer uses YouTube's own volume control.
            let wasAudible = false;
            timer = window.setInterval(() => {
              if (closed || !player) return;
              const allowed = callbacks.current.audioAllowed();
              if (!allowed && !player.isMuted()) player.mute();
              const audible = allowed && !player.isMuted() && player.getPlayerState() === 1;
              if (audible !== wasAudible) { wasAudible = audible; callbacks.current.onAudio(audible); }
            }, 100);
          },
          onStateChange: event => { if (!closed) callbacks.current.onState(event.data === 1); },
          onError: () => { if (!closed) callbacks.current.onError("Video unavailable — open source to check availability"); },
          onAutoplayBlocked: () => { if (!closed) callbacks.current.onError("Select play in the video to start playback"); },
        },
      });
    }).catch(() => { if (!closed) callbacks.current.onError("YouTube player could not load"); });
    return () => { closed = true; clearInterval(timer); callbacks.current.attach(null); player?.mute(); player?.destroy(); mount.remove(); };
  }, [id, title]);
  return <div className="sitecom-youtube-player" ref={host} />;
}
