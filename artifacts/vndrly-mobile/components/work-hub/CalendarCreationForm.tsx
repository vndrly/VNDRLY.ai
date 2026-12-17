import CalendarEventFormNative from './CalendarEventFormNative';
import CalendarAssigneePickerNative from './CalendarAssigneePickerNative';
import {Feather} from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useBrand } from "@/hooks/use-brand";
import AuthedImage from "@/components/AuthedImage";
import {SvgXml} from "react-native-svg";
import halftone from "@/assets/images/shift-modal-halftone.json";
import DismissibleModal from "@/components/DismissibleModal";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { router } from "expo-router";
import TaskTicketPicker, { type TaskTicketSelection } from "./TaskTicketPicker";
import WorkHubIcon from './WorkHubIcon';
import TaskDueField from "./TaskDueField";
import { localMeetingTime } from "@/lib/meeting-scheduling";
import { mobileCommandEnvelope, type mobileOwner } from "@/lib/work-hub-mobile";
import { StaffingCheck, StaffingDateField, StaffingInput, StaffingNote, StaffingSelect } from "./CalendarStaffingControls";

type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
type Person = { id: number; displayName: string; sameCompany?: boolean };
type Crew = { id: string; name: string };
type Command = ReturnType<typeof mobileCommandEnvelope>;
const priorities = ["low", "normal", "high", "urgent"].map(value => ({ value, label: value[0].toUpperCase() + value.slice(1) }));
const toggle = <T,>(entries: T[], value: T) => entries.includes(value) ? entries.filter(entry => entry !== value) : [...entries, value];

