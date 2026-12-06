import React,{useRef,useState} from "react";
import {ScrollView,Text,View} from "react-native";
import {Ionicons} from "@expo/vector-icons";
import {useMutation,useQueryClient} from "@tanstack/react-query";
import {ModalPressable as Pressable,ModalTextInput as TextInput} from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import {useColors} from "@/hooks/useColors";
import {apiFetch} from "@/lib/api";
import {mobileCommandEnvelope} from "@/lib/work-hub-mobile";
import {randomUUID} from "expo-crypto";
type Match={id:number;siteName:string;owner:{type:"vendor"|"partner";id:number};taskVersion:number};
export default function TaskTicketLink({taskId,title,linked}:{taskId:string;title:string;linked?:boolean}){
 const colors=useColors(),cache=useQueryClient();
 const [open,setOpen]=useState(false),[number,setNumber]=useState(""),[hours,setHours]=useState(""),[minutes,setMinutes]=useState("0"),[saved,setSaved]=useState(false);
 const attempt=useRef<{fingerprint:string;operationId:string}|null>(null),path=`/api/work-hub/tasks/${encodeURIComponent(taskId)}/ticket-link`;
 const find=useMutation({mutationFn:()=>apiFetch<Match>(`${path}?number=${encodeURIComponent(number.trim())}`)});
 const total=Number(hours)*60+Number(minutes),valid=/^\d+$/.test(hours)&&/^\d+$/.test(minutes)&&Number(minutes)<60&&Number.isSafeInteger(total);
 const link=useMutation({mutationFn:()=>{const ticket=find.data!;const fingerprint=JSON.stringify([ticket.id,ticket.taskVersion,total]);if(attempt.current?.fingerprint!==fingerprint)attempt.current={fingerprint,operationId:randomUUID()};return apiFetch(path,{method:"POST",body:JSON.stringify(mobileCommandEnvelope(ticket.owner,{ticketId:ticket.id,minutesWorked:total},ticket.taskVersion,{kind:"organization",id:ticket.owner.id},attempt.current.operationId))});},onSuccess:()=>{setSaved(true);setOpen(false);void cache.invalidateQueries({queryKey:["work-hub"]});}});
 const input=(label:string,value:string,change:(s:string)=>void,numeric=false)=><View style={{gap:5}}><Text style={{color:"#fff"}}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change} keyboardType={numeric?"number-pad":"default"} editable={!link.isPending} style={{minHeight:44,borderWidth:1,borderColor:colors.primary,borderRadius:22,paddingHorizontal:12,color:"#fff"}}/></View>;
 return <><Pressable accessibilityRole="button" accessibilityLabel={`Link task to ticket: ${title}`} disabled={linked||saved} onPress={event=>{event.stopPropagation();setOpen(true);}} style={{width:28,height:28,alignItems:"center",justifyContent:"center",opacity:linked||saved?0.5:1}}><Ionicons name="add" size={18} color={colors.primary}/></Pressable>
 <DismissibleModal visible={open} transparent onRequestClose={()=>{if(!link.isPending)setOpen(false);}} dismissDisabled={link.isPending}><View style={{flex:1,justifyContent:"center",padding:16,backgroundColor:"#0008"}}><ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight:"100%",borderRadius:14,borderWidth:2,borderColor:colors.primary,backgroundColor:"#242426"}} contentContainerStyle={{padding:16,gap:12}}><Text accessibilityRole="header" style={{color:"#ececec",fontSize:18,fontWeight:"700"}}>Link task to ticket</Text>
 {input("Ticket number",number,v=>{setNumber(v);find.reset();})}
 {find.data&&<><Text style={{color:"#fff"}}>{find.data.siteName}</Text>{input("Hours worked",hours,setHours,true)}{input("Minutes",minutes,setMinutes,true)}</>}
 <ProfileMiniCardButton borderColor={colors.primary} disabled={find.data?!valid||link.isPending:!number.trim()||find.isPending} onPress={()=>find.data?link.mutate():find.mutate()}>{find.data?"Link ticket":"Find ticket"}</ProfileMiniCardButton>
 </ScrollView></View></DismissibleModal></>;
}
