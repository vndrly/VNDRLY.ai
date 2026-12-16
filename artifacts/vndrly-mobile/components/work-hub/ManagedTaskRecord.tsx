import React from "react";
import { Text, View } from "react-native";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useGateCopy } from "@/components/gate/GateChrome";
import HomeTaskActions, { type HomeTask } from "./HomeTaskActions";
import { TaskIcon } from "./HomeTaskCardRow";
import TaskTicketLink from "./TaskTicketLink";

export default function ManagedTaskRecord({
  task,
  company,
  mine,
  stale,
  elapsed,
  expanded,
  onToggle,
}: {
  task: HomeTask;
  company: boolean;
  mine: boolean;
  stale: boolean;
  elapsed: string | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const c = useGateCopy(),
    canAssign = company && !["completed", "cancelled"].includes(task.status),
    color = stale ? "#fbbf24" : mine ? "#4ade80" : "#ececec";
  const copy = {
    color,
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    lineHeight: 16,
  } as const;
  const status =
    task.status === "completed"
      ? elapsed
        ? `${c("Completed in", "Completada en")} ${elapsed}`
        : c("Completed", "Completada")
      : task.status === "in_progress"
        ? c("In progress", "En curso")
        : task.status.charAt(0).toUpperCase() +
          task.status.slice(1).replaceAll("_", " ");
  const resolution =
    task.gateHopper?.completionNote ?? task.completionResolution;
  return (
    <View
      style={{
        paddingTop: 2,
        paddingBottom: 4,
        borderBottomWidth: 1,
        borderBottomColor: "#343434",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 8,
          paddingVertical: 4,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Pressable
              accessibilityRole="link"
              accessibilityState={{ expanded }}
              onPress={onToggle}
              style={{ flexShrink: 1 }}
            >
              <Text
                style={[
                  copy,
                  {
                    fontSize: 13,
                    fontFamily: "Inter_700Bold",
                    fontWeight: "700",
                    lineHeight: 18.2,
                  },
                ]}
              >
                {task.title}
              </Text>
            </Pressable>
            <TaskTicketLink
              taskId={task.id}
              title={task.title}
              linked={task.ticketLinked}
            />
          </View>
          {task.assigneeUserId ? (
            <Text style={copy}>
              {c("Assigned to", "Asignada a")}{" "}
              {task.assigneeName ??
                `${c("Employee", "Empleado")} ${task.assigneeUserId}`}
            </Text>
          ) : canAssign ? (
            <HomeTaskActions
              task={task}
              company
              webCard
              assignmentOnly
              triggerLabel={c("Unassigned", "Sin asignar")}
            />
          ) : (
            <Text style={copy}>{c("Unassigned", "Sin asignar")}</Text>
          )}
          <Text style={copy}>
            {status}
            {task.status !== "completed" && elapsed
              ? ` · ${task.assigneeUserId ? c("Assigned", "Asignada hace") : c("Created", "Creada hace")} ${elapsed}${c(" ago", "")}`
              : ""}
            {stale ? ` · ${c("Over 30 days", "Más de 30 días")}` : ""}
          </Text>
          <View style={{ alignSelf: "flex-start" }}>
            <HomeTaskActions
              task={task}
              company={company}
              webCard
              completionOnly
              progressOnly
            />
          </View>
        </View>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${expanded ? c("Close task", "Cerrar tarea") : c("Open task", "Abrir tarea")}: ${task.title}`}
          accessibilityState={{ expanded }}
          onPress={onToggle}
        >
          <View
            style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}
          >
            <TaskIcon kind="chevron" size={16} />
          </View>
        </Pressable>
      </View>
      {expanded && (
        <View
          accessibilityLabel={`Task details: ${task.title}`}
          style={{
            marginTop: 2,
            marginBottom: 6,
            paddingVertical: 8,
            paddingHorizontal: 10,
            borderWidth: 1,
            borderColor: "#ffffff1a",
            borderRadius: 8,
            backgroundColor: "#ffffff06",
            gap: 4,
          }}
        >
          <Text
            style={[
              copy,
              {
                fontFamily: "Inter_700Bold",
                fontWeight: "700",
                fontSize: 12,
                lineHeight: 18,
              },
            ]}
          >
            {c("Task details", "Detalles de la tarea")}
          </Text>
          <Text style={[copy, { fontSize: 12, lineHeight: 18 }]}>
            {c("Created", "Creada")}:{" "}
            {new Date(task.createdAt).toLocaleString()}
          </Text>
          {!!task.description && (
            <Text style={[copy, { fontSize: 12, lineHeight: 18 }]}>
              {task.description}
            </Text>
          )}
          {!!task.siteName && (
            <Text style={[copy, { fontSize: 12, lineHeight: 18 }]}>
              {task.siteName}
              {task.gateName ? ` · ${task.gateName}` : ""}
            </Text>
          )}
          {!!task.dueAt && (
            <Text style={[copy, { fontSize: 12, lineHeight: 18 }]}>
              {c("Due", "Vence")}: {new Date(task.dueAt).toLocaleString()}
            </Text>
          )}
          {!!resolution && (
            <Text style={[copy, { fontSize: 12, lineHeight: 18 }]}>
              {c("Resolution", "Resolución")}: {resolution}
            </Text>
          )}
          {canAssign && (
            <HomeTaskActions task={task} company webCard assignmentOnly />
          )}
        </View>
      )}
    </View>
  );
}
