import React from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { useGateCopy } from "@/components/gate/GateChrome";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { apiFetch } from "@/lib/api";
import type { HomeTask } from "./HomeTaskActions";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";
import WorkHubIcon from "./WorkHubIcon";
import { mobileCommandEnvelope, mobileOwner } from "@/lib/work-hub-mobile";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";

function isWorkPlan(value: unknown) {
  if (typeof value !== "string" || value.length > 20000) return false;
  try { const plan = JSON.parse(value); return plan.schemaVersion === 1 && typeof plan.id === "string" && Array.isArray(plan.steps); } catch { return false; }
}

function AssignedTaskActions({ task }: { task: HomeTask }) {
  const { user } = useAuth(), owner = mobileOwner(user), cache = useQueryClient();
  const update = useMutation({ mutationFn: async (status: string) => {
    if (!owner) throw Error("Company context required");
    const scope = captureAuthScope();
    await apiFetch(`/api/work-hub/tasks/${encodeURIComponent(task.id)}`, { method: "PATCH", body: JSON.stringify(mobileCommandEnvelope(owner, { status }, task.version, { kind: "organization", id: owner.id }, randomUUID())) }, scope);
    if (isAuthScopeCurrent(scope)) await Promise.all([cache.invalidateQueries({ queryKey: ["work-hub", "tasks"] }), cache.invalidateQueries({ queryKey: ["account-next-steps"] })]);
  } });
  if (task.gateHopper || isWorkPlan(task.description)) return null;
  return <><View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
    {task.status === "open" && <WorkHubMiniCardButton disabled={update.isPending || !owner} onPress={() => update.mutate("in_progress")}>Start</WorkHubMiniCardButton>}
    {task.status !== "completed" && <WorkHubMiniCardButton disabled={update.isPending || !owner} onPress={() => update.mutate("completed")}>Complete</WorkHubMiniCardButton>}
  </View>{update.isError && <Text accessibilityRole="alert" style={{ color: "#b3b3b3", fontSize: 12 }}>Could not update this task. Refresh and try again.</Text>}</>;
}

/** The same assigned-task card is rendered in Work Hub and Tasks & Crews. */
export default function MyTasksCard() {
  const { user } = useAuth(), colors = useColors(), c = useGateCopy();
  const tasks = useQuery({ queryKey: ["work-hub", "tasks", user?.id, user?.activeMembershipId, user?.vendorId, user?.partnerId], queryFn: ({ signal }) => apiFetch<HomeTask[]>("/api/work-hub/tasks", { signal }), enabled: !!user });
  return <View testID="native-my-tasks" accessibilityLabel={c("My Tasks", "Mis tareas")} style={{ backgroundColor: "#242426", borderWidth: 2, borderColor: colors.primary, borderRadius: 16, padding: 12, gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <WorkHubIcon name="clipboard-list" color={colors.primary} />
      <Text accessibilityRole="header" style={gateDashboardCardTitle}>{c("My Tasks", "Mis tareas")}</Text>
    </View>
    {tasks.data?.filter(task => task.assigneeUserId === user?.id && !["completed", "cancelled"].includes(task.status)).map(task => <View key={task.id} style={{ borderWidth: 2, borderColor: colors.primary, borderRadius: 8, padding: 12, gap: 8 }}>
      <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12, textTransform: "uppercase" }}>{task.priority ?? "normal"} · {task.status.replaceAll("_", " ")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={task.title} onPress={() => router.push((isWorkPlan(task.description) ? `/work-hub/task/${encodeURIComponent(task.id)}` : `/work-hub/record?kind=task&id=${encodeURIComponent(task.id)}`) as never)}>
        <Text style={gateDashboardCardTitle}>{task.title}</Text>
      </Pressable>
      {task.description && !isWorkPlan(task.description) ? <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 13 }}>{task.description}</Text> : null}
      {isWorkPlan(task.description) && <WorkHubMiniCardButton onPress={() => router.push(`/work-hub/task/${encodeURIComponent(task.id)}` as never)}>View work plan</WorkHubMiniCardButton>}
      <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12 }}>{c("Assignee", "Asignado")} {task.assigneeUserId} · {c("Due", "Vence")} {task.dueAt ? new Date(task.dueAt).toLocaleString() : "—"}</Text>
      <AssignedTaskActions task={task} />
    </View>)}
    {tasks.error ? <Text style={{ color: "#b3b3b3", fontSize: 12 }}>{c("Could not load tasks. Refresh to try again.", "No se pudieron cargar las tareas. Actualiza para reintentar.")}</Text> : null}
  </View>;
}
