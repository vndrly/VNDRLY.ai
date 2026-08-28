// Video player hook - handles recording lifecycle, scene advancement, and looping

import { useState, useEffect, useRef } from 'react';

declare global {
  interface Window {
    startRecording?: () => Promise<void>;
    stopRecording?: () => void;
    __VNDRLY_CAPTURE_START__?: () => Promise<number>;
    __VNDRLY_CAPTURE_MARK_STARTED__?: () => void;
  }
}

export interface SceneDurations {
  [key: string]: number;
}

export interface UseVideoPlayerOptions {
  durations: SceneDurations;
  onVideoEnd?: () => void;
  loop?: boolean;
  autoStart?: boolean;
  /** Scene index to start playback from (used for chunked capture). */
  startScene?: number;
}

export interface UseVideoPlayerReturn {
  currentScene: number;
  totalScenes: number;
  currentSceneKey: string;
  hasEnded: boolean;
}

export function useCaptureHandshake(isCapture: boolean, handshakeRequired: boolean) {
  const [hasStarted, setHasStarted] = useState(isCapture && !handshakeRequired);
  const resolveStart = useRef<((startedAtEpochMs: number) => void) | null>(null);

  useEffect(() => {
    if (!isCapture || !handshakeRequired) return;
    window.__VNDRLY_CAPTURE_START__ = () => new Promise<number>((resolve) => {
      resolveStart.current = resolve;
      setHasStarted(true);
      // Resolve from the paint clock even if React batches the scene-player
      // effect. Two frames ensure the first capture scene has committed.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        window.__VNDRLY_CAPTURE_MARK_STARTED__?.();
      }));
    });
    window.__VNDRLY_CAPTURE_MARK_STARTED__ = () => {
      const resolve = resolveStart.current;
      if (!resolve) return;
      resolveStart.current = null;
      resolve(performance.timeOrigin + performance.now());
    };
    return () => {
      delete window.__VNDRLY_CAPTURE_START__;
      delete window.__VNDRLY_CAPTURE_MARK_STARTED__;
      resolveStart.current = null;
    };
  }, [handshakeRequired, isCapture]);

  return { hasStarted, setHasStarted };
}

export function useVideoPlayer(options: UseVideoPlayerOptions): UseVideoPlayerReturn {
  const { durations, onVideoEnd, loop = true, autoStart = true, startScene = 0 } = options;

  // Captured once on mount -- durations must be a static object
  const sceneKeys = useRef(Object.keys(durations)).current;
  const totalScenes = sceneKeys.length;
  const durationsArray = useRef(Object.values(durations)).current;

  const [currentScene, setCurrentScene] = useState(
    Math.min(Math.max(0, startScene), totalScenes - 1),
  );
  const [hasEnded, setHasEnded] = useState(false);

  // Start recording on mount
  useEffect(() => {
    if (!autoStart) return;
    window.startRecording?.();
  }, [autoStart]);

  // Scene advancement -- loops independently of recording
  useEffect(() => {
    if (!autoStart) return;
    if (hasEnded && !loop) return;

    const currentDuration = durationsArray[currentScene];

    const timer = setTimeout(() => {
      // Last scene just finished playing
      if (currentScene >= totalScenes - 1) {
        if (!hasEnded) {
          window.stopRecording?.();
          setHasEnded(true);
          onVideoEnd?.();
        }
        if (loop) {
          setCurrentScene(0);
        }
      } else {
        setCurrentScene(prev => prev + 1);
      }
    }, currentDuration);
    window.__VNDRLY_CAPTURE_MARK_STARTED__?.();

    return () => clearTimeout(timer);
  }, [autoStart, currentScene, totalScenes, durationsArray, hasEnded, loop, onVideoEnd]);

  return {
    currentScene,
    totalScenes,
    currentSceneKey: sceneKeys[currentScene],
    hasEnded,
  };
}

export function useSceneTimer(events: Array<{ time: number; callback: () => void }>) {
  const firedRef = useRef<Set<number>>(new Set());
  const callbacksRef = useRef<Array<() => void>>([]);

  useEffect(() => {
    callbacksRef.current = events.map(e => e.callback);
  }, [events]);

  const scheduleKey = events.map((event, i) => `${i}:${event.time}`).join('|');

  useEffect(() => {
    firedRef.current = new Set();

    const timers = events.map(({ time }, index) => {
      return setTimeout(() => {
        if (!firedRef.current.has(index)) {
          firedRef.current.add(index);
          callbacksRef.current[index]?.();
        }
      }, time);
    });

    return () => {
      timers.forEach(timer => clearTimeout(timer));
    };
  }, [scheduleKey]);
}