export default function CalendarCreationForm(props:{kind:"Task"|"Event";owner:Owner;selectedDay:string;onClose:()=>void;onSaved:()=>void;canAssign?:boolean;requireAssignment?:boolean}){return props.kind==="Event"?<CalendarEventFormNative owner={props.owner} onClose={props.onClose} onSaved={props.onSaved}/>:<TaskCreationForm {...props}/>;}
function TaskCreationForm({ kind, owner, selectedDay, onClose, onSaved, canAssign=true,requireAssignment=false }: {
  kind: "Task" | "Event"; owner: Owner; selectedDay: string; onClose: () => void; onSaved: () => void;canAssign?:boolean;requireAssignment?:boolean;
}) {
  const { primary } = useColors();
  const brand = useBrand();
  const {height,width}=useWindowDimensions();
  const scope = useRef(captureAuthScope()).current;
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [startDay, setStartDay] = useState(kind === "Event" ? selectedDay : "");
  const [endDay, setEndDay] = useState(selectedDay);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [priority, setPriority] = useState("normal");
  const [attachTicket, setAttachTicket] = useState(false);
  const [ticket, setTicket] = useState<TaskTicketSelection | null>(null);
  const [people, setPeople] = useState<number[]>([]);
  const [crews, setCrews] = useState<string[]>([]);
  const [showPeople, setShowPeople] = useState(kind === "Event" || requireAssignment);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const commands = useRef<Command[]>([]);
  const inFlight = useRef(false);
  const task = kind === "Task";
  const team = useQuery({
    queryKey: ["work-hub", "calendar-create-team", scope.generation, owner.type, owner.id],
    enabled: showPeople&&(!task||canAssign), retry: false,
    queryFn: async ({ signal }) => {
      const [people, crews] = await Promise.all([
        apiFetch<Person[]>("/api/work-hub/people", { signal }, scope),
        requireAssignment ? Promise.resolve([] as Crew[]) : apiFetch<Crew[]>("/api/work-hub/crews", { signal }, scope),
      ]);
      return { people, crews };
    },
  });
  async function save() {
    if (inFlight.current || !title.trim()) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (!commands.current.length) {
        if (task && requireAssignment && !people.length) throw new Error("Select at least one individual.");
        if (task && attachTicket && !ticket?.serviceIds.length) throw new Error("Find a ticket and select its services.");
        const start = task && !startDay && !startTime ? null : localMeetingTime(startDay, startTime);
        const end = task ? null : localMeetingTime(endDay, endTime);
        if ((!task && (!start || !end || end <= start)) || (task && (startDay || startTime) && !start)) {
          throw new Error(task ? "Enter a valid due date and time." : "Enter a valid start and a later end.");
        }
        const crewMembers = await Promise.all(crews.map(id => apiFetch<{ userId: number }[]>(`/api/work-hub/crews/${encodeURIComponent(id)}/members`, {}, scope)));
        const recipients = [...new Set([...people, ...crewMembers.flat().map(row => row.userId).filter(Boolean)])];
        const payloads = task
          ? (recipients.length ? recipients : [null]).map(assigneeUserId => ({ title: title.trim(), description: notes, priority, dueAt: start, assigneeUserId, ...(attachTicket && ticket ? { ticket } : {}) }))
          : [{ title: title.trim(), agenda: notes, startsAt: start, endsAt: end, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            participantUserIds: recipients, recordingAllowed: false, calendarEvent: true }];
        commands.current = payloads.map(payload => mobileCommandEnvelope(owner, payload, undefined, { kind: "organization", id: owner.id }, randomUUID()));
      }
      const path = task ? "/api/work-hub/tasks" : "/api/work-hub/meetings";
      while (commands.current.length) {
        await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(commands.current[0]) }, scope);
        commands.current.shift();
      }
      onSaved();
      onClose();
      if (task && attachTicket && ticket) router.push(`/ticket/${ticket.ticketId}` as never);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The save could not be confirmed.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const locked = busy || commands.current.length > 0;
  return <DismissibleModal visible transparent transparentSurface contentHasCloseControl onRequestClose={onClose} dismissDisabled={busy}
    hasUnsavedChanges={Boolean(title || notes || startDay || startTime || priority !== "normal" || attachTicket || people.length || crews.length || commands.current.length)}>
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 12, backgroundColor: "#000b" }}><View testID="task-creation-frame" style={{ width: "100%", maxWidth: 640, maxHeight:Math.max(0,height-32),padding:12,gap:8, borderWidth: 2, borderColor: primary, borderRadius: 12, backgroundColor: "#242426", overflow: "hidden" }}>
      <SvgXml pointerEvents="none" xml={halftone.replace('fill="white"',`fill="${primary}"`)} width="100%" height={350} style={{position:"absolute",top:0,left:0,opacity:.13}}/>
      <View style={{minHeight:44,flexShrink:0, flexDirection: "row", alignItems: "center", gap: 8 }}>{!!(brand.logoSquareUrl||brand.logoUrl)&&<AuthedImage accessibilityLabel={`${brand.name} logo`} uri={brand.logoSquareUrl||brand.logoUrl} style={{width:44,height:44}} resizeMode="contain"/>}<Text accessibilityRole="header" style={[gateDashboardCardTitle, { flex: 1 }]}>Add {kind}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Close Add ${kind}`} disabled={busy} onPress={onClose} style={{position:"absolute",right:-10,top:-10,width:44,height:44,alignItems:"center",justifyContent:"center"}}><Feather name="x" size={18} color="#ececec"/></Pressable></View>
      <ScrollView style={{flexGrow:0,flexShrink:1,minHeight:0}} contentContainerStyle={{padding:0,gap:8}} keyboardShouldPersistTaps="handled">
      <StaffingInput compact label="Title" value={title} onChange={setTitle} maxLength={200} disabled={locked} />
      <StaffingInput compact label={task ? "Description" : "Notes"} value={notes} onChange={setNotes} multiline multilineHeight={task?62:72} maxLength={20000} disabled={locked} />
      {task ? <View style={{ flexDirection:width<=430?"column":"row", gap: 8, alignItems:width<=430?"stretch":"flex-end" }}><View style={{flex:width>430?1:undefined}}><TaskDueField value={startDay ? `${startDay}T${startTime || "00:00"}` : ""} onChange={value => { const [day, time] = value.split("T"); setStartDay(day ?? ""); setStartTime(time ?? ""); }} disabled={locked} /></View><View style={{flex:width>430?1:undefined}}><StaffingSelect compact label="Priority" value={priority} options={priorities} onChange={setPriority} disabled={locked} /></View></View> : <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}><StaffingDateField label={task ? "Due date" : "Start date"} caption={task ? "Due date (optional)" : "Start date"}
          mode="date" value={startDay} onChange={setStartDay} disabled={locked} /></View>
        <View style={{ flex: 1 }}><StaffingDateField label={task ? "Due time" : "Start time"} caption={task ? "Due time" : "Start time"}
          mode="time" value={startTime} onChange={setStartTime} disabled={locked} /></View>
      </View>}
      {!task && <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}><StaffingDateField label="End date" caption="End date" mode="date" value={endDay} onChange={setEndDay} disabled={locked} /></View>
          <View style={{ flex: 1 }}><StaffingDateField label="End time" caption="End time" mode="time" value={endTime} onChange={setEndTime} disabled={locked} /></View>
        </View>}
      {task?canAssign&&<Pressable accessibilityRole="button" accessibilityLabel={requireAssignment?"Assign individuals":"Assign crew or individuals (optional)"} accessibilityState={{expanded:showPeople}} aria-expanded={showPeople} disabled={locked} onPress={()=>setShowPeople(value=>!value)} style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:4}}><Text style={{color:'#ececec',fontFamily:'Inter_600SemiBold',fontSize:13,lineHeight:20,fontWeight:'600'}}>{requireAssignment?"Assign individuals":"Assign crew or individuals (optional)"}</Text></Pressable>:<ProfileMiniCardButton borderColor={primary} disabled={locked} onPress={()=>setShowPeople(value=>!value)}>Invite crews or individuals</ProfileMiniCardButton>}
      {showPeople&&(!task||canAssign) && <>
        {team.isError && <StaffingNote error>{task?(requireAssignment?"Assignments could not load.":"Assignments could not load. You can still add this task unassigned."):"Crews and individuals could not load."}</StaffingNote>}
        {!team.isError&&<CalendarAssigneePickerNative compact individualsOnly={requireAssignment} required={requireAssignment} people={team.data?.people??[]} crews={team.data?.crews??[]} userIds={people} crewIds={crews} disabled={locked} onUsers={setPeople} onCrews={setCrews}/>}

      </>}
      {!!message && <StaffingNote error>{message}</StaffingNote>}
      {task && <><View style={{ alignItems: "flex-start" }}><StaffingCheck label="Attach to ticket" caption="Attach to ticket" checked={attachTicket} disabled={locked} onPress={() => { setAttachTicket(value => !value); setTicket(null); }} /></View>
        {attachTicket && <TaskTicketPicker owner={owner} value={ticket} onChange={setTicket} disabled={locked} />}</>}
      </ScrollView>
      <View style={{flexShrink:0, flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 8, borderTopWidth: 1, borderTopColor: "#3a3a3a", paddingTop: 8 }}>
      <ProfileMiniCardButton inHeader style={{minWidth:88,paddingHorizontal:14}} borderColor={primary} disabled={!title.trim() || (task && requireAssignment && !people.length) || (task && attachTicket && !ticket?.serviceIds.length)} loading={busy} onPress={() => void save()}>
        {busy?'Adding…':`Add ${kind}`}
      </ProfileMiniCardButton>
      <ProfileMiniCardButton inHeader style={{minWidth:88,paddingHorizontal:14}} borderColor={primary} disabled={busy} onPress={onClose}>Cancel</ProfileMiniCardButton>
      </View>
    </View></View>
  </DismissibleModal>;
}
