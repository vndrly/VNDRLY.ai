import React, { useContext, useEffect, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams, usePathname } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { useColors } from "@/hooks/useColors";
import { useGateCopy } from "@/components/gate/GateChrome";
import {
  GateDashboardCompactContext,
  StandardDashboardCompactContext,
  gateDashboardCardTitle,
  gateDashboardTitleIcon,
} from "@/components/gate/gate-dashboard-density";
import { WorkspacePanel, WorkspaceRow } from "./WorkspacePanel";
import HomeTaskActions, { type HomeTask } from "./HomeTaskActions";
import HomeTaskCardRow, { TaskIcon } from "./HomeTaskCardRow";
import HomeTaskCardRecord from "./HomeTaskCardRecord";
import ManagedTaskRecord from "./ManagedTaskRecord";
import { dashboardTasksForGroup } from "../../../vndrly/src/lib/dashboard-tasks";

type Group =
  | "new"
  | "unassigned"
  | "unstarted"
  | "progress"
  | "stale"
  | "completed";
type Task = HomeTask;
type Summary = {
  scope: "self" | "company";
  groups: Record<Group, { mine: number; total: number; unassigned: number }>;
};
type Page = {
  tasks: Task[];
  scope: "self" | "company";
  nextCursor: string | null;
};
const groups: {
  key: Group;
  icon: React.ComponentProps<
    typeof import("@expo/vector-icons").Feather
  >["name"];
  en: string;
  es: string;
}[] = [
  { key: "new", icon: "bell", en: "New", es: "Nuevas" },
  {
    key: "unstarted",
    icon: "pause-circle",
    en: "Unstarted",
    es: "Sin iniciar",
  },
  { key: "progress", icon: "play-circle", en: "In Progress", es: "En curso" },
  { key: "stale", icon: "alert-circle", en: "Stale", es: "Estancadas" },
  {
    key: "completed",
    icon: "check-circle",
    en: "Completed",
    es: "Completadas",
  },
];
const unfinished = (task: Task) =>
  !task.gateHopper?.clearedAt &&
  [
    "new",
    "open",
    "assigned",
    "pending",
    "in_progress",
    "started",
    "active",
  ].includes(task.status);
const unassigned = (task: Task) => unfinished(task) && !task.assigneeUserId;
const stale = (task: Task, now: number) =>
  unfinished(task) && now - Date.parse(task.createdAt) > 30 * 86400000;
const elapsed = (task: Task, now: number) => {
  const start = Date.parse(
    unassigned(task) ? task.createdAt : (task.assignedAt ?? task.createdAt),
  );
  const end =
    task.status === "completed" ? Date.parse(task.completedAt ?? "") : now;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
    return null;
  const minutes = Math.floor((end - start) / 60000),
    hours = Math.floor(minutes / 60),
    days = Math.floor(hours / 24);
  return days
    ? `${days}d ${hours % 24}h`
    : hours
      ? `${hours}h ${minutes % 60}m`
      : `${minutes}m`;
};
function taskGroup(task: Task, now: number): Group | null {
  if (task.gateHopper?.clearedAt) return null;
  if (task.status === "completed") return "completed";
  const unstarted = ["new", "open", "assigned", "pending"].includes(
    task.status,
  );
  const progress = ["in_progress", "started", "active"].includes(task.status);
  if (!unstarted && !progress) return null;
  if (stale(task, now)) return "stale";
  if (unassigned(task)) return "unassigned";
  if (progress) return "progress";
  const age = now - Date.parse(task.assignedAt ?? task.createdAt);
  return age >= 0 && age < 48 * 3600000 ? "new" : "unstarted";
}
async function taskSummary(signal: AbortSignal): Promise<Summary | null> {
  const summary = await apiFetch<Summary | null>(
    "/api/work-hub/tasks?dashboard=summary",
    { signal },
  );
  if (
    !summary ||
    !["self", "company"].includes(summary.scope) ||
    !summary.groups
  )
    return null;
  return groups.every(({ key }) => {
    const counts = summary.groups[key];
    return (
      counts &&
      [counts.mine, counts.total, counts.unassigned].every(Number.isFinite)
    );
  })
    ? summary
    : null;
}

