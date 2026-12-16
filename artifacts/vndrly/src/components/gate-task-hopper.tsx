import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ClipboardList } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { workHubRequest } from "@/lib/work-hub-client";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import "./gate-task-hopper.css";

export type GateHopperTask = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  ownerOrgId: number;
  assigneeUserId: number | null;
  assigneeName?: string | null;
  createdById: number;
  createdAt: string;
  version: number;
  siteName?: string;
  gateName?: string;
  completedByName?: string | null;
  gateHopper: {
    stationId: string;
    siteId: number;
    completedById?: number;
    completedAt?: string;
    completionNote?: string;
    clearedAt?: string;
  };
};
type Options = {
  gates: {
    stationId: string;
    siteId: number;
    siteName: string;
    gateName: string;
    vendorId: number;
    vendorName: string;
  }[];
  people: { userId: number; name: string; vendorId: number }[];
  canManage: boolean;
  canComplete: boolean;
};
type Page = { tasks: GateHopperTask[] };
type Command = {
  operationId: string;
  actorUserId?: number;
  action: "complete" | "assign";
  taskId: string;
  expectedVersion: number;
  note?: string;
  assigneeUserId?: number | null;
};
export function useGateHopperOptions(enabled: boolean, taskId: string) {
  const { user } = useAuth();
  return useQuery<Options>({
    queryKey: [
      "gate-task-hopper-options",
      user?.userId,
      user?.activeMembershipId,
      user?.vendorId,
      taskId,
    ],
    queryFn: () =>
      workHubRequest(
        "/gate-task-hopper/options?taskId=" + encodeURIComponent(taskId),
      ),
    enabled: Boolean(user) && enabled && Boolean(taskId),
    retry: false,
    refetchInterval: 15000,
  });
}
type RecordProps = {
  taskId: string;
  showTitle?: boolean;
  personalOnly?: boolean;
};
/** Existing assigned records only; no unassigned hopper, creation or import surface. */
export default function GateTaskHopper(props: RecordProps) {
  const { user } = useAuth();
  if (!props.taskId) return null;
  return (
    <AssignedRecordContents
      key={
        user?.userId +
        ":" +
        user?.activeMembershipId +
        ":" +
        user?.vendorId +
        ":" +
        props.taskId
      }
      {...props}
    />
  );
}
function AssignedRecordContents({
  taskId,
  showTitle = true,
  personalOnly = false,
}: RecordProps) {
  const { user } = useAuth(),
    { i18n } = useTranslation(),
    cache = useQueryClient();
  const es = (i18n?.language ?? "en").startsWith("es"),
    c = (en: string, spanish: string) => (es ? spanish : en);
  const eligible = Boolean(user && (user.role === "admin" || user.vendorId));
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    pending = useRef<Command | null>(null);
  const identity =
      user?.userId + ":" + user?.activeMembershipId + ":" + user?.vendorId,
    identityRef = useRef(identity);
  identityRef.current = identity;
  useEffect(
    () => () => {
      identityRef.current = "unmounted";
    },
    [],
  );
  const options = useGateHopperOptions(eligible, taskId);
  const tasks = useQuery<Page>({
    queryKey: [
      "gate-task-hopper",
      user?.userId,
      user?.activeMembershipId,
      user?.vendorId,
      taskId,
    ],
    queryFn: () =>
      workHubRequest("/gate-task-hopper?taskId=" + encodeURIComponent(taskId)),
    enabled: eligible,
    retry: false,
    refetchInterval: 15000,
  });
  const perform = async (command: Omit<Command, "operationId">) => {
    if (busy || pending.current) return;
    pending.current = {
      operationId: crypto.randomUUID(),
      ...command,
      actorUserId: user!.userId,
    };
    await sendPending();
  };
  async function sendPending() {
    if (busy || !pending.current) return;
    setBusy(true);
    setError("");
    const sent = pending.current,
      sourceIdentity = identityRef.current;
    try {
      await workHubRequest("/gate-task-hopper", {
        method: "POST",
        body: JSON.stringify(sent),
      });
      if (sourceIdentity !== identityRef.current) return;
      pending.current = null;
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["gate-task-hopper"] }),
        cache.invalidateQueries({ queryKey: ["work-hub"] }),
        cache.invalidateQueries({ queryKey: ["change-over-state"] }),
      ]);
    } catch (caught) {
      if (sourceIdentity !== identityRef.current) return;
      const status = (caught as { status?: number }).status;
      if (status && status < 500) pending.current = null;
      if (status === 409)
        void cache.invalidateQueries({ queryKey: ["gate-task-hopper"] });
      setError(
        caught instanceof Error
          ? caught.message
          : c(
              "Task change could not be verified",
              "No se pudo verificar el cambio",
            ),
      );
    } finally {
      if (sourceIdentity === identityRef.current) setBusy(false);
    }
  }
  if (
    !eligible ||
    (options.isError &&
      (options.error as { status?: number }).status === 403) ||
    tasks.data?.tasks.length === 0
  )
    return null;
  return (
    <section
      className="gate-task-hopper"
      aria-label={c("Gate task record", "Registro de tarea de acceso")}
    >
      {showTitle && (
        <h3 className="gate-hopper-title">
          <ClipboardList aria-hidden="true" />
          {c("Gate task record", "Registro de tarea de acceso")}
        </h3>
      )}
      <div className="gate-hopper-body">
        {tasks.isError && (
          <p role="alert">
            {c(
              "Task records could not load.",
              "No se pudieron cargar las tareas.",
            )}
          </p>
        )}
        {tasks.isPending && (
          <p role="status">{c("Loading tasks…", "Cargando tareas…")}</p>
        )}
        {tasks.data?.tasks
          .filter(
            (task) =>
              Boolean(task.assigneeUserId) &&
              (!personalOnly || task.assigneeUserId === user?.userId),
          )
          .map((task) => (
            <GateTaskRecord
              key={task.id}
              task={task}
              options={
                personalOnly && options.data
                  ? { ...options.data, canManage: false }
                  : options.data
              }
              busy={busy || Boolean(pending.current)}
              onAction={perform}
            />
          ))}
        {error && <p role="alert">{error}</p>}
        {pending.current && !busy && (
          <ProfileActionButton
            color="blue"
            disabled={busy}
            onClick={() => void sendPending()}
          >
            {c("Check / retry saved request", "Comprobar / reintentar solicitud")}
          </ProfileActionButton>
        )}
      </div>
    </section>
  );
}
function GateTaskRecord({
  task,
  options,
  busy,
  onAction,
}: {
  task: GateHopperTask;
  options?: Options;
  busy: boolean;
  onAction: (command: Omit<Command, "operationId">) => Promise<void>;
}) {
  const { i18n } = useTranslation(),
    { user } = useAuth(),
    es = (i18n?.language ?? "en").startsWith("es"),
    c = (en: string, spanish: string) => (es ? spanish : en);
  const [note, setNote] = useState(""),
    [assignee, setAssignee] = useState(String(task.assigneeUserId ?? ""));
  const open =
    ["open", "in_progress"].includes(task.status) && !task.gateHopper.clearedAt;
  return (
    <details
      className="gate-hopper-task"
      open={new URLSearchParams(window.location.search).get("task") === task.id}
    >
      <summary>
        <span>{task.title}</span>
        <time dateTime={task.createdAt}>
          {new Date(task.createdAt).toLocaleString()}
        </time>
      </summary>
      <div className="gate-hopper-task-detail">
        <p>{task.description}</p>
        <p className="handoff-muted">
          {task.siteName} · {task.gateName}
          {task.assigneeUserId
            ? ` · ${task.assigneeName ?? `${c("Employee", "Empleado")} ${task.assigneeUserId}`}`
            : ""}
        </p>
        <a href={`/work-hub/managed-crews?task=${task.id}`}>
          {c("Open task record", "Abrir registro")}
        </a>
        {task.gateHopper.completedAt && (
          <p>
            {c("Completed", "Completada")} ·{" "}
            {task.completedByName ??
              `${c("Employee", "Empleado")} ${task.gateHopper.completedById}`}{" "}
            ·{" "}
            <time dateTime={task.gateHopper.completedAt}>
              {new Date(task.gateHopper.completedAt).toLocaleString()}
            </time>
            <br />
            {task.gateHopper.completionNote}
          </p>
        )}
        {task.gateHopper.clearedAt && (
          <p>
            {c(
              "Removed from hopper; history retained.",
              "Retirada de la bandeja; historial conservado.",
            )}
          </p>
        )}
        {open && (
          <>
            <textarea
              aria-label={c("Completion note", "Nota de finalización")}
              value={note}
              maxLength={2000}
              rows={2}
              placeholder={c("What was done?", "¿Qué se hizo?")}
              disabled={busy}
              onChange={(event) => setNote(event.target.value)}
            />
            <ProfileActionButton
              color="green"
              disabled={
                busy ||
                !options?.canComplete ||
                !note.trim() ||
                Boolean(
                  task.assigneeUserId &&
                  task.assigneeUserId !== user?.userId &&
                  !options?.canManage,
                )
              }
              onClick={() =>
                void onAction({
                  action: "complete",
                  taskId: task.id,
                  expectedVersion: task.version,
                  note: note.trim(),
                })
              }
            >
              {c("Complete task", "Completar tarea")}
            </ProfileActionButton>
            {!options?.canComplete && (
              <p className="handoff-muted">
                {c(
                  "Completion is available while on shift.",
                  "Se puede completar durante el turno.",
                )}
              </p>
            )}
            {options?.canManage && (
              <div className="gate-hopper-admin">
                <select
                  aria-label={c("Assign task to", "Asignar tarea a")}
                  value={assignee}
                  disabled={busy}
                  onChange={(event) => setAssignee(event.target.value)}
                >
                  <option value="">
                    {c("Leave unassigned", "Dejar sin asignar")}
                  </option>
                  {options.people
                    .filter((person) => person.vendorId === task.ownerOrgId)
                    .map((person) => (
                      <option key={person.userId} value={person.userId}>
                        {person.name}
                      </option>
                    ))}
                </select>
                <ProfileActionButton
                  color="blue"
                  disabled={busy}
                  onClick={() =>
                    void onAction({
                      action: "assign",
                      taskId: task.id,
                      expectedVersion: task.version,
                      assigneeUserId: assignee ? Number(assignee) : null,
                    })
                  }
                >
                  {c("Assign", "Asignar")}
                </ProfileActionButton>
              </div>
            )}
          </>
        )}
      </div>
    </details>
  );
}
