import {thinDarkScrollbar} from "@/lib/scrollbar";
import React,{useState} from 'react';
import {Text,View,Pressable,ScrollView} from 'react-native';
import {router} from 'expo-router';
import {z} from 'zod/v4';
import {useColors} from '@/hooks/useColors';
import {apiFetch} from '@/lib/api';
import {useFormCampaigns} from '@/lib/use-form-campaigns';
import TrainingBody from './TrainingBody';
import {useTranslation} from 'react-i18next';
import courseDescriptions from '../../../../vndrly/src/lib/catalog-course-descriptions.json';
import WorkHubIcon from '../WorkHubIcon';
import {gateDashboardCardTitle} from '@/components/gate/gate-dashboard-density';
const schema=z.object({programs:z.array(z.object({id:z.string(),title:z.string(),equivalentCertification:z.string().nullable(),courseIds:z.array(z.string())})),courses:z.array(z.object({id:z.string(),title:z.string()}))});
const courseSchema=z.object({title:z.string(),lessons:z.array(z.object({id:z.string(),title:z.string(),body:z.string()}))});
export const catalogCourseProgressSchema=z.object({courses:z.array(z.object({id:z.string(),percent:z.number().min(0).max(100).optional(),completedAt:z.string().nullable().optional()}))});
export function catalogCoursePercent(courses:z.infer<typeof catalogCourseProgressSchema>['courses']|undefined,id:string) {
 if(!courses)return undefined;
 const course=courses.find(course=>course.id===id);
 return course?(course.completedAt?100:course.percent):0;
}
function CatalogCourse({id,quiet=false}:{id:string;quiet?:boolean}){
 const colors=useColors(),course=useFormCampaigns(`/api/work-hub/catalog/courses/${id}`,v=>courseSchema.parse(v));
 const [opened,setOpened]=useState<string|null>(null);
 return <View style={{gap:12}}>{!quiet&&course.loading&&<Text style={{color:colors.text}}>Loading course…</Text>}{!quiet&&!!course.error&&<Text accessibilityRole="alert" style={{color:colors.text}}>{String(course.error)}</Text>}{course.data?.lessons.map(l=><View key={l.id}><Pressable accessibilityRole="button" accessibilityState={{expanded:opened===l.id}} onPress={()=>setOpened(opened===l.id?null:l.id)} style={{paddingVertical:12}}><Text style={{color:colors.text,fontWeight:'700'}}>{opened===l.id?'▾':'▸'} {l.title}</Text></Pressable>{opened===l.id&&<TrainingBody text={l.body} color={colors.text}/>}</View>)}</View>;
}
export function CatalogCourseRow({id,title,quiet=false,completionPercent}:{id:string;title:string;quiet?:boolean;completionPercent?:number}){
 const colors=useColors(),[open,setOpen]=useState(false),{t}=useTranslation();
 const description=(courseDescriptions as Record<string,string>)[id];
 return <View style={{minWidth:0,padding:16,gap:12,borderWidth:2,borderColor:colors.primary,borderRadius:14,backgroundColor:colors.card}}>
  <View style={{flexDirection:'row',alignItems:'flex-start',justifyContent:'space-between',gap:12}}>
  <WorkHubIcon name="graduation-cap" color={colors.primary}/><Text style={[gateDashboardCardTitle,{flex:1,minWidth:0}]}>{title}</Text>
  {typeof completionPercent==='number'&&<Text accessibilityLabel={t('workHubLibrary.assignmentProgress',{percent:completionPercent})} style={{color:colors.text,fontSize:14,lineHeight:20,fontWeight:'600'}}>{completionPercent}%</Text>}
  </View>
  <Text style={{color:colors.text,fontSize:14,lineHeight:20}}>{description||id}</Text>
  <Pressable accessibilityRole="button" accessibilityLabel={`${t('workHubLibrary.view')}: ${title}`} accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)} style={{alignSelf:'flex-start',height:32,minHeight:32,paddingHorizontal:12,justifyContent:'center',borderWidth:1,borderColor:colors.primary,borderRadius:8}}><Text style={{color:colors.text,fontFamily:'Inter_400Regular',fontSize:12,fontWeight:'400'}}>{t('workHubLibrary.view')}</Text></Pressable>
  {open&&<CatalogCourse id={id} quiet={quiet}/>}
 </View>;
}
export default function VndrlyUCatalog({kind,search='',mine=false,quiet=false,courseProgramId,onOpenProgram}:{kind:'programs'|'courses';search?:string;mine?:boolean;quiet?:boolean;courseProgramId?:string;onOpenProgram?:(id:string)=>void}){
 const [programHeights,setProgramHeights]=useState<Record<string,number>>({});
 const colors=useColors(),catalog=useFormCampaigns('/api/work-hub/catalog',v=>schema.parse(v));
 const personal=useFormCampaigns('/api/work-hub/catalog/training/state',v=>z.object({courses:catalogCourseProgressSchema.shape.courses.optional(),requests:z.array(z.object({targetId:z.string(),status:z.string()})).optional(),programs:z.array(z.object({id:z.string(),complete:z.boolean().optional(),percent:z.number().optional(),expiresAt:z.string().nullable().optional(),awardedAt:z.string().nullable().optional(),certNumber:z.string().optional(),courses:z.array(z.object({id:z.string(),percent:z.number().optional(),completedAt:z.string().nullable().optional()})).optional()}))}).parse(v));
 const matches=(s:string)=>s.toLowerCase().includes(search.toLowerCase());
 const selectedCourses=courseProgramId?new Set(catalog.data?.programs.find(p=>p.id===courseProgramId)?.courseIds??[]):null;
 const openProgram=(id:string)=>{if(onOpenProgram)onOpenProgram(id);else router.push(('/work-hub/bundle/'+id) as never);};
 const visiblePrograms=catalog.data?.programs.filter(p=>(!mine||personal.data?.programs.some(r=>r.id===p.id))&&matches(p.title+' '+(p.equivalentCertification??'')))??[];
 const listHeight=visiblePrograms.slice(0,15).reduce((height,p)=>height+(programHeights[p.id]??120)+12,0);
 const date=(value:string)=>new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
 return <View style={{gap:12}}>{!quiet&&!!(catalog.error||(mine&&personal.error))&&<Text accessibilityRole="alert" style={{color:colors.text}}>{String(catalog.error||personal.error)}</Text>}{kind==='programs'?<ScrollView testID="certification-master-list" accessibilityLabel="Certifications" nestedScrollEnabled indicatorStyle="black" style={[{maxHeight:listHeight||120,flexGrow:0},thinDarkScrollbar]}><View style={{gap:12}}>{visiblePrograms.map(p=>{
 const record=personal.data?.programs.find(r=>r.id===p.id),expires=record?.expiresAt?Date.parse(record.expiresAt):NaN;
 const expired=Number.isFinite(expires)&&expires<Date.now(),soon=Number.isFinite(expires)&&!expired&&expires-Date.now()<=90*86400000;
 const accent=record?.complete?(expired?'#ef4444':soon?'#f59e0b':'#22c55e'):colors.primary;
 const approved=!!record||!!personal.data?.requests?.some(r=>r.targetId===p.id&&r.status==='approved');
 const action=record?.complete&&(expired||soon)?'Renew':!record?.complete&&(record?.percent??0)>0?'Continue':approved&&!record?.complete?'Start':record?.complete?'Start':'Request';
 const started=p.id==='VUC001'?record?.courses?.filter(c=>(c.percent??0)>0||!!c.completedAt).length:undefined;
 return <View key={p.id} testID={'certification-card-'+p.id} onLayout={event=>{const height=event.nativeEvent.layout.height;setProgramHeights(previous=>previous[p.id]===height?previous:{...previous,[p.id]:height});}} style={{minWidth:0,padding:12,borderWidth:2,borderColor:accent,borderRadius:14,gap:8,backgroundColor:'#242426'}}>
 <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}><Pressable accessibilityRole="link" onPress={()=>openProgram(p.id)} style={{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:8}}><WorkHubIcon name="graduation-cap" color={accent}/><Text style={[gateDashboardCardTitle,{flex:1,minWidth:0}]}>{record?.complete&&<Text style={{color:accent}}>✓ </Text>}{p.title}</Text></Pressable> <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={()=>{if(action==='Request')void apiFetch('/api/work-hub/catalog/training/requests',{method:'POST',body:JSON.stringify({targetId:p.id})});else openProgram(p.id);}} style={{alignSelf:'flex-start',flexShrink:0,height:32,minHeight:32,justifyContent:'center',borderWidth:1,borderColor:accent,borderRadius:7,paddingHorizontal:10}}><Text style={{color:colors.text,fontFamily:'Inter_400Regular',fontSize:12,fontWeight:'400'}}>{action}</Text></Pressable></View>
 {started!=null&&<Text style={{color:colors.text}}>{started} of {p.courseIds.length} courses started</Text>}
 {p.equivalentCertification&&<Text style={{color:colors.text}}>Equivalent certification: {p.equivalentCertification}</Text>}<Text style={{color:colors.text}}>{p.courseIds.length} constituent courses</Text>
 {record?.complete&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Text style={{color:accent,fontWeight:'700'}}>{expired?'Expired':soon?'Expiring soon':Number.isFinite(expires)?'Current':'No expiration recorded'}</Text>{record.awardedAt&&<Text style={{color:colors.text}}>Awarded: {date(record.awardedAt)}</Text>}{record.expiresAt&&<Text style={{color:accent}}>Expires: {date(record.expiresAt)}</Text>}{record.certNumber&&<Text style={{color:colors.text}}>Certificate: {record.certNumber}</Text>}</View>}

 </View>;
 })}</View></ScrollView>:catalog.data?.courses.filter(c=>(!selectedCourses||selectedCourses.has(c.id))&&matches(c.title)).map(c=><CatalogCourseRow quiet={quiet} key={c.id} {...c} completionPercent={catalogCoursePercent(personal.data?.courses,c.id)}/>)}</View>;
}
