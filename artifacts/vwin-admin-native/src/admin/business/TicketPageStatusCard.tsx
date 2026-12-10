import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { finalizeTicketLaborAttempt } from "../../../../../lib/api-zod/src/ticket-labor-finalization";
import { createOperationId, useAdmin } from "../../shared/context";
import { readableError } from "../../shared/api";
import { useCachedRemote } from "../../shared/data";
import { Card, Icon, Notice } from "../../shared/ui";
import { VwinPill } from "./vwinControls";
import type { RecordData } from "./model";

const FUTURE = "#616161";
const SUCCESS = "#16a34a";
const STEPS = [
  { key: "initiated", label: "Initiated" },
  { key: "in_progress", label: "In Progress" },
  { key: "completed", label: "Completed" },
  { key: "submitted", label: "Submitted" },
  { key: "approved", label: "Approval 1" },
  { key: "funds_dispersed", label: "Approval 3" },
];

const lifecycleLabel: Record<string, string> = {
  pending_arrival: "pending arrival",
  en_route: "en route",
  on_location: "on location",
  on_site: "on site",
  off_site: "off site",
  completed: "completed",
};

export function ticketStatusStepIndex(status: string) {
  if (!status) return -1;
  switch (status) {
    case "draft":
    case "initiated":
    case "awaiting_acceptance":
    case "denied":
      return 0;
    case "in_progress":
      return 1;
    case "pending_review":
    case "completed":
      return 2;
    case "submitted":
    case "kicked_back":
      return 3;
    case "approved":
    case "awaiting_payment":
      return 4;
    case "funds_dispersed":
      return 5;
    case "cancelled":
      return -1;
    default:
      return 0;
  }
}

export default function TicketPageStatusCard({ id }: { id: number }) {
  const { api, brand } = useAdmin();
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  if (!Number.isInteger(id) || id < 1) return <Notice>This ticket link is not valid.</Notice>;
  const row = ticket.data;
  const status = String(row?.status ?? "");
  const lifecycle = String(row?.lifecycleState ?? "");
  return (
    <Card
      title="Ticket status"
      testID="ticket-page-status"
      actions={
        row ? (
          <FreezeTicket
            id={id}
            updatedAt={String(row.updatedAt ?? "")}
            canFinalize={row.viewerCanFinalizeLabor === true}
            onSaved={ticket.reload}
          />
        ) : null
      }
    >
      {ticket.error && !row ? <Notice>{ticket.error}</Notice> : null}
      <StatusStepper status={status} brand={brand.primary || "#f59e0b"} />
      <Text style={styles.lifecycle} testID="ticket-field-lifecycle">
        {lifecycle ? `Field phase: ${lifecycleLabel[lifecycle] ?? lifecycle.replace(/_/g, " ")}` : "Field phase: —"}
      </Text>
    </Card>
  );
}

