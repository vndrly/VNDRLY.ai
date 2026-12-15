import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { ownerForUser } from "@/lib/work-hub-client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { commandEnvelope, createWorkHubOperationId, workHubRequest } from "@/lib/work-hub-client";
import { WorkHubMiniCardButton } from "./chrome";
import { TaskTicketPicker, type TaskTicketSelection } from "./task-ticket-picker";

export function DashboardTaskTicketLink({ taskId, title, linked, labelled=false }: { taskId: string; title: string; linked?: boolean; labelled?:boolean }) {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
  const owner = ownerForUser(user);
  const cache = useQueryClient();
  const [open, setOpen] = useState(false), [saved, setSaved] = useState(false);
  const [selection, setSelection] = useState<TaskTicketSelection | null>(null);
  const attempt = useRef<{ fingerprint: string; operationId: string } | null>(null);
  const endpoint = `/tasks/${encodeURIComponent(taskId)}/ticket-link`;
  const link = useMutation({
    mutationFn: async () => {
      if (!selection?.serviceIds.length) throw Error("Select the ticket services for this task.");
      const ticket = await workHubRequest<{ owner: { type: "vendor" | "partner"; id: number }; taskVersion: number }>(`${endpoint}?number=${selection.ticketId}`);
      const payload = { ...selection, minutesWorked: 0 };
      const fingerprint = JSON.stringify([payload, ticket.taskVersion]);
      if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, operationId: createWorkHubOperationId() };
      return workHubRequest(endpoint, { method: "POST", body: JSON.stringify(commandEnvelope(ticket.owner, payload, attempt.current.operationId, ticket.taskVersion)) });
    },
    onSuccess: () => { setSaved(true); setOpen(false); void cache.invalidateQueries({ queryKey: ["work-hub", "dashboard-tasks"] }); void cache.invalidateQueries({ queryKey: ["ticket-linked-tasks", selection?.ticketId] }); },
  });
  const label = linked || saved ? c("Task already linked to a ticket", "La tarea ya está vinculada a un ticket") : c("Link task to ticket", "Vincular tarea a un ticket");
  return <Popover open={open} onOpenChange={next => { if (!link.isPending) setOpen(next); }}>
    <PopoverTrigger asChild><button type="button" className={labelled ? "vendor-mini-card-button" : "managed-task-ticket-plus"} disabled={linked || saved || !owner} aria-label={`${label}: ${title}`} title={label}><Plus size={16} aria-hidden="true" />{labelled && (linked || saved ? c("Ticket attached", "Ticket adjunto") : c("Attach to ticket", "Adjuntar a ticket"))}</button></PopoverTrigger>
    <PopoverContent align="start" className="hub-task-assignment-flyout managed-task-ticket-form hub-calendar-dialog" aria-label={label}>
      {owner && <TaskTicketPicker owner={owner} value={selection} onChange={setSelection} />}
      {link.error && <p role="alert">{link.error.message}</p>}
      <div className="mt-3 flex justify-end"><WorkHubMiniCardButton disabled={!selection?.serviceIds.length || link.isPending} onClick={() => link.mutate()}>Attach to ticket</WorkHubMiniCardButton></div>
    </PopoverContent>
  </Popover>;
}
