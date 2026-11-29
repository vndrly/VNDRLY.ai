import React, { useEffect, useState, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  createGateDailyBillingWorkflow,
  gateDailyBillingCopy,
  gateDailyBillingError,
  fleetInstantToWallTime,
  type GateBillingRequest,
  type GateBillingWorkflowSnapshot,
} from "@workspace/api-zod";
import { formatTicketTrackingNumber } from "@workspace/db/format";
import DismissibleModal from "@/components/DismissibleModal";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import FleetChoiceField from "@/components/FleetChoiceField";
import FleetCheckbox from "@/components/FleetCheckbox";
import { apiFetch } from "@/lib/api";
import { useColors } from "@/hooks/useColors";

export type BillingTicket = {
  id: number;
  estimate?: TicketEstimate | null;
  group: "unstarted" | "open" | "closed";
  status: string;
  invoiceCents: number;
  payrollCents: number | null;
  daysSinceBilled: number;
  siteName: string;
  gateName: string | null;
  stationId: string | null;
  jobOfferId?: number | null;
  workTypeId?: number;
  serviceName?: string | null;
};
export type TicketEstimate = { risk: "low" | "moderate" | "high"; equipment: { kind: "purchase" | "rental"; description: string; cents: number }[] };
export type BillingDialog = { kind: "start" | "invoice" | "end" | "review" | "estimate"; ticket: BillingTicket };

const request: GateBillingRequest = (path, init) => apiFetch(`/api${path}`, init);
const empty: GateBillingWorkflowSnapshot = { busy: true, posts: [], nextCursor: null, postId: "", setup: null, preview: null, pending: null, result: null, errorCode: null };
const reserves = [
  { risk: "low", label: "Maximum reserve · Low risk", rate: 25 },
  { risk: "moderate", label: "Moderate reserve · Moderate risk", rate: 21 },
  { risk: "high", label: "Least reserve · High risk", rate: 17 },
] as const;

function DialogShell({ title, description, onClose, busy = false, children }: { title: string; description?: React.ReactNode; onClose: () => void; busy?: boolean; children: React.ReactNode }) {
  const colors = useColors();
  return <DismissibleModal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 20 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => { if (!busy) onClose(); }} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "#000a" }} />
      <View accessibilityViewIsModal style={{ width: "100%", maxWidth: 520, maxHeight: "85%", padding: 18, gap: 12, borderWidth: 1, borderColor: colors.primary, borderRadius: 10, backgroundColor: "#242424" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}><Text accessibilityRole="header" style={{ color: "#ececec", fontWeight: "700", fontSize: 18 }}>{title}</Text>{description}</View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={busy} onPress={onClose} style={{ padding: 4 }}><Text style={{ color: "#b3b3b3", fontSize: 22 }}>×</Text></Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>{children}</ScrollView>
      </View>
    </View>
  </DismissibleModal>;
}

export default function GateDashboardBillingDialogs({ dialog, onClose, onChanged }: { dialog: BillingDialog; onClose: () => void; onChanged: () => void }) {
  if (dialog.kind === "review") return <ReviewDialog ticket={dialog.ticket} onClose={onClose} />;
  if (dialog.kind === "estimate") return <EstimateDialog ticket={dialog.ticket} onClose={onClose} onSaved={() => { onChanged(); onClose(); }} />;
  return <WorkflowDialog action={dialog.kind} ticket={dialog.ticket} onClose={onClose} onChanged={onChanged} />;
}

function useMoney() {
  const { i18n } = useTranslation();
  return (cents: number) => new Intl.NumberFormat(i18n.language, { style: "currency", currency: "USD" }).format(cents / 100);
}

function ReviewDialog({ ticket, onClose }: { ticket: BillingTicket; onClose: () => void }) {
  const { i18n } = useTranslation(), colors = useColors(), money = useMoney();
  const copy = (text: string) => gateDailyBillingCopy(text, i18n.language);
  const row = (label: string, value: string) => <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text style={{ color: "#ececec" }}>{label}</Text><Text style={{ color: "#ececec" }}>{value}</Text></View>;
  return <DialogShell title={`${copy("Review")} · ${formatTicketTrackingNumber(ticket.id)}`} description={<Text style={{ color: "#b3b3b3", fontSize: 13 }}>{[ticket.serviceName, ticket.siteName, ticket.gateName].filter(Boolean).join(" · ")}</Text>} onClose={onClose}>
    <View style={{ gap: 8, borderWidth: 1, borderColor: colors.primary, borderRadius: 14, padding: 12 }}>
      {row(copy("Invoice amount"), money(ticket.invoiceCents))}
      {row(copy("days since last billed"), String(ticket.daysSinceBilled))}
      {row(copy("Accrued payroll"), ticket.payrollCents == null ? "—" : money(-ticket.payrollCents || 0))}
    </View>
    <Pressable accessibilityRole="link" onPress={() => { onClose(); router.push(`/ticket/${ticket.id}` as never); }}><Text style={{ color: colors.primary, fontSize: 13 }}>Open full ticket</Text></Pressable>
  </DialogShell>;
}

