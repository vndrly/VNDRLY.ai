import { SiteComSelect } from "./sitecom-select";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import "@/components/sitecom-surface.css";
import { useLocation } from "wouter";
import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare2, Plus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useBrand } from "@/hooks/use-brand";
import { BrandedSelect } from "./chrome";
import Picker from "./calendar-assignee-picker";
import { TaskTicketPicker, type TaskTicketSelection } from "./task-ticket-picker";
import { SingleDateTimeField } from "./meeting-date-time-field";
import { commandEnvelope, createWorkHubOperationId, workHubRequest } from "@/lib/work-hub-client";
import "./calendar-create-cards.css";

type Row = Record<string, any>;
type Owner = { type: "vendor" | "partner"; id: number };
const emptyTask = () => ({ title: "", description: "", dueAt: "", priority: "normal", userIds: [] as number[], crewIds: [] as string[] });

export default function CalendarTaskFlyout({ owner, canAssign, triggerLabel = "Add Task", iconOnly = false, requireAssignment = false, companyScope = false, enabled = true }: { owner: Owner | null; canAssign: boolean; triggerLabel?: string; iconOnly?: boolean; requireAssignment?: boolean; companyScope?: boolean; enabled?: boolean }) {
  const actionTitle = triggerLabel === "Add Ticket Assignment" ? triggerLabel : "Add Task";
  const formId = useId();
  const [, navigate] = useLocation();
  const [open, setOpen] = useState(false);
  const [task, setTask] = useState(emptyTask);
  const [attachTicket,setAttachTicket]=useState(false);
  const [ticket, setTicket] = useState<TaskTicketSelection | null>(null);
  const attempts = useRef(new Map<string, string>());
  const qc = useQueryClient(), brand = useBrand();
  const companyCrews=useQuery<{workers:{userId:number;name:string}[];crews:{id:string;name:string;expired:boolean;members:{userId:number}[]}[]}>({queryKey:["work-hub","assignment-company-crews",owner],queryFn:()=>workHubRequest(`/work-crews?orgType=${owner!.type}&orgId=${owner!.id}`),enabled:enabled&&Boolean(owner)&&open&&canAssign&&companyScope});
  const people = useQuery<Row[]>({ queryKey: ["work-hub", "calendar-people", owner], queryFn: () => workHubRequest("/people"), enabled: enabled && Boolean(owner) && open && canAssign && !companyScope });
  const crews = useQuery<Row[]>({ queryKey: ["work-hub", "calendar-crews", owner], queryFn: () => workHubRequest("/crews"), enabled: enabled && Boolean(owner) && open && canAssign && !requireAssignment && !companyScope });
  const createTask = useMutation({
    mutationFn: async () => {
      if (!enabled || !owner) throw new Error("Select an authorized company first.");
      if (attachTicket && !ticket?.serviceIds.length) throw new Error("Find a ticket and select its services.");
      const due = task.dueAt ? new Date(task.dueAt) : null;
      if (due && Number.isNaN(due.getTime())) throw new Error("Choose a valid due date.");
      const members = canAssign && !requireAssignment ? await Promise.all(task.crewIds.map(id => companyScope ? Promise.resolve(companyCrews.data?.crews.find(crew=>crew.id===id&&!crew.expired)?.members??[]) : workHubRequest(`/crews/${id}/members`) as Promise<Row[]>)) : [];
      const assignees = canAssign ? [...new Set([...task.userIds, ...members.flat().map(member => Number(member.userId)).filter(Boolean)])] : [];
      if (requireAssignment && !assignees.length) throw new Error("Select an individual to assign.");
      // No assignee creates one company hopper task; an on-shift person remains assignable.
      const targets = assignees.length ? assignees : [null];
      return Promise.all(targets.map(assigneeUserId => {
        const payload = { title: task.title.trim(), description: task.description, dueAt: due?.toISOString() ?? null, priority: task.priority, assigneeUserId, ...(attachTicket && ticket ? { ticket } : {}) };
        const key = JSON.stringify([owner, payload]);
        if (!attempts.current.has(key)) attempts.current.set(key, createWorkHubOperationId());
        return workHubRequest<{resource:Row}>("/tasks", { method: "POST", body: JSON.stringify(commandEnvelope(owner, payload, attempts.current.get(key)!)) });
      }));
    },
    onSuccess: (results) => {
      setOpen(false); setTask(emptyTask()); setAttachTicket(false); setTicket(null); attempts.current.clear();
      if (ticket) { void qc.invalidateQueries({ queryKey: ["ticket-linked-tasks", ticket.ticketId] }); navigate(`/tickets/${ticket.ticketId}`); }
      for (const key of ["calendar", "tasks", "dashboard-tasks", "dashboard-task-summary", "home"]) void qc.invalidateQueries({ queryKey: ["work-hub", key] });
    },
  });
  const close = () => { if (!createTask.isPending) { setOpen(false); setTask(emptyTask()); setAttachTicket(false);setTicket(null); attempts.current.clear();createTask.reset(); } };
  return <>
    {iconOnly ? <SiteComMiniButton disabled={!enabled || !owner} icon={triggerLabel === "Add Ticket Assignment" ? <Plus aria-hidden="true" /> : <CheckSquare2 aria-hidden="true" />} aria-label={triggerLabel} title={triggerLabel} onClick={() => setOpen(true)} /> : <button type="button" className="hub-task-mini-card" disabled={!enabled || !owner} onClick={() => setOpen(true)}>{triggerLabel === "Add Ticket Assignment" ? <Plus size={16} aria-hidden="true" /> : <CheckSquare2 size={16} aria-hidden="true" />}{triggerLabel}</button>}
    <Dialog open={open} onOpenChange={value => value && enabled && owner ? setOpen(true) : close()}>
      <VendorEditFlyout description={requireAssignment ? "Use to add billable assignments to a ticket" : undefined} showCloseButton={!requireAssignment} className={`hub-calendar-dialog${requireAssignment ? " hub-ticket-assignment-dialog" : ""}`} title={actionTitle} logoSrc={brand.logoSquareUrl || brand.logoUrl || undefined} logoAlt={`${brand.name} logo`} onClose={close} dismissDisabled={createTask.isPending} footerAction={ <button type="submit" form={formId} className="vendor-mini-card-button" disabled={createTask.isPending || !task.title.trim() || (requireAssignment && !task.userIds.length) || (attachTicket && !ticket?.serviceIds.length)}>{createTask.isPending ? "Adding…" : actionTitle}</button>}>
        {<form id={formId} aria-label={actionTitle} className="hub-schedule-form hub-task-flyout-form grid gap-3" onSubmit={event => { event.preventDefault(); createTask.mutate(); }}>
          <label className="grid gap-1">Title<Input required maxLength={200} value={task.title} onChange={event => setTask({ ...task, title: event.target.value })} /></label>
          <label className="grid gap-1">Description<Textarea maxLength={20000} value={task.description} onChange={event => setTask({ ...task, description: event.target.value })} /></label>
          <div className="hub-schedule-fields">
            <SingleDateTimeField label="Due (optional)" value={task.dueAt} onChange={dueAt => setTask({ ...task, dueAt })} />
            <label className="grid gap-1">Priority<SiteComSelect aria-label="Priority" value={task.priority} onChange={event => setTask({ ...task, priority: event.target.value })}>{["low", "normal", "high", "urgent"].map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</SiteComSelect></label>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={attachTicket} onChange={event=>{setAttachTicket(event.target.checked);if(!event.target.checked)setTicket(null);}}/>Attach to ticket</label>
          {attachTicket && owner && <TaskTicketPicker owner={owner} value={ticket} onChange={setTicket} />}
          {canAssign && <details className="hub-task-assignees"><summary>{requireAssignment ? "Assign individuals" : "Assign crew or individuals (optional)"}</summary>
            {(companyScope ? companyCrews.isError : people.isError || (!requireAssignment && crews.isError)) ? <p role="alert">{requireAssignment ? "Assignments could not load." : "Assignments could not load. You can still add this task unassigned."}</p> : <Picker individualsOnly={requireAssignment} required={requireAssignment} twoColumns people={companyScope ? (companyCrews.data?.workers??[]).map(worker=>({id:worker.userId,displayName:worker.name})) : people.data ?? []} crews={companyScope ? companyCrews.data?.crews.filter(crew=>!crew.expired)??[] : crews.data ?? []} userIds={task.userIds} crewIds={task.crewIds} onUsers={userIds => setTask({ ...task, userIds })} onCrews={crewIds => setTask({ ...task, crewIds })} />}
          </details>}
          {createTask.error && <p role="alert">{createTask.error instanceof Error ? createTask.error.message : "Unable to create task."}</p>}
        </form>}
      </VendorEditFlyout>
    </Dialog>
  </>;
}
