import AppModalHeaderNative from './AppModalHeaderNative';
import React,{useRef,useState} from 'react';
import {Pressable,ScrollView,Text,View,useWindowDimensions} from 'react-native';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {z} from 'zod/v4';
import {useTranslation} from 'react-i18next';
import {randomUUID} from 'expo-crypto';
export type EditableMeeting = {
  id: string;
  owner: {type:'vendor'|'partner';id:number};
  title: string;
  agenda: string;
  startsAt: string;
  endsAt?: string | null;
  location: string;
  meetingType: string;
  mandatoryAttendance: boolean;
  requireAcknowledgement: boolean;
  participantUserIds: number[];
};

import {apiFetch} from '@/lib/api';
import {captureAuthScope} from '@/lib/auth';
import {mobileCommandEnvelope} from '@/lib/work-hub-mobile';
import {useColors} from '@/hooks/useColors';
import BrandedCheckbox from '../BrandedCheckbox';
import ProfileMiniCardButton from '../ProfileMiniCardButton';
import {ModalTextInput as TextInput} from '../ModalDraft';
import WorkHubIcon from './WorkHubIcon';
import TaskActionPopover,{type TaskActionAnchor} from './TaskActionPopover';
import MeetingDateTimeRange from './MeetingDateTimeRange';

