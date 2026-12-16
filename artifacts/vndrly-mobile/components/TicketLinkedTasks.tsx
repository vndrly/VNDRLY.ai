import React, { useRef, useState } from "react";
import { Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import {useTranslation} from 'react-i18next';
import {ModalPressable as Pressable} from './ModalDraft';
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileCommandEnvelope } from "@/lib/work-hub-mobile";
import { formatRecordedHours } from "../../vndrly/src/lib/dashboard-shift-hours";
import type { TicketService } from "../../vndrly/src/lib/task-ticket-model";
import WorkHubIcon from "./work-hub/WorkHubIcon";
import WorkHubMiniCardButton from "./work-hub/WorkHubMiniCardButton";
import { StaffingDateField, StaffingInput, StaffingNote, StaffingSelect } from "./work-hub/CalendarStaffingControls";
import { gateDashboardCardTitle } from "./gate/gate-dashboard-density";

type Contribution = { serviceId: number; workedOn: string; minutesWorked: number; quantity?: number; notes: string; actorUserId: number; actorName: string | null; recordedAt: string };
type LinkedTask = { id: string; title: string; description: string | null; minutesWorked: number; services?: TicketService[]; contributions?: Contribution[]; version?: number; owner?: { type: "vendor" | "partner"; id: number }; canContribute?: boolean };

export default function TicketLinkedTasks({ ticketId }: { ticketId: number }) {
  const { user, activeMembershipId } = useAuth(), { primary } = useColors();
  const {i18n}=useTranslation(),es=i18n.language.startsWith('es');
  const tasks = useQuery({ queryKey: ["ticket-linked-tasks", ticketId, user?.id, activeMembershipId, user?.vendorId, user?.partnerId],
    enabled: !!user && !!ticketId, retry: false, queryFn: ({ signal }) => apiFetch<LinkedTask[]>(`/api/tickets/${ticketId}/linked-tasks`, { signal }) });
  if (!tasks.data?.length) return null;
  return <View accessibilityLabel={es?'Tareas vinculadas':'Linked tasks'} style={{ borderWidth: 2, borderColor: primary, borderRadius: 14, padding: 12, gap: 12, backgroundColor: "#242426" }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><WorkHubIcon name="clipboard-list" color={primary} /><Text accessibilityRole="header" style={gateDashboardCardTitle}>{es?'Tareas vinculadas':'Linked tasks'}</Text></View>
    {tasks.data.map(task => <View key={task.id} style={{flexDirection:'row',alignItems:'flex-start',gap:8,borderTopWidth:1,borderTopColor:'#3a3a3a',paddingVertical:8}}><View style={{flex:1,minWidth:0,gap:8}}>
      <Text style={{ color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 14 }}>{task.title}</Text>
      {!!task.description && <StaffingNote>{task.description}</StaffingNote>}
      {task.services?.map(service => <View key={service.id} style={{ borderWidth: 1, borderColor: primary, borderRadius: 8, padding: 8, gap: 8 }}>
        <Text style={{ color: "#ececec", fontFamily: "Inter_700Bold" }}>{service.code ? `${service.code} · ` : ""}{service.name}</Text>
        {!!service.description && <StaffingNote>{service.description}</StaffingNote>}
        {task.contributions?.filter(entry => entry.serviceId === service.id).map((entry, index) => <View key={index} style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a", paddingTop: 8 }}>
          <StaffingNote>{entry.actorName ?? `Worker #${entry.actorUserId}`} · {entry.workedOn} · {formatRecordedHours(entry.minutesWorked * 60000)}{entry.quantity != null ? ` · Quantity: ${entry.quantity}` : ""}</StaffingNote><StaffingNote>{entry.notes}</StaffingNote>
        </View>)}
      </View>)}
      {task.canContribute && !!task.services?.length && <TaskContribution key={`${user?.id}:${activeMembershipId}:${task.id}`} task={task} ticketId={ticketId} />}
    </View><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14,fontVariant:['tabular-nums'],flexShrink:0}}>{formatRecordedHours(task.minutesWorked*60000)}</Text></View>)}
    <StaffingNote>Work is accumulated by person, date and service. Adding work does not complete or submit this ticket.</StaffingNote>
    <Text style={{ color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 14 }}>{es?'Horas declaradas en tareas':'Reported task hours'} · {formatRecordedHours(tasks.data.reduce((minutes, task) => minutes + task.minutesWorked, 0) * 60000)}</Text>
  </View>;
}

