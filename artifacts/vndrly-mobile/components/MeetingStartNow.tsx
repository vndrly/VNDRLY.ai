import AppModalHeaderNative from './work-hub/AppModalHeaderNative';
import GateSelectField from './GateSelectField';
import BrandedCheckbox from './BrandedCheckbox';
import Button from './work-hub/WorkHubMiniCardButton';
import { ModalTextInput as TextInput } from "@/components/ModalDraft";
import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import { View, Text, ScrollView } from "react-native";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";

export type LiveMeetingDraft={title:string;agenda:string;mode:"company_open"|"host_approval";search:string;selected:number[]};
export const emptyLiveMeetingDraft=():LiveMeetingDraft=>({title:'',agenda:'',mode:'host_approval',search:'',selected:[]});
export default function MeetingStartNow({
  busy,
  onStart,
  original,onClose,feedback,draft,onDraftChange,
}: {
  draft?:LiveMeetingDraft;onDraftChange?:React.Dispatch<React.SetStateAction<LiveMeetingDraft>>;
  busy: boolean;onClose?:()=>void;feedback?:React.ReactNode;
  original?:{title:string;agenda?:string;admissionMode:"company_open"|"host_approval";participantUserIds:number[]}|null;
  onStart: (p: {
    title: string;
    agenda: string;
    admissionMode: "company_open" | "host_approval";
    participantUserIds: number[];
  }) => void;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const [localDraft,setLocalDraft]=useState(emptyLiveMeetingDraft);
  const {title,agenda,mode,search,selected}=draft??localDraft;
  const update=onDraftChange??setLocalDraft;
  const setTitle=(title:string)=>update(current=>({...current,title}));
  const setAgenda=(agenda:string)=>update(current=>({...current,agenda}));
  const setMode=(mode:LiveMeetingDraft['mode'])=>update(current=>({...current,mode}));
  const setSearch=(search:string)=>update(current=>({...current,search}));
  const setSelected=(next:React.SetStateAction<number[]>)=>update(current=>({...current,selected:typeof next==='function'?next(current.selected):next}));
  const [people,setPeople]=useState<{id:number;displayName:string;sameCompany:boolean}[]>([]);
  useEffect(() => {
    let active = true;
    const scope = captureAuthScope();
    void apiFetch<typeof people>("/api/work-hub/people", undefined, scope)
      .then((p) => {
        if (active && isAuthScopeCurrent(scope))
          setPeople(p.filter((p) => p.sameCompany));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18} as const,input={...text,height:36,minHeight:36,borderWidth:1,borderColor:colors.primary,borderRadius:999,paddingHorizontal:12,backgroundColor:'#303034'};
  const [peopleWidth,setPeopleWidth]=useState(0);
  return <View style={{gap:12}}><AppModalHeaderNative compact title={t('liveMeetings.startNow',{defaultValue:'Start meeting now'})} style={{marginHorizontal:-12,marginTop:-12}}/><TextInput accessibilityLabel={t('liveMeetings.title',{defaultValue:'Meeting title'})} placeholder={t('liveMeetings.titleHint',{defaultValue:'What are we meeting about?'})} value={title} onChangeText={setTitle} style={input}/><View style={{gap:6}}><Text style={text}>Agenda</Text><TextInput accessibilityLabel="Agenda" placeholder="Type or paste the meeting agenda" multiline maxLength={50000} value={agenda} onChangeText={setAgenda} style={[input,{height:108,borderRadius:12,paddingVertical:8,textAlignVertical:'top'}]}/></View><View style={{gap:6}}><Text style={text}>Admission</Text><GateSelectField label="Meeting admission" value={mode} onChange={value=>setMode(value as typeof mode)} fontSize={12} options={[{value:'host_approval',label:t('liveMeetings.approval',{defaultValue:'Host approval'})},{value:'company_open',label:t('liveMeetings.members',{defaultValue:'Company members'})}]}/></View><TextInput accessibilityLabel={t('liveMeetings.findInvitees',{defaultValue:'Find people to invite'})} placeholder={t('liveMeetings.inviteHint',{defaultValue:'Invite people (optional)'})} value={search} onChangeText={setSearch} style={input}/><ScrollView nestedScrollEnabled accessibilityLabel="Choose meeting participants" onLayout={event=>setPeopleWidth(event.nativeEvent.layout.width)} style={{maxHeight:112,borderWidth:1,borderColor:colors.primary,borderRadius:12}} contentContainerStyle={{padding:12,flexDirection:'row',flexWrap:'wrap',columnGap:12,rowGap:4}}>{people.filter(person=>person.displayName.toLowerCase().includes(search.toLowerCase())).map(person=><View key={person.id} style={{width:peopleWidth?Math.max(0,(peopleWidth-24-12)/2):'100%',paddingVertical:6,paddingHorizontal:8}}><BrandedCheckbox label={person.displayName} checked={selected.includes(person.id)} onChange={checked=>setSelected(ids=>checked?[...ids,person.id]:ids.filter(id=>id!==person.id))}/></View>)}</ScrollView>{feedback}<View style={{flexDirection:'row',justifyContent:'flex-end',gap:8,paddingTop:8}}><Button disabled={busy||!title.trim()} onPress={()=>onStart({title:title.trim(),agenda,admissionMode:mode,participantUserIds:selected})}>{busy?t('liveMeetings.starting',{defaultValue:'Starting…'}):t('liveMeetings.start',{defaultValue:'Start meeting'})}</Button>{onClose&&<Button disabled={busy} onPress={onClose}>{t('liveMeetings.close',{defaultValue:'Close'})}</Button>}</View></View>;
}
