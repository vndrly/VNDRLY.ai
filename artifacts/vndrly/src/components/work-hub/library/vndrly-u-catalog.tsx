import React from "react";
import CourseAugmentationMaterials from "../course-augmentation-materials";
import {Link, useLocation, useSearch} from 'wouter';
import {z} from 'zod/v4';
import {useLibrary} from './use-library';
import { ProfileActionButton } from '@/components/gate-profile-chrome';
import { BookOpen, GraduationCap, CircleCheck, ChevronDown, ChevronRight } from 'lucide-react';
import { WORK_HUB_CARD_CLASS, WorkHubCardTitle } from '../chrome';
import './catalog-lessons.css';
import {catalogTitle} from '@/lib/catalog-title';
import {workHubRequest} from '@/lib/work-hub-client';
import CatalogCourseActions from './catalog-course-actions';
import CatalogTrainingButton from './catalog-training-button';
import courseDescriptions from '@/lib/catalog-course-descriptions.json';
const LazyCourseContent = React.lazy(() => import("./course-content"));
function CourseContent(props: React.ComponentProps<typeof LazyCourseContent>) { return <React.Suspense fallback={<p role="status">Loading course material…</p>}><LazyCourseContent {...props}/></React.Suspense>; }
const schema=z.object({programs:z.array(z.object({id:z.string(),title:z.string(),equivalentCertification:z.string().nullable(),courseIds:z.array(z.string())})),courses:z.array(z.object({id:z.string(),title:z.string()}))});
const courseSchema=z.object({title:z.string(),lessons:z.array(z.object({id:z.string(),title:z.string(),body:z.string()}))});
export function CatalogCourse({id}:{id:string}){
 const course=useLibrary(`/api/work-hub/catalog/courses/${id}`,v=>courseSchema.parse(v));
 return <section aria-label="Course material"><CourseCertifications id={id}/>{course.loading&&<p>Loading course…</p>}{course.error&&<p role="alert">{String(course.error)}</p>}{course.data?.lessons.map(l=><details key={l.id} className="catalog-lesson"><summary><ChevronRight aria-hidden="true" /><span>{catalogTitle(l.title)}</span></summary><div className="catalog-lesson-body break-words text-base leading-6"><CourseContent body={l.body} title={l.title}/></div></details>)}</section>;
}
function useCatalogCoursePercent(id:string) {
 const personal=useLibrary('/api/work-hub/catalog/training/state',v=>z.object({courses:z.array(z.object({id:z.string(),percent:z.number().optional(),completedAt:z.string().nullable().optional()})).optional()}).parse(v));
 const course=personal.data?.courses?.find(item=>item.id===id);
 return personal.data?.courses ? (course ? (course.completedAt?100:course.percent) : 0) : undefined;
}
export function CatalogCoursePage({id}:{id:string}) {
 const percent=useCatalogCoursePercent(id);
 const resume=new URLSearchParams(useSearch()).get('resume')==='1';
 const course=useLibrary(`/api/work-hub/catalog/courses/${encodeURIComponent(id)}`,v=>courseSchema.parse(v));
 return <article data-library-card style={{borderRadius:14}} className={`${WORK_HUB_CARD_CLASS} space-y-4 p-4`}>
   {course.loading&&<p>Loading course…</p>}
   {course.error&&<p role="alert">{String(course.error)}</p>}
   {course.data&&<><div data-certification-heading><h1><WorkHubCardTitle icon={BookOpen}>{catalogTitle(course.data.title)}</WorkHubCardTitle></h1>{typeof percent==='number'&&<p data-certification-progress>{percent}%</p>}</div>
     <p className="text-sm text-muted-foreground">{(courseDescriptions as Record<string,string>)[id]}</p>
     <CatalogTrainingButton id={id} resume={resume}/>
     <details className="course-reference-material"><summary>Reference material and certification links</summary><CatalogCourse id={id}/></details>
     <CourseAugmentationMaterials courseId={id}/>
   </>}
 </article>;
}
function CourseCertifications({id}:{id:string}) {
 const catalog=useLibrary('/api/work-hub/catalog',v=>schema.parse(v));
 const programs=[...new Map((catalog.data?.programs??[]).filter(program=>program.courseIds.includes(id)).map(program=>[program.id,program])).values()];
 return <details className="border-b border-white/20 pb-3">
   <summary className="cursor-pointer py-2 font-semibold">Applies to certifications{catalog.data?` (${programs.length})`:''}</summary>
   {catalog.loading&&<p>Loading certifications…</p>}
   {catalog.error&&<p role="alert">{String(catalog.error)}</p>}
   {!catalog.loading&&!catalog.error&&(programs.length?<ul className="mt-2 space-y-2">{programs.map(program=><li key={program.id}><Link href={`/vndrly-u/bundle/${program.id}`} className="text-[var(--brand-primary)] underline">{catalogTitle(program.title)}</Link></li>)}</ul>:<p>No certification associations listed.</p>)}
 </details>;
}
function EnergySafetyCourseCard({id,title}:{id:string;title:string}){
 const [open,setOpen]=React.useState(false);
 const description=(courseDescriptions as Record<string,string>)[id] ?? `Course material for ${catalogTitle(title)}.`;
 const catalog=useLibrary('/api/work-hub/catalog',v=>schema.parse(v));
 const percent=useCatalogCoursePercent(id);
 const parent=catalog.data?.programs.find(program=>program.courseIds.includes(id));
 const progress=typeof percent==='number'?`${percent}%`:undefined;
 return <article data-work-hub-card data-library-card style={{borderRadius:14}} className={`${WORK_HUB_CARD_CLASS} min-w-0 p-4`}>
  <div data-certification-heading><h3><button type="button" aria-expanded={open} onClick={()=>setOpen(!open)} className="p-0 text-left"><WorkHubCardTitle icon={GraduationCap}>{catalogTitle(title)}</WorkHubCardTitle></button></h3>{progress&&<p data-certification-progress>{progress}</p>}</div>
  <div className="mt-2 space-y-1 text-sm text-muted-foreground">{parent?.equivalentCertification&&<p>Equivalent certification: {parent.equivalentCertification}</p>}{parent&&<p>{parent.courseIds.length} constituent courses</p>}<p data-course-description title={description}>{description}</p></div>
  <CatalogCourseActions id={id} title={title}/>
  {open&&<div className="mt-3 border-t border-white/15 pt-3"><CatalogCourse id={id}/></div>}
 </article>;
}
export function CatalogCourseRow({id,title}:{id:string;title:string}){
 return <EnergySafetyCourseCard id={id} title={title}/>;
}
export function certificationValidity(expiresAt?:string|null,now=Date.now()) {
 const expires=expiresAt?Date.parse(expiresAt):NaN;
 if(!Number.isFinite(expires))return {label:expiresAt?'Expiration unavailable':'No expiration recorded',color:'#22c55e'};
 if(expires<now)return {label:'Expired',color:'#ef4444'};
 if(expires-now<=90*24*60*60*1000)return {label:'Expiring soon',color:'#f59e0b'};
 return {label:'Current',color:'#22c55e'};
}
const certificationDate=(value:string)=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}):'Unavailable';
export default function VndrlyUCatalog({kind,search='',mine=false,courseProgramId,onOpenProgram,headerControls,headerAction,headerSummary,additionalCourses,additionalCourseCount=0}:{kind:'programs'|'courses';search?:string;mine?:boolean;courseProgramId?:string;onOpenProgram?:(id:string)=>void;headerControls?:React.ReactNode;headerAction?:React.ReactNode;headerSummary?:React.ReactNode;additionalCourses?:React.ReactNode;additionalCourseCount?:number}){
 const [,navigate]=useLocation();
 const catalog=useLibrary('/api/work-hub/catalog',v=>schema.parse(v));
 const personal=useLibrary('/api/work-hub/catalog/training/state',v=>z.object({requests:z.array(z.object({targetId:z.string(),status:z.string()})).optional(),programs:z.array(z.object({id:z.string(),complete:z.boolean().optional(),percent:z.number().optional(),expiresAt:z.string().nullable().optional(),awardedAt:z.string().nullable().optional(),certNumber:z.string().optional(),courses:z.array(z.object({id:z.string(),percent:z.number().optional(),completedAt:z.string().nullable().optional()})).optional()}))}).parse(v),kind==='programs');
 const [courseView,setCourseView]=React.useState<'grouped'|'all'>('grouped');
 const [openGroups,setOpenGroups]=React.useState<Set<string>>(()=>new Set());
 const matches=(value:string)=>value.toLowerCase().includes(search.trim().toLowerCase());
 // Shared courses keep their canonical ID; grouping creates no course records.
 const selectedCourses=courseProgramId?new Set(catalog.data?.programs.find(program=>program.id===courseProgramId)?.courseIds??[]):null;
 const courses=[...new Map((catalog.data?.courses??[]).filter(course=>!selectedCourses||selectedCourses.has(course.id)).map(course=>[course.id,course])).values()];
 const byId=new Map(courses.map(course=>[course.id,course]));
 const programs=(catalog.data?.programs??[]).filter(program=>!courseProgramId||program.id===courseProgramId);
 const grouped=programs.map(program=>({program,courses:[...new Set(program.courseIds)].flatMap(id=>{
   const course=byId.get(id);
   return course&&(matches(program.title+' '+(program.equivalentCertification??''))||matches(course.title))?[course]:[];
 })})).filter(group=>group.courses.length);
 const assignedIds=new Set(programs.flatMap(program=>program.courseIds));
 const standalone=courses.filter(course=>!assignedIds.has(course.id)&&matches(course.title));
 const visibleCourses=courses.filter(course=>matches(course.title));
 const completedIds=new Set(personal.data?.programs.filter(p=>p.complete).map(p=>p.id)??[]);
 const visiblePrograms=programs.filter(program=>(!mine||personal.data?.programs.some(p=>p.id===program.id))&&matches(program.title+' '+(program.equivalentCertification??'')));
 const noResults=kind==='programs'?!visiblePrograms.length:courseView==='all'?!visibleCourses.length:!grouped.length&&!standalone.length;
 return <section aria-label="VNDRLY/U catalog" data-library-card style={{borderRadius:14}} className={WORK_HUB_CARD_CLASS+' library-catalog-scroll-card min-w-0 p-4'}>
   <header className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b-2 border-gray-500 pb-3">
     {headerSummary && <div className="library-catalog-summary">{headerSummary}</div>}
     {headerAction && <div className="library-catalog-header-action">{headerAction}</div>}
     {headerControls && <div className="library-catalog-header-controls">{headerControls}</div>}
   </header>
   <div role="region" aria-label={kind==='programs'?'Certification list':'Course list'} tabIndex={0} className="space-y-3 overflow-y-scroll overflow-x-hidden pr-2 focus-visible:outline-2 focus-visible:outline-[var(--brand-primary)]" style={{maxHeight:kind==='programs'?'calc(15 * 132px + 14 * 12px)':'60dvh',scrollbarGutter:'stable'}}>
     {mine&&personal.error&&<p role="alert">{String(personal.error)}</p>}
     {catalog.error&&<p role="alert">{String(catalog.error)}</p>}
     {!catalog.loading&&!catalog.error&&(!mine||(!personal.loading&&!personal.error))&&noResults&&additionalCourseCount===0&&<p>No matches found.</p>}
     {kind==='programs'?visiblePrograms.map(program=>{const record=personal.data?.programs.find(p=>p.id===program.id);const validity=certificationValidity(record?.expiresAt);const needsRenewal=record?.complete&&(validity.label==='Expiring soon'||validity.label==='Expired');const core=program.id==='VUC001';const started=core?record?.courses?.filter(course=>(course.percent??0)>0||!!course.completedAt).length:undefined;const approved=!!record||!!personal.data?.requests?.some(request=>request.targetId===program.id&&request.status==='approved');const action=record?.complete&&needsRenewal?'Renew':!record?.complete&&(record?.percent??0)>0?'Continue':approved&&!record?.complete?'Start':record?.complete?'Start':'Request';return <article key={program.id} data-certification-card data-certification-complete={completedIds.has(program.id)||undefined} data-work-hub-card data-library-card style={{borderRadius:14,...(completedIds.has(program.id)?{'--brand-primary':validity.color}:{})} as React.CSSProperties} className={WORK_HUB_CARD_CLASS+' relative min-w-0 p-3'}>
       <div data-certification-heading><h3 className="min-w-0 flex-1"><Link href={'/vndrly-u/bundle/'+program.id} aria-label={completedIds.has(program.id)?`Completed: ${catalogTitle(program.title)}`:undefined} className="block text-inherit" onClick={event=>{if(onOpenProgram){event.preventDefault();onOpenProgram(program.id);}}}><WorkHubCardTitle icon={completedIds.has(program.id)?CircleCheck:GraduationCap}>{completedIds.has(program.id)&&<span className="sr-only">Completed: </span>}{catalogTitle(program.title)}</WorkHubCardTitle></Link></h3>       <div data-certification-action><button type="button" className="library-action" onClick={()=>{if(action==='Request')void workHubRequest('/catalog/training/requests',{method:'POST',body:JSON.stringify({targetId:program.id})});else if(onOpenProgram)onOpenProgram(program.id);else navigate(`/vndrly-u/bundle/${program.id}`);}}>{action}</button></div></div>
       {started!=null&&<p data-certification-progress>{started} of {program.courseIds.length} courses started</p>}
       <div data-certification-details className="mt-2 space-y-1 text-sm text-muted-foreground">{program.equivalentCertification&&<p>Equivalent certification: {program.equivalentCertification}</p>}<p>{program.courseIds.length} constituent courses</p>{record?.complete&&<div className="flex flex-wrap gap-x-4 gap-y-1 pt-1" aria-label="Certification validity">
         <span style={{color:validity.color}} className="font-semibold">{validity.label}</span>
         {record.awardedAt&&<span>Awarded: {certificationDate(record.awardedAt)}</span>}
         {record.expiresAt&&<span style={{color:validity.color}}>Expires: {certificationDate(record.expiresAt)}</span>}
         {record.certNumber&&<span>Certificate: {record.certNumber}</span>}
       </div>}</div>

     </article>}):courseView==='all'?visibleCourses.map(course=><CatalogCourseRow key={course.id} {...course}/>):<>
       {grouped.map(({program,courses:members})=><details key={program.id} open={Boolean(search.trim())||openGroups.has(program.id)} onToggle={event=>{const open=event.currentTarget.open;setOpenGroups(previous=>{if(previous.has(program.id)===open)return previous;const next=new Set(previous);if(open)next.add(program.id);else next.delete(program.id);return next;});}} className="rounded-xl border border-[var(--brand-primary)] p-3">
         <summary className="cursor-pointer py-2 font-semibold">{catalogTitle(program.title)} <span className="text-sm font-normal text-muted-foreground">({members.length})</span></summary>
         {(search.trim()||openGroups.has(program.id))&&<div className="mt-3 space-y-3">{members.map(course=><CatalogCourseRow key={course.id} {...course}/>)}</div>}
       </details>)}
       {standalone.length>0&&<details open={Boolean(search.trim())||openGroups.has('standalone')} onToggle={event=>{const open=event.currentTarget.open;setOpenGroups(previous=>{if(previous.has('standalone')===open)return previous;const next=new Set(previous);if(open)next.add('standalone');else next.delete('standalone');return next;});}} className="rounded-xl border border-[var(--brand-primary)] p-3"><summary className="cursor-pointer py-2 font-semibold">Standalone courses ({standalone.length})</summary>{(search.trim()||openGroups.has('standalone'))&&<div className="mt-3 space-y-3">{standalone.map(course=><CatalogCourseRow key={course.id} {...course}/>)}</div>}</details>}
     </>}
     {kind === "courses" && additionalCourses}
   </div>
   <footer className="library-catalog-footer" aria-label="Catalog count">{catalog.loading && !catalog.data ? "Loading catalog…" : `${kind === "programs" ? visiblePrograms.length : visibleCourses.length + additionalCourseCount} ${kind === "programs" ? "certifications" : "courses"}`}</footer>
 </section>;
}
