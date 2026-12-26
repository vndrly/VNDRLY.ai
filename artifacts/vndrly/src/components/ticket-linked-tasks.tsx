import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRef, useState } from "react";
import { TicketDateInput } from "@/components/ticket-date-input";
import { commandEnvelope, createWorkHubOperationId, workHubRequest } from "@/lib/work-hub-client";
import { BrandedInput, BrandedSelect, WorkHubMiniCardButton } from "./work-hub/chrome";
import type { TicketService } from "./work-hub/task-ticket-picker";
import { ClipboardList } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRecordedHours } from "@/lib/dashboard-shift-hours";

type Contribution = { serviceId: number; workedOn: string; minutesWorked: number; quantity?: number; notes: string; actorUserId: number; actorName: string | null; recordedAt: string };
type LinkedTask = { id: string; title: string; description: string | null; minutesWorked: number; services?: TicketService[]; contributions?: Contribution[]; version?: number; owner?: { type: "vendor" | "partner"; id: number }; canContribute?: boolean };

export function TicketLinkedTasks({ ticketId }: { ticketId: number }) {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith("es");
  const { data: tasks } = useQuery({
    queryKey: ["ticket-linked-tasks", ticketId, user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    enabled: Boolean(user && ticketId),
    retry: false,
    queryFn: async ({ signal }): Promise<LinkedTask[]> => {
      const response = await fetch(`/api/tickets/${ticketId}/linked-tasks`, { signal, cache: "no-store" });
      if (!response.ok) throw Error("Linked tasks are unavailable");
      return response.json();
    },
  });

  const total = (tasks ?? []).reduce((minutes, task) => minutes + task.minutesWorked, 0);
  return <Card aria-label={es ? "Tareas vinculadas" : "Linked tasks"}>
    <CardHeader>
      <CardTitle><ClipboardList aria-hidden="true" />{es ? "Tareas vinculadas" : "Linked tasks"}</CardTitle>
    </CardHeader>
    <CardContent className="space-y-3">
      <ul className="divide-y divide-border">
        {(tasks ?? []).map(task => <li key={task.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
          <div className="min-w-0 flex-1">
            <strong className="break-words">{task.title}</strong>
            {task.description && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{task.description}</p>}
            {task.services && <div className="mt-2 grid gap-2">{task.services.map(service => <div className="rounded-md border p-2" key={service.id}>
              <strong>{service.code ? `${service.code} · ` : ""}{service.name}</strong>
              {service.description && <p className="text-xs">{service.description}</p>}
              {(task.contributions ?? []).filter(entry => entry.serviceId === service.id).map((entry, index) => <div className="mt-2 border-t pt-2 text-xs" key={index}>
                <span>{entry.actorName ?? `Worker #${entry.actorUserId}`} · {entry.workedOn} · {formatRecordedHours(entry.minutesWorked * 60000)}{entry.quantity != null ? ` · Quantity: ${entry.quantity}` : ""}</span>
                <p className="whitespace-pre-wrap">{entry.notes}</p>
              </div>)}
            </div>)}</div>}
            {task.canContribute && task.services?.length && <TaskContribution task={task} ticketId={ticketId} />}
          </div>
          <span className="shrink-0 tabular-nums">{formatRecordedHours(task.minutesWorked * 60000)}</span>
        </li>)}
      </ul>
      <p className="text-xs">Work is accumulated by person, date and service. Adding work does not complete or submit this ticket.</p>
      <p className="text-sm font-semibold">{es ? "Horas declaradas en tareas" : "Reported task hours"} · {formatRecordedHours(total * 60000)}</p>
    </CardContent>
  </Card>;
}

function TaskContribution({ task, ticketId }: { task: LinkedTask; ticketId: number }) {
  const cache = useQueryClient();
  const [serviceId, setServiceId] = useState(String(task.services?.[0]?.id ?? ""));
  const [workedOn, setWorkedOn] = useState(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; });
  const [minutes, setMinutes] = useState(""), [quantity, setQuantity] = useState(""), [notes, setNotes] = useState("");
  const attempt = useRef<{ key: string; operationId: string } | null>(null);
  const save = useMutation({ mutationFn: async () => {
    if (!task.owner || task.version == null) throw Error("Refresh this ticket before adding work.");
    const payload = { serviceId: Number(serviceId), workedOn, minutesWorked: Number(minutes), ...(quantity ? { quantity: Number(quantity) } : {}), notes: notes.trim() };
    const key = JSON.stringify([task.id, task.version, payload]);
    if (attempt.current?.key !== key) attempt.current = { key, operationId: createWorkHubOperationId() };
    return workHubRequest(`/tasks/${task.id}/work-contributions`, { method: "POST", body: JSON.stringify(commandEnvelope(task.owner, payload, attempt.current.operationId, task.version)) });
  }, onSuccess: () => { setMinutes(""); setQuantity(""); setNotes(""); attempt.current = null; void cache.invalidateQueries({ queryKey: ["ticket-linked-tasks", ticketId] }); } });
  return <details className="mt-2"><summary>Add my work</summary><form className="mt-2 grid gap-2" onSubmit={event => { event.preventDefault(); save.mutate(); }}>
    <label>Service<BrandedSelect value={serviceId} onChange={event => setServiceId(event.target.value)}>{task.services?.map(service => <option key={service.id} value={service.id}>{service.code ? `${service.code} · ` : ""}{service.name}</option>)}</BrandedSelect></label>
    <label>Date performed<TicketDateInput required value={workedOn} onChange={event => setWorkedOn(event.target.value)} /></label>
    <div className="grid grid-cols-2 gap-2"><label>Minutes worked<BrandedInput required type="number" min="0" max="1440" step="1" value={minutes} onChange={event => setMinutes(event.target.value)} /></label>
    <label>Quantity (optional)<BrandedInput type="number" min="0.000001" step="any" value={quantity} onChange={event => setQuantity(event.target.value)} /></label></div>
    <label>Work performed<BrandedInput required maxLength={4000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
    {save.error && <p role="alert">{save.error.message}</p>}
    <div className="flex justify-end"><WorkHubMiniCardButton type="submit" disabled={save.isPending || !notes.trim() || !workedOn || minutes === ""}>Save work</WorkHubMiniCardButton></div>
  </form></details>;
}