const local=(value?:string|null)=>{if(!value)return '';const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const peopleSchema=z.array(z.object({id:z.number().int().positive(),displayName:z.string(),sameCompany:z.boolean()}));
export default function MeetingEditControl({meeting,iconOnly=false}:{meeting:EditableMeeting;iconOnly?:boolean}){
 const {primary}=useColors(),{width}=useWindowDimensions();
 const trigger=useRef<View>(null),[anchor,setAnchor]=useState<TaskActionAnchor|null>(null);
 return <><View ref={trigger}>{iconOnly?<Pressable accessibilityRole="button" accessibilityLabel="Edit meeting" onPress={()=>trigger.current?.measureInWindow((x,y,width,height)=>setAnchor({x,y,width,height}))} style={{width:width<=480?32:44,height:32,alignItems:'center',justifyContent:'center'}}><WorkHubIcon name="pencil" size={16} color={primary}/></Pressable>:<ProfileMiniCardButton inHeader borderColor={primary} onPress={()=>trigger.current?.measureInWindow((x,y,width,height)=>setAnchor({x,y,width,height}))}>Edit meeting</ProfileMiniCardButton>}</View>{anchor&&<MeetingEditForm key={meeting.id} meeting={meeting} anchor={anchor} onClose={()=>setAnchor(null)}/>}</>;
}
function MeetingEditForm({meeting,anchor,onClose}:{meeting:EditableMeeting;anchor:TaskActionAnchor;onClose:()=>void}){
 const colors=useColors(),qc=useQueryClient(),{t}=useTranslation(),[scope]=useState(captureAuthScope),original=useRef(meeting).current;
 const [title,setTitle]=useState(meeting.title),[agenda,setAgenda]=useState(meeting.agenda),[starts,setStarts]=useState(local(meeting.startsAt)),[ends,setEnds]=useState(local(meeting.endsAt)),[location,setLocation]=useState(meeting.location),[meetingType,setMeetingType]=useState(meeting.meetingType),[requirements,setRequirements]=useState(meeting.mandatoryAttendance||meeting.requireAcknowledgement),[participants,setParticipants]=useState(meeting.participantUserIds),[search,setSearch]=useState('');
 const people=useQuery({queryKey:['meeting-participants',scope.generation,meeting.owner.type,meeting.owner.id],queryFn:async()=>peopleSchema.parse(await apiFetch('/api/work-hub/people',undefined,scope)).filter(person=>person.sameCompany).sort((a,b)=>new Intl.Collator(undefined,{sensitivity:'base'}).compare(a.displayName,b.displayName))});
 const change=useMutation({mutationFn:(payload:Record<string,unknown>)=>apiFetch(`/api/work-hub/meetings/${meeting.id}`,{method:'PATCH',body:JSON.stringify(mobileCommandEnvelope(meeting.owner,payload,undefined,{kind:'organization',id:meeting.owner.id},randomUUID()))},scope),onSuccess:async()=>{await Promise.all([qc.invalidateQueries({queryKey:['comms-meeting-invitations']}),qc.invalidateQueries({queryKey:['work-hub','meetings']}),qc.invalidateQueries({queryKey:['work-hub','meeting-catch-up',meeting.id]})]);onClose();}});
 const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18} as const,field={...text,height:36,borderWidth:1,borderColor:colors.primary,borderRadius:999,paddingHorizontal:12,backgroundColor:'#303034'};
 const visiblePeople=people.data?.filter(person=>person.displayName.toLowerCase().includes(search.toLowerCase()))??[],rowCount=Math.max(1,Math.ceil(visiblePeople.length/2));
 const save=()=>{if(!people.data||!title.trim()||!starts||(ends&&ends<=starts)||change.isPending)return;const changed=participants.length!==original.participantUserIds.length||participants.some(id=>!original.participantUserIds.includes(id));change.mutate({action:'update',...(title!==original.title&&{title}),...(agenda!==original.agenda&&{agenda}),...(location!==original.location&&{location}),...(meetingType!==original.meetingType&&{meetingType}),...(requirements!==(original.mandatoryAttendance||original.requireAcknowledgement)&&{mandatoryAttendance:requirements,attendanceConfirmationRequired:requirements}),...(starts!==local(original.startsAt)&&{startsAt:new Date(starts).toISOString()}),...(ends!==local(original.endsAt)&&{endsAt:ends?new Date(ends).toISOString():null}),...(changed&&{participantUserIds:participants})});};
 return <TaskActionPopover plain anchor={anchor} label="Edit meeting" busy={change.isPending} onClose={onClose} assignmentWidth={576} edgeInset={12} maxHeightRatio={0.7} padding={12}><View style={{gap:12}}><AppModalHeaderNative compact title="Edit meeting" style={{marginHorizontal:-12,marginTop:-12}} controls={<BrandedCheckbox label="Mandatory / acknowledgement required" checked={requirements} onChange={setRequirements}/>}/>
  <View style={{gap:6}}><Text style={text}>Title</Text><TextInput accessibilityLabel="Title" value={title} maxLength={200} onChangeText={setTitle} style={field}/></View><View style={{gap:6}}><Text style={text}>Meeting type</Text><TextInput accessibilityLabel="Meeting type" value={meetingType} maxLength={120} onChangeText={setMeetingType} style={field}/></View><View style={{gap:6}}><Text style={text}>Location</Text><TextInput accessibilityLabel="Location" value={location} maxLength={200} onChangeText={setLocation} style={field}/></View><View style={{gap:6}}><Text style={text}>Agenda</Text><TextInput accessibilityLabel="Agenda" value={agenda} maxLength={50000} onChangeText={setAgenda} multiline style={[field,{height:108,borderRadius:12,paddingVertical:8,textAlignVertical:'top'}]}/></View>
  <MeetingDateTimeRange startsAt={starts} endsAt={ends} onStartChange={setStarts} onEndChange={setEnds}/>
  <Text style={text}>{t('meetingParticipants.company')}</Text><TextInput accessibilityLabel="Find meeting participants" placeholder="Search people by name" value={search} onChangeText={setSearch} style={field}/><ScrollView accessibilityLabel="Choose meeting participants" nestedScrollEnabled style={{maxHeight:112,marginHorizontal:-12}} contentContainerStyle={{flexDirection:'row',gap:12}}>{[visiblePeople.slice(0,rowCount),visiblePeople.slice(rowCount)].map((column,index)=><View key={index} style={{flex:1,minWidth:0,gap:4}}>{column.map(person=><View key={person.id} style={{paddingVertical:6,paddingHorizontal:8}}><BrandedCheckbox label={person.displayName} checked={participants.includes(person.id)} onChange={checked=>setParticipants(ids=>checked?[...ids,person.id]:ids.filter(id=>id!==person.id))}/></View>)}</View>)}</ScrollView>
  {change.error&&<Text accessibilityRole="alert" style={text}>{change.error.message}</Text>}<View style={{flexDirection:'row',flexWrap:'wrap',gap:8,justifyContent:'flex-end'}}><ProfileMiniCardButton borderColor={colors.primary} disabled={!people.data||!title.trim()||!starts||Boolean(ends&&ends<=starts)||change.isPending} onPress={save}>Save changes</ProfileMiniCardButton><ProfileMiniCardButton borderColor={colors.primary} disabled={change.isPending} onPress={()=>change.mutate({action:'cancel'})}>Cancel meeting</ProfileMiniCardButton><ProfileMiniCardButton borderColor={colors.primary} onPress={onClose}>Close</ProfileMiniCardButton></View>
 </View></TaskActionPopover>;
}
