import { GateSurfaceNotice } from "@/components/gate-surface-notice";
import { CardHeading } from "@/components/ui/card-heading";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { AppModalHeader } from "@/components/app-modal-header";
import { plainGateError, type ChangeOverState } from "@workspace/gate-booth";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { useGateAreaTraffic } from "./gate-area-traffic";
import "./gate-assume-watch-flyout.css";
import { useNextSteps } from "./next-steps";
import { useGuidedTarget } from "./guided-target";
import { gateGuideMatches, gateGuideScope } from "@/lib/gate-operational-helpers";

export type GateWatchCalendarContext = { siteId: number; shiftId: string; date: string; startsAt: string; endsAt: string };
type Props={stationId:string;open:boolean;onOpenChange:(open:boolean)=>void;adminWatchId?:string;onSaved?:()=>void|Promise<void>;onPendingChange?:(pending:boolean)=>void;calendarContext?:GateWatchCalendarContext};
type Command={path:string;receiptPath:string;body:Record<string,unknown>};
export default function GateAssumeWatchFlyout(props:Props) {
  const {user}=useAuth();
  return <Review key={`${user?.userId}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}:${props.stationId}:${props.adminWatchId??""}:${props.calendarContext?.shiftId??""}:${props.calendarContext?.date??""}`} {...props}/>;
}
function Review({stationId,open,onOpenChange,adminWatchId,onSaved,onPendingChange,calendarContext}:Props) {
  const {user}=useAuth(),{i18n}=useTranslation(),cache=useQueryClient();
  const es=(i18n?.language??"en").startsWith("es"),c=(en:string,spanish:string)=>es?spanish:en;
  const failureMessage = (cause: unknown, fallback: string) => {
    const status = (cause as { status?: number } | null)?.status;
    return status && status >= 400 && status < 500 ? plainGateError(cause, fallback) : fallback;
  };
  const [pending,setPending]=useState<Command|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [discrepancy, setDiscrepancy] = useState("");
  const [report, setReport] = useState<{ operationId: string; expectedWatchId: string; text: string } | null>(null);
  const [reportSaved, setReportSaved] = useState(false);
  const lock=useRef(false);
  const helper = useNextSteps();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const state=useQuery({queryKey:["gate-assume-review",user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId,stationId],queryFn:()=>changeOverRequest<ChangeOverState>(`/${stationId}/state?purpose=assume`),enabled:open&&Boolean(stationId),staleTime:0,retry:false,refetchOnWindowFocus:false});
  useEffect(()=>{onPendingChange?.(Boolean(pending));},[Boolean(pending),onPendingChange]);
  const current=state.data,prep=current?.preparation,watch=current?.shift??current?.releasedWatch;
  const areaTraffic = useGateAreaTraffic(open ? current?.site?.id : undefined);
  const areasByGate = new Map<string, string>();
  const areaCounts = new Map<string, number>();
  for (const gate of areaTraffic.data?.gates ?? []) {
    const area = gate.topology?.area;
    if (area) {
      areasByGate.set(gate.id, area);
      areaCounts.set(area, 0);
    }
  }
  for (const visit of areaTraffic.data?.visits ?? []) {
    const area = areasByGate.get(visit.presence.currentGateId ?? "");
    if (area && !visit.checkOutTime) areaCounts.set(area, (areaCounts.get(area) ?? 0) + 1);
  }
  const own=current?.shift?.operator_id===user?.userId;
  const changed=Boolean(adminWatchId&&current?.shift?.id!==adminWatchId);
  const wrongCalendarGate = Boolean(calendarContext && current && (current.site.id !== calendarContext.siteId || current.station.id !== stationId));
  const calendarNotCurrent = Boolean(calendarContext && !(Date.parse(calendarContext.startsAt) <= Date.now() && Date.now() < Date.parse(calendarContext.endsAt)));
  const guideContext = { siteId: current?.site.id, stationId, shiftId: calendarContext?.shiftId, day: calendarContext?.date };
  const scopeId = gateGuideScope("assume-review", guideContext);
  const guided = gateGuideMatches(helper?.selected, "gate-staffing-recovery", guideContext) || gateGuideMatches(helper?.selected, "gate-watch-handoff", guideContext) || gateGuideMatches(helper?.selected, "first-watch", guideContext);
  useGuidedTarget({ scopeId, targetId: pending ? "check-assumption" : "assume", prompt: pending ? "Check the original saved request before trying again. An uncertain response is not a completed watch." : "Review the saved handover, current gate activity and any open items, then select ASSUME to accept this watch explicitly." }, open && guided && !busy && !wrongCalendarGate && !calendarNotCurrent && !own, 100);
  async function saved() {
    if (helper?.recordCompletion && alive.current) {
      const verified = await state.refetch();
      const savedWatch = verified.data?.shift;
      if (alive.current && !verified.isError && savedWatch && savedWatch.operator_id === user?.userId && verified.data?.site.id) {
        const proof = { recordType: "gate-watch" as const, recordId: savedWatch.id, siteId: verified.data.site.id };
        void helper.recordCompletion("gate-staffing-recovery", proof);
        void helper.recordCompletion("first-watch", proof);
        if (watch) void helper.recordCompletion("gate-watch-handoff", proof);
      }
    }
    setPending(null);setError("");onOpenChange(false);
    await Promise.all(["account-next-steps","change-over-state","gate-entry-watch","gate-active-watches","gate-watch-timeline","gate-watch-own-duty","gate-watch-standers","work-hub-workforce","gate-staffing-alerts"].map(key=>cache.invalidateQueries({queryKey:[key]})));
    await onSaved?.();
  }
  async function send(command:Command) {
    setPending(command);
    try {await changeOverRequest(command.path,command.body);await saved();}
    catch(e) {
      const status=(e as {status?:number}).status;
      if(status&&status>=400&&status<500){setPending(null);void state.refetch();}
      setError(failureMessage(e,c("The watch change could not be confirmed. Check assumption before trying again.","No se pudo confirmar el cambio de guardia. Comprueba la guardia antes de reintentar.")));
    }
  }
  async function assume() {
    if(lock.current||pending||report||discrepancy.trim()||!current||own||changed||wrongCalendarGate||calendarContext && !(Date.parse(calendarContext.startsAt) <= Date.now() && Date.now() < Date.parse(calendarContext.endsAt))||state.isFetching||state.isError||!navigator.onLine)return;
    lock.current=true;setBusy(true);setError("");
    const operationId=crypto.randomUUID(),review={preparationId:prep?.id??null,reviewedRevision:current.snapshot?.revision,acknowledged:true,allowUnprepared:!prep};
    const command:Command=adminWatchId?{path:`/${stationId}/watch/admin`,receiptPath:`/${stationId}/watch/admin-operations/${operationId}`,body:{operationId,expectedShiftId:adminWatchId,action:"assume",...review}}:{path:`/${stationId}/watch/assume`,receiptPath:`/${stationId}/watch/operations/${operationId}`,body:{operationId,source:"web",expectedWatchId:watch?.id??null,...review}};
    try {await send(command);}finally{lock.current=false;setBusy(false);}
  }
  async function check() {
    if(lock.current||!pending||!navigator.onLine)return;
    lock.current=true;setBusy(true);setError("");
    try {const result=await changeOverRequest<{receipt:unknown}>(pending.receiptPath);if(result.receipt)await saved();else if(result.receipt===null)await send(pending);else throw Error(c("The result is still unknown.","El resultado aún es desconocido."));}
    catch(e){setError(failureMessage(e,c("The result could not be checked. The original request is still saved; check again before trying another action.","No se pudo comprobar el resultado. La solicitud original sigue guardada; comprueba de nuevo antes de otra acción.")));}
    finally{lock.current=false;setBusy(false);}
  }
  async function submitDiscrepancy() {
    if (lock.current || pending || !watch || own || changed || !navigator.onLine) return;
    const command = report ?? {
      operationId: crypto.randomUUID(), expectedWatchId: watch.id, text: discrepancy.trim(),
    };
    if (!command.text) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setReport(command);
    try {
      await changeOverRequest(`/${stationId}/handoff/discrepancy`, command);
      setReport(null);
      setDiscrepancy("");
      setReportSaved(true);
      await Promise.all([state.refetch(), cache.invalidateQueries({ queryKey: ["change-over-state"] })]);
    } catch (cause) {
      const status = (cause as { status?: number }).status;
      if (status && status >= 400 && status < 500) {
        setReport(null);
        void state.refetch();
      }
      setError(failureMessage(cause,c("The report could not be confirmed. Retry the saved report to check its result.", "No se pudo confirmar el informe. Reintenta el informe guardado para comprobar el resultado.")));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const nativeState = {
    title: c("Assume Watch", "Asumir vigilancia"),
    description: c("Review the watch, then select ASSUME to take responsibility.", "Revisa la guardia y selecciona ASUMIR para aceptar la responsabilidad."),
    closeLabel: c("Close watch summary", "Cerrar resumen de guardia"),
    loading: state.isPending || state.isFetching,
    loadError: state.isError,
    loadingLabel: c("Loading watch summary…", "Cargando resumen de guardia…"),
    loadErrorLabel: c("The watch summary could not be loaded.", "No se pudo cargar el resumen de guardia."),
    retryLabel: c("Retry", "Reintentar"),
    siteGate: current ? `${current.site.name} · ${current.station.name}` : "",
    calendarLabel: calendarContext ? `${c("Calendar shift", "Guardia del calendario")}: ${calendarContext.date}` : "",
    wrongCalendarGate: wrongCalendarGate ? c("The calendar gate could not be verified. Return to the saved staffing calendar.", "No se pudo verificar el acceso del calendario. Regresa al calendario de personal guardado.") : "",
    calendarNotCurrent: calendarNotCurrent ? c("Assume Watch is available only while this scheduled watch is current.", "Asumir vigilancia solo está disponible durante esta guardia programada.") : "",
    watchLabel: watch ? `${watch.operator_name} · ${new Date(watch.started_at).toLocaleString()}` : "",
    handoverTitle: prep ? c("Saved handover", "Relevo guardado") : c("No handover prepared", "No hay relevo preparado"),
    handoverFacts: prep?.summary.facts.map(f => f.text) ?? [],
    handoverNotes: prep?.notes ?? "",
    handoverOpenItems: prep?.snapshot.openItems.filter(item => item.status === "open").map(item => item.text) ?? [],
    showCurrentActivity: !prep || Boolean(current?.stale),
    currentActivityTitle: c("Current gate activity", "Actividad actual del acceso"),
    staleMessage: prep && current?.stale ? c("Gate activity has changed since this handover was saved.", "La actividad cambió desde que se guardó este relevo.") : "",
    currentFacts: current?.snapshot?.facts?.map(f => f.text) ?? [],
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
    saveDiscrepancyDisabled: busy || !discrepancy.trim() || !navigator.onLine,
    error,
    reportSavedMessage: reportSaved ? c("Discrepancy added to the gate’s open items.", "Discrepancia añadida a los asuntos pendientes del acceso.") : "",
    pendingMessage: pending ? c("Checking is required before another attempt. Closing this window keeps the original request available.", "Debes comprobar el resultado antes de reintentar. Cerrar esta ventana conserva la solicitud original.") : "",
    confirmLabel: pending ? c("Check assumption", "Comprobar guardia") : c("ASSUME", "ASUMIR"),
    confirmDisabled: pending ? busy || !navigator.onLine : busy || !current || state.isFetching || state.isError || own || changed || wrongCalendarGate || calendarNotCurrent || Boolean(report) || Boolean(discrepancy.trim()) || !navigator.onLine,
  };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent data-native-gate-assume="1" data-native-assume-state={JSON.stringify(nativeState)} data-guidance-scope={scopeId} bare hideClose className="gate-assume-flyout" accentHeaderStyle={{display:"none"}}>
    <AppModalHeader compact title={<DialogTitle>{c("Assume Watch","Asumir vigilancia")}</DialogTitle>} description={<DialogDescription>{c("Review the watch, then select ASSUME to take responsibility.","Revisa la guardia y selecciona ASUMIR para aceptar la responsabilidad.")}</DialogDescription>} closeControl={<button type="button" data-native-assume-action="close" aria-label={c("Close watch summary","Cerrar resumen de guardia")} onClick={()=>onOpenChange(false)}><X aria-hidden="true"/></button>}/>
    <div className="gate-assume-summary">
      {state.isPending||state.isFetching?<GateSurfaceNotice><p role="status">{nativeState.loadingLabel}</p></GateSurfaceNotice>:state.isError?<div role="alert"><p>{nativeState.loadErrorLabel}</p><button type="button" className="gate-watch-text-action" onClick={()=>void state.refetch()}>{nativeState.retryLabel}</button></div>:current?<>
        <strong>{current.site.name} · {current.station.name}</strong>
        {calendarContext && <p>{c("Calendar shift", "Guardia del calendario")}: {calendarContext.date}</p>}
        {wrongCalendarGate && <GateSurfaceNotice><p role="alert">{nativeState.wrongCalendarGate}</p></GateSurfaceNotice>}
        {calendarNotCurrent && <GateSurfaceNotice><p role="status">{nativeState.calendarNotCurrent}</p></GateSurfaceNotice>}
        {watch&&<p>{watch.operator_name} · {new Date(watch.started_at).toLocaleString()}</p>}
        {prep?<><CardHeading as="h3">{c("Saved handover","Relevo guardado")}</CardHeading><ul>{prep.summary.facts.map(f=><li key={f.id}>{f.text}</li>)}</ul>{prep.notes&&<p className="whitespace-pre-wrap">{prep.notes}</p>}{prep.snapshot.openItems.filter(item=>item.status==="open").map(item=><p key={item.id}>{item.text}</p>)}</>:<p className="gate-assume-no-handover">{c("No handover prepared","No hay relevo preparado")}</p>}
        {(!prep || current.stale) && <div>
          <CardHeading as="h3">{c("Current gate activity", "Actividad actual del acceso")}</CardHeading>
          {prep && <p>{c("Gate activity has changed since this handover was saved.", "La actividad cambió desde que se guardó este relevo.")}</p>}
          <ul>{current.snapshot?.facts?.map(f => <li key={f.id}>{f.text}</li>)}</ul>
        </div>}
        {areaCounts.size > 0 && <div>
          <CardHeading as="h3">{c("Open visits by area", "Visitas abiertas por área")}</CardHeading>
          <ul>{Array.from(areaCounts, ([area, count]) => <li key={area}>{area} · {count}</li>)}</ul>
        </div>}
        {areaTraffic.isError && <GateSurfaceNotice><p role="alert">{nativeState.areaError}</p></GateSurfaceNotice>}
        {own&&<p>{c("You already hold this watch.","Ya tienes esta guardia.")}</p>}{changed&&<GateSurfaceNotice><p role="alert">{nativeState.changedMessage}</p></GateSurfaceNotice>}
        {watch && !own && !changed && !pending && <details className="handoff-disclosure">
          <summary>{c("Report a turnover discrepancy", "Informar una discrepancia del relevo")}</summary>
          <label>{c("What needs to be checked?", "¿Qué se debe verificar?")}
            <textarea className="block w-full" rows={3} maxLength={2000} value={discrepancy}
              data-native-assume-discrepancy="1"
              disabled={busy || Boolean(report)} onChange={event => { setDiscrepancy(event.target.value); setReportSaved(false); }} />
          </label>
          <button type="button" data-native-assume-action="save-discrepancy" className="gate-watch-text-action" disabled={busy || !discrepancy.trim() || !navigator.onLine}
            onClick={() => void submitDiscrepancy()}>
            {report ? c("Retry report", "Reintentar informe") : c("Save discrepancy", "Guardar discrepancia")}
          </button>
        </details>}
      </>:null}
      {error&&<GateSurfaceNotice><p role="alert">{error}</p></GateSurfaceNotice>}
      {reportSaved && <GateSurfaceNotice><p role="status">{nativeState.reportSavedMessage}</p></GateSurfaceNotice>}
      {pending&&<GateSurfaceNotice><p role="status">{nativeState.pendingMessage}</p></GateSurfaceNotice>}
    </div>
    <div className="gate-assume-footer">{pending?<button data-native-assume-action="confirm" data-guidance-id="check-assumption" type="button" className="gate-watch-text-action" disabled={busy||!navigator.onLine} onClick={()=>void check()}>{c("Check assumption","Comprobar guardia")}</button>:<button data-native-assume-action="confirm" data-guidance-id="assume" type="button" className="gate-assume-confirm" disabled={busy||!current||state.isFetching||state.isError||own||changed||wrongCalendarGate||calendarNotCurrent||Boolean(report)||Boolean(discrepancy.trim())||!navigator.onLine} onClick={()=>void assume()}>{c("ASSUME","ASUMIR")}</button>}</div>
  </DialogContent></Dialog>;
}
