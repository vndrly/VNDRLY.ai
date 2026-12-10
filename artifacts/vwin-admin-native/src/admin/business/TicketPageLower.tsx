import React, { useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { computeTicketTaxPreview } from "../../../../../lib/db/src/ticket-tax-preview";
import { formatTicketTrackingNumber } from "../../../../../lib/db/src/format/ticket-tracking-number";
import { isNudgeAllowedForStatus, nudgeDirectionsForRole } from "../../../../../lib/ticket-nudge-ui/src/index";
import { openExternal, requireHost, useAdmin } from "../../shared/context";
import { useCachedRemote } from "../../shared/data";
import { Card, Icon, Notice } from "../../shared/ui";
import { VwinField, VwinPill, VwinSelect, VwinTextarea } from "./vwinControls";
import { friendlyError, list, type RecordData } from "./model";

const afterSubmission = new Set(["submitted", "approved", "kicked_back", "awaiting_payment", "funds_dispersed"]);
const blockedNudge = new Set(["cancelled", "denied", "completed", "funds_dispersed"]);

function when(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : String(value);
}
function money(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) ? `$${amount.toFixed(2)}` : "—";
}

export function TicketPageHeader({ id }: { id: number }) {
  const { api, brand, identity } = useAdmin();
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [hours, setHours] = useState("8");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const number = Number.isInteger(id) && id > 0 ? formatTicketTrackingNumber(id) : "—";
  const canSchedule = ["admin", "vendor", "field_employee"].includes(identity.role) && (!ticket.data || !["approved", "cancelled"].includes(String(ticket.data.status)));
  async function save() {
    if (!start || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/tickets/${id}/schedule`, { scheduledStartAt: new Date(start).toISOString(), scheduledDurationMinutes: Number(hours) * 60, preserveExistingCrew: true, crewEmployeeIds: [] });
      setOpen(false);
      await ticket.reload();
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" testID="button-back" onPress={() => { void requireHost().navigate("/vwin/back"); }} style={styles.back}>
        <Image source={require("../../assets/sphere-back.png")} tintColor={brand.primary} style={styles.sphere} />
        <Image source={require("../../assets/sphere-back-arrow.png")} style={styles.arrow} />
      </Pressable>
      <View style={styles.headerText}>
        <View style={styles.headerLine}>
          <Text style={styles.ticketId}>{`Ticket# ${number}`}</Text>
          <Text style={styles.live}><Text style={styles.liveDot}>● </Text>{ticket.data ? "Live" : "Connecting…"}</Text>
        </View>
        <Text style={styles.muted}>{ticket.data ? `${ticket.data.siteName || "—"} - ${ticket.data.workTypeName || "—"}` : "—"}</Text>
      </View>
      {canSchedule ? <VwinPill onPress={() => setOpen(true)}>{ticket.data?.scheduledStartAt ? "Scheduled" : "Schedule"}</VwinPill> : null}
      {open ? (
        <View style={styles.schedule}>
          <VwinField label="Start" value={start} onChangeText={setStart} placeholder="YYYY-MM-DDTHH:mm" />
          <VwinField label="Hours" value={hours} onChangeText={setHours} />
          <View style={styles.pills}><VwinPill onPress={() => setOpen(false)}>Cancel</VwinPill><VwinPill disabled={busy || !start} onPress={() => void save()}>Save</VwinPill></View>
          {error ? <Notice>{error}</Notice> : null}
        </View>
      ) : null}
    </View>
  );
}

export function TicketPageCrewTimeCard({ id }: { id: number }) {
  const { api, brand, identity } = useAdmin();
  const vendorId = Number(identity.vendorId) || 0;
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const roster = useCachedRemote<RecordData[]>(`ticket-roster:${id}`, () => api.get(`/api/tickets/${id}/crew-roster`));
  const sessions = useCachedRemote<RecordData[]>(`ticket-sessions:${id}`, () => api.get(`/api/tickets/${id}/crew-sessions`));
  const summary = useCachedRemote<RecordData>(`ticket-labor-summary:${id}`, () => api.get(`/api/tickets/${id}/labor-summary`));
  const people = useCachedRemote<RecordData[]>(`ticket-people:${id}:${vendorId}`, () => vendorId ? api.get(`/api/field-employees?vendorId=${vendorId}&ticketId=${id}`) : Promise.resolve([]));
  const [picked, setPicked] = useState("");
  const [adding, setAdding] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const canEdit = !!ticket.data && !["approved", "cancelled"].includes(String(ticket.data.status)) && identity.role !== "partner";
  const rosterRows = list(roster.data);
  const sessionRows = list(sessions.data);
  const eligible = list(people.data).filter((person) => person.isActive !== false && !rosterRows.some((row) => row.employeeId === person.id));
  const openSessions = sessionRows.filter((row) => !row.checkOutAt);
  async function run(work: () => Promise<unknown>) {
    setError("");
    try { await work(); await Promise.all([roster.reload(), sessions.reload(), summary.reload()]); }
    catch (reason) { setError(friendlyError(reason)); }
  }
  return (
    <Card title="Crew & Time" icon="users" testID="crew-time-section" style={styles.card}>
      <Text style={styles.label}>CREW ON SITE</Text>
      <View style={styles.pills}>
        {roster.data && rosterRows.length === 0 ? <Text style={styles.muted}>No crew on site yet.</Text> : null}
        {rosterRows.map((row) => <VwinPill key={String(row.id)} disabled={!canEdit} onPress={() => void run(() => api.delete(`/api/tickets/${id}/crew-roster/${row.employeeId}`))}>{String(row.employeeName || "Crew")}</VwinPill>)}
        {canEdit ? <VwinPill onPress={() => setAdding((value) => !value)}>{rosterRows.length ? "Add another" : "Add crew member"}</VwinPill> : null}
      </View>
      {adding ? <View style={styles.form}><VwinSelect label="Employee" value={picked} onChangeValue={setPicked} options={[{ value: "", label: "Pick an employee" }, ...eligible.map((person) => ({ value: String(person.id), label: `${person.firstName || ""} ${person.lastName || ""}`.trim() }))]} /><VwinPill disabled={!picked} onPress={() => void run(async () => { await api.post(`/api/tickets/${id}/crew-roster`, { employeeId: Number(picked) }); setAdding(false); setPicked(""); })}>Add</VwinPill></View> : null}
      {openSessions.length ? <Text style={styles.warn}>{`${openSessions.length} crew member(s) still checked in.`}</Text> : null}
      {list(summary.data?.people).length ? (
        <View>
          <View style={styles.tableHead}><Text style={styles.headCell}>Person</Text><Text style={styles.headCell}>Reg hrs</Text><Text style={styles.headCell}>OT hrs</Text><Text style={styles.headCell}>Total hrs</Text><Text style={styles.headCell}>Rate</Text><Text style={styles.headCell}>Cost</Text></View>
          {list(summary.data?.people).map((row) => <View key={String(row.employeeId)} style={styles.tableRow}><Text style={styles.cell}>{String(row.employeeName)}</Text><Text style={styles.cell}>{Number(row.regularHours || 0).toFixed(2)}</Text><Text style={styles.cell}>{Number(row.overtimeHours || 0).toFixed(2)}</Text><Text style={styles.cell}>{Number(row.totalHours || 0).toFixed(2)}</Text><Text style={styles.cell}>{money(row.rate)}</Text><Text style={styles.cell}>{money(row.totalCost)}</Text></View>)}
        </View>
      ) : null}
      <View style={[styles.table, { borderColor: brand.primary }]}>
        <View style={styles.tableHead}><Text style={styles.headCell}>Person</Text><Text style={styles.headCell}>Check in</Text><Text style={styles.headCell}>Check out</Text><Text style={styles.headCell}>Hours</Text><Text style={styles.headCell}>Source</Text></View>
        {sessions.data && sessionRows.length === 0 ? <Text style={styles.muted}>No crew sessions yet.</Text> : null}
        {sessionRows.map((row) => {
          const end = row.checkOutAt ? new Date(String(row.checkOutAt)).getTime() : Date.now();
          const hours = Math.max(0, (end - new Date(String(row.checkInAt)).getTime()) / 3600000);
          return <View key={String(row.id)} style={styles.tableRow}><Text style={styles.cell}>{String(row.employeeName || "Crew")}</Text><Text style={styles.cell}>{when(row.checkInAt)}</Text><Text style={styles.cell}>{row.checkOutAt ? when(row.checkOutAt) : "still in"}</Text><Text style={styles.cell}>{hours.toFixed(2)}</Text><Text style={styles.cell}>{String(row.source || "")}</Text>{canEdit && !row.checkOutAt ? <VwinPill onPress={() => void run(() => api.post(`/api/tickets/${id}/crew/${row.employeeId}/check-out`, {}))}>Out</VwinPill> : null}</View>;
        })}
      </View>
      {canEdit ? <View style={styles.pills}><VwinPill onPress={() => setChecking((value) => !value)}>Check in crew member</VwinPill><VwinPill onPress={() => void run(() => api.post(`/api/tickets/${id}/generate-labor-line-items`))}>Generate labor line items</VwinPill></View> : null}
      {checking ? <View style={styles.form}><VwinSelect label="Employee" value={picked} onChangeValue={setPicked} options={[{ value: "", label: "Pick an employee" }, ...list(people.data).map((person) => ({ value: String(person.id), label: `${person.firstName || ""} ${person.lastName || ""}`.trim() }))]} /><VwinPill disabled={!picked} onPress={() => void run(async () => { await api.post(`/api/tickets/${id}/crew/${picked}/check-in`, {}); setChecking(false); })}>Check in</VwinPill></View> : null}
      {error ? <Notice>{error}</Notice> : null}
    </Card>
  );
}

export function TicketPageLaborCard({ id }: { id: number }) {
  const { api, brand, identity } = useAdmin();
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const lines = useCachedRemote<RecordData[]>(`ticket-lines:${id}`, () => api.get(`/api/tickets/${id}/line-items`));
  const siteId = Number(ticket.data?.siteLocationId) || 0;
  const site = useCachedRemote<RecordData>(`ticket-site:${siteId}`, () => siteId ? api.get(`/api/site-locations/${siteId}`) : Promise.resolve({}));
  const [type, setType] = useState("labor");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = list(lines.data);
  const canEdit = !!ticket.data && !["approved", "cancelled"].includes(String(ticket.data.status)) && !["admin", "partner"].includes(identity.role);
  const tax = useMemo(() => computeTicketTaxPreview({ lineItems: rows as never, combinedTaxRate: Number(site.data?.combinedTaxRate ?? site.data?.merchandiseTaxRate ?? 0), state: site.data?.state ?? null, jurisdictionLabel: site.data?.taxJurisdictionLabel ?? null, workTypeCategory: ticket.data?.workTypeCategory ?? null, effectiveTaxTreatment: ticket.data?.effectiveTaxTreatment ?? null }), [rows, site.data, ticket.data]);
  const ready = description.trim() && quantity && price;
  async function add() {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try { await api.post(`/api/tickets/${id}/line-items`, { type, description: description.trim(), quantity, unitPrice: price }); setDescription(""); setQuantity(""); setPrice(""); await lines.reload(); }
    catch (reason) { setError(friendlyError(reason)); }
    finally { setBusy(false); }
  }
  return (
    <Card title="Parts & Labor" icon="dollar-sign" testID="ticket-line-items" style={styles.card} titleAccessory={ticket.data?.afe ? <Text style={[styles.afe, { borderColor: brand.primary }]}>{String(ticket.data.afe)}</Text> : null}>
      {canEdit ? <View style={styles.form}><VwinSelect label="Type" value={type} onChangeValue={setType} options={["labor", "part", "equipment", "other"].map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))} /><VwinField label="Description" value={description} onChangeText={setDescription} placeholder="Description" /><VwinField label="Qty" value={quantity} onChangeText={setQuantity} placeholder="0" /><VwinField label="Unit price" value={price} onChangeText={setPrice} placeholder="0.00" /><View style={styles.right}><VwinPill disabled={!ready || busy} onPress={() => void add()}>{busy ? "Adding" : "Add"}</VwinPill></View></View> : null}
      {error ? <Notice>{error}</Notice> : null}
      {lines.data && rows.length === 0 ? <Text style={styles.muted}>No parts, labor, or equipment yet.</Text> : null}
      {rows.length ? <View style={[styles.table, { borderColor: brand.primary }]}><View style={styles.tableHead}><Text style={styles.headCell}>Type</Text><Text style={styles.headCell}>Description</Text><Text style={styles.headCell}>Qty</Text><Text style={styles.headCell}>Unit price</Text><Text style={styles.headCell}>Total</Text></View>{rows.map((row) => <View key={String(row.id)} style={styles.tableRow}><Text style={styles.cell}>{String(row.type)}</Text><Text style={styles.cell}>{String(row.description)}</Text><Text style={styles.cell}>{Number(row.quantity || 0).toFixed(2)}</Text><Text style={styles.cell}>{money(row.unitPrice)}</Text><Text style={styles.cell}>{money(Number(row.quantity || 0) * Number(row.unitPrice || 0))}</Text>{canEdit ? <Pressable accessibilityRole="button" accessibilityLabel="Remove line" onPress={() => void api.delete(`/api/tickets/${id}/line-items/${row.id}`).then(() => lines.reload())}><Icon name="x" size={16} color="#ff8d8d" /></Pressable> : null}</View>)}</View> : null}
      <View style={styles.totals}><Text style={styles.body}>Subtotal</Text><Text style={styles.body}>{lines.data ? money(tax.subtotal) : "—"}</Text></View>
      <View style={styles.totals}><Text style={styles.muted}>{`Tax — goods (${site.data?.taxJurisdictionLabel || site.data?.state || "—"} — ${(tax.combinedTaxRate * 100).toFixed(2)}%)`}</Text><Text style={styles.body}>{money(tax.merchandiseTax)}</Text></View>
      <View style={styles.totals}><Text style={styles.muted}>Tax total</Text><Text style={styles.body}>{money(tax.taxAmount)}</Text></View>
      <View style={styles.totals}><Text style={styles.strong}>Total</Text><Text style={styles.strong}>{lines.data ? money(tax.grandTotal) : "—"}</Text></View>
    </Card>
  );
}

