import { CardHeading } from "@/components/ui/card-heading";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, UserCheck } from "lucide-react";
import { WorkspacePanel } from "@/components/work-hub/workspace-panel";
import { useTranslation } from "react-i18next";
import type { ChangeOverState } from "@workspace/gate-booth";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import MyWatchSchedule from "./gate-my-watch-schedule";
import GateRecentShiftNotes from "./gate-recent-shift-notes";
import GateWatchTimeline from "./gate-watch-timeline";
import GateAssumeWatchFlyout from "./gate-assume-watch-flyout";
import { GateDashboardLiveSummary } from "./gate-dashboard-live-summary";

type Watch = {userId:number;name:string;stationId:string;siteName:string;gateName:string;startedAt:string;watchId?:string|null;canManage?:boolean};
type AdminCommand = {stationId:string;body:{operationId:string;expectedShiftId:string;action:"assume"|"assign";targetMembershipId?:number}};

export default function GateWatchSummary({ stationId, current, onAssume, onHandoff, assumeDisabled, liveScope, activityRows = false, onCall }: { activityRows?: boolean; onCall?: React.ReactNode; stationId: string; current?: ChangeOverState; onAssume?: () => void; onHandoff?: () => void; assumeDisabled?: boolean; liveScope?: string }) {
  const { user } = useAuth(), { i18n } = useTranslation(), es = (i18n?.language ?? "en").startsWith("es");
  const cache=useQueryClient();
  const [assignGate,setAssignGate]=useState<string|null>(null),[pendingAdmin,setPendingAdmin]=useState<AdminCommand|null>(null),[adminBusy,setAdminBusy]=useState(false),[adminMessage,setAdminMessage]=useState("");
  const [assignWatchId,setAssignWatchId]=useState<string|null>(null);
  const [assumeTarget,setAssumeTarget]=useState<Watch|null>(null),[assumeOpen,setAssumeOpen]=useState(false),[assumePending,setAssumePending]=useState(false);
  useEffect(()=>{setAssignGate(null);setPendingAdmin(null);setAdminMessage("");setAssumeTarget(null);setAssumeOpen(false);setAssumePending(false);},[user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId]);
  const watches=useQuery({queryKey:["gate-active-watches",user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId],queryFn:()=>changeOverRequest<{watches:Watch[]}>("/watches"),retry:false,staleTime:4000,refetchInterval:liveScope ? 5000 : 15000});
  const scopedWatches=(watches.data?.watches??[]).filter(watch=>!activityRows||!stationId||watch.stationId===stationId);
  const watchRevision = Array.isArray(watches.data?.watches)
    ? JSON.stringify(watches.data.watches.map(watch => `${watch.stationId}:${watch.userId}:${watch.startedAt}`).sort())
    : undefined;
  const standers=useQuery({queryKey:["gate-watch-standers",user?.userId,user?.activeMembershipId,assignGate],queryFn:()=>changeOverRequest<{operators:{userId:number;membershipId:number;name:string;companyName:string}[]}>(`/${assignGate}/watch/standers`),enabled:Boolean(assignGate),retry:false,staleTime:0});
  const ownsWatch=current?.shift?.operator_id===user?.userId;
  const c = (en: string, spanish: string) => es ? spanish : en;
  const saved=async(receipt:{action:string;workerName:string})=>{
    setPendingAdmin(null);setAssignGate(null);setAdminMessage(receipt.action==="assume"?c("You assumed the watch.","Has asumido la vigilancia."):c(`Assigned to ${receipt.workerName}. Notification queued.`,`Asignado a ${receipt.workerName}. Notificación en cola.`));
    await Promise.all(["gate-active-watches","gate-watch-own-duty","gate-watch-timeline","change-over-state","gate-recovery-operators","work-hub-workforce","gate-watch-standers"].map(key=>cache.invalidateQueries({queryKey:[key]})));
  };
  const administer=async(command:AdminCommand)=>{
    if(adminBusy)return;setAdminBusy(true);setPendingAdmin(command);setAdminMessage("");
    try{await saved(await changeOverRequest<{action:string;workerName:string}>(`/${command.stationId}/watch/admin`,command.body));}
    catch(error){if((error as {status?:number}).status&&Number((error as {status?:number}).status)<500){setPendingAdmin(null);void watches.refetch();if(assignGate)void standers.refetch();}setAdminMessage(c("Assignment could not be confirmed. Check the saved assignment before retrying.","No se pudo confirmar la asignación. Comprueba la asignación guardada antes de reintentar."));}
    finally{setAdminBusy(false);}
  };
  const checkAssignment=async()=>{
    if(!pendingAdmin||adminBusy)return;setAdminBusy(true);
    try{const result=await changeOverRequest<{receipt:{action:string;workerName:string}|null}>(`/${pendingAdmin.stationId}/watch/admin-operations/${pendingAdmin.body.operationId}`);if(result.receipt)await saved(result.receipt);else if(result.receipt===null){setAdminBusy(false);await administer(pendingAdmin);}else throw new Error("Assignment receipt is still unknown");}
    catch(error){setAdminMessage(c("Assignment is still unconfirmed. Check again before making another change.","La asignación sigue sin confirmarse. Comprueba de nuevo antes de otro cambio."));}finally{setAdminBusy(false);}
  };
  const commandFor=(w:Watch,action:"assume"|"assign",targetMembershipId?:number):AdminCommand=>({stationId:w.stationId,body:{operationId:crypto.randomUUID(),expectedShiftId:w.watchId!,action,...(targetMembershipId?{targetMembershipId}:{})}});
  const blocked=adminBusy||Boolean(pendingAdmin)||assumePending||assumeDisabled||!navigator.onLine;
  const contents = <>
    {!activityRows && onCall}
    {!activityRows && <MyWatchSchedule prepare={current&&ownsWatch?<a className="gate-watch-text-action gate-watch-prepare" href="#gate-turnover" onClick={event=>event.stopPropagation()}>{c("Prepare turnover", "Preparar relevo")}</a>:undefined} />}
    {!activityRows&&!ownsWatch&&onAssume&&<button type="button" className="gate-watch-text-action" disabled={!current||assumeDisabled} onClick={onAssume}>{c("Assume Watch","Asumir vigilancia")}</button>}
    {activityRows&&!assumeTarget&&<GateAssumeWatchFlyout stationId={stationId} open={assumeOpen} onOpenChange={setAssumeOpen} onPendingChange={setAssumePending}/>}
    {assumeTarget&&<GateAssumeWatchFlyout stationId={assumeTarget.stationId} adminWatchId={assumeTarget.watchId!} open={assumeOpen} onOpenChange={setAssumeOpen} onPendingChange={setAssumePending}/>}
    {assumePending&&!assumeOpen&&<button type="button" className="gate-watch-text-action" onClick={()=>setAssumeOpen(true)}>{c("Check assumption","Comprobar guardia")}</button>}
    <div className="gate-watch-roster-row">
      <details className="gate-panel-disclosure gate-watch-roster">
        <GateDashboardLiveSummary scope={liveScope} row="watch-roster" value={watchRevision}><UserCheck aria-hidden="true"/><span>{c("On watch","En vigilancia")}</span>{!activityRows&&current&&ownsWatch&&onHandoff&&<button type="button" className="gate-watch-text-action gate-watch-release" data-active="true" disabled={assumeDisabled} onClick={event=>{event.preventDefault();event.stopPropagation();onHandoff();}}>{c("Release watch","Liberar guardia")}</button>}{activityRows ? <span className="gate-watch-holder">{current?.shift?.operator_name || scopedWatches.map(watch=>watch.name).join(", ") || <button type="button" className="gate-watch-text-action gate-watch-assume-inline" disabled={assumeDisabled||!stationId} onClick={event=>{event.preventDefault();event.stopPropagation();if(onAssume)onAssume();else {setAssumeTarget(null);setAssumeOpen(true);}}}>{c("Assume Watch","Asumir vigilancia")}</button>}</span> : <small>{scopedWatches.length}</small>}</GateDashboardLiveSummary>
        <div className="gate-panel-detail">
          {activityRows&&current&&ownsWatch&&onHandoff&&<button type="button" className="gate-watch-text-action" data-active="true" disabled={assumeDisabled} onClick={onHandoff}>{c("Release watch","Liberar guardia")}</button>}
          {watches.isSuccess && Array.isArray(watches.data?.watches) ? watches.data.watches.length ? scopedWatches.map(w=><div className="gate-current-watch" key={`${w.stationId}:${w.userId}`}>
          <div className="gate-current-watch-heading"><strong>{w.name}</strong>{w.canManage&&w.watchId&&<span className="gate-watch-admin-actions" aria-label={c(`Manage ${w.name}'s watch at ${w.siteName}`,`Gestionar vigilancia de ${w.name} en ${w.siteName}`)}>
            <button type="button" className="gate-watch-text-action" disabled={blocked||w.userId===user?.userId} onClick={()=>{setAssumeTarget(w);setAssumeOpen(true);}}>{c("Assume","Asumir")}</button><span className="gate-watch-divider" aria-hidden="true">|</span>
            <Popover open={assignGate===w.stationId&&assignWatchId===w.watchId} onOpenChange={open=>{setAssignGate(open?w.stationId:null);setAssignWatchId(open?w.watchId!:null);}}><PopoverTrigger asChild><button type="button" className="gate-watch-text-action" disabled={blocked}>{c("Assign","Asignar")}</button></PopoverTrigger>
              <PopoverContent className="gate-watch-assign-flyout" align="end" aria-label={c(`Assign watch at ${w.siteName}`,`Asignar vigilancia en ${w.siteName}`)}>
                <CardHeading as="h3">{c("Available watch standers","Personal disponible")}</CardHeading><p>{w.siteName} · {w.gateName}</p>
                <div className="gate-watch-stander-list">{standers.isPending?<></>:standers.isError?<p role="alert">{c("Available operators could not be loaded. Close and reopen to retry.","No se pudo cargar el personal disponible. Cierra y vuelve a abrir para reintentar.")}</p>:standers.data?.operators.length?standers.data.operators.map(person=><button key={person.membershipId} type="button" aria-label={c(`Assign to ${person.name}`,`Asignar a ${person.name}`)} disabled={blocked} onClick={()=>void administer(commandFor(w,"assign",person.membershipId))}><strong>{person.name}</strong><small>{person.companyName}</small></button>):<></>}</div>
              </PopoverContent>
            </Popover>
          </span>}</div><p>{w.siteName} · {w.gateName}</p>
        </div>) : <></> : <></>}</div>
      </details>
    </div>
    {current?.releasedWatch && !current.shift && <></>}
    {adminMessage&&<p role="status">{adminMessage}</p>}
    {pendingAdmin&&!adminBusy&&<button type="button" className="gate-watch-text-action" onClick={()=>void checkAssignment()}>{c("Check assignment","Comprobar asignación")}</button>}
    {!activityRows && <GateWatchTimeline />}
    <GateRecentShiftNotes key={`${user?.userId}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}:${stationId}`} stationId={stationId} siteId={current?.site?.id} previousBefore={activityRows?current?.shift?.started_at:undefined} previousAfter={activityRows&&!current?.shift?current?.releasedWatch?.started_at:undefined} />
    {activityRows&&onCall}
  </>;
  return activityRows ? contents : <WorkspacePanel title={c("Watch & handover", "Vigilancia y relevo")} subtitle={c("Custody, your watch time, and the last handover", "Custodia, tiempo de vigilancia y último relevo")} icon={Clock3}>{contents}</WorkspacePanel>;
}
