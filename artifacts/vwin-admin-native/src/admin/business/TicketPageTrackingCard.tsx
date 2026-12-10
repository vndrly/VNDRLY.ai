import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAdmin } from "../../shared/context";
import { useCachedRemote } from "../../shared/data";
import { Card, Logo, Notice } from "../../shared/ui";
import { VwinSelect, VwinTextarea } from "./vwinControls";
import type { RecordData } from "./model";

type Person = {
  id: number;
  vendorId?: number;
  isActive?: boolean;
  firstName?: string;
  lastName?: string;
  managedUserId?: number;
};

function placeName(partner: unknown, site: unknown) {
  const partnerName = typeof partner === "string" ? partner : "";
  const siteName = typeof site === "string" ? site : "";
  if (partnerName.startsWith("Warwick") && siteName && !siteName.startsWith("Warwick")) return `Warwick ${siteName}`;
  return siteName || "—";
}

function personId(person: Person) {
  return person.managedUserId ? `managed:${person.managedUserId}` : String(person.id);
}

function personName(person: Person) {
  return `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim() || "Employee";
}

export default function TicketPageTrackingCard({ id }: { id: number }) {
  const { api, identity } = useAdmin();
  const vendorId = Number(identity.vendorId) || 0;
  const ticket = useCachedRemote<RecordData>(`ticket:${id}`, () => api.get(`/api/tickets/${id}`));
  const sessions = useCachedRemote<RecordData[]>(`ticket-sessions:${id}`, () => api.get(`/api/tickets/${id}/crew-sessions`));
  const people = useCachedRemote<Person[]>(`ticket-people:${id}:${vendorId}`, () =>
    vendorId ? api.get(`/api/field-employees?vendorId=${vendorId}&ticketId=${id}`) : Promise.resolve([]),
  );
  const assigned = ticket.data?.gateEmployeeUserId
    ? `managed:${ticket.data.gateEmployeeUserId}`
    : ticket.data?.fieldEmployeeId
      ? String(ticket.data.fieldEmployeeId)
      : "none";
  const [employeeId, setEmployeeId] = useState("none");
  const [description, setDescription] = useState("");
  useEffect(() => {
    if (!ticket.data) return;
    setDescription(String(ticket.data.description ?? ""));
    setEmployeeId(assigned);
  }, [ticket.data, assigned]);
  const eligible = (Array.isArray(people.data) ? people.data : []).filter((person) => person.vendorId === vendorId && person.isActive !== false);
  useEffect(() => {
    if (people.loading || !vendorId || employeeId === "none") return;
    if (!eligible.some((person) => personId(person) === employeeId)) setEmployeeId("none");
  }, [people.loading, people.data, employeeId, vendorId]);
  if (!Number.isInteger(id) || id < 1) return <Notice>This ticket link is not valid.</Notice>;
  const row = ticket.data ?? {};
  const status = String(row.status ?? "");
  const canEdit = status !== "approved" && status !== "cancelled";
  const canAssign = canEdit && (identity.role === "admin" || identity.role === "vendor");
  const canEditDescription = canEdit && identity.role !== "partner" && identity.role !== "admin";
  const gate = String(row.workTypeName ?? "").toLowerCase() === "gatekeeping";
  const crew = crewHours(Array.isArray(sessions.data) ? sessions.data : []);
  return (
    <Card title="Tracking Details" icon="clipboard-list" testID="ticket-page-tracking" style={styles.card}>
      {ticket.error && !ticket.data ? <Notice>{ticket.error}</Notice> : null}
      <View style={styles.grid}>
        <Fact label="Site:">{placeName(row.partnerName, row.siteName)}</Fact>
        <Fact label="Partner:">
          {row.partnerLogoUrl ? <Logo uri={String(row.partnerLogoUrl)} width={180} height={48} fitIntrinsic /> : String(row.partnerName || "—")}
        </Fact>
        <Fact label="Vendor:">
          {row.vendorLogoUrl ? <Logo uri={String(row.vendorLogoUrl)} width={180} height={48} fitIntrinsic /> : String(row.vendorName || "—")}
        </Fact>
        <Fact label="Work Type:">
          <Text style={styles.valueText}>{String(row.workTypeName || "—")}</Text>
          {row.afe ? <Text style={styles.afe}>{String(row.afe)}</Text> : null}
        </Fact>
        <Fact label="Initiated by:">{String(row.createdByName || "—")}</Fact>
        <Fact label="Closed by:">{String(row.closedByName || "—")}</Fact>
        <View style={styles.cell}>
          {canAssign ? (
            <>
              <VwinSelect
                label={gate ? "Gate Employee:" : "Field Employee:"}
                value={employeeId}
                onChangeValue={setEmployeeId}
                options={[{ value: "none", label: "Unassigned" }, ...eligible.map((person) => ({ value: personId(person), label: personName(person) }))]}
                testID="select-edit-field-employee"
              />
              {!people.loading && people.data && eligible.length === 0 ? (
                <Text style={styles.muted}>{gate ? "No active gate employees have access to this site." : "No active field employees on your vendor."}</Text>
              ) : null}
            </>
          ) : (
            <>
              <Text style={styles.muted}>{gate ? "Gate Employee:" : "Field Employee:"}</Text>
              <Text style={styles.valueText}>{String(row.fieldEmployeeName || "—")}</Text>
            </>
          )}
        </View>
      </View>
      <View style={styles.description}>
        {canEditDescription ? (
          <VwinTextarea label="Description:" value={description} onChangeText={setDescription} placeholder="Enter description..." testID="input-description" />
        ) : (
          <>
            <Text style={styles.muted}>Description:</Text>
            <Text style={styles.valueText}>{String(row.description || "—")}</Text>
          </>
        )}
      </View>
      {crew.length > 0 ? (
        <View testID="text-crew-on-ticket">
          <Text style={styles.muted}>{`Field Employees on Ticket (${crew.length}):`}</Text>
          {crew.map((member) => (
            <View key={member.name} style={styles.crewRow}>
              <Text style={styles.valueText}>{member.name}</Text>
              <Text style={styles.muted}>{member.hours}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {row.kickbackReason ? (
        <View style={styles.kickback}>
          <Text style={styles.kickbackTitle}>Kickback Reason</Text>
          <Text style={styles.kickbackBody}>{String(row.kickbackReason)}</Text>
        </View>
      ) : null}
    </Card>
  );
}

function crewHours(sessions: RecordData[]) {
  const byEmployee = new Map<number, { name: string; ms: number }>();
  for (const session of sessions) {
    const employee = Number(session.employeeId);
    const start = session.checkInAt ? new Date(String(session.checkInAt)).getTime() : 0;
    const end = session.checkOutAt ? new Date(String(session.checkOutAt)).getTime() : Date.now();
    const duration = start && end > start ? end - start : 0;
    const current = byEmployee.get(employee);
    const name = String(session.employeeName || `Employee #${employee}`);
    if (current) current.ms += duration;
    else byEmployee.set(employee, { name, ms: duration });
  }
  return Array.from(byEmployee.values()).map((member) => ({
    name: member.name,
    hours: `${Math.max(0, member.ms / 3600000).toFixed(2)} hrs`,
  }));
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.muted}>{label}</Text>
      {typeof children === "string" || typeof children === "number" ? <Text style={styles.valueText}>{children}</Text> : children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  cell: { width: "47%", minWidth: 140, gap: 4 },
  muted: { color: "#b3b3b3", fontSize: 13 },
  valueText: { color: "#ececec", fontSize: 14, fontWeight: "600" },
  afe: {
    alignSelf: "flex-start",
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "#1d4f91",
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
    overflow: "hidden",
  },
  description: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#ffffff20" },
  crewRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, marginTop: 4 },
  kickback: { marginTop: 12, padding: 12, borderWidth: 1, borderColor: "#6b7280", borderRadius: 8, backgroundColor: "#4b5563", gap: 4 },
  kickbackTitle: { color: "#fbbf24", fontSize: 14, fontWeight: "700" },
  kickbackBody: { color: "#ffffff", fontSize: 12 },
});
