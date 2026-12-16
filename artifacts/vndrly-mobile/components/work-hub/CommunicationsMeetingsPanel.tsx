import MeetingWorkspace from '../meeting-workspace';
import MeetingAdmissionLobby from '../MeetingAdmissionLobby';
import WorkHubIcon from './WorkHubIcon';
import React,{useRef,useState} from 'react';
import {Pressable,ScrollView,Text,View,useWindowDimensions} from 'react-native';
import {Feather} from '@expo/vector-icons';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {router} from 'expo-router';
import {randomUUID} from 'expo-crypto';
import {WorkHubCalendarResponseObservationSchema,WorkHubCalendarResponseResultSchema} from '@workspace/api-zod';
type InviteeResponse = { name: string; acknowledged?: boolean; canAcknowledge?: boolean };

export type MeetingEntry = {
  item: {
    meeting: {
      title: string;
      createdById?: number;
      agenda?: string | null;
      attendanceConfirmationRequired?: boolean;
      ownerOrgType?: string;
      ownerOrgId?: number;
    };
    occurrence: {
      id: string;
      startsAt: string;
      endsAt?: string | null;
      status?: string;
      location?: string;
      meetingType?: string;
      mandatoryAttendance?: boolean;
    };
  };
  invitees?: string[];
  inviteeResponses?: InviteeResponse[];
  attendees?: string[];
  editableParticipants?: number[];
};

import type {EditableMeeting} from './MeetingEditControl';
import {useAuth} from '@/hooks/use-auth';
import {useColors} from '@/hooks/useColors';
import {apiFetch} from '@/lib/api';
import {captureAuthScope} from '@/lib/auth';
import WorkHubLiveMeetings from '../WorkHubLiveMeetings';
import ScheduleMeetingForm,{emptyScheduledMeeting} from './ScheduleMeetingForm';
import {mobileOwner,mobileCommandEnvelope} from '@/lib/work-hub-mobile';
import ProfileMiniCardButton from '../ProfileMiniCardButton';
import TaskActionPopover,{type TaskActionAnchor} from './TaskActionPopover';
import MeetingEditControl from './MeetingEditControl';

