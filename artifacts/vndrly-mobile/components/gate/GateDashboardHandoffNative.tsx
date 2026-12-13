import GateFormNotice from "./GateFormNotice";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import * as Crypto from "expo-crypto";
import { changeOverRequest } from "@/lib/change-over-api";
import type { ChangeOverState } from "@workspace/gate-booth";
import GateDashboardHandoffCard from "./GateDashboardHandoffCard";

export default function GateDashboardHandoffNative({ stationId, current, gatekeeperOnDuty, online, readError, pendingWatch, onWebAction, onChanged, onClose, fullscreen, onToggleFullscreen, editOnOpen = false }: {
  stationId: string;
  current: ChangeOverState;
  gatekeeperOnDuty: boolean;
  online: boolean;
  readError: boolean;
  pendingWatch: boolean;
  onWebAction: (action: "assume" | "recover") => void;
  onChanged: () => void;
  onClose?: () => void;
  editOnOpen?: boolean;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [notes, setNotes] = useState(current.preparation?.notes ?? "");
  const [itemText, setItemText] = useState("");
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ownWatch = current.shift?.operator_id === user?.id;
  useEffect(() => { setNotes(current.preparation?.notes ?? ""); }, [current.shift?.id, current.preparation?.id]);
  const run = async (action: () => Promise<unknown>) => {
    if (busy) throw new Error("Another handoff action is in progress.");
    setBusy(true); setError("");
    try {
      await action();
      await cache.invalidateQueries({ queryKey: ["change-over-state"] });
      void cache.invalidateQueries({ queryKey: ["gate-watch-timeline"] });
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The handoff action could not be confirmed.");
      throw cause;
    } finally { setBusy(false); }
  };
  const mutate = (path: string, body: unknown) => changeOverRequest(`/${stationId}/${path}`, body);
  return <View style={editOnOpen ? { flex: 1, minHeight: 0 } : undefined}><GateDashboardHandoffCard
    fullscreen={fullscreen} onToggleFullscreen={onToggleFullscreen}
    editOnOpen={editOnOpen}
    allowDraftSave={editOnOpen}
    stationId={stationId}
    current={current}
    ownWatch={ownWatch}
    gatekeeperOnDuty={gatekeeperOnDuty}
    busy={busy}
    online={online}
    readError={readError}
    notes={notes}
    onNotesChange={setNotes}
    itemText={itemText}
    onItemTextChange={setItemText}
    itemNotes={itemNotes}
    onItemNoteChange={(id, text) => setItemNotes(value => ({ ...value, [id]: text }))}
    onItemAction={(id, kind) => void run(async () => {
      await mutate("items", { itemId: id, kind, text: itemNotes[id]?.trim() ?? "" });
      setItemNotes(value => ({ ...value, [id]: "" }));
    }).catch(() => undefined)}
    onAddItem={() => void run(async () => {
      await mutate("items", { itemId: Crypto.randomUUID(), kind: "open", text: itemText });
      setItemText("");
    }).catch(() => undefined)}
    onSave={() => void run(() => mutate("prepare", { notes })).catch(() => undefined)}
    onEditSave={async text => { await run(() => mutate("prepare", { notes: text })); }}
    onSignHandoff={async input => { await run(() => changeOverRequest(`/${stationId}/handoff/sign`, input)); }}
    onReviseNote={async input=>{await run(()=>changeOverRequest(`/${stationId}/notes/revise`,input));}}
    onAddNote={async input => { await run(() => changeOverRequest(`/${stationId}/notes/add`, input)); }}
    onAssumeReviewed={() => onWebAction("assume")}
    pendingWatch={pendingWatch}
    onRecoverWatch={() => onWebAction("recover")}
    onClose={onClose}
  />{!!error && <GateFormNotice message={error} />}</View>;
}
