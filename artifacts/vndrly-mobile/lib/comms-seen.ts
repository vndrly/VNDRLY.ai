import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const cached = new Map<string, string[]>();
const listeners = new Map<string, Set<(ids: string[]) => void>>();
/** Device-local receipt used by the web flow for sources with no server read receipt. */
export function useCommsSeen(scope: string, kind: string) {
  const key = `comms-seen:${scope}:${kind}`;
  const [state, setState] = useState({ key, seen: cached.get(key) ?? [] });
  useEffect(() => {
    let active = true;
    const update = (seen: string[]) => { if (active) setState({ key, seen }); };
    const group = listeners.get(key) ?? new Set(); group.add(update); listeners.set(key, group);
    update(cached.get(key) ?? []);
    void AsyncStorage.getItem(key).then(raw => {
      let stored: unknown; try { stored = JSON.parse(raw ?? "[]"); } catch { stored = []; }
      const seen = [...new Set([...(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []), ...(cached.get(key) ?? [])])];
      cached.set(key, seen); listeners.get(key)?.forEach(listener => listener(seen));
    }).catch(() => undefined);
    return () => { active = false; group.delete(update); if (!group.size) listeners.delete(key); };
  }, [key]);
  return { seen: state.key === key ? state.seen : [], markSeen: (id: string) => {
    const seen = [...new Set([...(cached.get(key) ?? []), id])]; cached.set(key, seen);
    listeners.get(key)?.forEach(listener => listener(seen));
    void AsyncStorage.setItem(key, JSON.stringify(seen)).catch(() => undefined);
  } };
}
