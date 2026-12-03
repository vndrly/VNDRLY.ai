import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { formatTicketTrackingNumber } from "@workspace/db/format";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { commandEnvelope, createWorkHubOperationId, workHubRequest } from "@/lib/work-hub-client";
import { BrandedInput } from "./chrome";

type TicketMatch = { id: number; siteName: string; owner: { type: "vendor" | "partner"; id: number }; taskVersion: number };

export function DashboardTaskTicketLink({ taskId, title, linked }: { taskId: string; title: string; linked?: boolean }) {
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith("es"), c = (en: string, spanish: string) => es ? spanish : en;
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState("");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("0");
  const [saved, setSaved] = useState(false);
  const attempt = useRef<{ fingerprint: string; operationId: string } | null>(null);
  const endpoint = `/tasks/${encodeURIComponent(taskId)}/ticket-link`;
  const find = useMutation({ mutationFn: (value: string) => workHubRequest<TicketMatch>(`${endpoint}?number=${encodeURIComponent(value.trim())}`) });
  const link = useMutation({
    mutationFn: ({ ticket, minutesWorked }: { ticket: TicketMatch; minutesWorked: number }) => {
      const payload = { ticketId: ticket.id, minutesWorked };
      const fingerprint = JSON.stringify([ticket.id, ticket.taskVersion, minutesWorked]);
      if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, operationId: createWorkHubOperationId() };
      return workHubRequest(endpoint, {
        method: "POST",
        body: JSON.stringify(commandEnvelope(ticket.owner, payload, attempt.current.operationId, ticket.taskVersion)),
      });
    },
    onSuccess: (_, { ticket }) => {
      setSaved(true);
      setOpen(false);
      void cache.invalidateQueries({ queryKey: ["work-hub", "dashboard-tasks"] });
      void cache.invalidateQueries({ queryKey: ["ticket-linked-tasks", ticket.id] });
    },
  });
  const ticket = find.data;
  const total = Number(hours) * 60 + Number(minutes);
  const validTime = hours !== "" && /^\d+$/.test(hours) && /^\d+$/.test(minutes) && Number(minutes) < 60 && Number.isSafeInteger(total);
  const label = linked || saved ? c("Task already linked to a ticket", "La tarea ya está vinculada a un ticket") : c("Link task to ticket", "Vincular tarea a un ticket");
  return <Popover open={open} onOpenChange={next => { if (!link.isPending) setOpen(next); }}>
    <PopoverTrigger asChild>
      <button type="button" className="managed-task-ticket-plus" disabled={linked || saved} aria-label={`${label}: ${title}`} title={label}>
        <Plus size={16} aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverContent align="start" className="hub-task-assignment-flyout managed-task-ticket-form" aria-label={label}>
      <form onSubmit={event => {
        event.preventDefault();
        if (ticket) { if (validTime && !link.isPending) link.mutate({ ticket, minutesWorked: total }); }
        else if (number.trim() && !find.isPending) find.mutate(number);
      }}>
        <label>{c("Ticket number", "Número de ticket")}
          <BrandedInput value={number} required disabled={find.isPending || link.isPending} onChange={event => { setNumber(event.target.value); find.reset(); link.reset(); }} />
        </label>
        {ticket && <>
          <p><strong>{formatTicketTrackingNumber(ticket.id)}</strong> · {ticket.siteName}</p>
          <div className="managed-task-ticket-time">
            <label>{c("Hours worked", "Horas trabajadas")}<BrandedInput required type="number" min="0" step="1" value={hours} disabled={link.isPending} onChange={event => setHours(event.target.value)} /></label>
            <label>{c("Minutes", "Minutos")}<BrandedInput required type="number" min="0" max="59" step="1" value={minutes} disabled={link.isPending} onChange={event => setMinutes(event.target.value)} /></label>
          </div>
        </>}
        {(find.error || link.error) && <p role="alert">{(find.error || link.error)?.message}</p>}
        <ProfileActionButton type="submit" disabled={ticket ? !validTime || link.isPending : !number.trim() || find.isPending}>
          {ticket ? c("Link ticket", "Vincular ticket") : c("Find ticket", "Buscar ticket")}
        </ProfileActionButton>
      </form>
    </PopoverContent>
  </Popover>;
}
