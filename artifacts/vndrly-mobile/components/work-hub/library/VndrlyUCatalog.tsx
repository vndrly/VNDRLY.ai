import {thinDarkScrollbar} from "@/lib/scrollbar";
import React,{useState} from 'react';
import {Text,View,Pressable,ScrollView,useWindowDimensions} from 'react-native';

import {router} from 'expo-router';
import {z} from 'zod/v4';
import {useColors} from '@/hooks/useColors';
import {apiFetch} from '@/lib/api';
import {useFormCampaigns} from '@/lib/use-form-campaigns';
import CourseContent from './CourseContent';
import {useTranslation} from 'react-i18next';
import courseDescriptions from '../../../../vndrly/src/lib/catalog-course-descriptions.json';
import WorkHubIcon from '../WorkHubIcon';
import {gateDashboardCardTitle} from '@/components/gate/gate-dashboard-density';
import CatalogAssign from './CatalogAssign';
import LibraryMiniCardButton from './LibraryMiniCardButton';
import {catalogTitle} from '../../../../vndrly/src/lib/catalog-title';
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
 const catalog=useFormCampaigns('/api/work-hub/catalog',v=>schema.parse(v));
 const [opened,setOpened]=useState<string[]>([]),[associations,setAssociations]=useState(false);
 const programs=[...new Map((catalog.data?.programs??[]).filter(program=>program.courseIds.includes(id)).map(program=>[program.id,program])).values()];
 return <View accessibilityLabel="Course material">
  <View>
   <Pressable accessibilityRole="button" accessibilityLabel={`Applies to certifications${catalog.data?` (${programs.length})`:''}`} accessibilityState={{expanded:associations}} onPress={()=>setAssociations(value=>!value)} style={{flexDirection:'row',alignItems:'center'}}>
    <Text accessibilityElementsHidden style={{color:colors.text,fontSize:16,lineHeight:20,width:16}}>{associations?'▾':'▸'}</Text>
    <Text style={{color:colors.text,fontFamily:'Inter_400Regular',fontSize:16,lineHeight:20}}>Applies to certifications{catalog.data?` (${programs.length})`:''}</Text>
   </Pressable>
   {associations&&<View style={{marginVertical:16,paddingLeft:24}}>
    {catalog.loading&&<Text style={{color:colors.text}}>Loading certifications…</Text>}
    {!!catalog.error&&<Text accessibilityRole="alert" style={{color:colors.text}}>{String(catalog.error)}</Text>}
    {programs.map(program=><View key={program.id} style={{flexDirection:'row',gap:8}}><Text style={{color:colors.text,fontSize:16,lineHeight:20}}>•</Text><Pressable accessibilityRole="link" onPress={()=>router.push(`/work-hub/bundle/${program.id}` as never)} style={{flex:1}}><Text style={{color:colors.primary,fontFamily:'Inter_400Regular',fontSize:16,lineHeight:20}}>{catalogTitle(program.title)}</Text></Pressable></View>)}
    {!catalog.loading&&!catalog.error&&!programs.length&&<Text style={{color:colors.text}}>No certification associations listed.</Text>}
   </View>}
  </View>
  {!quiet&&course.loading&&<Text style={{color:colors.text}}>Loading course…</Text>}
  {!quiet&&!!course.error&&<Text accessibilityRole="alert" style={{color:colors.text}}>{String(course.error)}</Text>}
  {course.data?.lessons.map(lesson=>{const open=opened.includes(lesson.id);return <View key={lesson.id} style={{borderBottomWidth:1,borderBottomColor:'#555'}}>
   <Pressable accessibilityRole="button" accessibilityLabel={catalogTitle(lesson.title)} accessibilityState={{expanded:open}} onPress={()=>setOpened(previous=>open?previous.filter(value=>value!==lesson.id):[...previous,lesson.id])} style={{minHeight:44,paddingVertical:10,flexDirection:'row',alignItems:'flex-start',gap:8}}>
    <View style={{marginTop:2,transform:[{rotate:open?'90deg':'0deg'}]}}><WorkHubIcon name="chevron-right" color={colors.primary}/></View>
    <Text style={{color:colors.text,fontFamily:'Inter_600SemiBold',fontWeight:'600',fontSize:16,lineHeight:24,flex:1}}>{catalogTitle(lesson.title)}</Text>
   </Pressable>
   {open&&<View style={{marginLeft:28,paddingTop:4,paddingBottom:14}}><CourseContent body={lesson.body} title={lesson.title}/></View>}
  </View>;})}
 </View>;
}
export function CatalogCourseRow({id,title,quiet=false,completionPercent}:{id:string;title:string;quiet?:boolean;completionPercent?:number}){
 const colors=useColors(),[open,setOpen]=useState(false),{t}=useTranslation();
 const catalog=useFormCampaigns('/api/work-hub/catalog',v=>schema.parse(v));
 const parent=catalog.data?.programs.find(program=>program.courseIds.includes(id));
 const description=(courseDescriptions as Record<string,string>)[id];
 return <View style={{minWidth:0,padding:12,borderWidth:2,borderColor:colors.primary,borderRadius:14,backgroundColor:colors.card}}>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
  <Pressable accessibilityRole="button" accessibilityLabel={catalogTitle(title)} accessibilityState={{expanded:open}} onPress={()=>setOpen(!open)} style={{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:8}}><WorkHubIcon name="graduation-cap" color={colors.primary}/><Text style={[gateDashboardCardTitle,{flex:1,minWidth:0}]}>{catalogTitle(title)}</Text></Pressable>
  {typeof completionPercent==='number'&&<Text accessibilityLabel={t('workHubLibrary.assignmentProgress',{percent:completionPercent})} style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13,lineHeight:16}}>{completionPercent}%</Text>}
  </View>
  <View>{parent?.equivalentCertification&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13,lineHeight:16}}>Equivalent certification: {parent.equivalentCertification}</Text>}{parent&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13,lineHeight:16}}>{parent.courseIds.length} constituent courses</Text>}<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13,lineHeight:16,marginTop:8}}>{description||`Course material for ${catalogTitle(title)}.`}</Text></View>
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:8}}><LibraryMiniCardButton onPress={()=>router.push(`/work-hub/course/${encodeURIComponent(id)}` as never)}>View Course</LibraryMiniCardButton><CatalogAssign id={id} title={title}/></View>
  {open&&<CatalogCourse id={id} quiet={quiet}/>}
 </View>;
}
export default function VndrlyUCatalog({kind,search='',mine=false,quiet=false,courseProgramId,onOpenProgram}:{kind:'programs'|'courses';search?:string;mine?:boolean;quiet?:boolean;courseProgramId?:string;onOpenProgram?:(id:string)=>void}){
 const [programHeights,setProgramHeights]=useState<Record<string,number>>({});
 const [courseView,setCourseView]=useState<'grouped'|'all'>('grouped'),[expanded,setExpanded]=useState<Record<string,boolean>>({});
 const {height}=useWindowDimensions();
 const colors=useColors(),catalog=useFormCampaigns('/api/work-hub/catalog',v=>schema.parse(v));
 const personal=useFormCampaigns('/api/work-hub/catalog/training/state',v=>z.object({courses:catalogCourseProgressSchema.shape.courses.optional(),requests:z.array(z.object({targetId:z.string(),status:z.string()})).optional(),programs:z.array(z.object({id:z.string(),complete:z.boolean().optional(),percent:z.number().optional(),expiresAt:z.string().nullable().optional(),awardedAt:z.string().nullable().optional(),certNumber:z.string().optional(),courses:z.array(z.object({id:z.string(),percent:z.number().optional(),completedAt:z.string().nullable().optional()})).optional()}))}).parse(v));
 const matches=(s:string)=>s.toLowerCase().includes(search.trim().toLowerCase());
 const selectedCourses=courseProgramId?new Set(catalog.data?.programs.find(p=>p.id===courseProgramId)?.courseIds??[]):null;
 const openProgram=(id:string)=>{if(onOpenProgram)onOpenProgram(id);else router.push(('/work-hub/bundle/'+id) as never);};
 const visiblePrograms=catalog.data?.programs.filter(p=>(!mine||personal.data?.programs.some(r=>r.id===p.id))&&matches(p.title+' '+(p.equivalentCertification??'')))??[];
 const programs=(catalog.data?.programs??[]).filter(program=>!courseProgramId||program.id===courseProgramId);
 const courses=[...new Map((catalog.data?.courses??[]).filter(course=>!selectedCourses||selectedCourses.has(course.id)).map(course=>[course.id,course])).values()];
 const byId=new Map(courses.map(course=>[course.id,course]));
 const grouped=programs.map(program=>({program,courses:[...new Set(program.courseIds)].flatMap(id=>{const course=byId.get(id);return course&&(matches(program.title+' '+(program.equivalentCertification??''))||matches(course.title))?[course]:[];})})).filter(group=>group.courses.length);
 const assignedIds=new Set(programs.flatMap(program=>program.courseIds)),standalone=courses.filter(course=>!assignedIds.has(course.id)&&matches(course.title)),visibleCourses=courses.filter(course=>matches(course.title));
 const noResults=kind==='programs'?!visiblePrograms.length:courseView==='all'?!visibleCourses.length:!grouped.length&&!standalone.length;
 const renderCourses=(rows:typeof courses)=>rows.map(course=><CatalogCourseRow quiet={quiet} key={course.id} {...course} completionPercent={catalogCoursePercent(personal.data?.courses,course.id)}/>);
 const group=(id:string,title:string,rows:typeof courses)=>{const key=JSON.stringify([search.trim(),id]),open=expanded[key]??!!search.trim();return <View key={id} style={{borderWidth:1,borderColor:colors.primary,borderRadius:12,padding:12}}><Pressable accessibilityRole="button" accessibilityLabel={`${catalogTitle(title)} (${rows.length})`} accessibilityState={{expanded:open}} aria-expanded={open} onPress={()=>setExpanded(previous=>({...previous,[key]:!open}))} style={{paddingVertical:8}}><Text style={{color:colors.text,fontFamily:'Inter_700Bold',fontSize:14,lineHeight:20}}>{catalogTitle(title)} ({rows.length})</Text></Pressable>{open&&<View style={{marginTop:12,gap:12}}>{renderCourses(rows)}</View>}</View>;};
 const listHeight=visiblePrograms.slice(0,15).reduce((height,p)=>height+(programHeights[p.id]??120)+12,0);
 const date=(value:string)=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}):'Unavailable';
 return <View style={{gap:12,borderWidth:2,borderColor:colors.primary,borderRadius:14,padding:12,backgroundColor:colors.card,minWidth:0}}><View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:12,paddingBottom:12,borderBottomWidth:2,borderBottomColor:'#6b7280'}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}>{kind==='programs'?<WorkHubIcon name="graduation-cap" color={colors.primary}/>:<WorkHubIcon name="book-open" color={colors.primary}/>}<Text accessibilityRole="header" style={gateDashboardCardTitle}>{kind==='programs'?'VNDRLY/U Certifications':'VNDRLY/U Courses'}</Text></View>{kind==='courses'&&<View accessibilityLabel="Course view" style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><LibraryMiniCardButton solid={courseView==='grouped'} onPress={()=>setCourseView('grouped')}>By certification</LibraryMiniCardButton><LibraryMiniCardButton solid={courseView==='all'} onPress={()=>setCourseView('all')}>All courses</LibraryMiniCardButton></View>}</View>{!quiet&&!!(catalog.error||(mine&&personal.error))&&<Text accessibilityRole="alert" style={{color:colors.text}}>{String(catalog.error||personal.error)}</Text>}{!catalog.loading&&!catalog.error&&(!mine||(!personal.loading&&!personal.error))&&noResults&&<Text style={{color:colors.text}}>No matches found.</Text>}{kind==='programs'?<ScrollView testID="certification-master-list" accessibilityLabel="Certifications" nestedScrollEnabled indicatorStyle="black" style={[{maxHeight:listHeight||120,flexGrow:0},thinDarkScrollbar]}><View style={{gap:12,paddingRight:8}}>{visiblePrograms.map(p=>{
 const record=personal.data?.programs.find(r=>r.id===p.id),expires=record?.expiresAt?Date.parse(record.expiresAt):NaN;
 const expired=Number.isFinite(expires)&&expires<Date.now(),soon=Number.isFinite(expires)&&!expired&&expires-Date.now()<=90*86400000;
 const accent=record?.complete?(expired?'#ef4444':soon?'#f59e0b':'#22c55e'):colors.primary;
 const approved=!!record||!!personal.data?.requests?.some(r=>r.targetId===p.id&&r.status==='approved');
 const action=record?.complete&&(expired||soon)?'Renew':!record?.complete&&(record?.percent??0)>0?'Continue':approved&&!record?.complete?'Start':record?.complete?'Start':'Request';
 const started=p.id==='VUC001'?record?.courses?.filter(c=>(c.percent??0)>0||!!c.completedAt).length:undefined;
 return <View key={p.id} testID={'certification-card-'+p.id} onLayout={event=>{const height=event.nativeEvent.layout.height;setProgramHeights(previous=>previous[p.id]===height?previous:{...previous,[p.id]:height});}} style={{minWidth:0,padding:12,borderWidth:2,borderColor:accent,borderRadius:14,gap:8,backgroundColor:'#242426'}}>
 <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}><Pressable accessibilityRole="link" onPress={()=>openProgram(p.id)} style={{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:8}}><WorkHubIcon name={record?.complete?"circle-check":"graduation-cap"} color={accent}/><Text style={[gateDashboardCardTitle,{flex:1,minWidth:0}]}>{catalogTitle(p.title)}</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={action} onPress={()=>{if(action==='Request')void apiFetch('/api/work-hub/catalog/training/requests',{method:'POST',body:JSON.stringify({targetId:p.id})});else openProgram(p.id);}} style={{alignSelf:'flex-start',flexShrink:0,height:32,minHeight:32,justifyContent:'center',borderWidth:1,borderColor:accent,borderRadius:7,paddingHorizontal:10}}><Text style={{color:colors.text,fontFamily:'Inter_400Regular',fontSize:12,fontWeight:'400'}}>{action}</Text></Pressable></View>
 {started!=null&&<Text style={{color:colors.text}}>{started} of {p.courseIds.length} courses started</Text>}
 <View style={{gap:4}}>{p.equivalentCertification&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13,lineHeight:16}}>Equivalent certification: {p.equivalentCertification}</Text>}<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13,lineHeight:16}}>{p.courseIds.length} constituent courses</Text></View>
 {record?.complete&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Text style={{color:accent,fontWeight:'700'}}>{expired?'Expired':soon?'Expiring soon':Number.isFinite(expires)?'Current':record.expiresAt?'Expiration unavailable':'No expiration recorded'}</Text>{record.awardedAt&&<Text style={{color:colors.text}}>Awarded: {date(record.awardedAt)}</Text>}{record.expiresAt&&<Text style={{color:accent}}>Expires: {date(record.expiresAt)}</Text>}{record.certNumber&&<Text style={{color:colors.text}}>Certificate: {record.certNumber}</Text>}</View>}

 </View>;
 })}</View></ScrollView>:<ScrollView accessibilityLabel="Course list" nestedScrollEnabled indicatorStyle="black" style={[{maxHeight:height*.6,flexGrow:0},thinDarkScrollbar]}><View style={{gap:12,paddingRight:8}}>{courseView==='all'?renderCourses(visibleCourses):<>{grouped.map(({program,courses:members})=>group(program.id,program.title,members))}{!!standalone.length&&group('standalone','Standalone courses',standalone)}</>}</View></ScrollView>}</View>;
}
