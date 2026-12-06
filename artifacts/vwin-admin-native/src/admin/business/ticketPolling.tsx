import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAdmin } from "../../shared/context";
type Read = {
  reload: () => Promise<void>;
  loading: boolean;
  errorStatus: number | null;
};
type Entry = {
  reload: () => Promise<void>;
  blocked: () => boolean;
  statuses: () => Array<number | null>;
  loading: () => boolean;
};
const halted = (values: Array<number | null>) =>
  values.some((status) => status === 401 || status === 403 || status === 429);
const TicketPollingContext = createContext<{
  register: (entry: Entry) => () => void;
  halt: () => void;
}>({ register: () => () => {}, halt: () => {} });
export const TicketPollingProvider = TicketPollingContext.Provider;

/** One bounded read timer per ticket. Children register their own current reads;
 * no API mutation, form reset, or automatic authentication retry is performed. */
export function useTicketPolling(reads: Read[], blocked: boolean) {
  const { contextKey } = useAdmin();
  const [paused, setPaused] = useState(false);
  const current = useRef({ reads, blocked, paused });
  current.current = { reads, blocked, paused };
  const entries = useRef(new Set<Entry>()),
    running = useRef(false),
    alive = useRef(true);
  const halt = useCallback(() => setPaused(true), []);
  const register = useCallback((entry: Entry) => {
    entries.current.add(entry);
    return () => {
      entries.current.delete(entry);
    };
  }, []);
  const value = useMemo(() => ({ register, halt }), [register, halt]);
  const errorKey = reads.map((read) => read.errorStatus ?? "").join(":");
  useEffect(() => {
    if (halted(current.current.reads.map((read) => read.errorStatus)))
      setPaused(true);
  }, [errorKey]);
  async function reloadAll() {
    await Promise.all([
      ...current.current.reads.map((read) => read.reload()),
      ...[...entries.current].map((entry) => entry.reload()),
    ]);
  }
  async function refresh(manual = false) {
    const state = current.current,
      children = [...entries.current];
    if (
      running.current ||
      !alive.current ||
      state.blocked ||
      children.some((entry) => entry.blocked()) ||
      state.reads.some((read) => read.loading) ||
      children.some((entry) => entry.loading())
    )
      return false;
    if (
      !manual &&
      (state.paused ||
        halted(state.reads.map((read) => read.errorStatus)) ||
        children.some((entry) => halted(entry.statuses())))
    )
      return false;
    running.current = true;
    if (manual) setPaused(false);
    try {
      await reloadAll();
      return true;
    } finally {
      running.current = false;
    }
  }
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    alive.current = true;
    const timer = setInterval(() => {
      void refreshRef.current(false);
    }, 30000);
    return () => {
      alive.current = false;
      clearInterval(timer);
      entries.current.clear();
    };
  }, [contextKey]);
  return {
    value,
    paused,
    manualRefresh: () => refreshRef.current(true),
    reloadAll,
  };
}
export function useTicketReadSync(reads: Read[], blocked = false) {
  const context = useContext(TicketPollingContext),
    latest = useRef({ reads, blocked });
  latest.current = { reads, blocked };
  useEffect(
    () =>
      context.register({
        reload: async () => {
          await Promise.all(latest.current.reads.map((read) => read.reload()));
        },
        blocked: () => latest.current.blocked,
        statuses: () => latest.current.reads.map((read) => read.errorStatus),
        loading: () => latest.current.reads.some((read) => read.loading),
      }),
    [context.register],
  );
  const errorKey = reads.map((read) => read.errorStatus ?? "").join(":");
  useEffect(() => {
    if (halted(latest.current.reads.map((read) => read.errorStatus)))
      context.halt();
  }, [errorKey, context.halt]);
}
