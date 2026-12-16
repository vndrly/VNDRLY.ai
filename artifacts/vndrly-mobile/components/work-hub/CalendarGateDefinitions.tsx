import CalendarAssigneePickerNative from './CalendarAssigneePickerNative';
import BrandedCheckbox from '../BrandedCheckbox';
import BrandedDateField from '../BrandedDateField';
import GateSelectField from '../GateSelectField';
import Button from './WorkHubMiniCardButton';
import {ModalPressable as Pressable} from '../ModalDraft';
import React, { useEffect,useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { fleetWallTimeToInstant, fleetInstantToWallTime } from "@workspace/api-zod";
import {ScrollView,Text, View,useWindowDimensions} from "react-native";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileCommandEnvelope, type mobileOwner } from "@/lib/work-hub-mobile";
import { StaffingCheck, StaffingDateField, StaffingInput, StaffingNote, StaffingSelect, weekdays } from "./CalendarStaffingControls";

type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
export type Gate = { id: string; name: string; siteId: number; siteName: string;topology?:{parentGateId?:string|null}|null };
export type Definition = { id: string; version: number; stationId: string; startsAtLocal: string; endsAtLocal: string; weekdays: number[];
  timezone: string; requiredCount: number; notes?: string; watches: { id: string; startsAt: string; people: { id: number; name: string }[] }[] };
const path = "/api/work-hub/gate-shift-definitions";
const toggle = <T,>(values: T[], value: T) => values.includes(value) ? values.filter(item => item !== value) : [...values, value];
const fresh = (stationId?: string) => ({ stationIds: stationId ? [stationId] : [], startsAtLocal: "06:00", endsAtLocal: "18:00",
  weekdays: [0, 1, 2, 3, 4, 5, 6], requiredCount: 1, timezone: "America/Chicago", notes: "", userIds: [] as number[], crewIds: [] as string[] });
export const gateLabel=(gate:Gate,gates:Gate[])=>{if(!/^San Roman Completions(?: [12])?$/i.test(gate.siteName.trim()))return gate.siteName+' | '+gate.name;const number=(name:string)=>name.trim().match(/^(?:(?:Warwick )?San Roman Completions |Gate )?([12])$/i)?.[1],n=number(gate.name);if(!n)return 'San Roman Completions | '+gate.name;const peer=gates.find(other=>other.id!==gate.id&&other.siteId===gate.siteId&&(gate.topology?.parentGateId===other.id||other.topology?.parentGateId===gate.id)),pn=peer&&number(peer.name);return pn&&pn!==n?'San Roman Completions '+n+'>'+pn:'San Roman Completions '+n;};
const clockLabel=(clock:string)=>{const [h,m]=clock.split(':').map(Number);return String(h%12||12).padStart(2,'0')+':'+String(m).padStart(2,'0')+' '+(h>=12?'PM':'AM');};
const times=Array.from({length:96},(_,i)=>{const value=String(Math.floor(i/4)).padStart(2,'0')+':'+String(i%4*15).padStart(2,'0');return {value,label:clockLabel(value)};});