function DetailPage({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <View style={styles.detail}>
      <TextInput autoFocus accessibilityLabel="Escape to return" onKeyPress={(event) => { if (event.nativeEvent.key === "Escape") onClose(); }} style={styles.escapeCatch} />
      <View style={styles.headerLine}><Text style={styles.strong}>{title}</Text><VwinPill onPress={onClose}>Escape to return</VwinPill></View>
      {children}
    </View>
  );
}

export function TicketPageActionsCard({ id }: { id: number }) {
  const { api, navigate } = useAdmin();
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const transitions = useCachedRemote<RecordData[]>(`ticket-transitions:${id}`, () => api.get(`/api/tickets/${id}/transitions`));
  const events = useCachedRemote<{ data?: RecordData[] }>(`ticket-safety-events:${id}`, () => api.get("/api/safety/events?limit=50"));
  const [change, setChange] = useState<RecordData | null>(null);
  const [incident, setIncident] = useState<RecordData | null>(null);
  const [incidentDetail, setIncidentDetail] = useState<RecordData | null>(null);
  const rows = list(transitions.data);
  const submittedAt = rows.find((row) => row.toStatus === "submitted")?.createdAt;
  const changes = rows.filter((row) => submittedAt && new Date(String(row.createdAt)).getTime() >= new Date(String(submittedAt)).getTime() && (afterSubmission.has(String(row.fromStatus)) || afterSubmission.has(String(row.toStatus))));
  const reports = list(events.data?.data).filter((row) => Number(row.ticketId) === id);
  async function openIncident(row: RecordData) {
    setIncident(row);
    try { setIncidentDetail(await api.get(`/api/safety/events/${row.id}`)); } catch { setIncidentDetail(null); }
  }
  if (change) return <DetailPage title="Changes made to ticket after submission" onClose={() => setChange(null)}><Text style={styles.body}>{`${when(change.createdAt)} · ${change.actorName || "system"}`}</Text><Text style={styles.body}>{`${String(change.fromStatus || "created").replaceAll("_", " ")} → ${String(change.toStatus || "").replaceAll("_", " ")}`}</Text>{change.reason ? <Text style={styles.body}>{`Reason: ${change.reason}`}</Text> : null}</DetailPage>;
  if (incident) {
    const event = (incidentDetail?.data as RecordData | undefined)?.event as RecordData | undefined;
    return <DetailPage title={String(event?.title || incident.title || "Incident report")} onClose={() => { setIncident(null); setIncidentDetail(null); }}><Text style={styles.muted}>{`${String(event?.eventType || incident.eventType || "").replaceAll("_", " ")} · ${when(event?.createdAt || incident.createdAt)}`}</Text><Text style={styles.body}>{String(event?.description || "No description recorded.")}</Text><VwinPill onPress={() => void openExternal(`https://vndrly.ai/print-ticket/${id}`)}>Print</VwinPill></DetailPage>;
  }
  return (
    <Card title="Actions" testID="ticket-actions" style={styles.card}>
      <View style={styles.split}>
        {ticket.data?.siteLocationId ? <VwinPill onPress={() => navigate(`/safety-report?siteLocationId=${ticket.data?.siteLocationId}&ticketId=${id}`)}>Safety report</VwinPill> : <View />}
        <VwinPill onPress={() => void openExternal(`https://vndrly.ai/print-ticket/${id}`)}>Print</VwinPill>
      </View>
      <View style={[styles.inner, { borderColor: "#20b8cd" }]}>
        <Text style={styles.strong}>Safety reports</Text>
        <View style={styles.tableHead}><Text style={styles.headCell}>Filed by</Text><Text style={styles.headCell}>Date/Time</Text></View>
        {events.data && reports.length === 0 ? <Text style={styles.muted}>No safety reports filed on this ticket.</Text> : null}
        {reports.map((row) => <Pressable key={String(row.id)} accessibilityRole="button" onPress={() => void openIncident(row)} style={styles.tableRow}><Text style={styles.cell}>{row.isAnonymous ? "Anonymous" : String(row.vendorName || "Filed report")}</Text><Text style={styles.cell}>{when(row.createdAt)}</Text></Pressable>)}
      </View>
      <View style={[styles.inner, { borderColor: "#20b8cd" }]}>
        <Text style={styles.strong}>Changes made to ticket after submission</Text>
        <View style={styles.tableHead}><Text style={styles.headCell}>Changed by</Text><Text style={styles.headCell}>Date/Time</Text></View>
        {transitions.data && changes.length === 0 ? <Text style={styles.muted}>No changes after submission.</Text> : null}
        {changes.map((row) => <Pressable key={String(row.id)} accessibilityRole="button" onPress={() => setChange(row)} style={styles.tableRow}><Text style={styles.cell}>{String(row.actorName || "system")}</Text><Text style={styles.cell}>{when(row.createdAt)}</Text></Pressable>)}
      </View>
    </Card>
  );
}

