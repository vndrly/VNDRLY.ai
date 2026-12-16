import React, { useEffect, useRef, useState } from "react";
import {
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import TogglePillButton from "@/components/TogglePillButton";
import { randomUUID } from "expo-crypto";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import TaskActionPopover, { type TaskActionAnchor } from "./TaskActionPopover";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { mobileCommandEnvelope } from "@/lib/work-hub-mobile";

export type HomeTask = {
  id: string;
  title: string;
  status: string;
  version?: number;
  description?: string | null;
  priority?: string;
  dueAt?: string | null;
  assigneeUserId?: number | null;
  assigneeName?: string | null;
  createdAt: string;
  assignedAt?: string | null;
  completedAt?: string | null;
  siteName?: string;
  gateName?: string;
  ownerOrgType?: "vendor" | "partner";
  ownerOrgId?: number;
  ticketLinked?: boolean;
  completionResolution?: string | null;
  gateHopper?: {
    completedById?: number;
    completionNote?: string;
    clearedAt?: string;
  } | null;
};

type AssignmentOptions = {
  people: {
    userId: number;
    name: string;
    membershipRole: string;
    vendorRole: string | null;
  }[];
};

type TaskActionsProps = {
  task: HomeTask;
  company: boolean;
  webCard?: boolean;
  assignmentOnly?: boolean;
  completionOnly?: boolean;
  progressOnly?: boolean;
  triggerLabel?: string;
};
export default function HomeTaskActions(props: TaskActionsProps) {
  const { user, activeMembershipId } = useAuth();
  return (
    <TaskActions
      key={JSON.stringify([
        user?.id,
        activeMembershipId,
        user?.vendorId,
        user?.partnerId,
        props.task.id,
      ])}
      {...props}
    />
  );
}
function TaskActions({
  task,
  company,
  webCard = false,
  assignmentOnly = false,
  completionOnly = false,
  progressOnly = false,
  triggerLabel,
}: TaskActionsProps) {
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const { primary } = useColors();
  const cache = useQueryClient();
  const [mode, setMode] = useState<"assign" | "complete" | null>(null);
  const [resolution, setResolution] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{
    path: string;
    method: string;
    body: string;
  } | null>(null);
  const [anchor, setAnchor] = useState<TaskActionAnchor | null>(null);
  const [memberWidth, setMemberWidth] = useState(0);
  const assignTrigger = useRef<View>(null),
    completeTrigger = useRef<View>(null),
    sending = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const open = (next: "assign" | "complete") => {
    const trigger = next === "assign" ? assignTrigger : completeTrigger;
    trigger.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setMode(next);
    });
  };
  const options = useQuery({
    queryKey: [
      "work-hub",
      "task-assignment-options",
      user?.id,
      user?.activeMembershipId,
      user?.vendorId,
      user?.partnerId,
      task.id,
    ],
    queryFn: () =>
      apiFetch<AssignmentOptions>(
        `/api/work-hub/tasks/${encodeURIComponent(task.id)}/assignment-options`,
      ),
    enabled: mode === "assign",
    retry: false,
  });
  const gateOptions = useQuery({
    queryKey: ["gate-task-hopper-options", user?.id, task.id],
    queryFn: () =>
      apiFetch<{ canComplete: boolean }>(
        `/api/work-hub/gate-task-hopper/options?taskId=${encodeURIComponent(task.id)}`,
      ),
    enabled:
      mode === "complete" && !!task.gateHopper && task.status !== "completed",
    retry: false,
  });
  if (
    !user ||
    !task.version ||
    !task.ownerOrgId ||
    (!task.ownerOrgType && !task.gateHopper) ||
    task.status === "cancelled"
  )
    return null;

  const owner = {
    type: task.ownerOrgType ?? "vendor",
    id: task.ownerOrgId,
  } as { type: "vendor" | "partner"; id: number };
  const button = (label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${task.title}`}
      disabled={disabled || busy}
      onPress={onPress}
      style={{
        height: 32,
        minHeight: 32,
        maxHeight: 32,
        justifyContent: "center",
        paddingHorizontal: 10,
        borderWidth: 1,
        borderColor: primary,
        borderRadius: 8,
        opacity: disabled || busy ? 0.5 : 1,
      }}
    >
      <Text
        style={{
          color: "#ececec",
          fontFamily: "Inter_400Regular",
          fontWeight: "400",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const footerAction = (
    label: string,
    onPress: () => void,
    disabled = false,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label === "Assume" ? "Assume task" : label} ${task.title}`}
      disabled={disabled || busy}
      onPress={onPress}
      style={{
        height: triggerLabel ? 16 : 32,
        minHeight: triggerLabel ? 16 : 32,
        maxHeight: triggerLabel ? 16 : 32,
        justifyContent: "center",
        opacity: disabled || busy ? 0.5 : 1,
      }}
    >
      <Text
        style={{
          color: "#a3a3a3",
          fontFamily: "Inter_400Regular",
          fontWeight: "400",
          fontSize: triggerLabel ? 11 : 12,
          lineHeight: 16,
          textDecorationLine: triggerLabel ? "underline" : "none",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const close = () => {
    if (busy) return;
    setAnchor(null);
    setMode(null);
    setError("");
    setSaved(null);
    setResolution("");
  };
  const send = async (request: {
    path: string;
    method: string;
    body: string;
  }) => {
    if (sending.current) return;
    sending.current = true;
    setSaved(request);
    setBusy(true);
    setError("");
    try {
      await apiFetch(request.path, {
        method: request.method,
        body: request.body,
      });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["work-hub"] }),
        cache.invalidateQueries({ queryKey: ["gate-task-hopper"] }),
        cache.invalidateQueries({ queryKey: ["change-over-state"] }),
      ]);
      if (mounted.current) {
        setSaved(null);
        setAnchor(null);
        setMode(null);
        setResolution("");
      }
    } catch (caught) {
      const status = (caught as { status?: number }).status;
      if (mounted.current) {
        if (status && status < 500) setSaved(null);
        setError(
          caught instanceof Error
            ? caught.message
            : "Task update was not confirmed.",
        );
      }
      if (status === 409)
        void cache.invalidateQueries({ queryKey: ["work-hub"] });
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const assign = (assigneeUserId: number) => {
    if (saved) return;
    const operationId = randomUUID();
    const request = task.gateHopper
      ? {
          path: "/api/work-hub/gate-task-hopper",
          method: "POST",
          body: JSON.stringify({
            operationId,
            actorUserId: user.id,
            action: "assign",
            taskId: task.id,
            expectedVersion: task.version,
            assigneeUserId,
          }),
        }
      : {
          path: `/api/work-hub/tasks/${encodeURIComponent(task.id)}`,
          method: "PATCH",
          body: JSON.stringify(
            mobileCommandEnvelope(
              owner,
              { assigneeUserId },
              task.version,
              { kind: "organization", id: owner.id },
              operationId,
            ),
          ),
        };
    void send(request);
  };
  const complete = () => {
    if (saved || !resolution.trim()) return;
    const operationId = randomUUID();
    const request = task.gateHopper
      ? {
          path: "/api/work-hub/gate-task-hopper",
          method: "POST",
          body: JSON.stringify({
            operationId,
            actorUserId: user.id,
            action: "complete",
            taskId: task.id,
            expectedVersion: task.version,
            note: resolution.trim(),
          }),
        }
      : {
          path: `/api/work-hub/tasks/${encodeURIComponent(task.id)}`,
          method: "PATCH",
          body: JSON.stringify(
            mobileCommandEnvelope(
              owner,
              { action: "complete", resolution: resolution.trim() },
              task.version,
              { kind: "organization", id: owner.id },
              operationId,
            ),
          ),
        };
    void send(request);
  };
  return (
    <>
      <View
        style={
          webCard
            ? {
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
              }
            : {
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                paddingTop: 8,
                paddingBottom: 12,
              }
        }
      >
        {company && !completionOnly && task.status !== "completed" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View ref={assignTrigger} collapsable={false}>
              {webCard
                ? footerAction(triggerLabel ?? "(Re)Assign", () =>
                    open("assign"),
                  )
                : button("(Re)Assign", () => open("assign"))}
            </View>
            {webCard && !triggerLabel ? (
              <Text style={{ color: "#a3a3a3", fontSize: 11 }}>|</Text>
            ) : null}
            {!triggerLabel &&
              (webCard
                ? footerAction(
                    "Assume",
                    () => assign(user.id),
                    task.assigneeUserId === user.id,
                  )
                : button(
                    "Assume",
                    () => assign(user.id),
                    task.assigneeUserId === user.id,
                  ))}
          </View>
        ) : null}
        {!assignmentOnly && (
          <View
            ref={completeTrigger}
            collapsable={false}
            style={{ marginLeft: "auto" }}
          >
            {webCard ? (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: task.status === "completed" }}
                accessibilityLabel={`Completed: ${task.title}`}
                disabled={busy}
                onPress={() => open("complete")}
                style={{
                  minHeight: progressOnly ? 20 : 28,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  marginLeft: "auto",
                }}
              >
                {!progressOnly && (
                  <Text
                    style={{
                      color:
                        task.status === "completed" ? "#4ade80" : "#a3a3a3",
                      fontFamily: "Inter_400Regular",
                      fontSize: 11,
                    }}
                  >
                    Completed
                  </Text>
                )}
                <View
                  style={{
                    width: 30,
                    height: 2,
                    backgroundColor:
                      task.status === "completed" ? "#4ade80" : "#777",
                    marginHorizontal: 4,
                  }}
                >
                  <View
                    style={{
                      position: "absolute",
                      left: task.status === "completed" ? 24 : -4,
                      top: -4,
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor:
                        task.status === "completed" ? "#4ade80" : "#a3a3a3",
                    }}
                  />
                </View>
              </Pressable>
            ) : (
              button(
                task.status === "completed" ? "Completed ✓" : "Completed",
                () => open("complete"),
              )
            )}
          </View>
        )}
      </View>
      <TaskActionPopover
        anchor={mode ? anchor : null}
        resolution={mode === "complete"}
        assignmentWidth={memberWidth ? Math.max(100, memberWidth + 50) : 288}
        label={
          mode === "assign"
            ? "Assign task to company member"
            : "Task resolution"
        }
        busy={busy}
        onClose={close}
      >
        <Text
          accessibilityRole="header"
          style={{
            color: "#ececec",
            fontFamily: "Inter_700Bold",
            fontSize: 14,
            lineHeight: 20,
            fontWeight: "700",
          }}
        >
          {mode === "assign" ? "Assign to" : "Resolution"}
        </Text>
        {mode === "assign" ? (
          <>
            {options.isPending ? (
              <Text style={{ color: "#a3a3a3" }}>Loading people…</Text>
            ) : null}
            {options.isError ? (
              <Text accessibilityRole="alert" style={{ color: "#fca5a5" }}>
                People could not load. Close and reopen to retry.
              </Text>
            ) : null}
            <ScrollView style={{ maxHeight: 280, marginTop: 6 }}>
              {options.data?.people.map((person) => (
                <Pressable
                  key={person.userId}
                  accessibilityRole="button"
                  accessibilityLabel={`${person.name} ${person.membershipRole === "admin" ? "Admin" : (person.vendorRole?.replaceAll("_", " ") ?? "Company member")}${person.userId === task.assigneeUserId ? " · current" : ""}`}
                  disabled={
                    busy || !!saved || person.userId === task.assigneeUserId
                  }
                  onPress={() => assign(person.userId)}
                  style={{
                    height: 32,
                    minHeight: 32,
                    paddingHorizontal: 7,
                    borderTopWidth: 1,
                    borderTopColor: "#414145",
                    opacity:
                      busy || saved || person.userId === task.assigneeUserId
                        ? 0.45
                        : 1,
                  }}
                >
                  <Text
                    onLayout={(event) =>
                      setMemberWidth((previous) =>
                        Math.max(previous, event.nativeEvent.layout.width),
                      )
                    }
                    style={{
                      alignSelf: "flex-start",
                      color: "#ececec",
                      fontFamily: "Inter_400Regular",
                      fontSize: 12,
                      lineHeight: 16,
                      fontWeight: "400",
                    }}
                  >
                    {person.name}
                  </Text>
                  <Text
                    onLayout={(event) =>
                      setMemberWidth((previous) =>
                        Math.max(previous, event.nativeEvent.layout.width),
                      )
                    }
                    style={{
                      alignSelf: "flex-start",
                      color: "#b3b3b3",
                      fontFamily: "Inter_400Regular",
                      fontSize: 12,
                      lineHeight: 16,
                      fontWeight: "400",
                    }}
                  >
                    {person.membershipRole === "admin"
                      ? "Admin"
                      : (person.vendorRole?.replaceAll("_", " ") ??
                        "Company member")}
                    {person.userId === task.assigneeUserId ? " · current" : ""}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            {options.data?.people.length === 0 ? (
              <Text style={{ color: "#a3a3a3" }}>
                No available company members.
              </Text>
            ) : null}
          </>
        ) : task.status === "completed" ? (
          <Text style={{ color: "#ececec" }}>
            {task.gateHopper?.completionNote ??
              task.completionResolution ??
              "No resolution was recorded for this earlier task."}
          </Text>
        ) : (
          <>
            <TextInput
              accessibilityLabel="Resolution"
              multiline
              maxLength={2000}
              editable={!busy && !saved}
              value={resolution}
              onChangeText={setResolution}
              placeholder="What was done to resolve this task?"
              placeholderTextColor="#a3a3a3"
              style={{
                height: 82,
                minHeight: 82,
                marginTop: -5,
                borderColor: primary,
                borderWidth: 1,
                borderRadius: 6,
                color: "#ececec",
                fontFamily: "Inter_400Regular",
                fontSize: width <= 600 ? 16 : 13,
                lineHeight: 20,
                backgroundColor: "#303034",
                paddingVertical: 10,
                paddingHorizontal: 12,
                textAlignVertical: "top",
              }}
            />
            {task.gateHopper &&
            gateOptions.data &&
            !gateOptions.data.canComplete ? (
              <Text style={{ color: "#a3a3a3" }}>
                Start your shift to complete tasks.
              </Text>
            ) : null}
            <TogglePillButton
              height={36}
              accessibilityLabel={`${saved ? "Retry saved completion" : "Save resolution & complete"} ${task.title}`}
              disabled={
                busy ||
                (!saved &&
                  (!resolution.trim() ||
                    (!!task.gateHopper && !gateOptions.data?.canComplete)))
              }
              onPress={() => (saved ? void send(saved) : complete())}
            >
              {saved ? "Retry saved completion" : "Save resolution & complete"}
            </TogglePillButton>
          </>
        )}
        {error ? (
          <Text accessibilityRole="alert" style={{ color: "#fca5a5" }}>
            {error}
          </Text>
        ) : null}
        {saved && mode === "assign"
          ? button("Retry saved request", () => void send(saved))
          : null}
      </TaskActionPopover>
    </>
  );
}
