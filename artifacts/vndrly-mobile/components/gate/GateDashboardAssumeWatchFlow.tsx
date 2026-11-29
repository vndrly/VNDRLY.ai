import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as Crypto from "expo-crypto";
import type { ChangeOverState, GateAreaTrafficResponse } from "@workspace/gate-booth";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import GateDashboardAssumeWatchNative from "./GateDashboardAssumeWatchNative";

type Command = { path: string; receiptPath: string; body: Record<string, unknown> };

export default function GateDashboardAssumeWatchFlow({ stationId, adminWatchId, open = true, onClose, onSaved, onPendingChange }: {
  stationId: string;
  adminWatchId?: string;
  open?: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  onPendingChange: (pending: boolean) => void;
}) {
  const { user, activeMembershipId } = useAuth();
  const { i18n } = useTranslation();
  const cache = useQueryClient();
  const es = (i18n.language ?? "en").startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [pending, setPendingState] = useState<Command | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [discrepancy, setDiscrepancy] = useState("");
  const [report, setReport] = useState<{ operationId: string; expectedWatchId: string; text: string } | null>(null);
  const [reportSaved, setReportSaved] = useState(false);
  const lock = useRef(false);
  const setPending = (value: Command | null) => { setPendingState(value); onPendingChange(Boolean(value)); };
  const state = useQuery({
    queryKey: ["gate-assume-review", user?.id, activeMembershipId, user?.vendorId, user?.partnerId, stationId],
    queryFn: () => changeOverRequest<ChangeOverState>(`/${stationId}/state?purpose=assume`),
    enabled: open && Boolean(stationId), staleTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  const current = state.data, prep = current?.preparation, watch = current?.shift ?? current?.releasedWatch;
  const siteId = current?.site?.id;
  const areaTraffic = useQuery({
    queryKey: ["gate-area-traffic", user?.id, activeMembershipId, siteId, undefined],
    queryFn: () => changeOverRequest<GateAreaTrafficResponse>(`/movements?siteId=${siteId}`),
    enabled: open && Boolean(siteId), refetchInterval: 15000, retry: false,
  });
  const areasByGate = new Map<string, string>(), areaCounts = new Map<string, number>();
  for (const gate of areaTraffic.data?.gates ?? []) {
    const area = gate.topology?.area;
    if (area) { areasByGate.set(gate.id, area); areaCounts.set(area, 0); }
  }
  for (const visit of areaTraffic.data?.visits ?? []) {
    const area = areasByGate.get(visit.presence.currentGateId ?? "");
    if (area && !visit.checkOutTime) areaCounts.set(area, (areaCounts.get(area) ?? 0) + 1);
  }
  const own = current?.shift?.operator_id === user?.id;
  const changed = Boolean(adminWatchId && current?.shift?.id !== adminWatchId);
  const saved = async () => {
    setPending(null); setError(""); onClose();
    await Promise.all(["account-next-steps", "change-over-state", "gate-entry-watch", "gate-active-watches", "gate-watch-timeline", "gate-watch-own-duty", "gate-watch-standers", "work-hub-workforce", "gate-staffing-alerts", "gate-native-watches", "gate-native-watch-timeline"].map(key => cache.invalidateQueries({ queryKey: [key] })));
    await onSaved();
  };
  const send = async (command: Command) => {
    setPending(command);
    try { await changeOverRequest(command.path, command.body); await saved(); }
    catch (cause) {
      const status = (cause as { status?: number }).status;
      if (status && status >= 400 && status < 500) { setPending(null); void state.refetch(); }
      setError(cause instanceof Error ? cause.message : c("The watch change could not be confirmed.", "No se pudo confirmar el cambio de guardia."));
    }
  };
  const assume = async () => {
    if (lock.current || pending || report || discrepancy.trim() || !current || own || changed || state.isFetching || state.isError) return;
    lock.current = true; setBusy(true); setError("");
    const operationId = Crypto.randomUUID();
    const review = { preparationId: prep?.id ?? null, reviewedRevision: current.snapshot?.revision, acknowledged: true, allowUnprepared: !prep };
    const command: Command = adminWatchId
      ? { path: `/${stationId}/watch/admin`, receiptPath: `/${stationId}/watch/admin-operations/${operationId}`, body: { operationId, expectedShiftId: adminWatchId, action: "assume", ...review } }
      : { path: `/${stationId}/watch/assume`, receiptPath: `/${stationId}/watch/operations/${operationId}`, body: { operationId, source: "ios", expectedWatchId: watch?.id ?? null, ...review } };
    try { await send(command); } finally { lock.current = false; setBusy(false); }
  };
  const check = async () => {
    if (lock.current || !pending) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const result = await changeOverRequest<{ receipt: unknown }>(pending.receiptPath);
      if (result.receipt) await saved();
      else if (result.receipt === null) await send(pending);
      else throw Error(c("The result is still unknown.", "El resultado aún es desconocido."));
    } catch (cause) { setError(cause instanceof Error ? cause.message : c("The result could not be checked.", "No se pudo comprobar el resultado.")); }
    finally { lock.current = false; setBusy(false); }
  };
  const submitDiscrepancy = async () => {
    if (lock.current || pending || !watch || own || changed) return;
    const command = report ?? { operationId: Crypto.randomUUID(), expectedWatchId: watch.id, text: discrepancy.trim() };
    if (!command.text) return;
    lock.current = true; setBusy(true); setError(""); setReport(command);
    try {
      await changeOverRequest(`/${stationId}/handoff/discrepancy`, command);
      setReport(null); setDiscrepancy(""); setReportSaved(true);
      await Promise.all([state.refetch(), cache.invalidateQueries({ queryKey: ["change-over-state"] })]);
    } catch (cause) {
      const status = (cause as { status?: number }).status;
      if (status && status >= 400 && status < 500) { setReport(null); void state.refetch(); }
      setError(cause instanceof Error ? cause.message : c("The report could not be confirmed.", "No se pudo confirmar el informe."));
    } finally { lock.current = false; setBusy(false); }
  };
  if (!open) return null;
  return <GateDashboardAssumeWatchNative
    data={{
      title: c("Assume Watch", "Asumir vigilancia"),
      description: c("Review the watch, then select ASSUME to take responsibility.", "Revisa la guardia y selecciona ASUMIR para aceptar la responsabilidad."),
      closeLabel: c("Close watch summary", "Cerrar resumen de guardia"),
      loading: state.isPending || state.isFetching,
      loadError: state.isError,
      loadingLabel: c("Loading watch summary…", "Cargando resumen de guardia…"),
      loadErrorLabel: c("The watch summary could not be loaded.", "No se pudo cargar el resumen de guardia."),
      retryLabel: c("Retry", "Reintentar"),
      siteGate: current ? `${current.site.name} · ${current.station.name}` : "",
      calendarLabel: "", wrongCalendarGate: "", calendarNotCurrent: "",
      watchLabel: watch ? `${watch.operator_name} · ${new Date(watch.started_at).toLocaleString()}` : "",
      handoverTitle: prep ? c("Saved handover", "Relevo guardado") : c("No handover prepared", "No hay relevo preparado"),
      handoverFacts: prep?.summary.facts.map(fact => fact.text) ?? [],
      handoverNotes: prep?.notes ?? "",
      handoverOpenItems: prep?.snapshot.openItems.filter(item => item.status === "open").map(item => item.text) ?? [],
      showCurrentActivity: !prep || Boolean(current?.stale),
      currentActivityTitle: c("Current gate activity", "Actividad actual del acceso"),
      staleMessage: prep && current?.stale ? c("Gate activity has changed since this handover was saved.", "La actividad cambió desde que se guardó este relevo.") : "",
      currentFacts: current?.snapshot?.facts?.map(fact => fact.text) ?? [],
      areaTitle: c("Open visits by area", "Visitas abiertas por área"),
      areas: Array.from(areaCounts, ([area, count]) => ({ area, count })),
      areaError: areaTraffic.isError ? c("Area traffic is unavailable.", "El tráfico por área no está disponible.") : "",
      ownMessage: own ? c("You already hold this watch.", "Ya tienes esta guardia.") : "",
      changedMessage: changed ? c("This watch has changed. Close this summary and select the current watch.", "Esta guardia cambió. Cierra el resumen y selecciona la guardia actual.") : "",
      discrepancyAvailable: Boolean(watch && !own && !changed && !pending),
      discrepancyTitle: c("Report a turnover discrepancy", "Informar una discrepancia del relevo"),
      discrepancyLabel: c("What needs to be checked?", "¿Qué se debe verificar?"),
      discrepancy,
      discrepancyDisabled: busy || Boolean(report),
      saveDiscrepancyLabel: report ? c("Retry report", "Reintentar informe") : c("Save discrepancy", "Guardar discrepancia"),
      saveDiscrepancyDisabled: busy || !discrepancy.trim(),
      error,
      reportSavedMessage: reportSaved ? c("Discrepancy added to the gate’s open items.", "Discrepancia añadida a los asuntos pendientes del acceso.") : "",
      pendingMessage: pending ? c("Checking is required before another attempt. Closing this window keeps the original request available.", "Debes comprobar el resultado antes de reintentar. Cerrar esta ventana conserva la solicitud original.") : "",
      confirmLabel: pending ? c("Check assumption", "Comprobar guardia") : c("ASSUME", "ASUMIR"),
      confirmDisabled: pending ? busy : busy || !current || state.isFetching || state.isError || own || changed || Boolean(report) || Boolean(discrepancy.trim()),
    }}
    onDiscrepancyChange={value => { setDiscrepancy(value); setReportSaved(false); }}
    onAction={action => {
      if (action === "close") onClose();
      else if (action === "retry") void state.refetch();
      else if (action === "save-discrepancy") void submitDiscrepancy();
      else void (pending ? check() : assume());
    }}
  />;
}
