import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { buildTicketProofPacket, fieldProofPacket } from "../../../../vndrly/src/lib/proof-packet";
import { useAdmin } from "../../shared/context";
import { useCachedRemote } from "../../shared/data";
import { Card, Icon, Notice } from "../../shared/ui";
import { VwinSelect } from "./vwinControls";
import { list, type RecordData } from "./model";

type ProofHistory = {
  jobId: number | null;
  revision: number;
  approvedRevision: number | null;
  submissions: RecordData[];
};
type GateImage = { phase?: string; objectPath?: string };
type GateVisit = {
  id: number;
  siteName?: string;
  gateName?: string | null;
  admissionStatus?: string;
  checkInTime?: string;
  checkOutTime?: string | null;
  capture?: { images?: GateImage[] };
};

function when(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : String(value);
}

export default function TicketPageProofCard({ id }: { id: number }) {
  const { api, identity } = useAdmin();
  const office = ["vendor", "partner", "admin"].includes(identity.role);
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const lines = useCachedRemote<RecordData[]>(`ticket-lines:${id}`, () => api.get(`/api/tickets/${id}/line-items`));
  const notes = useCachedRemote<RecordData[]>(`ticket-notes:${id}`, () => api.get(`/api/tickets/${id}/note-logs`));
  const history = useCachedRemote<ProofHistory>(`ticket-proof:${id}`, () =>
    office ? api.get(`/api/tickets/${id}/proof-submissions`) : Promise.resolve({ jobId: null, revision: 0, approvedRevision: null, submissions: [] }),
  );
  const gate = useCachedRemote<{ visits?: GateVisit[] }>(`ticket-gate:${id}`, () => api.get(`/api/tickets/${id}/gate-proof`));
  const packet = useMemo(() => {
    const built = buildTicketProofPacket(ticket.data ?? {}, Array.isArray(lines.data) ? lines.data : [], Array.isArray(notes.data) ? notes.data : []);
    return identity.role === "field_employee" ? fieldProofPacket(built, ticket.data?.status == null ? null : String(ticket.data.status)) : built;
  }, [ticket.data, lines.data, notes.data, identity.role]);
  if (!Number.isInteger(id) || id < 1) return <Notice>This ticket link is not valid.</Notice>;
  const title = identity.role === "field_employee" ? "Field Proof Packet" : "Proof-to-Pay Packet";
  return (
    <Card title={title} icon="shield-check" testID="ticket-proof-packet-card" style={styles.card}>
      <View style={styles.summary}>
        <Text style={styles.muted}>
          {ticket.data
            ? packet.status === "complete"
              ? "Core evidence is captured for ticket review, invoice defense, and payment history."
              : "Evidence is still missing before this ticket is fully defensible."
            : "—"}
        </Text>
        <Text style={[styles.progress, packet.status === "complete" && ticket.data ? styles.completeText : null]} testID="ticket-proof-packet-progress">
          {ticket.data ? `${packet.completedCount} of ${packet.totalCount} complete` : "— of — complete"}
        </Text>
      </View>
      <View accessibilityRole="list" style={styles.steps}>
        {packet.sections.map((section) => (
          <View key={section.id} accessibilityRole="text" testID={`ticket-proof-packet-section-${section.id}`} style={styles.step}>
            <View style={styles.stepTitle}>
              <Icon name={section.complete ? "circle-check" : "circle"} size={16} color={section.complete ? "#48cf85" : "#aeb2b7"} />
              <Text style={[styles.stepLabel, section.complete && styles.completeText]}>{section.label}</Text>
            </View>
            <Text style={[styles.stepDetail, section.complete && styles.detailOn]}>{section.detail}</Text>
          </View>
        ))}
      </View>
      <View style={styles.records}>
        {office ? <SubmittedProof history={history.data} error={history.error} /> : null}
        <GateProof data={gate.data} error={gate.error} loading={gate.loading} />
      </View>
    </Card>
  );
}

