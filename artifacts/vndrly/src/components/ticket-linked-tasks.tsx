import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ClipboardList } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRecordedHours } from "@/lib/dashboard-shift-hours";

type LinkedTask = { id: string; title: string; description: string | null; minutesWorked: number };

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
  if (!tasks?.length) return null;
  const total = tasks.reduce((minutes, task) => minutes + task.minutesWorked, 0);
  return <Card aria-label={es ? "Tareas vinculadas" : "Linked tasks"}>
    <CardHeader>
      <CardTitle><ClipboardList aria-hidden="true" />{es ? "Tareas vinculadas" : "Linked tasks"}</CardTitle>
    </CardHeader>
    <CardContent className="space-y-3">
      <ul className="divide-y divide-border">
        {tasks.map(task => <li key={task.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
          <div className="min-w-0 flex-1">
            <strong className="break-words">{task.title}</strong>
            {task.description && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{task.description}</p>}
          </div>
          <span className="shrink-0 tabular-nums">{formatRecordedHours(task.minutesWorked * 60000)}</span>
        </li>)}
      </ul>
      <p className="text-sm font-semibold">{es ? "Horas declaradas en tareas" : "Reported task hours"} · {formatRecordedHours(total * 60000)}</p>
    </CardContent>
  </Card>;
}
