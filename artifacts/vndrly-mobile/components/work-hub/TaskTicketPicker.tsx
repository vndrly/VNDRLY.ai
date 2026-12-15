import React, { useState } from "react";
import { Text, View, ScrollView } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { formatTicketTrackingNumber } from "@workspace/db/format";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";
import { StaffingCheck, StaffingInput, StaffingNote } from "./CalendarStaffingControls";
import type { TaskTicketSelection, TicketService } from "../../../vndrly/src/components/work-hub/task-ticket-picker";

export type { TaskTicketSelection };
export default function TaskTicketPicker({ owner, value, onChange, disabled = false }: {
  owner: { type: "vendor" | "partner"; id: number }; value: TaskTicketSelection | null;
  onChange: (value: TaskTicketSelection | null) => void; disabled?: boolean;
}) {
  const [number, setNumber] = useState(""), [search, setSearch] = useState("");
  const [scope] = useState(captureAuthScope);
  const find = useMutation({ mutationFn: () => apiFetch<{ id: number; siteName: string; partnerName: string; status: string; services: TicketService[] }>(
    `/api/work-hub/task-ticket-options?${new URLSearchParams({ number: number.trim(), ownerType: owner.type, ownerId: String(owner.id) })}`, {}, scope),
    onSuccess: ticket => { setSearch(""); onChange({ ticketId: ticket.id, serviceIds: [] }); } });
  const query = search.toLowerCase().trim();
  return <View accessibilityLabel="Ticket services" style={{ gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}><View style={{ flex: 1 }}><StaffingInput label="Ticket number" value={number} disabled={disabled || find.isPending} onChange={text => { setNumber(text); onChange(null); find.reset(); }} /></View>
      <WorkHubMiniCardButton disabled={disabled || !number.trim() || find.isPending} onPress={() => find.mutate()}>Find ticket</WorkHubMiniCardButton></View>
    {find.error && <StaffingNote error>{find.error.message}</StaffingNote>}
    {find.data && <>
      <Text style={{ color: "#ececec", fontFamily: "Inter_700Bold" }}>{formatTicketTrackingNumber(find.data.id)} · {find.data.partnerName}</Text><StaffingNote>{find.data.siteName}</StaffingNote>
      <StaffingInput label="Search service codes and descriptions" caption="Services for this task" value={search} onChange={setSearch} disabled={disabled} />
      <ScrollView nestedScrollEnabled accessibilityLabel="Partner service catalog" style={{ maxHeight: 208 }} contentContainerStyle={{ gap: 8 }}>
        {find.data.services.filter(service => [service.code, service.name, service.description].some(text => text?.toLowerCase().includes(query))).map(service => <View key={service.id} style={{ gap: 4 }}>
          <StaffingCheck label={`${service.code ? `${service.code} · ` : ""}${service.name}`} caption={`${service.code ? `${service.code} · ` : ""}${service.name}`} disabled={disabled} checked={value?.serviceIds.includes(service.id) ?? false}
            onPress={() => onChange({ ticketId: find.data!.id, serviceIds: value?.serviceIds.includes(service.id) ? value.serviceIds.filter(id => id !== service.id) : [...(value?.serviceIds ?? []), service.id] })} />
          {!!service.description && <StaffingNote>{service.description}</StaffingNote>}
        </View>)}
      </ScrollView>
      {!find.data.services.length && <StaffingNote>No matching vendor services are available in this partner's catalog.</StaffingNote>}
      <StaffingNote>{value?.serviceIds.length ?? 0} selected. Work from each person and visit will accumulate on this ticket; this does not add a charge or complete the ticket.</StaffingNote>
    </>}
  </View>;
}
