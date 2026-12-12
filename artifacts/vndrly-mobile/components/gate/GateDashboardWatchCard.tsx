import {staffGroups,type LiveCoverage} from "@/lib/gate-live-map";
import {sortGateMapStaff} from "@/lib/gate-map-staff-sort";
import GateFormNotice from "./GateFormNotice";
import React, { useEffect, useRef, useState } from "react";
import { Animated, Linking, ScrollView, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as Crypto from "expo-crypto";
import type { ChangeOverState, GateStaffingAlert, GateWatchTimeline, ShiftNotesResponse } from "@workspace/gate-booth";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { useGateStaffingAlerts } from "@/hooks/use-gate-staffing-alerts";
import { apiFetch } from "@/lib/api";
import { changeOverRequest } from "@/lib/change-over-api";
import GateDashboardAssumeWatchFlow from "./GateDashboardAssumeWatchFlow";
import { gateDashboardCardTitle, gateDashboardTitleIcon, useGateDashboardRow } from "./gate-dashboard-density";
import { useRowPulse } from "./gate-dashboard-row-pulse";

type Watch = { userId: number; name: string; stationId: string; siteName: string; gateName: string; startedAt: string; watchId?: string | null; canManage?: boolean };
type AdminCommand = { stationId: string; body: { operationId: string; expectedShiftId: string; action: "assume" | "assign"; targetMembershipId?: number } };
type ScheduledWatch = { id: string; assignmentId: string; version: number; title: string; startsAt: string; endsAt: string; timezone: string; siteName: string; gateName: string; stationId: string; siteId: number; scheduler: { userId: number; name: string; profileHref: string | null }; response: "pending" | "confirmed" | "conflict"; escalated: boolean };
type ScheduleCommand = { shiftId: string; body: { operationId: string; assignmentId: string; expectedVersion: number; response: "confirm" | "conflict"; reason?: string } };
type Contact = { userId: number; name: string; phone?: string | null; email?: string | null; pickupShifts?: boolean; onCall?: boolean };
type Icon = React.ComponentProps<typeof Feather>["name"];

const muted = { color: "#b3b3b3", fontSize: 13 } as const;
const strong = { color: "#ececec", fontSize: 13, fontWeight: "700" } as const;
function TextAction({ label, onPress, disabled = false, active = false, small = false, bare = false, bold = false }: { label: string; onPress: () => void; disabled?: boolean; active?: boolean; small?: boolean; bare?: boolean; bold?: boolean }) {
  const row = useGateDashboardRow();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ minHeight: bare ? 0 : small ? 30 : row.minHeight, justifyContent: "center", flexShrink: 0, opacity: disabled ? 0.5 : 1 }}>
    <Text style={{ color: active ? "#22c55e" : "#a3a3a3", fontSize: small ? 12 : 13, fontWeight: bold ? "bold" : "600" }}>{label}</Text>
  </Pressable>;
}

function Disclosure({ icon, title, value, open, onToggle, extra, pulseKey, pulseValue, detailGap = 8, tight, onCallChevron, children }: { icon: Icon; title: string; value?: string | number; open: boolean; onToggle: () => void; extra?: React.ReactNode; pulseKey?: string; pulseValue?: string | number; detailGap?: number; tight?: boolean; onCallChevron?: boolean; children: React.ReactNode }) {
  const { primary } = useColors();
  const row = useGateDashboardRow();
  const background = useRowPulse(pulseKey, pulseValue, primary);
  return <View>
    {tight ? <View style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a", marginBottom: 0 }} /> : null}
    <Animated.View style={{ backgroundColor: background }}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} onPress={onToggle} style={{ minHeight: tight ? 40 : row.minHeight, borderTopWidth: tight ? 0 : 1, borderTopColor: "#3a3a3a", marginTop: tight ? 0 : undefined, flexDirection: "row", alignItems: "center", gap: 11 }}>
        <Feather name={icon} size={19} color={primary} />
        <Text style={{ color: "#ececec", fontSize: 14, fontWeight: "600", flexShrink: 1 }}>{title}</Text>
        <View style={{ flex: 1 }} />
        {extra}
        {value !== undefined && <Text numberOfLines={1} style={{ color: "#b3b3b3", fontSize: 12, flexShrink: 1 }}>{value}</Text>}
        {onCallChevron ? <Feather name={open ? "chevron-down" : "chevron-right"} size={16} color="#aaa" /> : <Text style={{ color: "#a3a3a3", fontSize: 20, lineHeight: tight ? 20 : undefined, includeFontPadding: tight ? false : undefined, transform: open ? [{ rotate: "90deg" }] : undefined }}>›</Text>}
      </Pressable>
    </Animated.View>
    {open && <View style={{ paddingLeft: 30, paddingBottom: tight ? 0 : 12, gap: detailGap }}>{children}</View>}
  </View>;
}

