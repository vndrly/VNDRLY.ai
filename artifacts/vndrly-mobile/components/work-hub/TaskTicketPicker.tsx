import { BrandedCheckboxMark } from "@/components/BrandedCheckbox";
import React, { useRef, useState } from "react";
import { Text, View, ScrollView, Platform } from "react-native";
import {ModalPressable as Pressable} from '@/components/ModalDraft';
import {useColors} from '@/hooks/useColors';
import { useMutation } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { formatTicketTrackingNumber } from "@workspace/db/format";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";
import { StaffingInput, StaffingNote } from "./CalendarStaffingControls";
import type { TaskTicketSelection, TicketService } from "../../../vndrly/src/lib/task-ticket-model";

export type { TaskTicketSelection };
export default function TaskTicketPicker({ owner, value, onChange, disabled = false, onContentWidth }: {
  owner: { type: "vendor" | "partner"; id: number }; value: TaskTicketSelection | null;
  onChange: (value: TaskTicketSelection | null) => void; disabled?: boolean;
  onContentWidth?:(width:number)=>void;
}) {
  const [number, setNumber] = useState(""), [search, setSearch] = useState("");
  const [scope] = useState(captureAuthScope);
  const {primary}=useColors();
  const measurement=useRef<Text>(null);
  const find = useMutation({ mutationFn: () => apiFetch<{ id: number; siteName: string; partnerName: string; status: string; services: TicketService[] }>(
    `/api/work-hub/task-ticket-options?${new URLSearchParams({ number: number.trim(), ownerType: owner.type, ownerId: String(owner.id) })}`, {}, scope),
    onSuccess: ticket => { setSearch(""); onChange({ ticketId: ticket.id, serviceIds: [] }); } });
  const query = search.toLowerCase().trim();
  const matches=query?find.data?.services.filter(service=>[service.code,service.name,service.description].some(text=>text?.toLowerCase().includes(query)))??[]:[];
  const accumulationNote=`${value?.serviceIds.length??0} selected. Work from each person and visit will accumulate on this ticket; this does not add a charge or complete the ticket.`;
  return <View accessibilityLabel="Ticket services" style={{ gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}><View style={{ flex: 1 }}><StaffingInput compact labelGap={4} label="Ticket number" value={number} disabled={disabled || find.isPending} onChange={text => { setNumber(text); onChange(null); find.reset(); }} /></View>
      <WorkHubMiniCardButton disabled={disabled || !number.trim() || find.isPending} onPress={() => find.mutate()}>Find ticket</WorkHubMiniCardButton></View>
    {find.error && <StaffingNote error>{find.error.message}</StaffingNote>}
    {find.data && <>
      <View><Text style={{ color: "#ececec", fontFamily: "Inter_700Bold",fontSize:14,lineHeight:20 }}>{formatTicketTrackingNumber(find.data.id)} · {find.data.partnerName}</Text><StaffingNote>{find.data.siteName}</StaffingNote></View>
      <StaffingInput compact labelGap={4} label="Search service codes and descriptions" caption="Services for this task" value={search} onChange={setSearch} disabled={disabled} />
      {!!query&&<ScrollView nestedScrollEnabled accessibilityLabel="Partner service catalog" style={{ maxHeight: 208 }} contentContainerStyle={{ gap: 8 }}>
        {matches.map(service => {const checked=value?.serviceIds.includes(service.id)??false;return <Pressable key={service.id} accessibilityRole="checkbox" accessibilityLabel={`${service.code ? `${service.code} · ` : ""}${service.name}`} accessibilityState={{checked,disabled}} disabled={disabled} onPress={()=>onChange({ticketId:find.data!.id,serviceIds:checked?value!.serviceIds.filter(id=>id!==service.id):[...(value?.serviceIds??[]),service.id]})} style={{flexDirection:'row',alignItems:'flex-start',gap:8,padding:8,borderWidth:1,borderColor:'#3a3a3a',borderRadius:6,opacity:disabled?0.5:1}}>
          <BrandedCheckboxMark checked={checked} />
          <View style={{flex:1}}><Text style={{color:'#ececec',fontFamily:'Inter_700Bold',fontSize:14,lineHeight:20}}>{service.code?`${service.code} · `:''}{service.name}</Text>{!!service.description&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:16.8}}>{service.description}</Text>}</View>
        </Pressable>;})}
      </ScrollView>}
      {!!query&&!matches.length && <StaffingNote>No matching vendor services are available in this partner's catalog.</StaffingNote>}
      <StaffingNote>{accumulationNote}</StaffingNote>
      {!!onContentWidth&&<View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{position:'absolute',left:-10000,width:2000,opacity:0}}><Text ref={measurement} numberOfLines={1} onLayout={event=>{const node=measurement.current as unknown as {getBoundingClientRect?:()=>{width:number}};onContentWidth(Platform.OS==='web'&&node?.getBoundingClientRect?node.getBoundingClientRect().width:Math.ceil(event.nativeEvent.layout.width));}} style={{alignSelf:'flex-start',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18}}>{accumulationNote}</Text></View>}
    </>}
  </View>;
}
