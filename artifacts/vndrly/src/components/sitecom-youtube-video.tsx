import { useEffect, useRef } from "react";
import { loadYouTubeDemoAPI, type DemoPlayer } from "@/lib/youtube-demo-player";

export default function SiteComYouTubeVideo({ id, title, attach, onState, onError, muted = true }: {
  id: string; title: string; attach: (player: DemoPlayer | null) => void;
  onState: (playing: boolean) => void; onError: (message: string) => void; muted?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const playerRef = useRef<DemoPlayer | null>(null);
  const mutedRef = useRef(muted); mutedRef.current = muted;
  useEffect(() => { if(muted) playerRef.current?.mute(); else playerRef.current?.unMute(); }, [muted]);
  const callbacks = useRef({ attach, onState, onError });
  callbacks.current = { attach, onState, onError };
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
            playerRef.current = event.target;
            if(mutedRef.current) event.target.mute(); else event.target.unMute();
            const frame = host.current?.querySelector("iframe");
            if (frame) { frame.title = `${title} recorded demo`; frame.referrerPolicy = "strict-origin-when-cross-origin"; }
            callbacks.current.attach(event.target);
            event.target.playVideo();
            // Source music is never used in the truck-sound demonstration.
            timer = window.setInterval(() => { if (!closed && mutedRef.current && player && !player.isMuted()) player.mute(); }, 100);
          },
          onStateChange: event => { if (!closed) callbacks.current.onState(event.data === 1); },
          onError: () => { if (!closed) callbacks.current.onError("Video unavailable — open source to check availability"); },
          onAutoplayBlocked: () => { if (!closed) callbacks.current.onError("Select play in the video to start playback"); },
        },
      });
    }).catch(() => { if (!closed) callbacks.current.onError("YouTube player could not load"); });
    return () => {
      closed = true;
      playerRef.current = null;
      clearInterval(timer);
      callbacks.current.attach(null);
      // YouTube adds its methods asynchronously. Navigation may dispose a
      // player before it is ready, or after its iframe has already detached.
      try { player?.mute?.(); } catch { /* Continue disposing the iframe. */ }
      try { player?.destroy?.(); } catch { /* The host is removed below. */ }
      mount.remove();
    };
  }, [id, title]);
  return <div className="sitecom-youtube-player" ref={host} />;
}
