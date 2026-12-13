import { GateSurfaceNotice } from "@/components/gate-surface-notice";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { DoorOpen } from "lucide-react";
import { changeOverRequest } from "@/lib/change-over-api";
import { reuseGateActivityOperation, saveGateActivityStatus, type GateActivityStation, type GateActivityStatusCommand, type GateActivityStatusRequest, type GateClosureOptions } from "@workspace/gate-booth";
import { PngPillButton } from "./png-pill-rollover";

export function GateActivityStations({ gates, sites, scope, admin, inline = false }: {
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
      await Promise.all(["gate-selector-options-v1", "gate-site-gate-options", "change-over-state", "all-gate-dashboard-activity", "gate-active-watches", "gate-watch-timeline", "gate-coverage-map", "gate-map-activity", "gate-map-status-gates", "gate-closure-options"]
        .map(key => cache.invalidateQueries({ queryKey: [key] })));
    },
    onError: async () => {
      await Promise.all(["gate-selector-options-v1", "gate-closure-options", "gate-active-watches", "gate-coverage-map"]
        .map(key => cache.invalidateQueries({ queryKey: [key] })));
    },
  });
  const defaultGate = options.data?.gates.find(gate => gate.id === options.data?.defaultGateId);
  const receiving = draft?.receiving ? options.data?.gates.find(gate => gate.id === draft.receiving) : defaultGate;
  const statusChanged = Boolean(draft && gates.find(gate => gate.id === draft.gate.id)?.version !== draft.version);
  const ready = !statusChanged && (!draft?.gate.active || (options.isSuccess && !options.isFetching && (!draft.receiving || Boolean(receiving))));
  const confirm = () => {
    if (!draft || !ready) return;
    const body: GateActivityStatusCommand = {
      active: !draft.gate.active, expectedVersion: draft.version, operationId: crypto.randomUUID(),
      ...(draft.gate.active ? { expectedWatchId: options.data?.watch?.id ?? null, expectedReceivingGateId: receiving?.id ?? null } : {}),
      ...(draft.receiving ? { receivingGateId: draft.receiving } : {}),
    };
    save.mutate(reuseGateActivityOperation(save.variables, { stationId: draft.gate.id, body }));
  };
  const controls = <div className={inline ? undefined : "gate-panel-detail"}>
      {!gates.length && <p>{c("No gates in this selection.", "No hay accesos en esta selección.")}</p>}
      {gates.map(gate => {
        const site = sites.find(item => item.id === gate.siteId), version = gate.version;
        const managed = admin && site?.supervisor && version !== undefined && gate.active !== undefined;
        return <div key={gate.id} className="gate-panel-body space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!inline && <><div><strong>{gate.name}</strong>{site && <small className="block">{site.name}</small>}</div>
              <span>{gate.active === false ? c("Inactive", "Inactivo") : c("Active", "Activo")}</span></>}
            {managed && draft?.gate.id !== gate.id && <PngPillButton disabled={save.isPending} onClick={() => {
              save.reset(); setMessage(""); setDraft({ gate, version });
            }}>{gate.active ? c("Close gate", "Cerrar acceso") : c("Activate gate", "Activar acceso")}</PngPillButton>}
          </div>
          {draft?.gate.id === gate.id && <div className="space-y-2">
            <p><strong>{site?.name ? `${site.name} · ` : ""}{gate.name}</strong></p>
            {draft.gate.active && <>
              {options.isFetching && <GateSurfaceNotice><p role="status">{c("Checking the current watch and handoff…", "Consultando la guardia y el relevo…")}</p></GateSurfaceNotice>}
              {options.isError && <PngPillButton disabled={save.isPending} onClick={() => void options.refetch()}>{c("Reload closure details", "Recargar detalles del cierre")}</PngPillButton>}
              {options.isSuccess && <p>{options.data.watch
                ? c(`This ends ${options.data.watch.operatorName}’s watch.`, `Esto termina la guardia de ${options.data.watch.operatorName}.`)
                : c("No active watch is recorded.", "No hay ninguna guardia activa registrada.")}</p>}
              {options.isSuccess && !defaultGate && <p>{c("No gate taking over.", "Ningún acceso recibirá la cobertura.")}</p>}
              {!!options.data?.gates.length && <label className="block">
                {c("Receiving gate (optional)", "Acceso receptor (opcional)")}
                <select value={draft.receiving ?? ""} disabled={save.isPending} onChange={event => setDraft({ ...draft, receiving: event.target.value || undefined })}>
                  <option value="">{c("Automatic", "Automático")}{defaultGate ? ` · ${defaultGate.name}` : ""}</option>
                  {options.data.gates.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                </select>
              </label>}
            </>}
            <div className="flex gap-3">
              <PngPillButton disabled={save.isPending || !ready} onClick={confirm}>{draft.gate.active ? c("Close gate and end watch", "Cerrar acceso y terminar guardia") : c("Confirm activation", "Confirmar activación")}</PngPillButton>
              <PngPillButton disabled={save.isPending} onClick={() => { save.reset(); setDraft(undefined); }}>{c("Cancel", "Cancelar")}</PngPillButton>
            </div>
            {save.error && <GateSurfaceNotice><p role="alert">{save.error.message}</p></GateSurfaceNotice>}
            {statusChanged && <GateSurfaceNotice><p role="alert">{c("Gate status changed. Close this review and check the updated gate.", "Cambió el estado del acceso. Cierre esta revisión y consulte el acceso actualizado.")}</p></GateSurfaceNotice>}
          </div>}
        </div>;
      })}
      {message && <GateSurfaceNotice><p role="status">{message}</p></GateSurfaceNotice>}
    </div>;
  return inline ? controls : <details className="gate-panel-disclosure">
    <summary><DoorOpen aria-hidden="true" /><span className="flex-1">{c("My gates", "Mis accesos")}</span><small>{gates.length}</small></summary>
    {controls}
  </details>;
}