function TaskContribution({ task, ticketId }: { task: LinkedTask; ticketId: number }) {
  const [open, setOpen] = useState(false), [serviceId, setServiceId] = useState(String(task.services?.[0]?.id ?? ""));
  const [workedOn, setWorkedOn] = useState(() => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; });
  const [minutes, setMinutes] = useState(""), [quantity, setQuantity] = useState(""), [notes, setNotes] = useState("");
  const [scope] = useState(captureAuthScope), cache = useQueryClient();
  const attempt = useRef<{ key: string; operationId: string } | null>(null);
  const save = useMutation({ mutationFn: async () => {
    if (!task.owner || task.version == null) throw Error("Refresh this ticket before adding work.");
    if (!/^\d+$/.test(minutes) || Number(minutes) > 1440 || !notes.trim() || !workedOn || (quantity !== "" && !(Number(quantity) > 0))) throw Error("Enter a valid date, minutes worked, quantity and work performed.");
    const payload = { serviceId: Number(serviceId), workedOn, minutesWorked: Number(minutes), ...(quantity ? { quantity: Number(quantity) } : {}), notes: notes.trim() };
    const key = JSON.stringify([task.id, task.version, payload]);
    if (attempt.current?.key !== key) attempt.current = { key, operationId: randomUUID() };
    await apiFetch(`/api/work-hub/tasks/${task.id}/work-contributions`, { method: "POST", body: JSON.stringify(mobileCommandEnvelope(task.owner, payload, task.version, { kind: "organization", id: task.owner.id }, attempt.current.operationId)) }, scope);
  }, onSuccess: () => { setMinutes(""); setQuantity(""); setNotes(""); attempt.current = null; void cache.invalidateQueries({ queryKey: ["ticket-linked-tasks", ticketId] }); } });
  const {primary}=useColors();
  return <View style={{ gap: 8,marginTop:8 }}><Pressable accessibilityRole="button" accessibilityLabel="Add my work" accessibilityState={{expanded:open}} aria-expanded={open} onPress={() => setOpen(value => !value)} style={{flexDirection:'row',alignItems:'center',gap:4}}><View style={{transform:[{rotate:open?'90deg':'0deg'}]}}><WorkHubIcon name="chevron-right" size={16} color={primary}/></View><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20}}>Add my work</Text></Pressable>
    {open && <><StaffingSelect label="Service" value={serviceId} options={(task.services ?? []).map(service => ({ value: String(service.id), label: `${service.code ? `${service.code} · ` : ""}${service.name}` }))} onChange={setServiceId} disabled={save.isPending} />
      <StaffingDateField label="Date performed" caption="Date performed" mode="date" value={workedOn} onChange={setWorkedOn} disabled={save.isPending} />
      <View style={{ flexDirection: "row", gap: 8 }}><View style={{ flex: 1 }}><StaffingInput label="Minutes worked" value={minutes} onChange={setMinutes} numeric disabled={save.isPending} /></View><View style={{ flex: 1 }}><StaffingInput label="Quantity (optional)" value={quantity} onChange={setQuantity} disabled={save.isPending} /></View></View>
      <StaffingInput label="Work performed" value={notes} onChange={setNotes} maxLength={4000} disabled={save.isPending} />
      {save.error && <StaffingNote error>{save.error.message}</StaffingNote>}
      <View style={{ alignItems: "flex-end" }}><WorkHubMiniCardButton disabled={save.isPending || !notes.trim() || !workedOn || minutes === ""} onPress={() => save.mutate()}>Save work</WorkHubMiniCardButton></View>
    </>}
  </View>;
}
