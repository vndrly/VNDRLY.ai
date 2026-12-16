import { BrandedCheckboxMark } from "@/components/BrandedCheckbox";
import React,{useEffect,useRef,useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {z} from 'zod/v4';
import {ModalPressable as Pressable,ModalTextInput as TextInput} from '@/components/ModalDraft';
import EmployeeDialogContent from '@/components/EmployeeDialogContent';
import {useColors} from '@/hooks/useColors';
import {useFormCampaigns} from '@/lib/use-form-campaigns';
import {apiFetch} from '@/lib/api';
import {captureAuthScope,isAuthScopeCurrent} from '@/lib/auth';
import {catalogTitle} from '../../../../vndrly/src/lib/catalog-title';
import LibraryMiniCardButton from './LibraryMiniCardButton';

const optionsSchema=z.object({people:z.array(z.object({userId:z.number(),name:z.string().nullable()})),groups:z.array(z.object({id:z.string(),name:z.string()})),positions:z.array(z.object({id:z.string(),label:z.string(),userIds:z.array(z.number())})).default([])});
const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:16,lineHeight:24} as const;

function CourseAssignment({id,onSaved}:{id:string;onSaved:()=>void}){
 const api=useFormCampaigns('/api/work-hub/library/options',value=>optionsSchema.parse(value)),colors=useColors();
 const [users,setUsers]=useState<number[]>([]),[groups,setGroups]=useState<string[]>([]),[roles,setRoles]=useState<string[]>([]),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const view=useRef(`${api.contextKey}:${id}`);view.current=`${api.contextKey}:${id}`;
 useEffect(()=>{setUsers([]);setGroups([]);setRoles([]);setNotice('');setBusy(false);},[api.contextKey,id]);
 const choose=<T,>(values:T[],value:T)=>values.includes(value)?values.filter(item=>item!==value):[...values,value];
 async function assign(){const scope=captureAuthScope(),current=view.current;setBusy(true);setNotice('');try{
  await apiFetch('/api/work-hub/catalog/training/assign',{method:'POST',body:JSON.stringify({targetId:id,audience:{mode:'selected',userIds:[...new Set([...users,...(api.data?.positions??[]).filter(role=>roles.includes(role.id)).flatMap(role=>role.userIds)])],groupIds:groups}})},scope);
  if(isAuthScopeCurrent(scope)&&current===view.current)onSaved();
 }catch(error){if(isAuthScopeCurrent(scope)&&current===view.current)setNotice(error instanceof Error?error.message:'Assignment could not be confirmed');}finally{if(isAuthScopeCurrent(scope)&&current===view.current)setBusy(false);}}
 const matches=(value:string)=>value.toLowerCase().includes(search.toLowerCase());
 const option=(key:string,label:string,checked:boolean,onPress:()=>void)=><Pressable key={key} accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{checked,disabled:busy}} disabled={busy} onPress={onPress} style={{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:4}}><BrandedCheckboxMark checked={checked}/><Text style={text}>{label}</Text></Pressable>;
 const group=(title:string,children:React.ReactNode)=><View style={{position:'relative',paddingHorizontal:12,paddingTop:26.6,paddingBottom:11,marginHorizontal:2}}><View pointerEvents="none" style={{position:'absolute',top:10,left:0,right:0,bottom:0,borderWidth:1,borderColor:'#8c8c8c'}}/><Text style={[text,{position:'absolute',top:0,left:12,paddingHorizontal:2,lineHeight:20,backgroundColor:'#242426'}]}>{title}</Text>{children}</View>;
 if(api.loading)return <Text accessibilityRole="text" style={text}>Loading assignment options…</Text>;
 if(api.error)return <Text accessibilityRole="alert" style={text}>{api.error}</Text>;
 return <View style={{gap:12}}><TextInput accessibilityLabel="Search assignment recipients" placeholder="Search individuals, roles or groups" value={search} onChangeText={setSearch} style={[text,{height:40,minHeight:40,maxHeight:40,paddingVertical:8,fontSize:14,lineHeight:20,borderWidth:1,borderColor:colors.primary,borderRadius:999,paddingHorizontal:12,backgroundColor:'#303034'}]}/>
  <ScrollView style={{maxHeight:320}}><View style={{gap:12}}>
   {group('Individuals',api.data?.people.filter(person=>matches(person.name??String(person.userId))).map(person=>option(String(person.userId),person.name??String(person.userId),users.includes(person.userId),()=>setUsers(choose(users,person.userId)))))}
   {group('Roles',api.data?.positions.filter(role=>matches(role.label)).map(role=>option(role.id,role.label,roles.includes(role.id),()=>setRoles(choose(roles,role.id)))))}
   {group('Groups',api.data?.groups.filter(group=>matches(group.name)).map(group=>option(group.id,group.name,groups.includes(group.id),()=>setGroups(choose(groups,group.id)))))}
  </View></ScrollView>
  <LibraryMiniCardButton disabled={busy||(!users.length&&!roles.length&&!groups.length)} onPress={()=>void assign()}>{busy?'Assigning…':'Assign training'}</LibraryMiniCardButton>{!!notice&&<Text accessibilityRole="alert" style={text}>{notice}</Text>}
 </View>;
}

/** Native conversion of the existing catalog-course-actions assignment dialog. */
export default function CatalogAssign({id,title}:{id:string;title:string}){
 const [open,setOpen]=useState(false),colors=useColors();
 return <><Pressable accessibilityRole="button" accessibilityLabel="Assign" onPress={()=>setOpen(true)} style={{marginLeft:'auto'}}><Text style={[text,{color:colors.primary,textDecorationLine:'underline'}]}>Assign</Text></Pressable>
  <EmployeeDialogContent visible={open} title={`Assign ${id.includes('-')?'course':'certification'}`} showIcon={false} description={catalogTitle(title)} onClose={()=>setOpen(false)}>
   {open&&<CourseAssignment id={id} onSaved={()=>setOpen(false)}/>}<LibraryMiniCardButton style={{alignSelf:'stretch'}} onPress={()=>setOpen(false)}>Cancel</LibraryMiniCardButton>
  </EmployeeDialogContent>
 </>;
}