function StaffingContacts({ alertId, es }: { alertId: string; es: boolean }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const contacts = useQuery({
    queryKey: ["gate-staffing-contacts", user?.id, user?.activeMembershipId, user?.vendorId, alertId],
    enabled: open, retry: false, refetchInterval: open ? 30000 : false,
    queryFn: () => apiFetch<{ people: Contact[] }>(`/api/gate-staffing-alerts/${encodeURIComponent(alertId)}/contacts`),
  });
  const link = (label: string, url: string) => <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(url)}><Text style={{ color: "#fff", textDecorationLine: "underline" }}>{label}</Text></Pressable>;
  return <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.2)", paddingTop: 12 }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)}><Text style={{ color: "#fff", fontWeight: "600" }}>{es ? "Contactos para cubrir el turno" : "Coverage contacts"}</Text></Pressable>
    {open && <View style={{ marginTop: 8, gap: 8 }}>
      {contacts.isPending && <></>}{!!contacts.isError && <GateFormNotice message={es ? "No se pudieron cargar los contactos para cubrir el turno." : "Coverage contacts could not be loaded."} />}
      {contacts.data && <>
        <Text style={{ color: "#fff", fontSize: 12 }}>{es ? "En verde: quiere turnos extra." : "Green: wants extra shifts."}</Text>
        {contacts.data.people.map(person => <View key={person.userId} style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", backgroundColor: "#242426", padding: 12 }}>
          <View><Text style={{ color: person.pickupShifts ? "#4ade80" : "#f8fafc", fontWeight: "700" }}>{person.name}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{person.pickupShifts && <Text style={{ color: "#4ade80", fontSize: 12 }}>{es ? "Turno extra" : "Pickup Shift"}</Text>}{person.onCall && <Text style={{ color: "#f8fafc", fontSize: 12 }}>On Call</Text>}</View>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{person.phone && link(es ? "Llamar" : "Call", `tel:${person.phone}`)}{person.email && link(es ? "Correo" : "Email", `mailto:${person.email}`)}</View>
        </View>)}
        {!contacts.data.people.length && <></>}
      </>}
    </View>}
  </View>;
}

function StaffingAlertCard({ alert, paused, showContacts, es }: { alert: GateStaffingAlert; paused: boolean; showContacts: boolean; es: boolean }) {
  const c = (en: string, spanish: string) => es ? spanish : en;
  const held = paused || alert.notificationsPaused;
  const critical = alert.severity === "critical";
  const pulse = !held && critical && alert.status === "open";
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!pulse) { opacity.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([Animated.timing(opacity, { toValue: 0.5, duration: 1000, useNativeDriver: true }), Animated.timing(opacity, { toValue: 1, duration: 1000, useNativeDriver: true })]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const time = (value: string) => new Date(value).toLocaleString(es ? "es" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: alert.timezone });
  const text = { color: held ? "#ececec" : "#fff", fontSize: 14 } as const;
  return <Animated.View testID={`staffing-alert-${alert.id}`} style={{ opacity, borderRadius: 8, borderWidth: 2, padding: 16, borderColor: held ? "rgba(236,236,236,0.2)" : critical ? "#ef4444" : "#f59e0b", backgroundColor: held ? "transparent" : critical ? "#450a0a" : "#451a03" }}>
    <Text style={[text, { fontWeight: "700" }]}>{held ? c("Recorded staffing · notifications paused", "Personal registrado · notificaciones pausadas") : critical ? c("Critical coverage gap", "Falta crítica de cobertura") : c("Upcoming staffing warning", "Aviso de personal próximo")}</Text>
    <Text style={[text, { fontWeight: "700", marginTop: 4 }]}>{alert.title}</Text>
    <Text style={text}>{alert.siteName} · {alert.gateName}</Text>
    <Text style={text}>{time(alert.startsAt)} — {time(alert.endsAt)} · {alert.timezone}</Text>
    <Text style={[text, { marginTop: 8 }]}>{critical
      ? c(`${alert.actualCount} of ${alert.requiredCount} required gatekeepers are on watch. ${Math.max(0, alert.requiredCount - alert.actualCount)} more needed.`, `${alert.actualCount} de ${alert.requiredCount} guardias requeridos están de vigilancia. Faltan ${Math.max(0, alert.requiredCount - alert.actualCount)}.`)
      : alert.kind === "watch_radar" ? c("No one is assigned. Arrange coverage before this watch starts.", "No hay nadie asignado. Organiza la cobertura antes de que comience esta guardia.") : c("This scheduled watch still needs confirmation.", "Esta guardia programada aún necesita confirmación.")}</Text>
    {alert.status === "acknowledged" && <View style={{ marginTop: 8 }}>
      <Text style={[text, { fontWeight: "600" }]}>{c(`Acknowledged by ${alert.acknowledgedBy?.name ?? "a company admin"}`, `Reconocido por ${alert.acknowledgedBy?.name ?? "un administrador"}`)}{alert.acknowledgedAt ? ` · ${time(alert.acknowledgedAt)}` : ""}</Text>
      <Text style={text}>{c("Reminders stopped for everyone. Coverage is still unresolved.", "Se detuvieron los recordatorios para todos. La cobertura sigue pendiente.")}</Text>
    </View>}
    {!held && <Text style={[text, { marginTop: 8 }]}>{c("Assigning someone does not restore coverage. A saved active watch is required.", "Asignar a alguien no restablece la cobertura. Se requiere una guardia activa guardada.")}</Text>}
    <Pressable accessibilityRole="link" onPress={() => router.push(alert.href as never)} style={{ marginTop: 12, alignSelf: "flex-start" }}><Text style={[text, { fontWeight: "600", textDecorationLine: "underline" }]}>{c("Open staffing calendar", "Abrir calendario de personal")}</Text></Pressable>
    {showContacts && <StaffingContacts key={alert.id} alertId={alert.id} es={es} />}
  </Animated.View>;
}