function EstimateDialog({ ticket, onClose, onSaved }: { ticket: BillingTicket; onClose: () => void; onSaved: () => void }) {
  const colors = useColors(), money = useMoney();
  const [position, setPosition] = useState(() => reserves.findIndex(option => option.risk === (ticket.estimate?.risk ?? "moderate")));
  const [items, setItems] = useState(() => (ticket.estimate?.equipment ?? []).map(item => ({ ...item, amount: (item.cents / 100).toFixed(2) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selection = reserves[position]!;
  const estimate: TicketEstimate = { risk: selection.risk, equipment: items.map(({ kind, description, amount }) => ({ kind, description: description.trim(), cents: Math.round(Number(amount) * 100) })) };
  const valid = estimate.equipment.every(item => item.description && item.cents > 0 && item.cents <= 100_000_000);
  const figures = valid && ticket.payrollCents != null ? (() => {
    const purchases = estimate.equipment.reduce((sum, item) => sum + (item.kind === "purchase" ? item.cents : 0), 0);
    const rentals = estimate.equipment.reduce((sum, item) => sum + (item.kind === "rental" ? item.cents : 0), 0);
    const operating = ticket.invoiceCents - ticket.payrollCents! - rentals - purchases;
    const taxBase = Math.max(0, operating + purchases);
    const reserve = Math.round(taxBase * selection.rate / 100);
    return { operating, taxBase, reserve, afterTax: operating - reserve };
  })() : null;
  const field = { minHeight: 40, borderWidth: 1, borderColor: colors.primary, borderRadius: 8, backgroundColor: "#2b2b2f", color: "#ececec", paddingHorizontal: 12 } as const;
  const action = (label: string, onPress: () => void, disabled = false) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ minHeight: 44, borderWidth: 1, borderColor: colors.primary, borderRadius: 8, paddingHorizontal: 12, justifyContent: "center", opacity: disabled ? 0.5 : 1 }}><Text style={{ color: "#ececec" }}>{label}</Text></Pressable>;
  const update = (index: number, patch: Partial<(typeof items)[number]>) => setItems(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  const line = (label: string, value: string) => <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ color: "#ececec" }}>{label}</Text><Text style={{ color: "#ececec" }}>{value}</Text></View>;
  const save = async () => {
    if (busy || !valid) return;
    setBusy(true); setError("");
    try {
      await request(`/gate-billing/tickets/${ticket.id}/estimate`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(estimate) });
      onSaved();
    } catch { setError("Could not save the estimate. Check that the ticket is still open and try again."); }
    finally { setBusy(false); }
  };
  return <DialogShell busy={busy} title={`Edit Ticket · ${formatTicketTrackingNumber(ticket.id)}`} description={<Text style={{ color: "#b3b3b3", fontSize: 13 }}>{[ticket.serviceName, ticket.siteName, ticket.gateName].filter(Boolean).join(" · ")}</Text>} onClose={onClose}>
    <Text style={{ color: "#ececec", fontWeight: "600" }}>Equipment Purchases and Rentals</Text>
    {items.map((item, index) => <View key={index} style={{ gap: 8, borderWidth: 1, borderColor: "#55555a", borderRadius: 8, padding: 8 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>{(["purchase", "rental"] as const).map(kind => <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: item.kind === kind }} disabled={busy} onPress={() => update(index, { kind })} style={{ flex: 1, minHeight: 36, borderWidth: 1, borderColor: item.kind === kind ? colors.primary : "#55555a", borderRadius: 8, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#ececec" }}>{kind === "purchase" ? "Purchase" : "Rental"}</Text></Pressable>)}</View>
      <TextInput accessibilityLabel={`Equipment description ${index + 1}`} placeholder="Description" placeholderTextColor="#a3a3a3" maxLength={200} editable={!busy} value={item.description} onChangeText={description => update(index, { description })} style={field} />
      <TextInput accessibilityLabel={`Equipment cost ${index + 1} in dollars`} placeholder="Cost ($)" placeholderTextColor="#a3a3a3" keyboardType="decimal-pad" editable={!busy} value={item.amount} onChangeText={amount => update(index, { amount })} style={field} />
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => setItems(current => current.filter((_, i) => i !== index))}><Text style={{ color: "#ececec" }}>Remove</Text></Pressable>
    </View>)}
    {action("Add equipment cost", () => setItems(current => [...current, { kind: "purchase", description: "", cents: 0, amount: "" }]), busy || items.length >= 100)}
    <Text style={{ color: "#ececec", fontWeight: "600" }}>Tax Reserve</Text>
    <View style={{ flexDirection: "row", gap: 6 }}>{reserves.map((option, index) => <Pressable key={option.risk} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: index === position }} disabled={busy} onPress={() => setPosition(index)} style={{ flex: 1, minHeight: 36, borderWidth: 1, borderColor: index === position ? colors.primary : "#55555a", backgroundColor: index === position ? colors.primary : "transparent", borderRadius: 8, alignItems: "center", justifyContent: "center" }}><Text style={{ color: index === position ? "#111" : "#ececec", fontSize: 12 }}>{option.rate}%</Text></Pressable>)}</View>
    <Text style={{ color: "#ececec" }}>{selection.label} ({selection.rate}%)</Text>
    <Text style={{ color: "#b3b3b3", fontSize: 12 }}>Planning rates. Equipment purchases reduce ticket cash profit and are excluded from the assumed tax deductions.</Text>
    {figures ? <View style={{ gap: 4 }} accessibilityLiveRegion="polite">
      {line("Invoice amount", money(ticket.invoiceCents))}
      {line("Estimated operating profit", money(figures.operating))}
      {line("Estimated taxable profit", money(figures.taxBase))}
      {line("Estimated tax reserve", money(figures.reserve))}
      {line("Estimated after-tax profit", money(figures.afterTax))}
      {ticket.invoiceCents > 0 && line("Estimated after-tax margin", `${(100 * figures.afterTax / ticket.invoiceCents).toFixed(1)}%`)}
    </View> : <Text style={{ color: "#ececec" }}>{ticket.payrollCents == null ? "Payroll is unavailable for this ticket." : "Complete the equipment costs to see the estimate."}</Text>}
    {!!error && <Text accessibilityRole="alert" style={{ color: "#fca5a5" }}>{error}</Text>}
    <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>{action("Cancel", onClose, busy)}{action(busy ? "Saving…" : "Save estimate", () => void save(), busy || !valid)}</View>
  </DialogShell>;
}

function WorkflowDialog({ action, ticket, onClose, onChanged }: { action: "start" | "invoice" | "end"; ticket: BillingTicket; onClose: () => void; onChanged: () => void }) {
  const { i18n } = useTranslation(), colors = useColors(), money = useMoney();
  const copy = (text: string) => gateDailyBillingCopy(text, i18n.language);
  const [workflow, setWorkflow] = useState<ReturnType<typeof createGateDailyBillingWorkflow> | null>(null);
  const [scopeError, setScopeError] = useState<string | null>(null);
  const [opening, setOpening] = useState(true);
  useEffect(() => {
    const value = createGateDailyBillingWorkflow({ request, operationId: () => Crypto.randomUUID() });
    setWorkflow(value);
    let active = true;
    void (async () => {
      try {
        const scope = await request(`/gate-billing/${ticket.stationId}/scope`) as { stationId: string };
        await value.select(scope.stationId);
        const next = value.getSnapshot();
        if (next.errorCode || !next.setup) throw { code: next.errorCode };
        if (action === "start"
          ? next.setup.config?.openTicketId || !next.setup.services.some(item => item.id === ticket.workTypeId && item.jobOfferId === ticket.jobOfferId)
          : next.setup.config?.openTicketId !== ticket.id) throw { code: "gate_billing.ticket_review_required" };
      } catch (error) {
        if (active) setScopeError((error as { code?: string })?.code ?? "gate_billing.response_unconfirmed");
      } finally { if (active) setOpening(false); }
    })();
    return () => { active = false; value.dispose(); };
  }, [action, ticket.id, ticket.stationId, ticket.workTypeId, ticket.jobOfferId]);
  const state = useSyncExternalStore(workflow?.subscribe ?? (() => () => {}), workflow?.getSnapshot ?? (() => empty), () => empty);
  const config = state.setup?.config, locked = state.busy || Boolean(state.pending) || opening, frozen = Boolean(config?.openTicketId);
  const [start, setStart] = useState("");
  const [automatic, setAutomatic] = useState(false);
  const [interval, setIntervalDays] = useState("30");
  useEffect(() => {
    setStart(config?.periodStartDay ?? fleetInstantToWallTime(new Date().toISOString(), "America/Chicago")!.slice(0, 10));
    setAutomatic(config?.autoInvoiceEveryDays !== null && config?.autoInvoiceEveryDays !== undefined);
    setIntervalDays(String(config?.autoInvoiceEveryDays ?? 30));
  }, [state.setup]);
  useEffect(() => { if (state.result) onChanged(); }, [state.result]);
  const selectedService = `${ticket.workTypeId}:${ticket.jobOfferId}`;
  const text = { color: "#ececec", fontSize: 14 } as const;
  const card = { gap: 10, borderWidth: 1, borderColor: colors.primary, borderRadius: 14, backgroundColor: "#242426", padding: 16 } as const;
  const field = { minHeight: 44, borderWidth: 2, borderColor: colors.primary, borderRadius: 12, backgroundColor: colors.card, color: "#ececec", paddingHorizontal: 12 } as const;
  const miniCard = (label: string, onPress: () => void, disabled: boolean) => <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ minHeight: 44, borderWidth: 1, borderColor: disabled ? "#55555a" : colors.primary, borderRadius: 8, backgroundColor: "#2b2b2f", paddingHorizontal: 12, justifyContent: "center" }}><Text style={{ color: disabled ? "#a3a3a3" : "#ececec", fontSize: 14 }}>{label}</Text></Pressable>;
  const services = state.setup?.services.filter(item => item.jobOfferId === ticket.jobOfferId && item.id === ticket.workTypeId) ?? [];
  const title = copy(action === "end" ? "Close Ticket" : action === "invoice" ? "Invoice Now" : "Start Ticket");
  const description = action === "end"
    ? copy("Close Ticket closes the period without opening another.")
    : action === "invoice"
      ? copy("Submit this period for partner approval. Start New Ticket continues from the next unbilled day. Close Ticket closes the period without opening another.")
      : copy("Choose an approved service");
  return <DialogShell busy={state.busy} title={title} onClose={onClose} description={<>
    <Text style={{ color: "#ececec", fontSize: 14, fontWeight: "700" }}>{formatTicketTrackingNumber(ticket.id)}</Text>
    <Text style={{ color: "#ececec", fontSize: 14 }}>{[ticket.serviceName, ticket.siteName, ticket.gateName].filter(Boolean).join(" · ")}</Text>
    <Text style={{ color: "#b3b3b3", fontSize: 13 }}>{description}</Text>
  </>}>
    <View style={card}>
      <Text style={text}>{copy("Staff shifts and Gate coverage continue independently of billing.")}</Text>
      <Text style={text}>{copy("Billing includes only completed days in Central time.")}</Text>
      {(state.busy || opening) && <Text style={text} accessibilityLiveRegion="polite">{copy("Working…")}</Text>}
      {!!(scopeError || state.errorCode) && <Text accessibilityRole="alert" style={{ color: "#fca5a5" }}>{gateDailyBillingError(scopeError || state.errorCode!, i18n.language)}</Text>}
      {state.pending && miniCard(copy("Retry request"), () => void workflow?.retry(), state.busy)}
    </View>
    {state.setup?.automationNotice && <Text style={text} accessibilityRole="alert">{copy("Automatic billing needs office review.")}</Text>}
    {state.setup && !frozen && !scopeError && <View style={card}>
      <FleetChoiceField label={copy("Approved daily service")} placeholder={copy("Choose an approved service")} value={selectedService} disabled options={services.map(item => ({ id: `${item.id}:${item.jobOfferId ?? "legacy"}`, label: `${item.name}${item.jobOfferId ? ` · ${copy("Job")} #${item.jobOfferId}` : ""} · ${money(item.dailyRateCents)} ${copy("Per day")}` }))} onChange={() => undefined} />
      {!state.setup.services.length && <Text style={text}>{copy("Select an accepted job with a partner-assigned AFE and Gate authorization.")}</Text>}
      {config?.jobOfferId ? <Text style={text}>{copy("Job")}: #{config.jobOfferId} · {copy("AFE")}: {config.afe}</Text> : null}
      <Text style={text}>{copy("Period starts")} (YYYY-MM-DD)</Text>
      <TextInput accessibilityLabel={copy("Period starts")} style={field} value={start} editable={!locked} onChangeText={setStart} placeholder="YYYY-MM-DD" placeholderTextColor="#a3a3a3" />
      <FleetCheckbox label={copy("Automatic billing")} checked={automatic} disabled={locked} onChange={setAutomatic} />
      {automatic && <>
        <Text style={text}>{copy("Interval in completed days")}</Text>
        <TextInput accessibilityLabel={copy("Interval in completed days")} style={field} keyboardType="number-pad" value={interval} editable={!locked} onChangeText={setIntervalDays} />
        <Text style={text}>{copy("Automatic billing submits reviewed coverage at the saved interval; partner approval still applies.")}</Text>
        <Text style={text}>{copy("Partial or missing recorded coverage pauses automatic billing for office review.")}</Text>
      </>}
      {miniCard(copy("Start Ticket"), () => void workflow?.configure({
        workTypeId: Number(ticket.workTypeId),
        ...(ticket.jobOfferId ? { jobOfferId: ticket.jobOfferId } : {}),
        ...(action === "start" ? { ticketId: ticket.id } : {}),
        startDay: start,
        partialDayRule: "full_day",
        autoInvoiceEveryDays: automatic ? Number(interval) : null,
      }), locked || !services.length || !start)}
    </View>}
    {state.preview && !scopeError && <View style={card}>
      <Text style={text}>{copy("Partner")}: {state.setup?.post.partnerName || config?.partnerId}</Text>
      <Text style={text}>{copy("Site")}: {state.setup?.post.siteName}</Text>
      <Text style={text}>{copy("Gate post")}: {state.setup?.post.name}</Text>
      <Text style={text}>{copy("AFE")}: {config?.afe || "—"}</Text>
      <Text style={text}>{copy("Period daily rate")}: {money(state.preview.config.dailyRateCents)}</Text>
      <Text style={text}>{copy("Current ticket")}: {config?.openTicketId ?? "—"}</Text>
      <Text style={text}>{copy("Last billed through")}: {config?.lastBilledThroughDay ?? "—"}</Text>
      <Text style={text}>{copy("Through")}: {state.preview.period.throughDay} · Central</Text>
      <Text style={text}>{copy("Recorded billable days")}: {state.preview.period.billableDays}</Text>
      <Text style={{ ...text, fontSize: 20, fontWeight: "700" }}>{copy("Total")}: {money(state.preview.period.totalCents)}</Text>
      {state.preview.period.days.some(day => day.hasCoverageGap) && <Text style={text}>{copy("Some days have partial or missing recorded coverage. Review before submitting.")}</Text>}
      <Text style={text}>{copy("Partner approval is required before the invoice is generated.")}</Text>
      {!state.preview.period.billableDays && <Text style={text}>{copy("No completed billable days yet.")}</Text>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {action !== "end" && miniCard(copy("Start New Ticket"), () => void workflow?.invoiceNow(true), locked || config?.openTicketId !== ticket.id || !state.preview.period.billableDays)}
        {miniCard(copy("Close Ticket"), () => void workflow?.invoiceNow(false), locked || config?.openTicketId !== ticket.id || !state.preview.period.billableDays)}
        {miniCard(copy("Refresh preview"), () => void workflow?.refresh(), locked)}
      </View>
    </View>}
    {state.result && <View style={card} accessibilityLiveRegion="polite">
      {state.result.status === "submitted" ? <>
        <Text style={text}>{copy("Submitted ticket {ticket} for partner approval.").replace("{ticket}", String(state.result.ticketId))}</Text>
        <Text style={text}>{state.result.nextTicketId ? copy("Next ticket: {ticket}.").replace("{ticket}", String(state.result.nextTicketId)) : copy("Billing stopped after this period.")}</Text>
      </> : <Text style={text}>{copy("Billing is not due yet.")}</Text>}
    </View>}
  </DialogShell>;
}