function SubmittedProof({ history, error }: { history?: ProofHistory; error: string | null }) {
  const { brand } = useAdmin();
  const [selected, setSelected] = useState<string>("");
  const [open, setOpen] = useState(false);
  if (error) return <Notice>Unable to load submitted proof. Reload before reviewing.</Notice>;
  if (!history) return null;
  const revision = selected || String(history.revision || "");
  const packet = list(history.submissions).find((row) => String(row.revision) === revision);
  if (!packet) {
    return history.jobId ? <Text style={styles.body}>Job #{history.jobId} · Proof sheet will be saved when this ticket is submitted.</Text> : null;
  }
  const items = list(packet.lineItems);
  const notes = list(packet.notes);
  const checkIns = list(packet.checkIns);
  const gps = list(packet.gps);
  return (
    <View style={[styles.record, { borderColor: brand.primary }]} testID="submitted-proof-sheet">
      <Text style={styles.recordTitle}>{`Submitted proof sheet · Ticket #${packet.ticketId}`}</Text>
      <Text style={styles.body}>{`Job ${packet.jobId ? `#${packet.jobId}` : "—"} · AFE ${packet.afe || "Not assigned"}`}</Text>
      <VwinSelect
        label="Submission revision"
        value={String(packet.revision)}
        onChangeValue={setSelected}
        options={list(history.submissions).map((row) => ({
          value: String(row.revision),
          label: `${row.revision}${row.revision === history.approvedRevision ? " · Approved" : ""}`,
        }))}
      />
      <Text style={styles.muted}>{`Submitted ${when(packet.submittedAt)} · Saved evidence for this revision. Only the latest revision (${history.revision}) can be reviewed.`}</Text>
      {items.map((line, index) => (
        <Text key={String(line.id ?? index)} style={styles.body}>{`${line.description || "Service"} · ${line.precise_quantity ?? line.quantity ?? "—"} · ${line.precise_unit_price ?? line.unit_price ?? "—"}`}</Text>
      ))}
      {notes.map((note, index) => <Text key={String(note.id ?? index)} style={styles.body}>{String(note.content || "")}</Text>)}
      <Text style={styles.body}>{`${checkIns.length} crew sessions · ${gps.length} recorded location points${packet.gate ? " · Gate coverage included" : ""}`}</Text>
      <Pressable accessibilityRole="button" onPress={() => setOpen((value) => !value)}>
        <Text style={styles.link}>{open ? "Hide saved work and coverage records" : "View saved work and coverage records"}</Text>
      </Pressable>
      {open ? (
        <View style={styles.recordsList}>
          {checkIns.map((session, index) => <Text key={String(session.id ?? index)} style={styles.muted}>{`Crew #${session.employee_id} · ${when(session.check_in_at)} to ${when(session.check_out_at)}`}</Text>)}
          {gps.map((point, index) => <Text key={String(point.id ?? index)} style={styles.muted}>{`${when(point.recorded_at)} · ${point.latitude}, ${point.longitude}`}</Text>)}
        </View>
      ) : null}
      <Text style={styles.muted}>{`Proof reference: ${packet.digest || "—"}`}</Text>
    </View>
  );
}

function GateProof({ data, error, loading }: { data?: { visits?: GateVisit[] }; error: string | null; loading: boolean }) {
  const { brand } = useAdmin();
  const visits = data?.visits ?? [];
  return (
    <View style={[styles.record, { borderColor: brand.primary }]} accessibilityLabel="Gate crossing proof">
      <Text style={styles.recordTitle}>Gate crossing proof</Text>
      {loading && !data ? <Text style={styles.muted}>—</Text> : null}
      {error ? <Notice>Crossing evidence could not be loaded.</Notice> : null}
      {data && !visits.length ? <Text style={styles.body}>No linked crossing evidence recorded. This does not prove that a crossing did not occur.</Text> : null}
      {visits.map((visit) => {
        const images = visit.capture?.images ?? [];
        return (
          <View key={visit.id} style={styles.visit}>
            <Text style={styles.body}>{`${visit.siteName || "Site"} / ${visit.gateName || "Not recorded"}`}</Text>
            <Text style={styles.muted}>{`Entry: ${visit.admissionStatus === "pending" ? "Not recorded" : when(visit.checkInTime)} · Exit: ${visit.checkOutTime ? when(visit.checkOutTime) : "Not recorded"}`}</Text>
            {!images.some((image) => image.phase === "entry") ? <Text style={styles.muted}>No confirmed entry photo recorded.</Text> : null}
            {!images.some((image) => image.phase === "exit") ? <Text style={styles.muted}>No confirmed exit photo recorded.</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12 },
  summary: { gap: 4 },
  muted: { color: "#bdc7d2", fontSize: 13, lineHeight: 18 },
  progress: { color: "#ffffff", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  completeText: { color: "#48cf85" },
  steps: { marginTop: 16, gap: 16 },
  step: { gap: 4 },
  stepTitle: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepLabel: { color: "#aeb2b7", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  stepDetail: { marginLeft: 24, color: "#aeb2b7", fontSize: 12, lineHeight: 18 },
  detailOn: { color: "#ffffff" },
  records: { marginTop: 16, gap: 12 },
  record: { gap: 8, padding: 12, borderWidth: 2, borderRadius: 12, backgroundColor: "rgba(39,70,95,0.5)" },
  recordTitle: { color: "#ececec", fontSize: 16, lineHeight: 22, fontWeight: "600" },
  body: { color: "#ececec", fontSize: 14, lineHeight: 20 },
  link: { color: "#ffffff", fontSize: 14, lineHeight: 20, textDecorationLine: "underline" },
  recordsList: { gap: 4 },
  visit: { gap: 2, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#ffffff26" },
});
