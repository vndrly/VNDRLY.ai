import { isPendingOuterCheckout, isPendingInnerArrival } from "@workspace/gate-booth";
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/hooks/use-auth';
import { changeOverRequest } from '@/lib/change-over-api';
import { BrandedSelect } from './work-hub/chrome';
import { visitsApi } from '@/lib/visits-api';
import { useNextSteps } from './next-steps';
import { useGuidedTarget } from './guided-target';
import { gateGuideMatches, gateGuideScope, gateMovementTarget } from '@/lib/gate-operational-helpers';
import type { GateHelperKey } from '@/lib/gate-helper-registry';
import { gateActivityVisits, gateVisitMatchesSearch } from '@/lib/gate-activity-visits';
import { GateVisitActions } from './gate-visit-actions';

import { gateRoutingDestinations, plainGateError, type AreaVisit, type GateAreaTrafficResponse } from "@workspace/gate-booth";
export { parallelGateGroup, gateCheckInDestinationDefaults, gateRoutingDestinations, type PhysicalGate } from "@workspace/gate-booth";
export function useGateAreaTraffic(siteId?:number,stationId?:string) {
  const {user}=useAuth();
  return useQuery({queryKey:['gate-area-traffic',user?.userId,user?.activeMembershipId,siteId,stationId],queryFn:()=>changeOverRequest<GateAreaTrafficResponse>(`/movements?siteId=${siteId}${stationId?`&stationId=${stationId}`:""}`),enabled:!!siteId&&stationId!=="",staleTime:15000,refetchInterval:15000,retry:false});
}
export function GateAreaTraffic({siteId,gateId,view='all',history=false,showDestinationControls=true,showHeading=true,showFinder=true,showLoadingMessage=true,showStatusMessages=true,search='',preview,checkoutConfirmation}:{siteId?:number;gateId?:string;view?:'arrivals'|'on_site'|'departures'|'checked_out'|'all';history?:boolean;showDestinationControls?:boolean;showHeading?:boolean;showFinder?:boolean;showLoadingMessage?:boolean;showStatusMessages?:boolean;search?:string;preview?:GateAreaTrafficResponse;checkoutConfirmation?:{visitIds:number[];confirm:(id:number)=>void;cancel:()=>void}}) {
  const query=useGateAreaTraffic(siteId,gateId),cache=useQueryClient(),{i18n}=useTranslation(),es=i18n?.language?.startsWith('es');
  const t=(en:string,spanish:string)=>es?spanish:en;
  const data = query.data ?? (query.isPending ? preview : undefined);
  const [destinations,setDestinations]=useState<Record<number,string>>({}),[busy,setBusy]=useState<number|null>(null),[message,setMessage]=useState('');
  const [showAll,setShowAll]=useState(false);
  const [messageError,setMessageError]=useState(false);
  const [checkoutPending,setCheckoutPending]=useState<{id:number;kind:'leave'|'site_exit'}|null>(null);
  useEffect(()=>setCheckoutPending(null),[siteId,gateId]);
  const [online,setOnline]=useState(navigator.onLine);
  useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
  const canAct=online&&!query.isError&&Boolean(gateId&&query.data?.movementGateIds?.includes(gateId))&&busy===null;
  useEffect(()=>{setShowAll(false);setDestinations({});setMessage('');setMessageError(false);},[siteId,gateId]);
  const lock=useRef(false),operation=useRef<{fingerprint:string;id:string}|null>(null);
  const gates=data?.gates??[],gate=gates.find(g=>g.id===gateId),hasAreas=gates.some(g=>g.topology?.area||g.topology?.destinations?.length);
  const enteredSecureArea = (visit: AreaVisit) => visit.movements.some(movement => movement.kind === 'enter' && Boolean(movement.area || gates.find(g => g.id === movement.gateId)?.topology?.area));
  const helper = useNextSteps();
  const selectedVisit = (query.data?.visits ?? []).find(v => helper?.selected?.context?.vehicleId != null && String(v.id) === String(helper.selected.context.vehicleId));
  const selectedContext = { siteId, stationId: gateId, vehicleId: selectedVisit?.id };
  const movementKey = helper?.selected?.id as GateHelperKey | undefined;
  const selectedInside = Boolean(gate?.topology?.area && gates.find(g => g.id === selectedVisit?.presence.currentGateId)?.topology?.area === gate.topology.area);
  const target = movementKey && selectedVisit && gateGuideMatches(helper?.selected, movementKey, selectedContext) ? gateMovementTarget(movementKey, { open: !selectedVisit.checkOutTime, online: navigator.onLine, canManage: canAct, inner: Boolean(gate?.topology?.area), inside: selectedInside, expectedHere: selectedVisit.presence.expectedGateId === gateId, expectedInner: Boolean(selectedVisit.presence.expectedGateId) && !enteredSecureArea(selectedVisit), expectedSiteExit: selectedVisit.presence.expectedSiteExit, previouslyEntered: selectedVisit.movements.some(m => m.kind === 'enter' && m.gateId === gateId), showAll }) : null;
  const finderScope = gateGuideScope('traffic-finder', { siteId, stationId: gateId });
  useGuidedTarget(target && { ...target, scopeId: target.targetId === 'find-vehicle' ? finderScope : gateGuideScope('movement', selectedContext) }, Boolean(target), 45);
  if(query.isLoading && !data)return showStatusMessages && showLoadingMessage ? <></> : null;
  if(query.isError && !showStatusMessages)return null;
  if(query.isError)return <p role="alert">{t("Gate traffic could not be loaded.","No se pudo cargar el tráfico del acceso.")}</p>;
  if(!hasAreas||!gate)return null;
  const area=gate.topology?.area,root=!area;
  const entryGate=gates.find(g=>g.id===gate.topology?.parentGateId)??gate;
  const { named: namedDestinations, children: routeGates } = gateRoutingDestinations(gates, entryGate.id);
  const isInArea=(v:AreaVisit)=>!!area&&gates.find(g=>g.id===v.presence.currentGateId)?.topology?.area===area;
  const scopedVisits=gateActivityVisits(data,gateId,view,showAll);
  const visits=search ? scopedVisits.filter(visit => gateVisitMatchesSearch(visit, search)) : scopedVisits;
  async function act(visitId:number,kind:string) {
    if(lock.current||!siteId||!gateId||!canAct||!navigator.onLine)return;
    const before = query.data?.visits.find(v => v.id === visitId);
    const destination=destinations[visitId]??(kind==='route'?'remain':'site_exit');
    const body={siteId,gateId,visitId,kind,...(kind==='leave'||kind==='route'?destination==='site_exit'||destination==='remain'?{destination}:namedDestinations.some(d=>d.id===destination)?{destinationId:destination}:{destinationGateId:destination}:{})};
    const fingerprint=JSON.stringify(body);
    if(operation.current?.fingerprint!==fingerprint)operation.current={fingerprint,id:crypto.randomUUID()};
    lock.current=true;setBusy(visitId);setMessage('');setMessageError(false);
    try {
      const result=kind==='site_exit'?(await visitsApi.gateCheckOut(visitId,undefined,undefined,undefined,gateId),{}):await changeOverRequest<{warning?:string}>('/movements',{...body,operationId:operation.current.id});
      operation.current=null;setMessage(result.warning??t('Movement recorded.','Movimiento registrado.'));
      await Promise.all(['gate-area-traffic','gatekeeper-visits','gate-history-report','gatekeeper-departures','gate-coverage-map'].map(key=>cache.invalidateQueries({queryKey:[key]})));
      if (before && helper?.recordCompletion) {
        const previouslyEntered = before.movements.some(m => m.kind === 'enter' && m.gateId === gateId);
        const key = kind === 'enter' ? previouslyEntered ? 'gate-return-to-inner' : 'gate-inner-arrival' : kind === 'site_exit' ? before.presence.expectedGateId && !enteredSecureArea(before) ? 'gate-early-turnaround' : 'gate-vehicle-check-out' : null;
        if (key) void helper.recordCompletion(key, { recordType: 'gate-visit', recordId: before.id, siteId });
        if (kind === 'leave' && destination === 'site_exit' && before.entryGateId && helper.selected?.id === 'gate-vehicle-check-out') {
          helper.updateHelperStep('gate-vehicle-check-out', { action: null, message: 'Your inner departure is saved. The outer-gate colleague must confirm final site checkout; the visit is still on site. Keep your current watch. You can stop this guide without changing saved work.' });
        }
      }
    } catch(e){setMessageError(true);setMessage(plainGateError(e,t('Could not save movement.','No se pudo guardar el movimiento.')));await query.refetch();}
    finally{lock.current=false;setBusy(null);}
  }
  const heading = showHeading ? t('Site and secure-area movements','Movimientos del sitio y áreas seguras') : undefined;
  return <section data-guidance-scope={finderScope} aria-label={heading} className="space-y-3 min-w-0">
    {heading && <h3 className="text-sm font-semibold">{heading}</h3>}
    {area&&view!=="checked_out"&&showFinder&&<button data-guidance-id="find-vehicle" className="text-sm text-[var(--brand-primary)]" aria-pressed={showAll} onClick={()=>setShowAll(!showAll)}>{showAll?t('Show this gate’s queue','Mostrar lista de este acceso'):t('Find someone already on site / unexpected arrival','Buscar persona en el sitio / llegada no prevista')}</button>}
    {(messageError||showStatusMessages)&&message&&<p role={messageError?'alert':'status'} data-native-entry-error={messageError||undefined}>{message}</p>}
    {showStatusMessages&&query.data&&(!online||!gateId||!query.data.movementGateIds?.includes(gateId))&&<p role="status">{!online
      ? t('No connection. Secure-area movements cannot be saved until the connection returns.','Sin conexión. Los movimientos de áreas seguras no se pueden guardar hasta que vuelva la conexión.')
      : t('View only. You do not have permission to record movements at this gate.','Solo lectura. No tiene permiso para registrar movimientos en este acceso.')}</p>}
    {!visits.length&&<p className="text-sm text-muted-foreground">{search ? t('No matching visits.','No hay visitas que coincidan.') : t('No internal movements in this queue.','No hay movimientos internos en esta lista.')}</p>}
    {visits.map(v=>{
    const awaitingArrival = Boolean(area && gateId && isPendingInnerArrival(v, gateId));
    const readyToCheckOut = root && isPendingOuterCheckout(v);
    const pending = awaitingArrival || readyToCheckOut;
    const hours=v.checkInTime?(Date.now()-Date.parse(v.checkInTime))/3600000:0;const canLeaveArea=area&&(isInArea(v)||showAll&&!gates.find(g=>g.id===v.presence.currentGateId)?.topology?.area);
    const canConfirmArrival = Boolean(area && !isInArea(v) && (v.presence.expectedGateId === gateId || showAll));
    const showCheckoutDestination = showDestinationControls && Boolean(canLeaveArea);
    const showRouteDestination = showDestinationControls && root && view === 'on_site' &&
      !gates.find(g => g.id === v.presence.currentGateId)?.topology?.area && (namedDestinations.length > 0 || routeGates.length > 0);
    const canCheckOut = !v.checkOutTime && Boolean(canLeaveArea || root);
    const confirmingCheckout = canCheckOut && (checkoutPending?.id === v.id || checkoutConfirmation?.visitIds.includes(v.id));
    const checkoutActions = canCheckOut && (confirmingCheckout ? <>
          <button className="vendor-mini-card-button" disabled={!canAct} onClick={()=>{if(checkoutConfirmation?.visitIds.includes(v.id))checkoutConfirmation.confirm(v.id);else if(checkoutPending)void act(v.id,checkoutPending.kind);setCheckoutPending(null);}}>{t('Confirm','Confirmar')}</button>
          <button className="vendor-mini-card-button" disabled={busy!==null} onClick={()=>{setCheckoutPending(null);checkoutConfirmation?.cancel();}}>{t('Cancel','Cancelar')}</button>
        </>:<button data-guidance-id={root?'site-exit':'leave'} className="vendor-mini-card-button" disabled={!canAct} onClick={()=>setCheckoutPending({id:v.id,kind:root?'site_exit':'leave'})}>{t('Check out','Registrar salida')}</button>);
    const correctionActions = siteId && gateId && <GateVisitActions siteId={siteId} gateId={gateId} visit={v} disabled={!canAct} allowUndo={root && v.movements.some(movement => movement.kind === 'site_exit')} />;
    const editBeforeCheckout = !showDestinationControls && (view === 'arrivals' || view === 'on_site' || (view === 'departures' && pending));
    const visitActions = <>
      {editBeforeCheckout && correctionActions}
      {checkoutActions}
      {!editBeforeCheckout && correctionActions}
    </>;
    const confirmArrival = !v.checkOutTime && canConfirmArrival && <button data-guidance-id="enter" className="gate-history-filter" disabled={!canAct} onClick={()=>void act(v.id,'enter')}>{t('Confirm arrival','Confirmar llegada')}</button>;
    const visitorDetails = [v.company, v.vehiclePlate].filter(Boolean).join(' · ');
    const timeOnSite = view === 'on_site' && v.checkInTime
      ? `${t('Time on site','Tiempo en el sitio')}: ${Math.floor(Math.max(0,hours))}:${String(Math.floor(Math.max(0,hours)*60)%60).padStart(2,'0')}`
      : '';
    const presence = pending
      ? awaitingArrival ? t('Pending arrival','Llegada pendiente') : t('Ready to check out','Listo para registrar salida')
      : view === 'checked_out' ? t('Checked Out','Salida registrada') : root && v.presence.expectedGateId ? t('Checked In','Entrada registrada') : v.presence.label;
    return <article data-ready-checkout={readyToCheckOut || undefined} data-guidance-scope={gateGuideScope('movement', { siteId, stationId: gateId, vehicleId: v.id })} key={v.id} className={`rounded-lg border border-white/20 bg-[#27272a] p-3 space-y-2 text-sm ${pending?"gate-movement-pending":view==='on_site'&&hours>=48?"gate-movement-overdue":view==='on_site'&&hours>=24?"gate-movement-aged":""}`}>
      <div className="gate-movement-header flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 space-y-1">
        {showDestinationControls ? <>
          <strong>{v.firstName} {v.lastName}</strong><p>{visitorDetails}</p>
          {timeOnSite && <p>{timeOnSite}</p>}<p className={readyToCheckOut ? "gate-pending-text" : awaitingArrival ? "gate-arriving" : undefined}>{presence}</p>
        </> : <>
          <h4 className="font-semibold">{v.firstName} {v.lastName}</h4>
          <p>
            {visitorDetails}{visitorDetails && timeOnSite && ' · '}
            {timeOnSite && <span className="gate-visit-time-on-site">{timeOnSite}</span>}
            {(visitorDetails || timeOnSite) && presence && ' · '}
            <span className={readyToCheckOut ? "gate-pending-text" : awaitingArrival ? "gate-arriving" : undefined}>{presence}</span>
          </p>
        </>}
      </div>{showDestinationControls && <div className="flex flex-wrap justify-end gap-2">{visitActions}</div>}</div>
      {!showDestinationControls && <div className="gate-movement-actions flex flex-wrap items-center gap-2">
        {visitActions}
        {confirmArrival}
      </div>}
      {showDestinationControls && !v.checkOutTime && (canConfirmArrival || showCheckoutDestination || showRouteDestination) && <div className="flex flex-wrap items-center gap-2">
        {confirmArrival}
        {showCheckoutDestination && <>
          <label>{t('Next destination','Próximo destino')}<BrandedSelect aria-label={`${t('Destination for','Destino para')} ${v.firstName} ${v.lastName}`} value={destinations[v.id]??'site_exit'} onChange={e=>setDestinations({...destinations,[v.id]:e.target.value})} disabled={!canAct}><option value="site_exit">{t('Leaving site','Salir del sitio')}</option><option value="remain">{t('Remaining on site','Permanecer en el sitio')}</option>{namedDestinations.length?namedDestinations.filter(d=>!d.gateId||gates.find(g=>g.id===d.gateId)?.topology?.area!==area).map(d=><option key={d.id} value={d.id}>{d.name}</option>):gates.filter(g=>g.active&&g.topology?.area&&g.topology.area!==area).map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</BrandedSelect></label>
        </>}
        {showRouteDestination && <>
          <label>{t('Next destination','Próximo destino')}<BrandedSelect aria-label={`${t('Destination for','Destino para')} ${v.firstName} ${v.lastName}`} value={destinations[v.id]??'remain'} onChange={e=>setDestinations({...destinations,[v.id]:e.target.value})} disabled={!canAct}>
            <option value="remain">{t('Remaining on site','Permanecer en el sitio')}</option>
            {namedDestinations.length?namedDestinations.map(d=><option key={d.id} value={d.id}>{d.name}</option>):routeGates.map(g=><option key={g.id} value={g.id}>{g.topology?.area} · {g.name}</option>)}
          </BrandedSelect></label>
          <button className="gate-history-filter" disabled={!canAct} onClick={()=>void act(v.id,'route')}>{t('Set destination','Establecer destino')}</button>
        </>}
      </div>}
      <details className="gate-panel-disclosure gate-visit-movement-history" open={history||undefined}><summary>{t('Movement history','Historial de movimientos')} ({v.movements.length})</summary><ul className="space-y-2 pt-2">{v.movements.map(m=><li key={m.operationId}><time>{new Date(m.at).toLocaleString()}</time> · {m.gateName} · {m.actorName??(m.actorId?`User ${m.actorId}`:t('Site Security','Seguridad del sitio'))} · {m.kind==='enter'?t('Entered','Entrada'):m.kind==='leave'?t('Left area','Salida del área'):m.kind==='route'?t('Destination updated','Destino actualizado'):m.kind==='edit'?t('Edited','Editado'):m.kind==='undo_site_exit'?t('Checkout undone','Salida revertida'):t('Left site','Salida del sitio')}{m.note&&<> · {m.note}</>}{m.destination!=='remain'&&<> → {m.destination==='site_exit'?t('Main Gate','Acceso principal'):m.destination}</>}</li>)}</ul></details>
    </article>})}
  </section>;
}

/** Gate-confirmed state; deliberately separate from live staff or vehicle GPS. */
export function GateMovementLocationSummary({siteId,gateId}:{siteId?:number;gateId?:string}) {
  const query=useGateAreaTraffic(siteId,gateId),{i18n}=useTranslation(),es=i18n?.language?.startsWith('es');
  const visits=(query.data?.visits??[]).filter(v=>!v.checkOutTime&&(v.presence.lastConfirmedGateId===gateId||v.presence.expectedGateId===gateId));
  if(!visits.length)return null;
  return <section aria-label={es?'Ubicación confirmada en acceso':'Gate-confirmed locations'} id="gate-map-confirmed-locations-native-slot" data-visits={JSON.stringify(visits.map(v=>({id:String(v.id),name:`${v.firstName} ${v.lastName}`,location:v.presence.lastConfirmedLocation??v.presence.label,destination:v.presence.intendedDestination??null})))} className="space-y-2 text-sm">
    <h3 className="font-semibold">{es?'Ubicación confirmada en acceso · no es GPS en vivo':'Gate-confirmed locations · not live GPS'}</h3>
    {visits.map(v=><div key={v.id} className="rounded border border-white/20 p-2"><strong>{v.firstName} {v.lastName}</strong><p>{es?'Última ubicación confirmada':'Last confirmed location'}: {v.presence.lastConfirmedLocation??v.presence.label}</p><p>{es?'Destino previsto':'Intended destination'}: {v.presence.intendedDestination??(es?'Sin destino pendiente':'No pending destination')}</p></div>)}
  </section>;
}
