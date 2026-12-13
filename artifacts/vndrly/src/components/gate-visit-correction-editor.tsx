import { createPortal } from "react-dom";
import { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { visitsApi } from "@/lib/visits-api";
import { changeOverRequest } from "@/lib/change-over-api";
import { orderPlateStates, normalizePlateState } from "@workspace/plate-state";
import { BrandedInput, BrandedSelect } from "@/components/work-hub/chrome";
import { useAuth } from "@/hooks/use-auth";

const fields = [["firstName", "First name"], ["lastName", "Last name"], ["company", "Company"], ["vehiclePlate", "Vehicle plate"], ["plateState", "Issuing state"]] as const;
type Details = Record<(typeof fields)[number][0], string>;

/** Corrections retain crossing evidence and append the server's audited edit event. */
export function GateVisitCorrectionEditor({ visitId, scope, actionHost }: { actionHost?: HTMLElement | null; visitId: number; scope: {siteId:number; gateId:string} }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<Details | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const command = useRef<{key:string; payload:string} | null>(null);
  const visit = useQuery({ queryKey:["gate-visit-detail",user?.userId,user?.activeMembershipId,visitId], queryFn:()=>visitsApi.get(visitId), staleTime:30000, refetchOnWindowFocus:false, retry:false });
  const start = () => {
    if (!visit.data) return;
    setDraft(Object.fromEntries(fields.map(([key])=>[key, visit.data[key] ?? ""])) as Details);
  };
  const save = async () => {
    if (!draft || lock.current || !draft.firstName.trim() || !draft.lastName.trim()) return;
    lock.current=true; setSaving(true);
    const payload=JSON.stringify(draft);
    if (command.current?.payload !== payload) command.current={key:crypto.randomUUID(),payload};
    try {
      await changeOverRequest("/visit-corrections", {...scope,visitId,action:"edit",operationId:command.current!.key,details:draft});
      setDraft(null); command.current=null;
      await Promise.all(["gate-history-report","gate-history-record","gate-visit-detail","gatekeeper-visits","gatekeeper-recent-visits","gatekeeper-departures","gate-area-traffic","change-over-state"].map(key=>cache.invalidateQueries({queryKey:[key]})));
      
    } catch { /* Keep the unsaved draft available; no page-level status banner. */ }
    finally { lock.current=false; setSaving(false); }
  };
  const renderAction=(action:ReactNode)=>actionHost ? createPortal(action,actionHost) : action;
  if (!draft) return renderAction(<button type="button" className="gate-history-filter" disabled={!visit.data} onClick={start}>{actionHost ? "Edit" : "Edit visit details"}</button>);
  return <form className="grid gap-2" aria-label="Edit visit details" onSubmit={event=>{event.preventDefault();void save();}}>
    {fields.map(([key,label])=><label key={key} className="grid gap-1 text-xs">{label}{key==="plateState" ? <BrandedSelect value={draft.plateState} onChange={event=>setDraft({...draft,plateState:normalizePlateState(event.target.value)??""})}><option value="">Select issuing state</option>{orderPlateStates([]).map(state=><option key={state.code} value={state.code}>{state.name} ({state.code})</option>)}</BrandedSelect> : <BrandedInput required={key==="firstName"||key==="lastName"} maxLength={key==="company"?200:key==="vehiclePlate"?32:100} value={draft[key]} onChange={event=>setDraft({...draft,[key]:event.target.value})}/>}</label>)}
    {renderAction(<div className="flex justify-end gap-2">{!actionHost && <button type="button" className="gate-history-filter" disabled={saving} onClick={()=>setDraft(null)}>Cancel</button>}<button type="button" onClick={()=>void save()} className="gate-history-filter" disabled={saving || !draft.firstName.trim() || !draft.lastName.trim()}>Save changes</button></div>)}
  </form>;
}