function StatusStepper({ status, brand }: { status: string; brand: string }) {
  const activeIndex = ticketStatusStepIndex(status);
  const [hovered, setHovered] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const narrow = width > 0 && width < 320;
  const cancelled = status === "cancelled";
  const kickedBack = status === "kicked_back";
  const paid = status === "funds_dispersed";
  const color = paid ? SUCCESS : brand;
  const steps = STEPS.map((step, index) =>
    status === "awaiting_payment" && index === 4 ? { ...step, label: "Approval 2" } : step,
  );
  const captionIndex = hovered ?? Math.max(activeIndex, 0);
  return (
    <View testID="ticket-status-stepper" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.steps}>
        {steps.map((step, index) => {
          const current = !cancelled && index === activeIndex;
          const done = !cancelled && index < activeIndex;
          const error = current && kickedBack;
          const active = !cancelled && !error && (paid || done || current);
          const line = paid || (!cancelled && index <= activeIndex) ? color : cancelled ? "#d1d5db" : FUTURE;
          const nextLine = paid || (!cancelled && index + 1 <= activeIndex) ? color : cancelled ? "#d1d5db" : FUTURE;
          return (
            <Pressable
              key={step.key}
              accessibilityRole="image"
              accessibilityLabel={step.label}
              accessibilityState={{ selected: current }}
              onHoverIn={() => setHovered(index)}
              onHoverOut={() => setHovered(null)}
              style={styles.step}
            >
              {index > 0 ? <View style={[styles.line, styles.lineLeft, { backgroundColor: line }]} /> : null}
              {index < steps.length - 1 ? <View style={[styles.line, styles.lineRight, { backgroundColor: nextLine }]} /> : null}
              <View
                style={[
                  styles.dot,
                  active && { backgroundColor: color, borderColor: color },
                  error && styles.dotError,
                  cancelled && styles.dotCancelled,
                  !active && !error && !cancelled && styles.dotFuture,
                  current && narrow && { borderColor: color, borderWidth: 3 },
                ]}
              >
                {active ? <View style={styles.gloss} /> : null}
                {paid || done ? (
                  <Icon name="check" size={14} color="#ffffff" />
                ) : error ? (
                  <Icon name="alert-triangle" size={12} color="#ffffff" />
                ) : cancelled ? (
                  <Icon name="ban" size={12} color="#cccccc" />
                ) : current ? (
                  <View style={styles.current} />
                ) : null}
              </View>
              {!narrow ? (
                <Text
                  style={[
                    styles.label,
                    { color: cancelled ? "#9ca3af" : error ? "#b91c1c" : active ? color : FUTURE },
                    (current || error) && styles.labelCurrent,
                  ]}
                >
                  {step.label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {narrow && steps[captionIndex] ? (
        <Text style={[styles.caption, { color: hovered != null ? "#ffffff" : kickedBack ? "#b91c1c" : color }]}>
          Step {captionIndex + 1} of {steps.length}: {steps[captionIndex].label}
        </Text>
      ) : null}
      {kickedBack ? <Text style={styles.noteError}>Sent back for review</Text> : null}
      {cancelled ? <Text style={styles.noteMuted}>Cancelled</Text> : null}
    </View>
  );
}

function FreezeTicket({
  id,
  updatedAt,
  canFinalize,
  onSaved,
}: {
  id: number;
  updatedAt: string;
  canFinalize: boolean;
  onSaved: () => void;
}) {
  const { api, identity } = useAdmin();
  const [attempt, setAttempt] = useState<{ operationId: string; expectedUpdatedAt: string } | null>(null);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  if (!canFinalize && !attempt && !message) return null;
  async function save() {
    if (busy) return;
    setBusy(true);
    let posted = false;
    const command = attempt;
    try {
      const retained = command ?? {
        operationId: await createOperationId(),
        expectedUpdatedAt: updatedAt,
      };
      setAttempt(retained);
      await finalizeTicketLaborAttempt(
        id,
        identity.userId,
        retained,
        (path, body) => {
          if (body) posted = true;
          return body ? api.post("/api" + path, body) : api.get("/api" + path);
        },
        () => true,
      );
      setAttempt(null);
      setReview(false);
      setSaved(true);
      setMessage("Recorded labor totals saved and frozen.");
      onSaved();
    } catch (error) {
      const status = (error as { status?: number }).status ?? 0;
      if (posted && [400, 409].includes(status)) {
        setAttempt(null);
        setReview(false);
        setMessage("The ticket changed. Refresh and review before trying again.");
        onSaved();
      } else if (!posted && !command) setMessage("Could not save the request. No change was sent.");
      else setMessage(readableError(error, "Result unresolved. Check the same request before retrying."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.freeze}>
      {message ? <Text style={styles.freezeMessage}>{message}</Text> : null}
      {attempt ? (
        <VwinPill disabled={busy} onPress={() => void save()}>Check saved request</VwinPill>
      ) : canFinalize && !saved ? (
        <VwinPill disabled={busy} onPress={() => (review ? void save() : setReview(true))}>
          {review ? "Confirm freeze" : "Freeze ticket for review"}
        </VwinPill>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: "row", alignItems: "flex-start" },
  step: { flex: 1, alignItems: "center", minWidth: 0, paddingTop: 0 },
  line: { position: "absolute", top: 11, height: 2 },
  lineLeft: { left: 0, right: "50%", marginRight: 12 },
  lineRight: { left: "50%", right: 0, marginLeft: 12 },
  dot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    zIndex: 1,
  },
  gloss: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 12,
    backgroundColor: "rgba(255,255,255,0.5)",
  },
  dotFuture: { backgroundColor: "#ffffff", borderColor: FUTURE },
  dotError: { backgroundColor: "#b91c1c", borderColor: "#b91c1c" },
  dotCancelled: { backgroundColor: "#454545", borderColor: "#454545" },
  current: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#ffffff" },
  label: { marginTop: 8, textAlign: "center", fontSize: 11, lineHeight: 14 },
  labelCurrent: { fontWeight: "700" },
  caption: { marginTop: 8, textAlign: "center", fontSize: 12, fontWeight: "700" },
  lifecycle: { marginTop: 12, textAlign: "center", color: "#b3b3b3", fontSize: 14 },
  noteError: { marginTop: 8, textAlign: "center", color: "#b91c1c", fontSize: 12, fontWeight: "700" },
  noteMuted: { marginTop: 8, textAlign: "center", color: "#9ca3af", fontSize: 12, fontWeight: "700" },
  freeze: { alignItems: "flex-end", gap: 6, maxWidth: 220 },
  freezeMessage: { color: "#ececec", fontSize: 13 },
});