function MyWatchSchedule({ open, onToggle, es, prepare }: { open: boolean; onToggle: () => void; es: boolean; prepare?: React.ReactNode }) {
  const { user } = useAuth();
  const { primary } = useColors();
  const cache = useQueryClient();
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [now, setNow] = useState(Date.now());
  const [conflict, setConflict] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<ScheduleCommand | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [scheduler, setScheduler] = useState<string | null>(null);
  const lock = useRef(false), alive = useRef(true);
  useEffect(() => { alive.current = true; const timer = setInterval(() => setNow(Date.now()), 60000); return () => { alive.current = false; clearInterval(timer); }; }, []);
  const schedule = useQuery({ queryKey: ["gate-my-scheduled-watches", user?.id, user?.activeMembershipId, user?.vendorId, user?.partnerId], queryFn: () => changeOverRequest<{ watches: ScheduledWatch[] }>("/my-scheduled-watches"), retry: false, refetchInterval: 30000 });
  const watches = schedule.data?.watches ?? [], upcoming = watches.filter(w => Date.parse(w.startsAt) >= now).length;
  const time = (watch: ScheduledWatch, value = watch.startsAt) => `${new Date(value).toLocaleString(es ? "es" : "en-US", { timeZone: watch.timezone, dateStyle: "medium", timeStyle: "short" })} (${watch.timezone})`;
  const respond = async (command: ScheduleCommand) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setPending(command); setMessage("");
    try {
      const receipt = await changeOverRequest<{ response: string; escalated: boolean; notifiedCount: number }>(`/my-scheduled-watches/${command.shiftId}/response`, command.body);
      if (!alive.current) return;
      setPending(null); setConflict(null); setReason("");
      setMessage(!receipt.notifiedCount ? c("Response saved. No current scheduler recipient was available.", "Respuesta guardada. No había un programador actual disponible para notificar.") : receipt.response === "confirm" ? c("Watch confirmed. Scheduler notified.", "Guardia confirmada. Se notificó al programador.") : receipt.escalated ? c("Conflict recorded. Scheduler and office/admin notified for urgent coverage.", "Conflicto registrado. Se notificó al programador y a oficina/administración para cubrir la guardia urgente.") : c("Conflict recorded. Scheduler notified; your assignment remains listed.", "Conflicto registrado. Se notificó al programador; tu asignación sigue en la lista."));
      await cache.invalidateQueries({ queryKey: ["gate-my-scheduled-watches"] });
    } catch (error) {
      if (!alive.current) return;
      if ((error as { status?: number }).status && Number((error as { status?: number }).status) < 500) { setPending(null); void schedule.refetch(); }
      setMessage(error instanceof Error ? error.message : c("Response not confirmed. Retry the saved response.", "Respuesta sin confirmar. Reintenta la respuesta guardada."));
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const commandFor = (w: ScheduledWatch, response: "confirm" | "conflict"): ScheduleCommand => ({ shiftId: w.id, body: { operationId: Crypto.randomUUID(), assignmentId: w.assignmentId, expectedVersion: w.version, response, ...(response === "conflict" ? { reason: reason.trim() } : {}) } });
  const contact = async (w: ScheduledWatch) => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      const result = await apiFetch<{ channel?: { id: string } }>("/api/work-hub/chats", { method: "POST", body: JSON.stringify({ recipientUserId: w.scheduler.userId }) });
      if (alive.current && result.channel?.id) router.push(`/work-hub/chat?channel=${encodeURIComponent(result.channel.id)}` as never);
    } catch { if (alive.current) setMessage(c("The supervisor conversation could not be opened.", "No se pudo abrir la conversación con el supervisor.")); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  };
  const separator = (text: string) => <Text style={{ color: text === "|" ? primary : "#b3b3b3" }}>{text}</Text>;
  return <Disclosure icon="clock" title={c("My Watch", "Mi guardia")} value={upcoming} extra={prepare} open={open} onToggle={onToggle} detailGap={0}>
    <ScrollView nestedScrollEnabled style={{ maxHeight: 430 }}>
      {!watches.length && !schedule.isPending ? <Text style={muted}>{c("No scheduled watches.", "Sin guardias programadas.")}</Text>
        : watches.map(w => <View key={w.assignmentId} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#414145" }}>
          <Text style={strong}>{w.siteName} · {w.gateName}</Text>
          <Text style={{ color: "#b3b3b3", fontSize: 12, marginVertical: 4 }}>{time(w)} — {time(w, w.endsAt)}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <TextAction label={w.scheduler.name} onPress={() => setScheduler(scheduler === w.assignmentId ? null : w.assignmentId)} />{separator("·")}
            <TextAction label={c("Confirm", "Confirmar")} disabled={busy || !!pending || w.response === "confirmed"} onPress={() => void respond(commandFor(w, "confirm"))} />{separator("|")}
            <TextAction label={c("Conflict", "Conflicto")} disabled={busy || !!pending} onPress={() => { setConflict(conflict === w.id ? null : w.id); setReason(""); }} />
            {w.response !== "pending" && <Text style={{ color: w.response === "conflict" ? "#f5bd63" : "#81c995", fontSize: 12 }}>{w.response === "confirmed" ? c("Confirmed", "Confirmada") : w.escalated ? c("Conflict · urgent coverage", "Conflicto · cobertura urgente") : c("Conflict · coverage needed", "Conflicto · necesita cobertura")}</Text>}
          </View>
          {scheduler === w.assignmentId && <View accessibilityLabel={c("Scheduled by", "Programado por")} style={{ borderWidth: 1, borderColor: primary, borderRadius: 12, backgroundColor: "#242426", padding: 12, gap: 4 }}>
            <Text style={strong}>{w.scheduler.name}</Text>
            {w.scheduler.profileHref && <TextAction label={c("Open supervisor profile", "Abrir perfil del supervisor")} onPress={() => router.push(w.scheduler.profileHref as never)} />}
            {w.scheduler.userId !== user?.id && <TextAction label={c("Message supervisor", "Enviar mensaje al supervisor")} disabled={busy} onPress={() => void contact(w)} />}
          </View>}
          {conflict === w.id && <View style={{ gap: 7, marginTop: 8 }}>
            <Text style={{ color: "#ececec", fontSize: 12 }}>{c("Scheduling conflict", "Conflicto de horario")}</Text>
            <TextInput accessibilityLabel={c("Scheduling conflict", "Conflicto de horario")} multiline maxLength={1000} editable={!busy && !pending} value={reason} onChangeText={setReason} placeholder={c("Brief reason; personal medical details are not needed.", "Motivo breve; no se necesitan detalles médicos personales.")} placeholderTextColor="#a3a3a3" style={{ minHeight: 65, padding: 8, backgroundColor: "#303034", color: "#ececec", borderWidth: 1, borderColor: primary, borderRadius: 7, textAlignVertical: "top" }} />
            <View style={{ alignSelf: "flex-end" }}><TextAction label={c("Report conflict", "Informar conflicto")} disabled={busy || !!pending || !reason.trim()} onPress={() => { if (reason.trim()) void respond(commandFor(w, "conflict")); }} /></View>
          </View>}
        </View>)}
      {!!message && <Text style={[muted, { paddingTop: 8 }]}>{message}</Text>}
      {pending && !busy && <TextAction label={c("Retry saved response", "Reintentar respuesta guardada")} onPress={() => void respond(pending)} />}
    </ScrollView>
  </Disclosure>;
}

