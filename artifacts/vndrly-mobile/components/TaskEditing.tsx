import * as Crypto from "expo-crypto";
import React, { useEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod/v4";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  captureAuthScope,
  isAuthScopeCurrent,
  subscribeToken,
  subscribeUser,
} from "@/lib/auth";
import { localMeetingTime } from "@/lib/meeting-scheduling";
import {
  editableTaskSchema,
  taskEditAttemptSchema,
  executeTaskEdit,
  taskEditFingerprintValues,
  TaskEditConflict,
  type TaskEditAttempt,
} from "@/lib/task-editing";
import TogglePillButton from "./TogglePillButton";
const digest = (value: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value);
const peopleSchema = z.array(
  z.object({
    id: z.number().int().positive(),
    displayName: z.string(),
    sameCompany: z.boolean(),
  }),
);
export default function TaskEditing({
  taskId,
  onSaved,
}: {
  taskId: string;
  onSaved?: () => Promise<unknown>;
}) {
  const { user } = useAuth();
  const { t } = useTranslation(),
    [opened, setOpened] = useState(false);
  const key = JSON.stringify([
    user?.id,
    user?.activeMembershipId,
    user?.role,
    user?.availableMemberships?.map((m) => [m.id, m.role]),
    user?.vendorRole,
    user?.vendorId,
    user?.partnerId,
    captureAuthScope().generation,
    taskId,
  ]);
  return user ? (
    <View>
      <TogglePillButton color="blue" onPress={() => setOpened(true)}>
        {t("taskEditing.heading")}
      </TogglePillButton>
      {opened ? (
        <Editor
          key={key}
          taskId={taskId}
          actorId={user.id}
          storageKey={`task-edit:${JSON.stringify([user.id, user.activeMembershipId, user.role, user.vendorRole, user.vendorId, user.partnerId, taskId])}`}
          onSaved={onSaved}
        />
      ) : null}
    </View>
  ) : null;
}
function Editor({
  taskId,
  actorId,
  storageKey,
  onSaved,
}: {
  taskId: string;
  actorId: number;
  storageKey: string;
  onSaved?: () => Promise<unknown>;
}) {
  const timezone = useRef(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const { t } = useTranslation(),
    scope = useRef(captureAuthScope()),
    mounted = useRef(true),
    sending = useRef(false);
  const current = () => mounted.current && isAuthScopeCurrent(scope.current);
  const [task, setTask] = useState<z.infer<typeof editableTaskSchema> | null>(
      null,
    ),
    [people, setPeople] = useState<z.infer<typeof peopleSchema>>([]);
  const [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [date, setDate] = useState(""),
    [time, setTime] = useState(""),
    [assignee, setAssignee] = useState<number | null>(null);
  const [priority, setPriority] =
      useState<z.infer<typeof editableTaskSchema>["priority"]>("normal"),
    [status, setStatus] =
      useState<z.infer<typeof editableTaskSchema>["status"]>("open");
  const [attempt, setAttempt] = useState<TaskEditAttempt | null>(null),
    [reviewed, setReviewed] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false),
    [sent, setSent] = useState(false);
  const [journalBlocked, setJournalBlocked] = useState(false);
  const request = (path: string, method: "GET" | "PATCH", body?: unknown) =>
    apiFetch(
      path,
      { method, ...(body ? { body: JSON.stringify(body) } : {}) },
      scope.current,
    );
  async function load() {
    const raw = await request(`/api/work-hub/tasks/${taskId}/edit`, "GET");
    const snapshot = z
      .object({ task: editableTaskSchema, canEdit: z.literal(true) })
      .parse(raw);
    if (snapshot.task.id !== taskId) throw Error("context_changed");
    const choices = peopleSchema
      .parse(await apiFetch("/api/work-hub/people", undefined, scope.current))
      .filter((p) => p.sameCompany);
    if (!current()) return;
    setTask(snapshot.task);
    setPeople(choices);
    setTitle(snapshot.task.title);
    setDescription(snapshot.task.description ?? "");
    setAssignee(snapshot.task.assigneeUserId);
    setPriority(snapshot.task.priority);
    setStatus(snapshot.task.status);
    const due = snapshot.task.dueAt ? new Date(snapshot.task.dueAt) : null;
    setDate(
      due
        ? `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`
        : "",
    );
    setTime(
      due
        ? `${String(due.getHours()).padStart(2, "0")}:${String(due.getMinutes()).padStart(2, "0")}`
        : "",
    );
  }
  useEffect(() => {
    mounted.current = true;
    void (async () => {
      try {
        const stored = await AsyncStorage.getItem(storageKey);
        if (!current()) return;
        if (stored) {
          setJournalBlocked(true);
          const held = taskEditAttemptSchema.parse(JSON.parse(stored));
          if (
            (await digest(taskEditFingerprintValues(held))) !== held.fingerprint
          )
            throw Error("invalid_attempt");
          if (!current()) return;
          if (held.actorUserId !== actorId || held.taskId !== taskId)
            throw Error("context_changed");
          setJournalBlocked(false);
          setAttempt(held);
          setReviewed(true);
          setSent(true);
          setMessage(t("taskEditing.unknown"));
        }
        await load();
      } catch {
        if (current()) setMessage(t("taskEditing.unavailable"));
      }
    })();
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const invalidate = () => {
      if (!isAuthScopeCurrent(scope.current)) {
        setTask(null);
        setPeople([]);
        setAttempt(null);
        setTitle("");
        setDescription("");
        setReviewed(false);
        setMessage(t("taskEditing.unavailable"));
      }
    };
    const token = subscribeToken(invalidate),
      user = subscribeUser(invalidate);
    return () => {
      token();
      user();
    };
  }, []);
  const disabled = busy || attempt !== null;
  async function review() {
    if (!task || disabled || sending.current || !current()) return;
    sending.current = true;
    setBusy(true);
    try {
      const dueAt = date || time ? localMeetingTime(date, time) : null;
      const held = taskEditAttemptSchema.parse({
        actorUserId: actorId,
        taskId,
        fingerprint: "0".repeat(64),
        body: {
          operationId: Crypto.randomUUID(),
          owner: { type: task.ownerOrgType, id: task.ownerOrgId },
          context: { kind: "organization", id: task.ownerOrgId },
          expectedVersion: task.version,
          payload: {
            title,
            description: description || null,
            assigneeUserId: assignee,
            dueAt,
            priority,
            status,
          },
        },
      });
      held.fingerprint = await digest(taskEditFingerprintValues(held));
      if (!current()) return;
      setAttempt(held);
      setReviewed(true);
      setMessage("");
    } catch {
      if (current()) setMessage(t("taskEditing.invalid"));
    } finally {
      sending.current = false;
      if (current()) setBusy(false);
    }
  }
  async function save() {
    if (!attempt || sending.current || !current()) return;
    sending.current = true;
    setBusy(true);
    setSent(true);
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(attempt));
      if (!current()) return;
      await executeTaskEdit(attempt, request, current, digest);
      if (!current()) return;
      setAttempt(null);
      setReviewed(false);
      setTask(null);
      setMessage(t("taskEditing.saved"));
      try {
        await AsyncStorage.removeItem(storageKey);
        if (!current()) return;
        await load();
        if (current()) await onSaved?.();
      } catch {
        if (current()) {
          setTask(null);
          setMessage(t("taskEditing.savedRefresh"));
        }
      }
    } catch (error) {
      if (current()) {
        setConflict(error instanceof TaskEditConflict);
        setMessage(
          error instanceof TaskEditConflict
            ? t("taskEditing.conflict")
            : t("taskEditing.unknown"),
        );
      }
    } finally {
      sending.current = false;
      if (current()) setBusy(false);
    }
  }
  if (!task && !attempt)
    return (
      <View>
        <Text>{message}</Text>
        <TogglePillButton
          color="blue"
          disabled={journalBlocked}
          onPress={() =>
            void load().catch(() => {
              if (current()) setMessage(t("taskEditing.unavailable"));
            })
          }
        >
          {t("taskEditing.refresh")}
        </TogglePillButton>
      </View>
    );
  return (
    <View style={{ padding: 12, gap: 8 }}>
      <Text>{t("taskEditing.heading")}</Text>
      <TextInput
        accessibilityLabel={t("taskEditing.title")}
        editable={!disabled}
        value={title}
        onChangeText={setTitle}
      />
      <TextInput
        accessibilityLabel={t("taskEditing.description")}
        editable={!disabled}
        value={description}
        onChangeText={setDescription}
        multiline
      />
      <Text>
        {t("taskEditing.due")} ·{" "}
        {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </Text>
      <TextInput
        accessibilityLabel={t("taskEditing.date")}
        editable={!disabled}
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
      />
      <TextInput
        accessibilityLabel={t("taskEditing.time")}
        editable={!disabled}
        value={time}
        onChangeText={setTime}
        placeholder="HH:MM"
      />
      <Text>{t("taskEditing.assignee")}</Text>
      <TogglePillButton
        color={assignee === null ? "green" : "blue"}
        disabled={disabled}
        onPress={() => setAssignee(null)}
      >
        {t("taskEditing.unassigned")}
      </TogglePillButton>
      {people.map((p) => (
        <TogglePillButton
          key={p.id}
          color={assignee === p.id ? "green" : "blue"}
          disabled={disabled}
          onPress={() => setAssignee(p.id)}
        >
          {p.displayName}
        </TogglePillButton>
      ))}
      <Text>{t("taskEditing.priority")}</Text>
      {(["low", "normal", "high", "urgent"] as const).map((v) => (
        <TogglePillButton
          key={v}
          disabled={disabled}
          color={priority === v ? "green" : "blue"}
          onPress={() => setPriority(v)}
        >
          {t(`taskEditing.${v}`)}
        </TogglePillButton>
      ))}
      <Text>{t("taskEditing.status")}</Text>
      {(["open", "in_progress", "completed", "cancelled"] as const).map((v) => (
        <TogglePillButton
          key={v}
          disabled={disabled}
          color={status === v ? "green" : "blue"}
          onPress={() => setStatus(v)}
        >
          {t(`taskEditing.${v}`)}
        </TogglePillButton>
      ))}
      {reviewed && attempt ? (
        <View>
          <Text>
            {attempt.body.payload.title} ·{" "}
            {attempt.body.payload.assigneeUserId === null ? t("taskEditing.unassigned") : (people.find((p) => p.id === attempt.body.payload.assigneeUserId)
              ?.displayName ?? t("taskEditing.savedAssigneeUnavailable"))}{" "}
            ·{" "}
            {attempt.body.payload.dueAt
              ? new Date(attempt.body.payload.dueAt).toLocaleString(undefined, {
                  timeZone: timezone.current,
                }) +
                " " +
                timezone.current
              : t("taskEditing.noDue")}
          </Text>
          <Text>
            {attempt.body.payload.description} ·{" "}
            {t(`taskEditing.${attempt.body.payload.priority}`)} ·{" "}
            {t(`taskEditing.${attempt.body.payload.status}`)}
          </Text>
          <TogglePillButton
            color="green"
            disabled={busy || conflict}
            onPress={() => void save()}
          >
            {message ? t("taskEditing.retry") : t("taskEditing.save")}
          </TogglePillButton>
          {!sent || conflict ? (
            <TogglePillButton
              color="blue"
              disabled={busy}
              onPress={() => {
                void (async () => {
                  if (conflict) await AsyncStorage.removeItem(storageKey);
                  if (!current()) return;
                  setAttempt(null);
                  setReviewed(false);
                  setSent(false);
                  setConflict(false);
                  setTask(null);
                  await load();
                })().catch(() => {
                  if (current()) setMessage(t("taskEditing.unavailable"));
                });
              }}
            >
              {t("taskEditing.refresh")}
            </TogglePillButton>
          ) : null}
        </View>
      ) : (
        <TogglePillButton
          color="blue"
          disabled={busy || !task}
          onPress={() => void review()}
        >
          {t("taskEditing.review")}
        </TogglePillButton>
      )}
      <Text>{message}</Text>
    </View>
  );
}