export function TicketPageNudgeCard({ id }: { id: number }) {
  const { api, identity } = useAdmin();
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const history = useCachedRemote<RecordData[]>(`ticket-nudges:${id}`, () => api.get(`/api/tickets/${id}/nudges`));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const directions = nudgeDirectionsForRole(identity.role);
  const visible = !!ticket.data && isNudgeAllowedForStatus(String(ticket.data.status)) && (directions.up || directions.down) && !blockedNudge.has(String(ticket.data.status));
  async function send(direction: "up" | "down") {
    setBusy(direction);
    setError("");
    try { await api.post(`/api/tickets/${id}/nudge`, { direction, message: message.trim() || undefined }); setMessage(""); await history.reload(); }
    catch (reason) { setError(friendlyError(reason)); }
    finally { setBusy(""); }
  }
  if (ticket.data && !visible) return null;
  return (
    <Card title="Workflow nudge" icon="bell-ring" testID="ticket-nudge-panel" style={styles.card} subtitle="Send a reminder to the next party up or down the chain. Does not change ticket status.">
      <VwinTextarea label="Optional note" value={message} onChangeText={(value) => setMessage(value.slice(0, 500))} placeholder="Optional note (e.g. waiting on approval)" />
      <View style={styles.pills}>{directions.up ? <VwinPill disabled={!!busy} onPress={() => void send("up")}>{busy === "up" ? "Sending…" : "Nudge up"}</VwinPill> : null}{directions.down ? <VwinPill disabled={!!busy} onPress={() => void send("down")}>{busy === "down" ? "Sending…" : "Nudge down"}</VwinPill> : null}</View>
      {error ? <Notice>{error}</Notice> : null}
      {list(history.data).length ? <Text style={styles.label}>RECENT NUDGES</Text> : null}
      {list(history.data).slice(0, 5).map((row) => <Text key={String(row.id)} style={styles.muted}>{`${row.direction === "up" ? "Up" : "Down"} · ${row.message || `Status was ${String(row.ticketStatus || "").replaceAll("_", " ")}`}`}</Text>)}
    </Card>
  );
}