export default function GateDashboardWatchCard({
  stationId,
  current,
  onAssume,
  onHandoff,
  onTurnover,
  assumeDisabled = false,
  liveScope,
  activityRows = false,
}: {
  stationId: string;
  current?: ChangeOverState | null;
  onAssume?: () => void;
  onHandoff?: () => void;
  onTurnover?: () => void;
  activityRows?: boolean;
  assumeDisabled?: boolean;
  liveScope?: string;
}) {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const cache = useQueryClient();
  const es = (i18n.language ?? "en").startsWith("es");
  const c = (en: string, spanish: string) => (es ? spanish : en);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (key: string) =>
    setOpen((value) => ({ ...value, [key]: !value[key] }));
  const [assignGate, setAssignGate] = useState<string | null>(null);
  const [assignWatchId, setAssignWatchId] = useState<string | null>(null);
  const [pendingAdmin, setPendingAdmin] = useState<AdminCommand | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminMessage, setAdminMessage] = useState("");
  const [assumeTarget, setAssumeTarget] = useState<Watch | null>(null);
  const [assumeOpen, setAssumeOpen] = useState(false);
  const [assumePending, setAssumePending] = useState(false);
  useEffect(() => {
    setAssignGate(null);
    setPendingAdmin(null);
    setAdminMessage("");
    setAssumeTarget(null);
    setAssumeOpen(false);
    setAssumePending(false);
  }, [user?.id, user?.activeMembershipId, user?.vendorId, user?.partnerId]);
  const staffing = useGateStaffingAlerts();
  const alerts = staffing.alerts.filter((alert) => alert.status !== "resolved");
  const membership = user?.availableMemberships?.find(
    (item) => item.id === user.activeMembershipId,
  );
  const showContacts =
    user?.role === "admin" ||
    membership?.role === "admin" ||
    user?.vendorRole === "office" ||
    user?.vendorRole === "both" ||
    user?.vendorRole === "gate_supervisor";
  const watches = useQuery({
    queryKey: [
      "gate-active-watches",
      user?.id,
      user?.activeMembershipId,
      user?.vendorId,
      user?.partnerId,
    ],
    queryFn: () => changeOverRequest<{ watches: Watch[] }>("/watches"),
    retry: false,
    refetchInterval: liveScope ? 5000 : 15000,
  });
  const watchRows = Array.isArray(watches.data?.watches)
    ? watches.data.watches
    : null;
  const watchRevision = watchRows
    ? JSON.stringify(
        watchRows
          .map(
            (watch) => `${watch.stationId}:${watch.userId}:${watch.startedAt}`,
          )
          .sort(),
      )
    : undefined;
  const standers = useQuery({
    queryKey: [
      "gate-watch-standers",
      user?.id,
      user?.activeMembershipId,
      assignGate,
    ],
    queryFn: () =>
      changeOverRequest<{
        operators: {
          userId: number;
          membershipId: number;
          name: string;
          companyName: string;
        }[];
      }>(`/${assignGate}/watch/standers`),
    enabled: Boolean(assignGate),
    retry: false,
    staleTime: 0,
  });
  const timeline = useQuery({
    queryKey: [
      "gate-watch-timeline",
      user?.id,
      user?.activeMembershipId,
      user?.vendorId,
      user?.partnerId,
    ],
    queryFn: () => changeOverRequest<GateWatchTimeline>("/watch-timeline"),
    retry: false,
    refetchInterval: 30000,
  });
  const notes = useQuery({
    queryKey: [
      "gate-recent-shift-notes",
      user?.id,
      user?.activeMembershipId,
      user?.vendorId,
      user?.partnerId,
      stationId,
    ],
    queryFn: () =>
      changeOverRequest<ShiftNotesResponse>(`/${stationId}/notes?limit=10`),
    enabled: Boolean(stationId && user?.id && open.notes),
    retry: false,
    staleTime: 0,
  });
  const ownsWatch = current?.shift?.operator_id === user?.id;
  const saved = async (receipt: { action: string; workerName: string }) => {
    setPendingAdmin(null);
    setAssignGate(null);
    setAdminMessage(
      receipt.action === "assume"
        ? c("You assumed the watch.", "Has asumido la vigilancia.")
        : c(
            `Assigned to ${receipt.workerName}. Notification queued.`,
            `Asignado a ${receipt.workerName}. Notificación en cola.`,
          ),
    );
    await Promise.all(
      [
        "gate-active-watches",
        "gate-watch-own-duty",
        "gate-watch-timeline",
        "change-over-state",
        "gate-recovery-operators",
        "work-hub-workforce",
        "gate-watch-standers",
      ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
    );
  };
  const administer = async (command: AdminCommand) => {
    if (adminBusy) return;
    setAdminBusy(true);
    setPendingAdmin(command);
    setAdminMessage("");
    try {
      await saved(
        await changeOverRequest<{ action: string; workerName: string }>(
          `/${command.stationId}/watch/admin`,
          command.body,
        ),
      );
    } catch (error) {
      if (
        (error as { status?: number }).status &&
        Number((error as { status?: number }).status) < 500
      ) {
        setPendingAdmin(null);
        void watches.refetch();
        if (assignGate) void standers.refetch();
      }
      setAdminMessage(
        error instanceof Error
          ? error.message
          : c(
              "Assignment could not be confirmed.",
              "No se pudo confirmar la asignación.",
            ),
      );
    } finally {
      setAdminBusy(false);
    }
  };
  const checkAssignment = async () => {
    if (!pendingAdmin || adminBusy) return;
    setAdminBusy(true);
    try {
      const result = await changeOverRequest<{
        receipt: { action: string; workerName: string } | null;
      }>(
        `/${pendingAdmin.stationId}/watch/admin-operations/${pendingAdmin.body.operationId}`,
      );
      if (result.receipt) await saved(result.receipt);
      else if (result.receipt === null) {
        setAdminBusy(false);
        await administer(pendingAdmin);
      } else
        throw Error(
          c(
            "The assignment result is still unknown.",
            "El resultado de la asignación sigue sin confirmarse.",
          ),
        );
    } catch (error) {
      setAdminMessage(
        error instanceof Error
          ? error.message
          : c(
              "Assignment is still unconfirmed.",
              "La asignación sigue sin confirmarse.",
            ),
      );
    } finally {
      setAdminBusy(false);
    }
  };
  const commandFor = (
    w: Watch,
    action: "assume" | "assign",
    targetMembershipId?: number,
  ): AdminCommand => ({
    stationId: w.stationId,
    body: {
      operationId: Crypto.randomUUID(),
      expectedShiftId: w.watchId!,
      action,
      ...(targetMembershipId ? { targetMembershipId } : {}),
    },
  });
  const blocked =
    adminBusy || Boolean(pendingAdmin) || assumePending || assumeDisabled;
  const radarCount = !staffing.loaded
    ? c("Loading…", "Cargando…")
    : alerts.length;
  const sites = timeline.data?.sites ?? [];
  const time = (value: string, timezone?: string) =>
    new Date(value).toLocaleString(es ? "es" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      ...(timezone ? { timeZone: timezone } : {}),
    });
  const timelineNames = (kind: "previous" | "next") =>
    timeline.isPending
      ? c("Loading…", "Cargando…")
      : [
          ...new Set(
            sites.flatMap((site) =>
              kind === "previous"
                ? site.previous
                  ? [site.previous.name]
                  : []
                : (site.next?.people.map((person) => person.name) ?? []),
            ),
          ),
        ].join(", ");
  const timelineUnavailable = timeline.isError ? (
    <GateFormNotice
      message={c(
        "Watch timeline could not be loaded. Try again.",
        "No se pudo cargar la cronología de guardias. Inténtalo de nuevo.",
      )}
    />
  ) : timeline.isPending ? (
    <></>
  ) : !sites.length ? (
    <></>
  ) : null;
  const entry = (
    key: string | number,
    index: number,
    children: React.ReactNode,
    gap = 8,
  ) => (
    <View
      key={key}
      style={
        index
          ? { borderTopWidth: 1, borderTopColor: "#3a3a3a", paddingTop: gap }
          : undefined
      }
    >
      {children}
    </View>
  );
  const notesHref = (params: Record<string, string>) =>
    `/shift-notes?${new URLSearchParams(params)}`;

  return (
    <View
      accessibilityLabel={c("Watch & handover", "Vigilancia y relevo")}
      style={
        activityRows
          ? undefined
          : {
              backgroundColor: "#242426",
              borderColor: primary,
              borderWidth: 2,
              borderRadius: 14,
              paddingHorizontal: 16,
              paddingTop: 16,
            }
      }
    >
      {!activityRows && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 8,
            paddingBottom: 8,
          }}
        >
          <Feather
            name="clock"
            size={20}
            color={primary}
            style={gateDashboardTitleIcon}
          />
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={gateDashboardCardTitle}>
              {c("Watch & handover", "Vigilancia y relevo")}
            </Text>
            <Text style={{ color: "#b3b3b3", fontSize: 12, marginTop: 2 }}>
              {c(
                "Custody, your watch time, and the last handover",
                "Custodia, tiempo de vigilancia y último relevo",
              )}
            </Text>
          </View>
        </View>
      )}

      <Disclosure
        icon="radio"
        title={c("Watch Radar", "Radar de vigilancia")}
        value={radarCount}
        open={!!open.radar}
        onToggle={() => toggle("radar")}
        detailGap={12}
      >
        {!staffing.loaded && (
          <Text style={muted}>
            {c(
              "Checking current gaps and the next 24 hours…",
              "Revisando faltas actuales y las próximas 24 horas…",
            )}
          </Text>
        )}
        {alerts.map((alert) => (
          <StaffingAlertCard
            key={`${staffing.generation}:${alert.id}`}
            alert={alert}
            paused={staffing.notificationsPaused}
            showContacts={showContacts}
            es={es}
          />
        ))}
        {staffing.loaded && !alerts.length && (
          <Text style={muted}>
            {c(
              "No current staffing gaps or unassigned watches within the next 24 hours.",
              "No hay faltas actuales ni guardias sin asignar en las próximas 24 horas.",
            )}
          </Text>
        )}
      </Disclosure>

      {activityRows && <GateActivityOnCallRow />}
      {!activityRows && (
        <MyWatchSchedule
          key={`${user?.id}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}`}
          open={!!open.schedule}
          onToggle={() => toggle("schedule")}
          es={es}
          prepare={
            current && ownsWatch ? (
              <TextAction
                small
                label={c("Prepare turnover", "Preparar relevo")}
                onPress={() => onTurnover?.()}
              />
            ) : undefined
          }
        />
      )}

      {current && !ownsWatch && onAssume && (
        <TextAction
          label={c("Assume Watch", "Asumir vigilancia")}
          disabled={assumeDisabled}
          onPress={onAssume}
        />
      )}
      {assumeTarget && (
        <GateDashboardAssumeWatchFlow
          stationId={assumeTarget.stationId}
          adminWatchId={assumeTarget.watchId!}
          open={assumeOpen}
          onClose={() => setAssumeOpen(false)}
          onSaved={() => undefined}
          onPendingChange={setAssumePending}
        />
      )}
      {assumePending && !assumeOpen && (
        <TextAction
          label={c("Check assumption", "Comprobar guardia")}
          onPress={() => setAssumeOpen(true)}
        />
      )}
      <Disclosure
        icon="user-check"
        title={c("On watch", "En vigilancia")}
        value={watchRows?.length}
        open={!!open.roster}
        onToggle={() => toggle("roster")}
        pulseKey={liveScope ? `${liveScope}:watch-roster` : undefined}
        pulseValue={watchRevision}
        detailGap={4}
        extra={
          current && ownsWatch && onHandoff ? (
            <TextAction
              small
              active
              label={c("Release watch", "Liberar guardia")}
              disabled={assumeDisabled}
              onPress={onHandoff}
            />
          ) : undefined
        }
      >
        {current?.shift && (
          <Text style={[muted, { marginLeft: -15 }]}>
            {current.coverageUnconfirmed
              ? c(
                  "Coverage unconfirmed · relief overdue",
                  "Cobertura sin confirmar · relevo atrasado",
                )
              : current.preparation?.summary.signature
                ? c(
                    "Turnover signed · release the watch when you leave",
                    "Relevo firmado · libera la guardia al salir",
                  )
                : c("Watch in progress", "Guardia en curso")}
            {" · "}
            {current.shift.operator_name}
          </Text>
        )}
        {watchRows?.length ? (
          watchRows.map((w, index) =>
            entry(
              `${w.stationId}:${w.userId}`,
              index,
              <>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    columnGap: 12,
                    rowGap: 4,
                  }}
                >
                  <Text style={strong}>{w.name}</Text>
                  {w.canManage && w.watchId && (
                    <View
                      accessibilityLabel={c(
                        `Manage ${w.name}'s watch at ${w.siteName}`,
                        `Gestionar vigilancia de ${w.name} en ${w.siteName}`,
                      )}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <TextAction
                        small
                        label={c("Assume", "Asumir")}
                        disabled={blocked || w.userId === user?.id}
                        onPress={() => {
                          setAssumeTarget(w);
                          setAssumeOpen(true);
                        }}
                      />
                      <Text style={{ color: primary }}>|</Text>
                      <TextAction
                        small
                        label={c("Assign", "Asignar")}
                        disabled={blocked}
                        onPress={() => {
                          const opening = !(
                            assignGate === w.stationId &&
                            assignWatchId === w.watchId
                          );
                          setAssignGate(opening ? w.stationId : null);
                          setAssignWatchId(opening ? w.watchId! : null);
                        }}
                      />
                    </View>
                  )}
                </View>
                {assignGate === w.stationId && assignWatchId === w.watchId && (
                  <View
                    accessibilityLabel={c(
                      `Assign watch at ${w.siteName}`,
                      `Asignar vigilancia en ${w.siteName}`,
                    )}
                    style={{
                      borderWidth: 1,
                      borderColor: primary,
                      borderRadius: 12,
                      backgroundColor: "#242426",
                      padding: 12,
                      marginVertical: 4,
                    }}
                  >
                    <Text
                      style={{
                        color: "#ececec",
                        fontSize: 14,
                        fontWeight: "700",
                      }}
                    >
                      {c("Available watch standers", "Personal disponible")}
                    </Text>
                    <Text
                      style={{
                        color: "#b3b3b3",
                        fontSize: 12,
                        marginVertical: 6,
                      }}
                    >
                      {w.siteName} · {w.gateName}
                    </Text>
                    <ScrollView
                      nestedScrollEnabled
                      style={{ maxHeight: 256, marginTop: 8 }}
                    >
                      {standers.isPending ? (
                        <></>
                      ) : standers.isError ? (
                        <GateFormNotice
                          message={c(
                            "Available watch standers could not be loaded.",
                            "No se pudo cargar el personal disponible.",
                          )}
                        />
                      ) : standers.data?.operators.length ? (
                        standers.data.operators.map((person) => (
                          <Pressable
                            key={person.membershipId}
                            accessibilityRole="button"
                            accessibilityLabel={c(
                              `Assign to ${person.name}`,
                              `Asignar a ${person.name}`,
                            )}
                            disabled={blocked}
                            onPress={() =>
                              void administer(
                                commandFor(w, "assign", person.membershipId),
                              )
                            }
                            style={{
                              paddingVertical: 9,
                              paddingHorizontal: 6,
                              borderTopWidth: 1,
                              borderTopColor: "#3a3a3a",
                              opacity: blocked ? 0.5 : 1,
                            }}
                          >
                            <Text style={strong}>{person.name}</Text>
                            <Text style={{ color: "#b3b3b3", fontSize: 11 }}>
                              {person.companyName}
                            </Text>
                          </Pressable>
                        ))
                      ) : (
                        <></>
                      )}
                    </ScrollView>
                  </View>
                )}
                <Text style={muted}>
                  {w.siteName} · {w.gateName}
                </Text>
              </>,
              4,
            ),
          )
        ) : (
          <></>
        )}
      </Disclosure>

      {current?.releasedWatch && !current.shift && (
        <Text style={[muted, { paddingBottom: 8 }]}>
          {c(
            "Gate uncovered · saved handover available for relief",
            "Acceso sin cobertura · relevo guardado disponible",
          )}
        </Text>
      )}
      {!!adminMessage && (
        <Text style={[muted, { paddingBottom: 10 }]}>{adminMessage}</Text>
      )}
      {pendingAdmin && !adminBusy && (
        <TextAction
          label={c("Check assignment", "Comprobar asignación")}
          onPress={() => void checkAssignment()}
        />
      )}

      {!activityRows && (
        <>
          <Disclosure
            icon="edit"
            title={c("Previous watch", "Vigilancia anterior")}
            value={timelineNames("previous")}
            open={!!open.previous}
            onToggle={() => toggle("previous")}
          >
            {timelineUnavailable ??
              sites.map((site, index) => {
                const watch = site.previous;
                return entry(
                  site.siteId,
                  index,
                  watch ? (
                    <>
                      <Text style={strong}>{watch.name}</Text>
                      <Text style={muted}>
                        {site.siteName} · {watch.gateName}
                      </Text>
                      <Text style={muted}>
                        {c("Ended", "Finalizó")} {time(watch.endedAt)}
                      </Text>
                      {watch.filedAt && (
                        <Text style={muted}>
                          {c("Notes filed", "Notas archivadas")}{" "}
                          {time(watch.filedAt)}
                        </Text>
                      )}
                      <Text style={muted}>
                        {watch.notes?.trim() ||
                          c(
                            "No saved shift notes for this watch.",
                            "No hay notas de turno guardadas para esta guardia.",
                          )}
                      </Text>
                      {watch.handoffId && (
                        <View style={{ alignSelf: "flex-start" }}>
                          <TextAction
                            label={c(
                              "Open shift notes",
                              "Abrir notas del turno",
                            )}
                            onPress={() =>
                              router.push(
                                notesHref({
                                  siteId: String(site.siteId),
                                  stationId: watch.stationId,
                                  handoffId: watch.handoffId!,
                                }) as never,
                              )
                            }
                          />
                        </View>
                      )}
                    </>
                  ) : (
                    <>
                      <Text style={strong}>{site.siteName}</Text>
                      <></>
                    </>
                  ),
                );
              })}
          </Disclosure>
          <Disclosure
            icon="clock"
            title={c("Next Watch", "Próxima guardia")}
            value={timelineNames("next")}
            open={!!open.next}
            onToggle={() => toggle("next")}
          >
            {timelineUnavailable ??
              sites.map((site, index) => {
                const watch = site.next;
                return entry(
                  site.siteId,
                  index,
                  watch ? (
                    <>
                      <Text style={strong}>
                        {watch.people.length
                          ? watch.people.map((person) => person.name).join(", ")
                          : c("Unassigned", "Sin asignar")}
                      </Text>
                      <Text style={muted}>
                        {site.siteName} · {watch.gateName}
                      </Text>
                      <Text style={muted}>
                        {time(watch.startsAt, watch.timezone)} —{" "}
                        {time(watch.endsAt, watch.timezone)} ({watch.timezone})
                      </Text>
                    </>
                  ) : (
                    <>
                      <Text style={strong}>{site.siteName}</Text>
                      <Text style={muted}>
                        {c(
                          "No upcoming watch scheduled.",
                          "No hay próximas guardias programadas.",
                        )}
                      </Text>
                    </>
                  ),
                );
              })}
          </Disclosure>
        </>
      )}
      <Disclosure
        icon="clipboard"
        title={c("Read shift notes", "Leer notas del turno")}
        open={!!open.notes}
        onToggle={() => toggle("notes")}
        detailGap={0}
      >
        <View
          accessibilityLabel={c(
            "Recent shift notes",
            "Notas recientes del turno",
          )}
        >
          {notes.isPending ? (
            <></>
          ) : notes.isError ? (
            <GateFormNotice
              message={c(
                "Shift notes could not be loaded. Try again.",
                "No se pudieron cargar las notas de turno. Inténtalo de nuevo.",
              )}
            />
          ) : !notes.data?.rows.length ? (
            <></>
          ) : (
            notes.data.rows.slice(0, 10).map((note) => {
              const color =
                note.outgoing_user_id === user?.id
                  ? "#4ade80"
                  : note.viewed_at
                    ? "#a3a3a3"
                    : "#ececec";
              const filed =
                note.filed_at ?? note.created_at ?? note.acknowledged_at;
              return (
                <Pressable
                  key={note.id}
                  accessibilityRole="link"
                  onPress={() =>
                    router.push(
                      notesHref({
                        stationId,
                        handoffId: note.id,
                        ...(note.site_id
                          ? { siteId: String(note.site_id) }
                          : {}),
                      }) as never,
                    )
                  }
                  style={{
                    gap: 3,
                    paddingVertical: 10,
                    borderTopWidth: 1,
                    borderTopColor: "#3a3a3a",
                  }}
                >
                  <Text style={{ color, fontSize: 13, fontWeight: "700" }}>
                    {note.station_name ? `${note.station_name} · ` : ""}
                    {note.outgoing_name}
                  </Text>
                  <Text style={{ color, fontSize: 12 }}>
                    {c("Filed", "Archivada")} {new Date(filed).toLocaleString()}
                  </Text>
                </Pressable>
              );
            })
          )}
          <Pressable
            accessibilityRole="link"
            onPress={() =>
              router.push(
                notesHref({
                  stationId,
                  ...(current?.site?.id
                    ? { siteId: String(current.site.id) }
                    : {}),
                }) as never,
              )
            }
            style={{
              borderTopWidth: 1,
              borderTopColor: "#3a3a3a",
              paddingVertical: 10,
            }}
          >
            <Text style={{ color: "#b3b3b3", fontSize: 13, fontWeight: "600" }}>
              {c("All shift notes", "Todas las notas del turno")} ›
            </Text>
          </Pressable>
        </View>
      </Disclosure>
    </View>
  );
}

