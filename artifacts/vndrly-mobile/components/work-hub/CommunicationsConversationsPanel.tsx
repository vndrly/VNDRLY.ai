import CommsUnreadIconNative from './CommsUnreadIconNative';
import React, { useEffect, useRef, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import WorkHubConversation from "@/components/WorkHubConversation";
import { useColors } from "@/hooks/useColors";
import { WorkspaceRow } from "./WorkspacePanel";
import { isDirectChat, type CommunicationsChannel } from "./NativeWorkHubCommunications";
import StartConversationButton from "./StartConversationButton";
import NewConversation from './NewConversation';
import WorkHubIcon from "./WorkHubIcon";
import ConnectedWorkspace,{ConnectorTree} from './ConnectedWorkspace';
import type {Selection} from './connector-client';
import {ModalTextInput as TextInput} from '@/components/ModalDraft';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {apiFetch} from '@/lib/api';
import {Feather} from '@expo/vector-icons';

export default function CommunicationsConversationsPanel({ section, channels, selected, onSelect, search, onSearch, fullscreen = false, layout }: {
  section: "channels" | "chat";
  channels: UseQueryResult<CommunicationsChannel[]>;
  selected?: string;
  onSelect: (id?: string) => void;
  search: string;
  onSearch?: (value:string)=>void;
  fullscreen?: boolean;
  layout?: "portrait" | "landscape";
}) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const {user}=useAuth(),qc=useQueryClient();
  type Preferences={pinned:string[];order:string[];favorites:string[];muted:string[];drafts:Record<string,string>;lastConversationId:string|null};
  const preferencesKey=['work-hub','preferences',user?.id],settingsKey=['work-hub','call-settings',user?.id];
  const preferences=useQuery({queryKey:preferencesKey,queryFn:()=>apiFetch<Preferences>('/api/work-hub/preferences'),enabled:!!user,staleTime:60000});
  const settings=useQuery({queryKey:settingsKey,queryFn:()=>apiFetch<{available:boolean;speedDial:number[]}>('/api/work-hub/calls/settings'),enabled:!!user,staleTime:30000});
  const favorite=useMutation({mutationFn:async(row:CommunicationsChannel)=>{const person=Number.isSafeInteger(row.directContactUserId)&&Number(row.directContactUserId)>0;if(person){const result=await apiFetch('/api/work-hub/calls/settings',{method:'PUT',body:JSON.stringify({speedDialContact:{id:row.directContactUserId,saved:!settings.data?.speedDial.includes(row.directContactUserId!)}})});qc.setQueryData(settingsKey,result);}else{const prior=preferences.data;if(!prior)return;const result=await apiFetch('/api/work-hub/preferences',{method:'PUT',body:JSON.stringify({...prior,favorites:prior.favorites.includes(row.id)?prior.favorites.filter(id=>id!==row.id):[...prior.favorites,row.id]})});qc.setQueryData(preferencesKey,result);}}});
  const saveSelection=useMutation({mutationFn:async(id:string)=>apiFetch<Preferences>('/api/work-hub/preferences',{method:'PUT',body:JSON.stringify({...({pinned:['activity','files'],order:[],favorites:[],muted:[],drafts:{},lastConversationId:null} as Preferences),...qc.getQueryData<Preferences>(preferencesKey),lastConversationId:id})}),onSuccess:result=>qc.setQueryData(preferencesKey,result)});
  const selectConversation=(id?:string)=>{onSelect(id);if(id)saveSelection.mutate(id);};
  const { height } = useWindowDimensions();
  const listScroll = useRef<ScrollView>(null);
  const listOffsets = useRef<Record<string,number>>({chat:0,channels:0});
  useEffect(() => { if(layout === "portrait" && !selected) requestAnimationFrame(() => listScroll.current?.scrollTo({y:listOffsets.current[section] ?? 0,animated:false})); }, [layout,selected,section]);
  const [hiddenList, setHiddenList] = useState<"channels" | "chat">();
  const [connected,setConnected]=useState<Selection|null>(null);
  const [creating,setCreating]=useState(false);
  const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
  const isChat = section === "chat";
  const listVisible = layout === "portrait" || hiddenList !== section;
  const toggleLabel = isChat
    ? listVisible ? c("Hide chat list", "Ocultar lista de chats") : c("Show chat list", "Mostrar lista de chats")
    : listVisible ? c("Hide channel list", "Ocultar lista de canales") : c("Show channel list", "Mostrar lista de canales");
  const title = isChat ? "Chats" : c("Channels", "Canales");
  const rows = channels.data?.filter(row => isDirectChat(row) === isChat) ?? [];
  const selectedChannel=useQuery({queryKey:["work-hub","linked-channel",selected,user?.id,user?.activeMembershipId],queryFn:()=>apiFetch<CommunicationsChannel[]>("/api/work-hub/channels?limit=100"),enabled:!!selected&&!rows.some(row=>row.id===selected)});
  const active = rows.find(row => row.id === selected)??selectedChannel.data?.find(row=>row.id===selected);
  const query = search.trim().toLowerCase();
  const matches = rows.filter(row => (row.name ?? row.title ?? "").toLowerCase().includes(query));
  const portraitConversation = layout === "portrait" && Boolean(selected);
  const split = layout === "landscape";
  const [panelWidth,setPanelWidth]=useState(0);
  const backLabel = isChat ? c("Back to chats", "Volver a chats") : c("Back to channels", "Volver a canales");
  const back = () => onSelect();
  let status: string | undefined;
  if (channels.isPending) status = c("Loading conversations…", "Cargando conversaciones…");
  else if (channels.isError && !channels.data) status = c("Could not load conversations.", "No se pudieron cargar las conversaciones.");
  else if (!matches.length) status = query ? c("No matching conversations.", "No hay coincidencias.")
    : isChat ? c("No chats in this view.", "No hay chats en esta vista.") : c("No channels in this view.", "No hay canales en esta vista.");

  const list = <>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <CommsUnreadIconNative name={isChat?"message-square":"hash"} count={[...new Map(rows.map(row=>[row.id,row])).values()].reduce((sum,row)=>sum+Math.max(0,Number(row.unreadCount)||0),0)} label={isChat?"chats messages":"channels messages"}/>
      <Text accessibilityRole="header" style={{ flex: 1, color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22, fontWeight: "700" }}>{title}</Text>
      <StartConversationButton kind={isChat ? "chat" : "channel"} onCreated={selectConversation} onOpen={()=>setCreating(true)}/>
    </View>
    {listVisible && <>
      <ConnectorTree kind={isChat?'chats':'channels'} onSelect={setConnected}/>
      <TextInput accessibilityLabel={`Search ${isChat?'chats':'channels'}`} placeholder={`Search ${isChat?'chats':'channels'}`} value={search} onChangeText={onSearch} style={{height:36,minHeight:36,borderWidth:1,borderColor:primary,borderRadius:999,paddingHorizontal:12,color:'#ececec',backgroundColor:'#303034',fontFamily:'Inter_400Regular',fontSize:14}}/>
      {status&&<Text accessibilityRole={channels.isError?'alert':'text'} style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13}}>{status}</Text>}
      {matches.map(row=>{const person=Number.isSafeInteger(row.directContactUserId)&&Number(row.directContactUserId)>0,saved=person?!!settings.data?.speedDial.includes(row.directContactUserId!):!!preferences.data?.favorites.includes(row.id);return <View key={row.id} style={{flexDirection:'row',alignItems:'center',gap:8}}>{isChat&&<Pressable accessibilityRole="button" accessibilityLabel={`${saved?'Unfavorite':'Favorite'} ${row.name}`} accessibilityState={{selected:saved}} disabled={favorite.isPending||(person?!settings.data:!preferences.data)} onPress={()=>favorite.mutate(row)} style={{width:24,height:32,alignItems:'center',justifyContent:'center'}}><WorkHubIcon name="star" size={16} color={saved?primary:'#ececec'} fill={saved?primary:"none"}/></Pressable>}<Pressable accessibilityRole="button" accessibilityLabel={row.name||row.title||title} accessibilityState={{selected:selected===row.id}} onPress={()=>selectConversation(row.id)} style={{flex:1,minWidth:0,minHeight:48,paddingVertical:8,paddingHorizontal:8,flexDirection:'row',alignItems:'center',gap:8,backgroundColor:selected===row.id?'#ffffff0a':'transparent'}}>{!isChat&&<WorkHubIcon name="hash" color={primary}/>}<View style={{flex:1,minWidth:0,gap:4}}><Text style={{color:'#ececec',fontFamily:'Inter_600SemiBold',fontSize:14,lineHeight:20}}>{row.name||row.title||title}</Text><View style={{flexDirection:'row',gap:8,justifyContent:'space-between'}}><Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12,flexShrink:1}}>{row.lastMessageAuthorName||'No messages yet'}</Text><Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12}}>{Number(row.unreadCount??0)} unread</Text></View></View></Pressable></View>;})}
    </>}
  </>;
  const phoneList = <ScrollView ref={listScroll} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={event => {listOffsets.current[section]=event.nativeEvent.contentOffset.y;}} style={{maxHeight:Math.max(180,height-280)}} contentContainerStyle={{gap:12}}>{list}</ScrollView>;
  const conversation = active && <WorkHubConversation onSelect={selectConversation} channel={active} backLabel={portraitConversation ? backLabel : undefined} onClose={back} />;

  return <View testID={`communications-${isChat ? "chats" : "channels"}-panel`}
    onLayout={event=>setPanelWidth(event.nativeEvent.layout.width)} style={{ flex:1,minHeight:0,gap:8,padding:0,paddingBottom:8 }}>
    {creating?<NewConversation kind={isChat?'chat':'channel'} onCreated={id=>{setCreating(false);void channels.refetch();selectConversation(id);}} onCancel={()=>setCreating(false)}/>:connected?<ConnectedWorkspace selection={connected} onSelect={setConnected} onBack={()=>setConnected(null)}/>:portraitConversation ? conversation ?? <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={back}>
      <Text style={{ color: primary }}>{backLabel}</Text>
    </Pressable> : split ? <View style={{ flex:1,minHeight:0,flexDirection: "row", alignItems: "stretch", gap: panelWidth<=600?6:12 }}>
      {listVisible && <ScrollView style={{width:Math.max(panelWidth<=600?90:180,panelWidth*.28),flexGrow:0,minWidth:0,borderRightWidth:1,borderRightColor:primary}} contentContainerStyle={{gap:12,padding:panelWidth<=600?6:12}}>{list}</ScrollView>}
      <View style={{ flex: 1, minWidth: 0 }}>{conversation??<View style={{gap:12,padding:16}}><WorkHubIcon name="message-square" size={40} color={primary}/><Text accessibilityRole="header" style={{color:'#ececec',fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22}}>Choose a conversation</Text><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14}}>Your company conversations and shared work live here.</Text></View>}</View>
    </View> : active ? <>
      <Text accessibilityRole="header" style={{ color: "#ececec", fontSize: 17, fontWeight: "700" }}>{title}</Text>
      {conversation}
    </> : layout === "portrait" ? phoneList : list}
    {split&&!creating&&!connected&&<Pressable accessibilityRole="button" accessibilityLabel={toggleLabel} accessibilityState={{expanded:listVisible}} onPress={()=>setHiddenList(listVisible?section:undefined)} style={{flexDirection:'row',alignItems:'center',gap:6,alignSelf:'flex-start'}}><WorkHubIcon name={listVisible?'panel-left-close':'panel-left-open'} size={16} color={primary}/><Text style={{color:primary,fontFamily:'Inter_400Regular',fontSize:12}}>{toggleLabel}</Text></Pressable>}
  </View>;
}