export function TicketPageFlagCard({ id }: { id: number }) {
  const { api, identity } = useAdmin();
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const flag = useCachedRemote<RecordData>(`ticket-flag:${id}`, () => api.get(`/api/tickets/${id}/flag`));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const visible = !!identity.role && !!ticket.data && !blockedNudge.has(String(ticket.data.status));
  async function submit(method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    try {
      if (method === "POST") await api.post(`/api/tickets/${id}/flag`, { reason: reason.trim() || undefined });
      else { await api.delete(`/api/tickets/${id}/flag`); setReason(""); }
      await flag.reload();
    } catch (caught) { setError(friendlyError(caught)); }
    finally { setBusy(false); }
  }
  if (ticket.data && !visible) return null;
  const flagged = !!flag.data?.flagged;
  return (
    <Card title="Flag ticket" icon="flag" testID="ticket-flag-panel" style={styles.card}>
      <Text style={styles.muted}>Flag this job for attention. Everyone on the ticket gets notified.</Text>
      {flagged ? <VwinPill disabled={busy} onPress={() => void submit("DELETE")}>Clear flag</VwinPill> : <><VwinTextarea label="Reason" value={reason} onChangeText={(value) => setReason(value.slice(0, 500))} placeholder="Why flag this job? (optional)" /><VwinPill disabled={busy} onPress={() => void submit("POST")}>Flag job</VwinPill></>}
      {error ? <Notice>{error}</Notice> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12, flexWrap: "wrap" },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  sphere: { position: "absolute", width: 40, height: 40 },
  arrow: { width: 40, height: 40 },
  headerText: { flex: 1, minWidth: 180 },
  headerLine: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  ticketId: { color: "#ececec", fontSize: 18, lineHeight: 24, fontWeight: "700" },
  live: { color: "#48cf85", fontSize: 13, lineHeight: 18, fontWeight: "600" },
  liveDot: { color: "#48cf85" },
  muted: { color: "#bdc7d2", fontSize: 13, lineHeight: 18 },
  body: { color: "#ececec", fontSize: 14, lineHeight: 20 },
  strong: { color: "#ececec", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  label: { color: "#bdc7d2", fontSize: 12, letterSpacing: 0.4, fontWeight: "600" },
  card: { marginTop: 12, overflow: "hidden", borderRadius: 14 },
  pills: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 8 },
  form: { gap: 8 },
  schedule: { width: "100%", gap: 8 },
  warn: { color: "#f6c453", fontSize: 13, lineHeight: 18 },
  table: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  tableHead: { flexDirection: "row", gap: 8, paddingVertical: 6 },
  tableRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#ffffff26" },
  headCell: { flex: 1, color: "#c5d0df", fontSize: 13, fontWeight: "600" },
  cell: { flex: 1, color: "#ececec", fontSize: 13, lineHeight: 18 },
  totals: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  right: { alignItems: "flex-end" },
  afe: { paddingHorizontal: 10, paddingVertical: 2, borderWidth: 1, borderRadius: 16, color: "#ececec", fontSize: 13 },
  split: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  inner: { gap: 8, padding: 12, borderWidth: 2, borderRadius: 12, backgroundColor: "rgba(39,70,95,0.5)" },
  detail: { gap: 12, padding: 16, borderWidth: 1, borderRadius: 14, borderColor: "#20b8cd", backgroundColor: "rgba(18,39,63,0.92)" },
  escapeCatch: { position: "absolute", width: 1, height: 1, opacity: 0 },
});
