export interface DemoPlayer {
  mute(): void; unMute(): void; isMuted(): boolean;
  playVideo(): void; pauseVideo(): void; getPlayerState(): number; destroy(): void;
  getCurrentTime?(): number;
}
export interface YouTubeAPI {
  Player: new (element: HTMLElement, options: {
    host: string; videoId: string; width: string; height: string;
    playerVars: Record<string, string | number>;
    events: { onReady(event: { target: DemoPlayer }): void; onStateChange(event: { data: number }): void; onError(event: { data: number }): void; onAutoplayBlocked(): void };
  }) => DemoPlayer;
}
type YouTubeWindow = Window & { YT?: YouTubeAPI; onYouTubeIframeAPIReady?: () => void };
let pending: Promise<YouTubeAPI> | undefined;

/** Load the official API once, only after the operator opens camera fullscreen. */
export function loadYouTubeDemoAPI(): Promise<YouTubeAPI> {
  const host = window as YouTubeWindow;
  if (host.YT?.Player) return Promise.resolve(host.YT);
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const previous = host.onYouTubeIframeAPIReady;
    const fail = () => { clearTimeout(timeout); script.remove(); pending = undefined; reject(new Error("YouTube player could not load")); };
    const timeout = window.setTimeout(fail, 10000);
    host.onYouTubeIframeAPIReady = () => {
      previous?.();
      clearTimeout(timeout);
      if (host.YT?.Player) resolve(host.YT); else fail();
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return pending;
}
