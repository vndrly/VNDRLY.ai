import { useId, useState } from "react";
import { CheckSquare2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { workHubRequest } from "@/lib/work-hub-client";

type Task = { id: string; ticketNumber: number | null; title: string; description: string | null; siteName: string | null; dueAt: string | null; priority: string; status: string };

export default function CalendarMyTasks() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { user } = useAuth();
  const tasks = useQuery<Task[]>({
    queryKey: ["work-hub", "tasks", "calendar-mine", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    queryFn: ({ signal }) => workHubRequest("/tasks?calendar=mine", { signal }),
    enabled: open && Boolean(user),
  });
  return <>
    <button type="button" className="hub-home-row" data-testid="calendar-my-tasks" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <CheckSquare2 aria-hidden="true" className="hub-row-icon" />
      <span className="hub-row-label">My Ticket Assignments</span>
    </button>
    {open && <div id={panelId} className="hub-calendar-my-tasks">
      <table aria-label="My assigned tasks">
        <colgroup><col style={{width:"116px"}} /><col /><col style={{width:"22%"}} /><col style={{width:"112px"}} /><col style={{width:"100px"}} /></colgroup>
        <thead><tr>{["Ticket number", "Task", "Site", "Due date", "Status"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>
          {tasks.data?.map(task => <tr key={task.id}>
            <td>{task.ticketNumber ?? "—"}</td><td>{task.title}</td><td>{task.siteName || "—"}</td>
            <td>{task.dueAt ? new Date(task.dueAt).toLocaleString() : "—"}</td><td>{task.status.replaceAll("_", " ")}</td>
          </tr>)}
          {!tasks.data?.length && <tr><td colSpan={5}>{tasks.isPending ? "Loading assigned tasks…" : tasks.isError ? "Assigned tasks are unavailable." : "No assigned tasks."}</td></tr>}
        </tbody>
      </table>
    </div>}
  </>;
}