export default function CalendarGateDefinitions({ owner, stationId, day, onSaved, onDay,onBusyChange }: {
  owner: Owner; stationId?: string; day: string; onSaved: () => void; onDay: (day: string) => void;onBusyChange?:(busy:boolean)=>void;
}) {
  const { primary } = useColors(),{width}=useWindowDimensions();
  const scope = useRef(captureAuthScope()).current;
  const [selected, setSelected] = useState("");
  const [form, setForm] = useState(() => fresh(stationId));
  const [single, setSingle] = useState(false);
  const [shiftDay, setShiftDay] = useState(day);

  const [busy, setBusy] = useState(false);
  const [deleting,setDeleting]=useState(false);
  const [showWatches, setShowWatches] = useState(false);
  const [message, setMessage] = useState("");
  const attempt = useRef<{ endpoint: string; command: ReturnType<typeof mobileCommandEnvelope> } | undefined>(undefined);
  const inFlight = useRef(false);
  const options = useQuery({
    queryKey: ["work-hub", "calendar-gate-definitions", scope.generation, owner.id], retry: false,
    queryFn: ({ signal }) => apiFetch<{ gates: Gate[]; definitions: Definition[] }>(`${path}?vendorId=${owner.id}`, { signal }, scope),
  });
  const people = useQuery({
    queryKey: ["work-hub", "calendar-gate-people", scope.generation, owner.id], retry: false,
    queryFn: ({ signal }) => apiFetch<{ id: number; displayName: string }[]>("/api/work-hub/people", { signal }, scope),
  });
  const crews = useQuery({
    queryKey: ["work-hub", "calendar-gate-crews", scope.generation, owner.id], retry: false,
    queryFn: ({ signal }) => apiFetch<{ id: string; name: string }[]>("/api/work-hub/crews", { signal }, scope),
  });
  const gates = options.data?.gates ?? [];
  const saved = options.data?.definitions.find(item => item.id === selected);
  function edit(patch: Partial<typeof form>) {
    if (inFlight.current || attempt.current) return;
    setForm(current => ({ ...current, ...patch }));
    setMessage("");
  }
  function choose(id: string) {
    const definition = options.data?.definitions.find(item => item.id === id);
    setSelected(id); setSingle(false); setShowWatches(false); setMessage("");
    setForm(definition ? { ...fresh(definition.stationId), startsAtLocal: definition.startsAtLocal, endsAtLocal: definition.endsAtLocal,
      timezone: definition.timezone, weekdays: definition.weekdays, requiredCount: definition.requiredCount, notes: definition.notes ?? "" } : fresh());
  }
  async function save(deleting = false) {
    if (inFlight.current || options.isError || !options.data) return;
    setBusy(true);setDeleting(deleting); setMessage(""); inFlight.current = true;
    try {
      if (!attempt.current) {
        let endpoint = path;
        let context: { kind: "organization" | "gate"; id: number } = { kind: "organization", id: owner.id };
        let payload: unknown = { ...form, ...(saved ? { id: saved.id, version: saved.version } : {}) };
        if (deleting && saved) {
          endpoint += "/retire";
          payload = { id: saved.id, version: saved.version };
        } else if (single) {
          const gate = gates.find(item => item.id === form.stationIds[0]);
          if (!gate || form.stationIds.length !== 1) throw new Error("Choose one gate and a date.");
          const endDay = new Date(`${shiftDay}T00:00:00Z`);
          if (!Number.isFinite(endDay.getTime())) throw new Error("Choose a valid date.");
          if (form.endsAtLocal <= form.startsAtLocal) endDay.setUTCDate(endDay.getUTCDate() + 1);
          const start = fleetWallTimeToInstant(`${shiftDay}T${form.startsAtLocal}`, form.timezone);
          const end = fleetWallTimeToInstant(`${endDay.toISOString().slice(0, 10)}T${form.endsAtLocal}`, form.timezone);
          if (start.status !== "resolved" || end.status !== "resolved") throw new Error("Choose a start and end time that occur once on this date.");
          const members = await Promise.all(form.crewIds.map(id => apiFetch<{ userId: number }[]>(`/api/work-hub/crews/${encodeURIComponent(id)}/members`, {}, scope)));
          endpoint = "/api/work-hub/shifts";
          context = { kind: "gate", id: gate.siteId };
          payload = { title: `${gateLabel(gate,gates)} — ${clockLabel(form.startsAtLocal)}–${clockLabel(form.endsAtLocal)}`, startsAt: start.instant, endsAt: end.instant,
            timezone: form.timezone, siteLocationId: gate.siteId, gateStationId: gate.id, requiredStaffCount: form.requiredCount,
            workStartPolicy: "on_site", instructions: form.notes, assigneeUserIds: [...new Set([...form.userIds, ...members.flat().map(item => item.userId).filter(Boolean)])] };
        }
        attempt.current = { endpoint, command: mobileCommandEnvelope(owner, payload, undefined, context, randomUUID()) };
      }
      await apiFetch(attempt.current.endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(attempt.current.command) }, scope);
      attempt.current = undefined;
      onSaved();
    } catch (error) {
      if ([400, 403, 409, 422].includes((error as { status?: number }).status ?? 0)) {
        attempt.current = undefined;
        void options.refetch();
      }
      setMessage(error instanceof Error ? error.message : "Save could not be confirmed.");
    } finally {setDeleting(false); setBusy(false); inFlight.current = false; }
  }
  const locked = busy || Boolean(attempt.current);
  const canSave = form.stationIds.every(id => gates.some(gate => gate.id === id))
    && (single ? form.stationIds.length === 1 && Boolean(shiftDay) : Boolean(form.stationIds.length && form.weekdays.length))
    && Number.isInteger(form.requiredCount) && form.requiredCount >= 1 && form.requiredCount <= 20;
  useEffect(()=>{onBusyChange?.(busy);return()=>onBusyChange?.(false);},[busy,onBusyChange]);
  const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20} as const;
  const section={gap:8,paddingTop:8,borderTopWidth:1,borderTopColor:'#3a3a3a'} as const;
  return <View accessibilityLabel="Shift scheduler" style={{gap:8}}><StaffingSelect compact label="Shift" value={selected} disabled={locked||!options.isSuccess} onChange={choose} options={[{value:'',label:'Create New Shift'},...(options.data?.definitions??[]).map(row=>({value:row.id,label:(gates.find(gate=>gate.id===row.stationId)?gateLabel(gates.find(gate=>gate.id===row.stationId)!,gates):'Gate')+' · '+clockLabel(row.startsAtLocal)+'–'+clockLabel(row.endsAtLocal)}))]}/>
  {options.isPending&&<Text accessibilityLiveRegion="polite" style={text}>Loading defined shifts…</Text>}{options.isError&&<View style={{gap:8}}><StaffingNote error>Shift definitions could not load.</StaffingNote><Button onPress={()=>void options.refetch()}>Retry</Button></View>}
  <View style={section}><Text style={{...text,fontSize:12,color:'#b3b3b3',fontFamily:'Inter_400Regular'}}>Gates</Text><ScrollView nestedScrollEnabled style={{maxHeight:160}}>{gates.map(gate=><View key={gate.id} style={{minHeight:32,justifyContent:'center'}}><BrandedCheckbox label={gateLabel(gate,gates)} checked={form.stationIds.includes(gate.id)} disabled={locked||!!saved} onChange={()=>edit({stationIds:toggle(form.stationIds,gate.id)})}/></View>)}</ScrollView></View>
  <View style={{flexDirection:width<=420?'column':'row',gap:8}}>{(['startsAtLocal','endsAtLocal'] as const).map((key,index)=><View key={key} style={{flex:width<=420?undefined:1,gap:4}}><Text style={text}>{index?'Ends':'Starts'}</Text><GateSelectField label={index?'Ends':'Starts'} value={form[key]} options={times} disabled={locked} onChange={value=>edit({[key]:value})}/></View>)}</View><StaffingNote>{form.endsAtLocal<=form.startsAtLocal?'Ends the following day. ':''}Times use {form.timezone}.</StaffingNote>
  {!saved&&<BrandedCheckbox label="Single shift (one-time assignment)" checked={single} disabled={locked} onChange={checked=>{setSingle(checked);setShiftDay(value=>value||day||fleetInstantToWallTime(new Date().toISOString(),form.timezone)?.slice(0,10)||'');}}/>}
  {single?<BrandedDateField label="Shift date" value={shiftDay} onChange={value=>{if(!locked)setShiftDay(value);}}/>:<View style={section}><Text style={{...text,fontSize:12,color:'#b3b3b3',fontFamily:'Inter_600SemiBold'}}>Repeats weekly</Text><View style={{flexDirection:'row',gap:8}}>{weekdays.map((label,index)=><View key={label} style={{flex:1,minWidth:0,minHeight:32,alignItems:'center',justifyContent:'center'}}><BrandedCheckbox vertical={width<=430} label={label} checked={form.weekdays.includes(index)} disabled={locked} onChange={()=>edit({weekdays:toggle(form.weekdays,index)})}/></View>)}</View></View>}
  <StaffingInput compact label="Site Security staff required" value={String(form.requiredCount)} numeric disabled={locked} onChange={value=>edit({requiredCount:Number(value)})}/><StaffingNote>{single?'Select one gate. Assigning a site security is optional.':'Assignment is optional. Existing scheduled watches keep their saved times and people. Selected people apply only to newly created watches; later watches can be filled from the roster.'}</StaffingNote>
  <CalendarAssigneePickerNative compact people={people.data??[]} crews={crews.data??[]} userIds={form.userIds} crewIds={form.crewIds} disabled={locked} onUsers={userIds=>edit({userIds})} onCrews={crewIds=>edit({crewIds})}/><StaffingInput compact multiline label="Notes" value={form.notes} disabled={locked} onChange={notes=>edit({notes})}/>
  {saved&&<View style={{gap:8}}><Pressable accessibilityRole="button" accessibilityState={{expanded:showWatches}} onPress={()=>setShowWatches(value=>!value)}><Text style={text}>Scheduled watches · {saved.watches.length}</Text></Pressable>{showWatches&&<ScrollView nestedScrollEnabled style={{maxHeight:200}}>{saved.watches.map(watch=><View key={watch.id} style={{gap:3,paddingVertical:8,borderTopWidth:1,borderTopColor:'#3a3a3a'}}><Pressable accessibilityRole="link" onPress={()=>{const value=fleetInstantToWallTime(watch.startsAt,saved.timezone)?.slice(0,10);if(value)onDay(value);}}><Text style={{...text,fontSize:12,color:primary}}>{new Intl.DateTimeFormat('en-US',{timeZone:saved.timezone,month:'2-digit',day:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date(watch.startsAt))}</Text></Pressable><Text style={{...text,fontSize:12}}>{watch.people.map(person=>person.name).join(', ')||'Unassigned'}</Text></View>)}</ScrollView>}</View>}
  {!!message&&<StaffingNote error>{message}</StaffingNote>}{saved&&<StaffingNote>Delete Shift stops this repeating definition. Existing scheduled watches and history are kept.</StaffingNote>}<View style={{flexDirection:'row',justifyContent:'flex-end',gap:8}}><Button disabled={!canSave||!options.isSuccess||busy} onPress={()=>void save()}>{busy&&!deleting?'Saving…':saved?'Save Shift':single?'Create Single Shift':'Create Shift'}</Button>{saved&&<Button disabled={locked} onPress={()=>void save(true)}>{deleting?'Deleting…':'Delete Shift'}</Button>}</View></View>;
}