async function allTasks(signal: AbortSignal): Promise<Page> {
  const tasks: Task[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  let scope: Page["scope"] | undefined;
  do {
    const page: Page = await apiFetch(
      `/api/work-hub/tasks?dashboard=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      { signal },
    );
    if (scope && scope !== page.scope) throw new Error("Task scope changed");
    scope = page.scope;
    tasks.push(...page.tasks);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw new Error("Repeated task cursor");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return { tasks, scope: scope ?? "self", nextCursor: null };
}
export default function HomeDashboardTasks({
  webCard = true,
  onPanelChange,
  action,
  title: titleOverride,
  ticketAttribution = false,
}: {
  webCard?: boolean;
  onPanelChange?: (panel: Group) => void;
  action?: React.ReactNode;
  title?: string;
  ticketAttribution?: boolean;
} = {}) {
  const { user, activeMembershipId } = useAuth();
  const params = useLocalSearchParams<{ task?: string }>();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const selectedTaskId =
    ticketAttribution && typeof params.task === "string" ? params.task : null;
  const c = useGateCopy();
  const { primary } = useColors();
  const onGateDashboard = useContext(GateDashboardCompactContext) !== null;
  const standardTreatment =
    useContext(StandardDashboardCompactContext) !== null;
  const [panel, setPanel] = useState<Group | null>(null);
  const [now, setNow] = useState(Date.now);
  const identity = [
    user?.id,
    activeMembershipId,
    user?.vendorId,
    user?.partnerId,
    user?.role,
    user?.vendorRole,
  ];
  useEffect(() => setPanel(null), identity);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const summary = useQuery({
    queryKey: ["work-hub", "dashboard-task-summary", ...identity],
    queryFn: ({ signal }) => taskSummary(signal),
    enabled: !!user,
    retry: false,
    refetchInterval: 15000,
  });
  const showRecords =
    !!user && (!!selectedTaskId || panel !== null || summary.data === null);
  const tasks = useQuery({
    queryKey: ["work-hub", "dashboard-tasks", ...identity],
    queryFn: ({ signal }) => allTasks(signal),
    enabled: showRecords,
    retry: false,
    refetchInterval: showRecords ? 15000 : false,
  });
  const scope = summary.data?.scope ?? tasks.data?.scope;
  const company = scope === "company";
  const all = tasks.data?.tasks ?? [];
  const quietRecords = onGateDashboard || /^\/work-hub\/?$/.test(pathname);
  const selectedTask = all.find((task) => task.id === selectedTaskId);
  const activePanel =
    panel === "unassigned" && selectedTask && unassigned(selectedTask)
      ? panel
      : ((selectedTask && taskGroup(selectedTask, now)) ?? panel);
  const title = titleOverride ?? c("Tasks", "Tareas");
  const subtitle = c(
    "Work assignments, standalone or linked to an existing ticket",
    "Asignaciones de trabajo independientes o vinculadas a un ticket existente",
  );
  const content = (
    <>
      {groups.map((group) => {
        const matches = dashboardTasksForGroup(all, group.key, company, now);
        const saved = summary.data?.groups[group.key];
        const total = saved ? saved.total : matches.length;
        const belongsToUser = (task: Task) =>
          (task.gateHopper?.completedById ?? task.assigneeUserId) === user?.id;
        const mine = saved ? saved.mine : matches.filter(belongsToUser).length;
        const failed =
          summary.isError || (summary.data === null && tasks.isError);
        const loading = !saved && !tasks.data;
        const value =
          failed || loading
            ? quietRecords
              ? ""
              : failed
                ? c("Unavailable", "No disponible")
                : c("Loading…", "Cargando…")
            : `${company ? `${mine} ${c("mine", "mías")} | ` : ""}${total}${company || group.key === "stale" ? ` ${c("total", "total")}` : ""}`;
        return (
          <React.Fragment key={group.key}>
            {webCard ? (
              <HomeTaskCardRow
                kind={group.key}
                label={c(group.en, group.es)}
                value={value}
                company={!!company}
                pulseKey={`${user?.id}:${activeMembershipId}:task:${group.key}`}
                pulseValue={
                  !failed && !loading
                    ? JSON.stringify([total, company ? mine : null])
                    : undefined
                }
                onPress={() => {
                  if (selectedTaskId) router.setParams({ task: undefined });
                  setPanel(activePanel === group.key ? null : group.key);
                  onPanelChange?.(group.key);
                }}
                expanded={activePanel === group.key}
              />
            ) : (
              <WorkspaceRow
                icon={group.icon}
                label={c(group.en, group.es)}
                value={value}
                onPress={() => {
                  if (selectedTaskId) router.setParams({ task: undefined });
                  setPanel(activePanel === group.key ? null : group.key);
                  onPanelChange?.(group.key);
                }}
                expanded={activePanel === group.key}
              />
            )}
            {activePanel === group.key ? (
              <ScrollView
                style={webCard ? { maxHeight: 360 } : undefined}
                contentContainerStyle={{
                  borderTopWidth: 1,
                  borderTopColor: "#3a3a3a",
                  paddingLeft: ticketAttribution
                    ? width <= 480
                      ? 16
                      : 34
                    : width <= 767
                      ? 0
                      : 30,
                  paddingRight: ticketAttribution ? 8 : 0,
                  paddingTop: webCard ? 4 : 0,
                  paddingBottom: ticketAttribution ? 8 : 10,
                }}
              >
                {tasks.data
                  ? matches.map((task) =>
                      ticketAttribution ? (
                        <ManagedTaskRecord
                          key={task.id}
                          task={task}
                          company={company}
                          mine={company && belongsToUser(task)}
                          stale={unassigned(task) && stale(task, now)}
                          elapsed={elapsed(task, now)}
                          expanded={selectedTaskId === task.id}
                          onToggle={() => {
                            setPanel(group.key);
                            router.setParams({
                              task:
                                selectedTaskId === task.id
                                  ? undefined
                                  : task.id,
                            });
                          }}
                        />
                      ) : webCard ? (
                        <HomeTaskCardRecord
                          key={task.id}
                          task={task}
                          company={company}
                          mine={company && belongsToUser(task)}
                          stale={unassigned(task) && stale(task, now)}
                          elapsed={elapsed(task, now)}
                        />
                      ) : (
                        <View
                          key={task.id}
                          style={{
                            borderBottomWidth: 1,
                            borderBottomColor: "#3a3a3a",
                            paddingVertical: 6,
                          }}
                        >
                          <WorkspaceRow
                            icon="check-square"
                            label={task.title}
                            onPress={() =>
                              router.push(
                                `/work-hub/record?kind=task&id=${encodeURIComponent(task.id)}` as never,
                              )
                            }
                          />
                          <Text
                            style={{
                              color: "#a3a3a3",
                              fontSize: 12,
                              paddingLeft: 30,
                            }}
                          >
                            {task.assigneeName ??
                              (task.assigneeUserId
                                ? `Employee ${task.assigneeUserId}`
                                : c("Unassigned", "Sin asignar"))}{" "}
                            · {task.status.replaceAll("_", " ")}
                          </Text>
                          <Text
                            style={{
                              color: "#a3a3a3",
                              fontSize: 12,
                              paddingLeft: 30,
                            }}
                          >
                            {elapsed(task, now)
                              ? `${task.status === "completed" ? "Completed in" : unassigned(task) ? "Created" : "Assigned"} ${elapsed(task, now)}${task.status === "completed" ? "" : " ago"}`
                              : "Elapsed time unavailable"}
                            {unassigned(task) && stale(task, now)
                              ? " · Over 30 days"
                              : ""}
                          </Text>
                          {task.siteName ? (
                            <Text
                              style={{
                                color: "#a3a3a3",
                                fontSize: 12,
                                paddingLeft: 30,
                              }}
                            >
                              {task.siteName}
                              {task.gateName ? ` · ${task.gateName}` : ""}
                            </Text>
                          ) : null}
                          <View style={{ paddingLeft: 30 }}>
                            <HomeTaskActions task={task} company={!!company} />
                          </View>
                        </View>
                      ),
                    )
                  : null}
                {!quietRecords &&
                  (failed ? (
                    <Text
                      role="status"
                      style={{
                        color: "#b3b3b3",
                        fontFamily: "Inter_400Regular",
                        fontSize: 14,
                        lineHeight: 20,
                      }}
                    >
                      {c(
                        "Task records are unavailable.",
                        "Los registros de tareas no están disponibles.",
                      )}
                    </Text>
                  ) : tasks.isPending ? (
                    <Text
                      role="status"
                      style={{
                        color: "#b3b3b3",
                        fontFamily: "Inter_400Regular",
                        fontSize: 14,
                        lineHeight: 20,
                      }}
                    >
                      {c(
                        "Loading task records…",
                        "Cargando registros de tareas…",
                      )}
                    </Text>
                  ) : !matches.length ? (
                    <Text
                      style={{
                        color: "#b3b3b3",
                        fontFamily: "Inter_400Regular",
                        fontSize: 14,
                        lineHeight: 20,
                      }}
                    >
                      {c(
                        "No tasks in this status.",
                        "No hay tareas con este estado.",
                      )}
                    </Text>
                  ) : null)}
              </ScrollView>
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
  if (!webCard)
    return (
      <WorkspacePanel
        title={title}
        subtitle={subtitle}
        icon="check-square"
        action={action}
      >
        {content}
      </WorkspacePanel>
    );
  return (
    <View
      testID="work-hub-native-tasks"
      accessibilityLabel={title}
      style={{
        flex: 1,
        minWidth: 0,
        backgroundColor: "#242426",
        borderColor: primary,
        borderWidth: 2,
        borderRadius: 16,
        paddingHorizontal: 16,
        paddingTop: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {onGateDashboard ? (
          <Feather
            name="check-square"
            size={20}
            color={primary}
            style={gateDashboardTitleIcon}
          />
        ) : (
          <TaskIcon kind="tasks" size={20} />
        )}
        <Text
          accessibilityRole="header"
          style={[
            { flex: 1, flexShrink: 1, minWidth: 0 },
            onGateDashboard || standardTreatment
              ? gateDashboardCardTitle
              : {
                  color: "#ececec",
                  fontFamily: "Inter_700Bold",
                  fontSize: 17,
                  lineHeight: 22,
                  fontWeight: "700",
                },
          ]}
        >
          {title}
        </Text>
        {action ? <View style={{ flexShrink: 0 }}>{action}</View> : null}
      </View>
      <Text
        style={{
          color: onGateDashboard ? "#b3b3b3" : "#a3a3a3",
          fontSize: 12,
          lineHeight: onGateDashboard || standardTreatment ? 16 : 19.5,
          marginLeft: 28,
          marginTop: 0,
          marginBottom: onGateDashboard || standardTreatment ? 8 : 0,
        }}
      >
        {subtitle}
      </Text>
      {content}
    </View>
  );
}