function GateActivityOnCallRow() {
  const { user, activeMembershipId } = useAuth(),
    { primary } = useColors();
  const { i18n } = useTranslation(),
    es = i18n.language.startsWith("es");
  const [open, setOpen] = useState(false),
    [sort, setSort] = useState<"name" | "nearest">("nearest");
  const coverage = useQuery({
    queryKey: ["gate-live-map", user?.id, activeMembershipId, null],
    enabled: !!user,
    retry: false,
    refetchInterval: 15000,
    queryFn: () =>
      changeOverRequest<LiveCoverage>("/coverage-map?phoneMotion=true"),
  });
  const group = coverage.data
    ? staffGroups(coverage.data, es).find((row) => row.id === "call")
    : undefined;
  const me = coverage.data?.staff.find(
    (person) => person.userId === user?.id,
  )?.location;
  const people = sortGateMapStaff(
    group?.people ?? [],
    sort,
    me ?? null,
    es ? "es" : "en",
  );
  return (
    <Disclosure
      icon="phone"
      title={es ? "Disponible" : "On Call"}
      value={coverage.isSuccess ? people.length : undefined}
      open={open}
      onToggle={() => setOpen((value) => !value)}
    >
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["nearest", "name"] as const).map((value) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: sort === value }}
            onPress={() => setSort(value)}
          >
            <Text style={{ color: sort === value ? primary : "#ececec" }}>
              {value === "nearest"
                ? es
                  ? "Más cercano"
                  : "Nearest"
                : es
                  ? "Nombre"
                  : "Name"}
            </Text>
          </Pressable>
        ))}
      </View>
      {coverage.isError && (
        <GateFormNotice
          message={
            es
              ? "No se pudo cargar el personal disponible."
              : "On-call staff could not be loaded."
          }
        />
      )}
      {people.map((person) => (
        <View
          key={`${person.userId}:${person.deviceId ?? ""}`}
          style={{ paddingVertical: 8, gap: 4 }}
        >
          <Pressable
            accessibilityRole="link"
            onPress={() =>
              router.push(`/gate-map?staffUserId=${person.userId}` as never)
            }
          >
            <Text style={strong}>{person.name}</Text>
            <Text style={muted}>{person.assignment}</Text>
          </Pressable>
          <View style={{ flexDirection: "row", gap: 12 }}>
            {person.phone && (
              <Pressable
                accessibilityRole="link"
                onPress={() => void Linking.openURL(`tel:${person.phone}`)}
              >
                <Text style={muted}>{person.phone}</Text>
              </Pressable>
            )}
            {person.email && (
              <Pressable
                accessibilityRole="link"
                onPress={() => void Linking.openURL(`mailto:${person.email}`)}
              >
                <Text style={muted}>{person.email}</Text>
              </Pressable>
            )}
          </View>
        </View>
      ))}
    </Disclosure>
  );
}

export function GateActivityWatchRows({
  stationId,
  current,
  liveScope,
  onHandoff,
}: {
  stationId: string;
  current?: ChangeOverState | null;
  liveScope?: string;
  onHandoff?: () => void;
}) {
  const [assumeOpen, setAssumeOpen] = useState(false),
    [pending, setPending] = useState(false);
  const handoff =
    onHandoff ?? (() => router.push("/site-security?handoff=1" as never));
  return (
    <>
      <GateDashboardWatchCard
        activityRows
        stationId={stationId}
        current={current}
        liveScope={liveScope}
        onAssume={() => setAssumeOpen(true)}
        onHandoff={handoff}
        onTurnover={handoff}
        assumeDisabled={pending}
      />
      {stationId && (
        <GateDashboardAssumeWatchFlow
          key={stationId}
          stationId={stationId}
          open={assumeOpen}
          onClose={() => setAssumeOpen(false)}
          onSaved={() => undefined}
          onPendingChange={setPending}
        />
      )}
    </>
  );
}