export default function CommunicationsMeetingsPanel(){
 const {user}=useAuth(),colors=useColors(),qc=useQueryClient(),[scope]=useState(captureAuthScope),[expanded,setExpanded]=useState<string[]>([]),[scheduleAnchor,setScheduleAnchor]=useState<TaskActionAnchor|null>(null),scheduleTrigger=useRef<View>(null),attempts=useRef(new Map<string,{fingerprint:string;operationId:string}>());
 const [selectedMeeting,setSelectedMeeting]=useState<string|null>(null);
 const owner=mobileOwner(user),[meetingForm,setMeetingForm]=useState(emptyScheduledMeeting),[scheduleStatus,setScheduleStatus]=useState({pending:false,error:false});
 const startNow=useMutation({mutationFn:()=>{if(!owner)throw Error('Current company required');const startsAt=new Date(),endsAt=new Date(startsAt.getTime()+3600000);return apiFetch('/api/work-hub/meetings',{method:'POST',body:JSON.stringify(mobileCommandEnvelope(owner,{title:meetingForm.title||'Audio meeting',agenda:meetingForm.agenda,startsAt:startsAt.toISOString(),endsAt:endsAt.toISOString(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,recordingAllowed:false,participantUserIds:meetingForm.participants},undefined,{kind:'organization',id:owner.id},randomUUID()))},scope);},onSuccess:()=>Promise.all([qc.invalidateQueries({queryKey:['work-hub','meetings']}),qc.invalidateQueries({queryKey:['comms-meeting-invitations']})])});
 const listKey=['comms-meeting-invitations',user?.id,user?.activeMembershipId,user?.vendorId,user?.partnerId] as const;
 const list=useQuery({queryKey:listKey,enabled:!!user,queryFn:()=>apiFetch<{meetings:MeetingEntry[]}>('/api/work-hub/calendar?kind=meetings&excludeCalls=true&start=1970-01-01T00:00:00.000Z&end=2100-01-01T00:00:00.000Z',undefined,scope),staleTime:30000,refetchInterval:60000});
 const acknowledge=useMutation({mutationFn:async(id:string)=>{
  const snapshot=WorkHubCalendarResponseObservationSchema.parse(await apiFetch(`/api/work-hub/calendar-response/${encodeURIComponent(id)}/snapshot`,undefined,scope)),own=snapshot.responses.find(response=>response.userId===user?.id);
  if(!own||snapshot.actorUserId!==user?.id||snapshot.snapshot.occurrenceId!==id||snapshot.snapshot.status!=='scheduled')throw Error('Invitation unavailable');
  if(own.scheduleResponseVerified&&own.response==='accepted')return;
  const previous=attempts.current.get(id),operationId=previous?.fingerprint===snapshot.fingerprint?previous.operationId:randomUUID();attempts.current.set(id,{fingerprint:snapshot.fingerprint,operationId});
  const {receipt}=WorkHubCalendarResponseResultSchema.parse(await apiFetch('/api/work-hub/calendar-response/execute',{method:'POST',body:JSON.stringify({operationId,occurrenceId:id,expectedFingerprint:snapshot.fingerprint,response:'accepted'})},scope));
  if(!receipt||receipt.operationId!==operationId||receipt.occurrenceId!==id||receipt.actorUserId!==user?.id||receipt.scheduleFingerprint!==snapshot.fingerprint||receipt.response!=='accepted')throw Error('Acknowledgement was not confirmed');
 },onSuccess:(_,id)=>{attempts.current.delete(id);qc.setQueryData<{meetings:MeetingEntry[]}>(listKey,current=>current&&({meetings:current.meetings.map(entry=>entry.item.occurrence.id===id?{...entry,inviteeResponses:entry.inviteeResponses?.map(invitee=>invitee.canAcknowledge?{...invitee,acknowledged:true}:invitee)}:entry)}));void qc.invalidateQueries({queryKey:listKey});}});
 const canManage=user?.role==='admin'||user?.availableMemberships?.some(member=>member.id===user.activeMembershipId&&member.role==='admin');
 const onOpen=(id:string)=>setSelectedMeeting(id),now=Date.now(),past=(entry:MeetingEntry)=>['ended','completed','cancelled'].includes(entry.item.occurrence.status??'')||Date.parse(entry.item.occurrence.endsAt||entry.item.occurrence.startsAt)<now;
 const groups={upcoming:(list.data?.meetings??[]).filter(entry=>!past(entry)).sort((a,b)=>Date.parse(a.item.occurrence.startsAt)-Date.parse(b.item.occurrence.startsAt)),past:(list.data?.meetings??[]).filter(past).sort((a,b)=>Date.parse(b.item.occurrence.startsAt)-Date.parse(a.item.occurrence.startsAt))};
 const {width}=useWindowDimensions(),desktop=width>=768;
 const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:13,lineHeight:20} as const;
 function row(entry:MeetingEntry,upcoming:boolean){
  const {meeting,occurrence}=entry.item,required=occurrence.mandatoryAttendance||meeting.attendanceConfirmationRequired,people:NonNullable<MeetingEntry['inviteeResponses']>=upcoming&&entry.inviteeResponses?entry.inviteeResponses:((upcoming?entry.invitees:entry.attendees)??[]).map(name=>({name})),open=expanded.includes(occurrence.id),action=upcoming&&meeting.createdById===user?.id?'Begin':'Open';
  const editable:EditableMeeting|null=upcoming&&entry.editableParticipants&&meeting.ownerOrgId&&(meeting.ownerOrgType==='vendor'||meeting.ownerOrgType==='partner')?{id:occurrence.id,owner:{type:meeting.ownerOrgType,id:meeting.ownerOrgId},title:meeting.title,agenda:meeting.agenda??'',startsAt:occurrence.startsAt,endsAt:occurrence.endsAt,location:occurrence.location??'',meetingType:occurrence.meetingType??'',mandatoryAttendance:occurrence.mandatoryAttendance===true,requireAcknowledgement:meeting.attendanceConfirmationRequired===true,participantUserIds:entry.editableParticipants}:null;
  const personCheck=(acknowledged:boolean,press?:()=>void,label?:string)=>press?<Pressable accessibilityRole="button" accessibilityLabel={label} disabled={acknowledge.isPending} onPress={press} style={{position:'absolute',left:-32,width:28,height:28,top:-4,alignItems:'center',justifyContent:'center'}}><WorkHubIcon name="check" size={14} color="#a3a3a3"/></Pressable>:<View accessibilityLabel={label} style={{position:'absolute',left:-25,top:0,bottom:0,justifyContent:'center'}}><WorkHubIcon name="check" size={14} color={acknowledged?'#4ade80':'#a3a3a3'}/></View>;
  return <View key={occurrence.id}><Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setExpanded(ids=>open?ids.filter(id=>id!==occurrence.id):[...ids,occurrence.id])} style={{height:desktop?32:40,flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderBottomColor:'#454548'}}><Text style={{...text,width:90,paddingHorizontal:12,fontSize:14,fontFamily:'Inter_500Medium',color:upcoming?'#fff':'#b3b3b3'}}>{upcoming?'Upcoming':'Past'}</Text><View style={{flex:1,minWidth:0,paddingVertical:4,paddingRight:12,paddingLeft:desktop?42:occurrence.mandatoryAttendance?28:12}}>{occurrence.mandatoryAttendance&&<View accessibilityLabel="Mandatory attendance" style={{position:'absolute',left:desktop?17:8,top:0,bottom:0,justifyContent:'center'}}><WorkHubIcon name="circle-alert" size={14} color="#dc2626"/></View>}<Text style={{...text,fontSize:14,color:upcoming?'#fff':'#b3b3b3'}}>{meeting.title}</Text></View><Text style={{...text,width:desktop?180:Math.min(width*.36,110),paddingVertical:4,paddingHorizontal:12,fontSize:12,color:'#b3b3b3'}}>{new Date(occurrence.startsAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</Text>{desktop&&<View style={{width:118}}/>}</Pressable>
  {open&&<View style={{flexDirection:'row',alignItems:'flex-start',gap:12,paddingTop:8,paddingRight:12,paddingBottom:12,paddingLeft:desktop?132:102}}><View style={{flex:1,minWidth:0}}>{required&&<View style={{position:'relative'}}>{personCheck(true)}<Text style={text}>Acknowledgement required</Text></View>}{!!occurrence.meetingType&&<Text style={text}>Meeting type · {occurrence.meetingType}</Text>}{!!occurrence.location&&<Text style={text}>Location · {occurrence.location}</Text>}{people.length?<View accessibilityLabel="Attendees" style={{marginBottom:8}}>{people.map((person,index)=><View key={index} style={{position:'relative'}}>{required&&person.canAcknowledge&&!person.acknowledged?personCheck(false,()=>acknowledge.mutate(occurrence.id),'Acknowledge attendance for '+person.name):required&&person.acknowledged!==undefined?personCheck(person.acknowledged,undefined,person.acknowledged?'Attendance confirmed':'Not yet acknowledged'):null}<Text style={text}>{person.name}</Text></View>)}</View>:<Text style={text}>{upcoming?'No invitees':'No attendees recorded'}</Text>}</View><View style={{flexDirection:'row',gap:6}}><Pressable accessibilityRole="button" accessibilityLabel={action+' meeting: '+meeting.title} onPress={()=>onOpen(occurrence.id)} style={{width:width<=480?32:44,height:32,alignItems:'center',justifyContent:'center'}}><WorkHubIcon name={action==='Begin'?'play':'door-open'} size={16} color={colors.primary}/></Pressable>{editable&&<MeetingEditControl iconOnly meeting={editable}/>}</View></View>}</View>;

 }
 const selectedEntry=list.data?.meetings.find(entry=>entry.item.occurrence.id===selectedMeeting),selectedEdit:EditableMeeting|null=selectedEntry?.editableParticipants&&selectedEntry.item.meeting.ownerOrgId&&(selectedEntry.item.meeting.ownerOrgType==='vendor'||selectedEntry.item.meeting.ownerOrgType==='partner')?{id:selectedEntry.item.occurrence.id,owner:{type:selectedEntry.item.meeting.ownerOrgType,id:selectedEntry.item.meeting.ownerOrgId},title:selectedEntry.item.meeting.title,agenda:selectedEntry.item.meeting.agenda??'',startsAt:selectedEntry.item.occurrence.startsAt,endsAt:selectedEntry.item.occurrence.endsAt,location:selectedEntry.item.occurrence.location??'',meetingType:selectedEntry.item.occurrence.meetingType??'',mandatoryAttendance:!!selectedEntry.item.occurrence.mandatoryAttendance,requireAcknowledgement:!!selectedEntry.item.meeting.attendanceConfirmationRequired,participantUserIds:selectedEntry.editableParticipants}:null;
 if(selectedMeeting)return <ScrollView nestedScrollEnabled style={{flex:1,minHeight:0}} contentContainerStyle={{gap:12,padding:12}}>{selectedEdit&&<View style={{flexDirection:"row",gap:8}}><MeetingEditControl meeting={selectedEdit}/></View>}<MeetingAdmissionLobby occurrenceId={selectedMeeting}><MeetingWorkspace key={selectedMeeting} embedded mandatoryAttendance={selectedEntry?.item.occurrence.mandatoryAttendance} occurrenceId={selectedMeeting} onReturn={()=>setSelectedMeeting(null)}/></MeetingAdmissionLobby></ScrollView>;
 return <View style={{flex:1,minHeight:0,gap:8,padding:12}}>{owner?.type==='vendor'&&<WorkHubLiveMeetings compact onOpen={onOpen} headerRightAction={canManage?<View ref={scheduleTrigger}><ProfileMiniCardButton inHeader borderColor={colors.primary} onPress={()=>scheduleTrigger.current?.measureInWindow((x,y,width,height)=>setScheduleAnchor({x,y,width,height}))}>Schedule meeting</ProfileMiniCardButton></View>:undefined}/>}
 {canManage&&owner?.type==='partner'&&<View style={{flexDirection:'row',gap:8}}><View ref={scheduleTrigger}><ProfileMiniCardButton borderColor={colors.primary} onPress={()=>scheduleTrigger.current?.measureInWindow((x,y,width,height)=>setScheduleAnchor({x,y,width,height}))}>Schedule meeting</ProfileMiniCardButton></View><ProfileMiniCardButton borderColor={colors.primary} disabled={startNow.isPending||startNow.isError||scheduleStatus.pending||scheduleStatus.error} onPress={()=>startNow.mutate()}>Start meeting now</ProfileMiniCardButton></View>}
 <ScrollView nestedScrollEnabled accessibilityLabel="Meeting history" style={{flex:1,minHeight:0}} contentContainerStyle={{gap:8}}>{list.isError?<View style={{flexDirection:'row',gap:8}}><Text accessibilityRole="alert" style={text}>Could not load meetings.</Text><ProfileMiniCardButton borderColor={colors.primary} onPress={()=>void list.refetch()}>Retry</ProfileMiniCardButton></View>:list.isPending?<Text style={text}>Loading meetings…</Text>:(['upcoming','past'] as const).map(group=><View key={group} accessibilityLabel={group==='upcoming'?'Upcoming':'Past'}>{groups[group].length?groups[group].map(entry=>row(entry,group==='upcoming')):<View style={{flexDirection:'row',alignItems:'center',height:desktop?32:40,borderBottomWidth:1,borderBottomColor:'#454548'}}><Text style={[text,{width:90,paddingHorizontal:12,fontSize:14,fontFamily:'Inter_500Medium'}]}>{group==='upcoming'?'Upcoming':'Past'}</Text><Text style={[text,{color:'#b3b3b3',fontSize:12,paddingHorizontal:desktop?42:12}]}>{group==='upcoming'?'No upcoming meetings':'No past meetings'}</Text></View>}</View>)}</ScrollView>
 {acknowledge.error&&<Text accessibilityRole="alert" style={text}>{acknowledge.error.message}</Text>}
 <TaskActionPopover plain anchor={scheduleAnchor} label="Schedule meeting" busy={false} onClose={()=>setScheduleAnchor(null)} assignmentWidth={576} edgeInset={12} maxHeightRatio={0.7} padding={12}><ScheduleMeetingForm form={meetingForm} setForm={setMeetingForm} blocked={startNow.isPending||startNow.isError} onStatus={setScheduleStatus} onClose={()=>setScheduleAnchor(null)} onSaved={async()=>{setScheduleAnchor(null);setMeetingForm(emptyScheduledMeeting());await list.refetch();}}/></TaskActionPopover>
 </View>;
}
