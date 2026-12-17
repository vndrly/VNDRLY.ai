import {useProductAskVControls} from "@/lib/use-product-askv-controls";
import React,{useEffect,useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {router} from 'expo-router';
import {useTranslation} from 'react-i18next';
import {type EquipmentItem} from '@workspace/api-zod';
import {ModalPressable as Pressable,ModalTextInput as TextInput} from './ModalDraft';
import AuthedImage from './AuthedImage';
import SphereBackButton from './SphereBackButton';
import WorkHubIcon from './work-hub/WorkHubIcon';
import WorkHubMiniCardButton from './work-hub/WorkHubMiniCardButton';
import {gateDashboardCardTitle} from './gate/gate-dashboard-density';
import EquipmentActionForm,{type EquipmentAction} from './EquipmentActionForm';
import {useColors} from '@/hooks/useColors';
import {useAuth} from '@/hooks/use-auth';
import {useEquipmentData} from '@/lib/equipment';
import {equipmentTypes,equipmentActivities,equipmentSource} from '../../vndrly/src/components/equipment/labels';

export default function EquipmentWorkbench({initialAssetId,onSaved}:{initialAssetId?:string;onSaved?:()=>unknown|Promise<unknown>}){
 const colors=useColors(),{user}=useAuth(),{i18n}=useTranslation(),es=i18n.language.startsWith('es'),c=(en:string,spanish:string)=>es?spanish:en;
 const identity=JSON.stringify([user?.id,user?.vendorId,user?.partnerId,user?.activeMembershipId]);
 const query=useEquipmentData(),items=[401,403].includes((query.error as {status?:number}|null)?.status??0)?[]:query.data?.equipment??[];
 const [form,setForm]=useState<{item?:EquipmentItem;action:EquipmentAction}|null>(null),[search,setSearch]=useState(''),[expanded,setExpanded]=useState<string[]>(initialAssetId?[initialAssetId]:[]),[history,setHistory]=useState<string[]>([]);
 useEffect(()=>{setForm(null);setSearch('');setExpanded(initialAssetId?[initialAssetId]:[]);setHistory([]);},[identity,initialAssetId]);
 useProductAskVControls("/equipment","Equipment & Tracking",[
  {id:"equipment-search",label:"Find equipment",kind:"text",value:search,run:setSearch},
  {id:"equipment-add",label:"Add Equipment",kind:"button",options:["activate"],disabled:!query.data||Boolean(query.error),run:()=>setForm({action:"add"})},
  ...items.map(item=>({id:`equipment-${item.id}`,label:item.name,kind:"choice" as const,options:["open",...(item.capabilities.canManage?["edit","assign"]:[]),...(item.capabilities.canCheckout?["checkout"]:[]),...(item.capabilities.canReturn?["return"]:[]),...(item.capabilities.canOperate?[item.profile.parentAssetId?"disconnect":"connect","location"]:[])],run:(value:string)=>{if(value==="open")setExpanded(previous=>[...new Set([...previous,item.id])]);else setForm({item,action:value as EquipmentAction});}})),
 ]);
 const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18} as const;
 const link=(label:string,href:string)=><Pressable accessibilityRole="link" accessibilityLabel={label} onPress={()=>router.push(href as never)}><Text style={[text,{color:colors.primary}]}>{label}</Text></Pressable>;
 const actionButton=(item:EquipmentItem,action:EquipmentAction,label:string)=><WorkHubMiniCardButton onPress={()=>setForm({item,action})}>{label}</WorkHubMiniCardButton>;
 async function saved(item:EquipmentItem){await query.refetch();if(onSaved)await onSaved();setExpanded(previous=>previous.includes(item.id)?previous:[...previous,item.id]);}
 return <View accessibilityLabel={c('Equipment','Equipo')} style={{minWidth:0,borderWidth:2,borderColor:colors.primary,borderRadius:14,padding:12,backgroundColor:'#242426'}}>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:12}}><View style={{flexDirection:'row',alignItems:'center',gap:8,flex:1,minWidth:0}}><WorkHubIcon name="package" color={colors.primary}/><Text accessibilityRole="header" style={gateDashboardCardTitle}>{c('Equipment','Equipo')}</Text></View><View style={{flexDirection:'row',alignItems:'center',gap:8}}><WorkHubMiniCardButton accessibilityLabel={c('Add Equipment','Agregar equipo')} onPress={()=>setForm({action:'add'})}><WorkHubIcon name="plus" size={14} color="#ececec"/><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:12,fontWeight:'400'}}>{c('Add Equipment','Agregar equipo')}</Text></WorkHubMiniCardButton><SphereBackButton size={33} accessibilityLabel={c('Refresh equipment','Actualizar equipos')} onPress={()=>void query.refetch()} overlay={<WorkHubIcon name="refresh-cw" color="#fff"/>}/></View></View>
  <View style={{gap:4,marginBottom:12}}><Text style={text}>{c('Find equipment','Buscar equipo')}</Text><TextInput accessibilityLabel={c('Find equipment','Buscar equipo')} placeholder={c('Name, type or identifier','Nombre, tipo o identificador')} placeholderTextColor="#b3b3b3" value={search} onChangeText={setSearch} style={[text,{height:36,minHeight:36,borderWidth:1,borderColor:colors.primary,borderRadius:18,paddingHorizontal:12,fontSize:13,lineHeight:18.2,backgroundColor:'#303034'}]}/></View>
  {(query.isPending||query.isLoading)&&<Text style={[text,{paddingVertical:8}]}>{c('Loading equipment…','Cargando equipos…')}</Text>}{query.error&&<Text accessibilityRole="alert" style={[text,{paddingVertical:8}]}>{(query.error as Error).message}</Text>}{!query.isLoading&&!query.error&&!items.length&&<Text style={[text,{paddingVertical:8}]}>{c('No equipment recorded yet.','Todavía no hay equipos registrados.')}</Text>}
  {items.filter(item=>[item.name,item.category,...item.aliases.map(alias=>alias.value)].join(' ').toLowerCase().includes(search.toLowerCase())).map(item=>{const open=expanded.includes(item.id),historyOpen=history.includes(item.id);return <View key={item.id} style={{marginTop:8,paddingVertical:10,paddingHorizontal:12,borderWidth:1,borderColor:'#ffffff26',borderRadius:8,backgroundColor:'#303034'}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`${c('Open equipment','Abrir equipo')} ${item.name}`} accessibilityState={{expanded:open}} onPress={()=>setExpanded(previous=>open?previous.filter(id=>id!==item.id):[...previous,item.id])} style={{flexDirection:'row',justifyContent:'space-between',gap:8}}><View style={{flex:1,minWidth:0}}><Text style={[text,{fontSize:13,lineHeight:19,fontWeight:'700'}]}>{item.name}</Text><Text style={[text,{fontSize:11,color:'#bbb'}]}>{equipmentTypes[item.profile.equipmentType][es?1:0]} · {equipmentActivities[item.profile.activity][es?1:0]}</Text></View><View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={[text,{fontSize:13}]}>{item.profile.trackOnMap?c('Tracked','En mapa'):c('Not mapped','Sin mapa')}</Text><View style={{transform:[{rotate:open?'90deg':'0deg'}]}}><WorkHubIcon name="chevron-right" size={16} color={colors.primary}/></View></View></Pressable>
   {open&&<View style={{marginTop:8,gap:7}}><View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{item.profile.photoUrls.map(uri=><AuthedImage key={uri} uri={uri} accessibilityLabel={item.name} style={{width:60,height:48,borderRadius:5}} resizeMode="cover"/>)}</View>
    {!!item.aliases.length&&<Text style={text}>{item.aliases.map(alias=>`${alias.jurisdiction?alias.jurisdiction+'.':''}${alias.value}`).join(' · ')}</Text>}
    <Text style={text}>{c('Custody','Custodia')}: {item.currentHolderDisplayName??c('Checked in','Devuelto')} · {item.status}</Text>{!!item.profile.assignedUserId&&<Text style={text}>{c('Assigned to','Asignado a')}: #{item.profile.assignedUserId}</Text>}
    {!!item.profile.ticketId&&link(`Ticket #${item.profile.ticketId}`,`/ticket/${item.profile.ticketId}`)}{!!item.profile.taskId&&link(c('Open task','Abrir tarea'),`/work-hub/tasks?taskId=${item.profile.taskId}`)}{!!item.profile.parentAssetId&&<Text style={text}>{c('Connected to','Conectado a')}: {items.find(row=>row.id===item.profile.parentAssetId)?.name??item.profile.parentAssetId}</Text>}
    <Text style={text}>{item.location?`${item.location.freshness==='last_known'?c('Last known','Última conocida'):c('Current report','Informe actual')}: ${item.location.label??`${item.location.latitude.toFixed(5)}, ${item.location.longitude.toFixed(5)}`} · ${equipmentSource(item.location.source,es)} · ${new Date(item.location.observedAt).toLocaleString()}`:c('Location unavailable','Ubicación no disponible')}</Text>
    {item.holds.map(hold=><Text key={hold.id} style={text}>{c('Hold','Retención')}: {hold.reason}</Text>)}{link(c('View on map','Ver en mapa'),`/(tabs)/gate-map?equipmentId=${item.id}`)}
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{item.capabilities.canManage&&<>{actionButton(item,'edit',c('Edit / Track','Editar / Mapa'))}{actionButton(item,'assign',c('(Re)Assign','(Re)Asignar'))}</>}{item.capabilities.canCheckout&&actionButton(item,'checkout',c('Check Out','Retirar'))}{item.capabilities.canReturn&&actionButton(item,'return',c('Check In','Devolver'))}{item.capabilities.canOperate&&<>{actionButton(item,item.profile.parentAssetId?'disconnect':'connect',item.profile.parentAssetId?c('Disconnect / Drop','Desconectar / Dejar'):c('Connect','Conectar'))}{actionButton(item,'location',c('Location / Activity','Ubicación / Actividad'))}</>}</View>
    <Pressable accessibilityRole="button" accessibilityLabel={`${c('Equipment history','Historial del equipo')} (${item.profile.history.length})`} accessibilityState={{expanded:historyOpen}} onPress={()=>setHistory(previous=>historyOpen?previous.filter(id=>id!==item.id):[...previous,item.id])}><Text style={text}>{c('Equipment history','Historial del equipo')} ({item.profile.history.length})</Text></Pressable>
    {historyOpen&&<View style={{paddingLeft:18}}>{[...item.profile.history].reverse().map(event=><View key={event.operationId} style={{marginBottom:6}}><Text style={text}>{event.action} · {new Date(event.occurredAt).toLocaleString()}{event.ticketId?` · Ticket #${event.ticketId}`:''}{event.taskId?` · ${c('Task','Tarea')}`:''}</Text>{!!event.note&&<Text style={text}>{event.note}</Text>}{!!event.location&&<Text style={text}>{event.location.latitude.toFixed(5)}, {event.location.longitude.toFixed(5)}</Text>}</View>)}</View>}
   </View>}
  </View>;})}
  {form&&<EquipmentActionForm key={`${identity}:${form.item?.id??'new'}:${form.action}`} {...form} items={items} onClose={()=>setForm(null)} onSaved={saved}/>}
 </View>;
}