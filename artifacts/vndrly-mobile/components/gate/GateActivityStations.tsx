import React, { useState } from "react";
import { Text, View } from "react-native";
import * as Crypto from "expo-crypto";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import TogglePillButton from "@/components/TogglePillButton";
import { changeOverRequest } from "@/lib/change-over-api";
import { reuseGateActivityOperation, saveGateActivityStatus, type GateActivityStation, type GateActivityStatusCommand, type GateActivityStatusRequest, type GateClosureOptions } from "@workspace/gate-booth";

export default function GateActivityStations({ gates, sites, scope, admin, inline = false }: {
  gates: GateActivityStation[];
  sites: { id: number; name: string; supervisor: boolean }[];
  scope: string;
  admin: boolean;
  inline?: boolean;
}) {
  const { i18n } = useTranslation();
  const c = (en: string, es: string) => (i18n?.language ?? "en").startsWith("es") ? es : en;
  const cache = useQueryClient();
  const [draft, setDraft] = useState<{ gate: GateActivityStation; version: number; receiving?: string }>();
  const [choosing, setChoosing] = useState(false);
  const [message, setMessage] = useState("");
  const options = useQuery({
    queryKey: ["gate-closure-options", scope, draft?.gate.id],
    queryFn: () => changeOverRequest<GateClosureOptions>(`/${draft!.gate.id}/activity/closure-options`),
    enabled: Boolean(draft?.gate.active),
    retry: false,
  });
  const save = useMutation({
    mutationFn: (operation: GateActivityStatusRequest) => saveGateActivityStatus(changeOverRequest, operation),
    onSuccess: async result => {
      setDraft(undefined);
      setMessage(result.active ? c("Gate activated.", "Acceso activado.") : result.receivingGate
        ? c(`Gate closed. Coverage goes to ${result.receivingGate.name}.`, `Acceso cerrado. Cobertura a cargo de ${result.receivingGate.name}.`)
        : c("Gate closed. No gate taking over.", "Acceso cerrado. Ningún acceso recibe la cobertura."));
      await Promise.all(["native-gate-selector-options-v1", "change-over-state", "all-gate-dashboard-activity", "gate-active-watches", "gate-watch-timeline", "native-map-watches", "gate-live-map", "native-gate-popup-activity", "gate-closure-options"]
        .map(key => cache.invalidateQueries({ queryKey: [key] })));
    },
    onError: async () => {
      await Promise.all(["native-gate-selector-options-v1", "gate-closure-options", "gate-active-watches", "gate-live-map"]
        .map(key => cache.invalidateQueries({ queryKey: [key] })));
    },
  });
  const receiving = options.data?.gates.find(gate => gate.id === (draft?.receiving ?? options.data?.defaultGateId));
  const statusChanged = Boolean(draft && gates.find(gate => gate.id === draft.gate.id)?.version !== draft.version);
  const ready = !statusChanged && (!draft?.gate.active || (options.isSuccess && !options.isFetching && (!draft.receiving || Boolean(receiving))));
  const confirm = () => {
    if (!draft || !ready) return;
    const body: GateActivityStatusCommand = {
      active: !draft.gate.active, expectedVersion: draft.version, operationId: Crypto.randomUUID(),
      ...(draft.gate.active ? { expectedWatchId: options.data?.watch?.id ?? null, expectedReceivingGateId: receiving?.id ?? null } : {}),
      ...(draft.receiving ? { receivingGateId: draft.receiving } : {}),
    };
    save.mutate(reuseGateActivityOperation(save.variables, { stationId: draft.gate.id, body }));
  };
  return <View style={{ paddingLeft: inline ? 0 : 30, paddingBottom: inline ? 0 : 12, gap: 8 }}>
    {!gates.length && <Text style={{ color: "#b3b3b3" }}>{c("No gates in this selection.", "No hay accesos en esta selección.")}</Text>}
    {gates.map(gate => {
      const site = sites.find(item => item.id === gate.siteId), version = gate.version;
      const managed = admin && site?.supervisor && version !== undefined && gate.active !== undefined;
      return <View key={gate.id} style={{ gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#3a3a3a" }}>
        {!inline && <>
          <Text style={{ color: "#ececec", fontWeight: "700" }}>{gate.name}</Text>
          {site && <Text style={{ color: "#b3b3b3" }}>{site.name}</Text>}
          <Text style={{ color: "#ececec" }}>{gate.active === false ? c("Inactive", "Inactivo") : c("Active", "Activo")}</Text>
        </>}
        {managed && draft?.gate.id !== gate.id && <TogglePillButton disabled={save.isPending} onPress={() => {
          save.reset(); setMessage(""); setChoosing(false); setDraft({ gate, version });
        }}>{gate.active ? c("Close gate", "Cerrar acceso") : c("Activate gate", "Activar acceso")}</TogglePillButton>}
        {draft?.gate.id === gate.id && <>
          <Text numberOfLines={1} style={{ color: "#ececec", fontWeight: "700" }}>{site?.name ? `${site.name} · ` : ""}{gate.name}</Text>
          {draft.gate.active && <>
            {options.isFetching && <Text style={{ color: "#ececec" }}>{c("Checking the current watch and handoff…", "Consultando la guardia y el relevo…")}</Text>}
            {options.isError && <TogglePillButton disabled={save.isPending} onPress={() => void options.refetch()}>{c("Reload closure details", "Recargar detalles del cierre")}</TogglePillButton>}
            {options.isSuccess && <Text style={{ color: "#ececec" }}>{options.data.watch
              ? c(`This ends ${options.data.watch.operatorName}’s watch.`, `Esto termina la guardia de ${options.data.watch.operatorName}.`)
              : c("No active watch is recorded.", "No hay ninguna guardia activa registrada.")}</Text>}
            {options.isSuccess && !options.data.defaultGateId && <Text style={{ color: "#ececec" }}>{c("No gate taking over.", "Ningún acceso recibirá la cobertura.")}</Text>}
            {!!options.data?.gates.length && <>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: choosing }} disabled={save.isPending} onPress={() => setChoosing(value => !value)} style={{ paddingVertical: 8 }}>
                <Text style={{ color: "#ececec" }}>{c("Receiving gate (optional)", "Acceso receptor (opcional)")}{receiving ? ` · ${receiving.name}` : ""}</Text>
              </Pressable>
              {choosing && [{ id: "", name: c("Automatic", "Automático") }, ...options.data.gates].map(option =>
                <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: (draft.receiving ?? "") === option.id }}
                  disabled={save.isPending} onPress={() => { setDraft({ ...draft, receiving: option.id || undefined }); setChoosing(false); }} style={{ paddingVertical: 8 }}>
                  <Text style={{ color: "#ececec" }}>{option.name}</Text>
                </Pressable>)}
            </>}
          </>}
          <TogglePillButton color={draft.gate.active ? "red" : "green"} disabled={save.isPending || !ready} onPress={confirm}>
            {draft.gate.active ? c("Close gate and end watch", "Cerrar acceso y terminar guardia") : c("Confirm activation", "Confirmar activación")}
          </TogglePillButton>
          <TogglePillButton disabled={save.isPending} onPress={() => { save.reset(); setDraft(undefined); }}>{c("Cancel", "Cancelar")}</TogglePillButton>
          {save.error && <Text accessibilityRole="alert" style={{ color: "#ffb0a8" }}>{save.error.message}</Text>}
          {statusChanged && <Text accessibilityRole="alert" style={{ color: "#ffb0a8" }}>{c("Gate status changed. Close this review and check the updated gate.", "Cambió el estado del acceso. Cierre esta revisión y consulte el acceso actualizado.")}</Text>}
        </>}
      </View>;
    })}
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: "#ececec" }}>{message}</Text>}
  </View>;
}
