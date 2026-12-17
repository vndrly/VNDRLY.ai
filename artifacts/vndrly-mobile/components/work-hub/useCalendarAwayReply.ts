import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { WorkHubAwayChannelsSchema, WorkHubAwayCommandSchema, WorkHubAwayReadSchema, WorkHubAwayReadbackSchema, type WorkHubAwayCommand, type WorkHubAwayRead } from "@workspace/api-zod";
import { matchAwayReceipt } from "../../../vndrly/src/lib/work-hub-away-client";
import { apiFetch } from "@/lib/api";
import type { mobileOwner } from "@/lib/work-hub-mobile";

type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
const request = (path: string, init: RequestInit) => apiFetch(`/api/work-hub/away-responder${path}`, init);
const storage = {
  read: async (key: string) => Platform.OS === "web" ? window.sessionStorage.getItem(key) : SecureStore.getItemAsync(key),
  write: async (key: string, value: string) => Platform.OS === "web" ? window.sessionStorage.setItem(key, value) : SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  remove: async (key: string) => Platform.OS === "web" ? window.sessionStorage.removeItem(key) : SecureStore.deleteItemAsync(key),
};

export function useCalendarAwayReply(actorId: number, membershipId: number | null, owner: Owner, es: boolean) {
  const key = `work-hub-away.${actorId}.${membershipId ?? 0}.${owner.type}.${owner.id}`;
  const [snapshot, setSnapshot] = useState<WorkHubAwayRead>();
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [starts, setStarts] = useState(() => new Date());
  const [ends, setEnds] = useState(() => new Date(Date.now() + 86400000));
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [approved, setApproved] = useState(false);
  const [pending, setPending] = useState<WorkHubAwayCommand>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const work = useRef<AbortController | undefined>(undefined);
  const copy = (en: string, spanish: string) => es ? spanish : en;

  async function read(signal: AbortSignal, draft?: WorkHubAwayCommand) {
    try {
      const [raw, available] = await Promise.all([
        request("", { signal }).then(value => WorkHubAwayReadSchema.parse(value)),
        request("/channels", { signal }).then(value => WorkHubAwayChannelsSchema.parse(value)),
      ]);
      if (signal.aborted) return;
      if (raw.rule && (raw.rule.userId !== actorId || raw.rule.owner.type !== owner.type || raw.rule.owner.id !== owner.id)) throw Error("Away setting belongs to a different account");
      const rule = draft?.action === "configure" ? draft : raw.rule;
      setSnapshot(raw);
      setChannels(available.channels);
      setTruncated(available.truncated);
      setStarts(new Date(rule?.startsAt ?? Date.now()));
      setEnds(new Date(rule?.endsAt ?? Date.now() + 86400000));
      setText(rule?.replyText ?? copy("I am away. I will review your message when I return.", "Estoy ausente. Revisaré tu mensaje cuando regrese."));
      setSelected(rule?.channelIds ?? []);
      setApproved(false);
    } catch {
      if (signal.aborted) return;
      setSnapshot(undefined);
      setNotice(copy("The current setting could not be read. Refresh before saving.", "No se pudo leer la configuración actual. Actualiza antes de guardar."));
    }
  }

  async function refresh(restore = false) {
    if (work.current) return;
    const controller = new AbortController();
    work.current = controller;
    setBusy(true);
    try {
      let draft = pending;
      if (restore) {
        const raw = await storage.read(key);
        if (controller.signal.aborted) return;
        if (raw) {
          const parsed = WorkHubAwayCommandSchema.safeParse(JSON.parse(raw));
          if (!parsed.success) throw Error("Invalid away reply request");
          draft = parsed.data;
          setPending(draft);
          setNotice(copy("Check the last save before trying again.", "Comprueba el último guardado antes de reintentar."));
        }
      } else setNotice("");
      await read(controller.signal, draft);
    } catch {
      if (!controller.signal.aborted) setNotice(copy("Could not read the saved request.", "No se pudo leer la solicitud guardada."));
    } finally {
      if (!controller.signal.aborted) { work.current = undefined; setBusy(false); }
    }
  }

  useEffect(() => {
    void refresh(true);
    return () => { work.current?.abort(); work.current = undefined; };
  }, [key]);

  async function submit(command: WorkHubAwayCommand) {
    if (work.current) return;
    const controller = new AbortController();
    work.current = controller;
    setBusy(true);
    const { signal } = controller;
    let retained = Boolean(pending);
    let posted = false;
    try {
      await storage.write(key, JSON.stringify(command));
      if (signal.aborted) return;
      retained = true;
      setPending(command);
      setNotice("");
      let receipt: unknown = pending ? WorkHubAwayReadbackSchema.parse(await request(`/operations/${command.operationId}`, { signal })).receipt : null;
      if (signal.aborted) return;
      if (!receipt) {
        posted = true;
        receipt = await request("", { method: "POST", body: JSON.stringify(command), signal });
      }
      matchAwayReceipt(receipt, { identity: key, actorId, owner, command });
      if (signal.aborted) return;
      await storage.remove(key);
      if (signal.aborted) return;
      setPending(undefined);
      setNotice(copy("The exact request was saved. Replies depend on current conversation access; delivery is not verified.","Se guardó la solicitud exacta. Las respuestas dependen del acceso actual a la conversación; la entrega no está verificada."));
      await read(signal);
    } catch (error) {
      if (signal.aborted) return;
      const status = (error as { status?: number } | null)?.status;
      if (posted && (status === 400 || status === 409)) {
        try {
          await storage.remove(key);
          if (signal.aborted) return;
          setPending(undefined);
          await read(signal);
          if (!signal.aborted) setNotice(copy("The request was refused or the setting changed. Review the current setting before creating a new request.", "La solicitud fue rechazada o la configuración cambió. Revisa la configuración actual antes de crear otra solicitud."));
          return;
        } catch { /* Keep the retained request available for a safe retry. */ }
      }
      if (!signal.aborted) setNotice(retained
        ? copy("The result is unverified. Keep this exact request and check it before retrying.", "El resultado no está verificado. Conserva esta solicitud exacta y compruébala antes de reintentar.")
        : copy("Could not retain the request. No change was sent.", "No se pudo conservar la solicitud. No se envió ningún cambio."));
    } finally {
      if (!signal.aborted) { work.current = undefined; setBusy(false); }
    }
  }
  const locked = busy || !!pending || !snapshot;
  function save() {
    if (locked || !approved || !snapshot) return;
    const from = starts.getTime(), through = ends.getTime();
    const windowValid = Number.isFinite(from) && through > Math.max(from, Date.now()) && through - from <= 31 * 86400000;
    if (windowValid) {
      const parsed = WorkHubAwayCommandSchema.safeParse({
        operationId: randomUUID(), action: "configure", expectedVersion: snapshot.version,
        startsAt: starts.toISOString(), endsAt: ends.toISOString(), replyText: text, channelIds: selected,
      });
      if (parsed.success) { void submit(parsed.data); return; }
    }
    setNotice(copy("Choose a future end, a window of up to 31 days, a reply, and at least one conversation.", "Elige un final futuro, un período de hasta 31 días, una respuesta y al menos una conversación."));
  }
  return {
    snapshot, channels, truncated, starts, ends, text, selected, approved, setApproved, pending, busy, notice, locked, save,
    refresh: () => void refresh(!snapshot && !pending), retry: () => { if (pending) void submit(pending); },
    setStarts: (value: Date) => { setStarts(value); setApproved(false); },
    setEnds: (value: Date) => { setEnds(value); setApproved(false); },
    setText: (value: string) => { setText(value); setApproved(false); },
    toggle: (id: string) => {
      setSelected(values => values.includes(id) ? values.filter(value => value !== id) : [...values, id]);
      setApproved(false);
    },
    changeStatus: (action: "pause" | "revoke") => {
      if (locked || !snapshot?.rule) return;
      void submit({ operationId: randomUUID(), action, ruleId: snapshot.rule.id, expectedVersion: snapshot.version });
    },
  };
}
