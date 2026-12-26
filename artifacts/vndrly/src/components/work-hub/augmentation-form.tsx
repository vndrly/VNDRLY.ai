import { trainingRenderState } from "./library/training-render-state";
import {useState} from "react";
import {AugmentationRequirementsSchema, type AugmentationRequirement} from "@workspace/api-zod/augmentation";
import {useRepository, type RepositoryRecord} from "./repository-client";
import {WorkHubFiles} from "./files";

export default function AugmentationForm({initial,onClose,targetKind="course",onCreateAssessment,renderWithoutData=false}:{renderWithoutData?:boolean;initial?:RepositoryRecord;onClose:()=>void;targetKind?:"course"|"certification";onCreateAssessment?:(baseId:string)=>void}) {
  const repo=useRepository(), data=renderWithoutData?trainingRenderState(repo.data,repo.user):repo.data!;
  const certification=targetKind==="certification";
  const baseOptions=certification?[...(data.certificationOptions??[]),...data.courses.filter(course=>course.kind==="bundle")]:data.courses.filter(course=>course.kind==="training");
  const [base,setBase]=useState(String(initial?.data.baseItemId??""));
  const [title,setTitle]=useState(String(initial?.data.title??""));
  const [parts,setParts]=useState<AugmentationRequirement[]>(initial?.data.requirements??[]);
  const [courseIds,setCourseIds]=useState<string[]>(initial?.data.courseIds??[]);
  const [source,setSource]=useState<"library"|"upload"|null>(null);
  const [courseSearch,setCourseSearch]=useState("");
  const additionalCourses=(base.startsWith("VUC")?data.certificationCourses??[]:data.courses.filter(course=>course.kind==="training")).filter(course=>course.title.toLowerCase().includes(courseSearch.toLowerCase()));
  const [policy,setPolicy]=useState(String(initial?.data.augmentationPolicy??initial?.data.renewalSource??""));
  const [error,setError]=useState("");
  const update=(id:string,patch:Partial<AugmentationRequirement>)=>setParts(current=>current.map(p=>p.id===id?{...p,...patch}:p));
  const add=(kind:AugmentationRequirement["kind"],document?:{id:string;data:Record<string,any>})=>{
    if(document&&parts.some(p=>p.documentId===document.id))return;
    setParts(current=>[...current,{id:crypto.randomUUID(),kind,title:document?.data.name??(kind==="practical"?"Practical assessment":kind==="supervisor"?"Supervisor assessment":"Knowledge assessment"),...(document?{documentId:document.id}:{}),assessorUserIds:[],passingScore:80,allowNotApplicable:false,criteria:[],questions:[]}]);
  };
  return <form className="augmentation-form repository-card" onSubmit={async event=>{
    event.preventDefault();setError("");
    const parsed=AugmentationRequirementsSchema.safeParse(parts.map(part=>({...part,criteria:(part.criteria??[]).filter(item=>item.label.trim())})));
    if(!parsed.success){setError(parsed.error.issues.map(i=>i.message).join(". "));return;}
    if(parsed.data.some(part=>part.kind==="supervisor"&&!part.criteria.length)){setError("Enter at least one supervisor assessment item, one per line");return;}
    if(!parts.length&&!courseIds.length){setError("Add at least one required part");return;}
    try {
      const previousPartDocuments=new Set((initial?.data.requirements??[]).map((part:AugmentationRequirement)=>part.documentId));
      await repo.save({action:"augment",version:initial?.data.version??null,payload:{...(initial?{id:initial.id}:{}),title,baseItemId:base,targetKind,courseIds:certification||initial?courseIds.filter(id=>id!==base):[],documentIds:[...new Set([...parts.flatMap(p=>p.documentId?[p.documentId]:[]),...(initial?.data.documentIds??[]).filter((id:string)=>!previousPartDocuments.has(id))])],requirements:parsed.data,required:true,renewalMode:"inherited",augmentationPolicy:policy}});
      onClose();
    } catch(e){setError(e instanceof Error?e.message:"Could not save augmentation");}
  }}>
    <h3>{certification?"Augment cert":"Augment course"}</h3>
    <label>{certification?"Certification":"Course"}<select required value={base} onChange={e=>{setBase(e.target.value);if(!title)setTitle(`${baseOptions.find(course=>course.id===e.target.value)?.title??"Training"} — company requirements`);}}><option value="">Choose a {certification?"certification":"course"}…</option>{baseOptions.map(course=><option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
    <fieldset disabled={!base || repo.pending}><legend>Required additional parts</legend>
      <div className="augmentation-actions"><button type="button" className="repo-action" onClick={()=>setSource("library")}>Choose from Library</button><button type="button" className="repo-action" onClick={()=>setSource("upload")}>Upload materials</button><button type="button" className="repo-action" onClick={()=>onCreateAssessment?.(base)}>Assessments/Practicals</button></div>
      {source&&<div className="augmentation-material-picker"><button type="button" className="repo-action" onClick={()=>setSource(null)}>Close material picker</button><WorkHubFiles defaultScope="company" trainingMaterials showUpload={source==="upload"} uploadFirst={source==="upload"} selectedDocumentIds={parts.flatMap(p=>p.documentId?[p.documentId]:[])} onSelectDocument={doc=>add(doc.data.contentType?.startsWith("video/")?"video":"acknowledge",doc)}/></div>}
      {!parts.length&&<p>Choose or upload materials, or add an assessment. Every part listed here is required.</p>}
      <ol className="augmentation-parts">{parts.map((part,index)=><li className="repository-card" key={part.id}>
        <div className="augmentation-part-heading"><strong>{index+1}. {part.title}</strong><button type="button" className="repo-action" onClick={()=>setParts(current=>current.filter(p=>p.id!==part.id))}>Remove</button></div>
        <label>Part title<input required value={part.title} onChange={e=>update(part.id,{title:e.target.value})}/></label>
        <label>Completion requirement<select value={part.kind} onChange={e=>update(part.id,{kind:e.target.value as AugmentationRequirement["kind"]})}><option value="acknowledge">Read and acknowledge</option><option value="video">Video playback (tracked)</option><option value="supervisor">Supervisor-recorded assessment</option><option value="practical">Assessor-recorded practical</option><option value="quiz">Automatically scored assessment</option></select></label>
        {["supervisor","practical"].includes(part.kind)&&<p>A Company Training Assessor or company administrator records the result. Assign the assessor responsibility to a staff position in Staffing → Define Roles.</p>}
        {part.kind==="quiz"&&<div className="augmentation-questions"><label>Passing score (%)<input type="number" min={1} max={100} required value={part.passingScore} onChange={e=>update(part.id,{passingScore:Number(e.target.value)})}/></label>{part.questions.map((question,qi)=><fieldset key={question.id}><legend>Question {qi+1}</legend><label>Question<input required value={question.prompt} onChange={e=>update(part.id,{questions:part.questions.map(q=>q.id===question.id?{...q,prompt:e.target.value}:q)})}/></label>{question.options.map((option,oi)=><label key={oi}>Answer {oi+1}<input required value={option} onChange={e=>update(part.id,{questions:part.questions.map(q=>q.id===question.id?{...q,options:q.options.map((v,i)=>i===oi?e.target.value:v)}:q)})}/></label>)}<label>Correct answer<select value={question.correctIndex} onChange={e=>update(part.id,{questions:part.questions.map(q=>q.id===question.id?{...q,correctIndex:Number(e.target.value)}:q)})}>{question.options.map((_,oi)=><option value={oi} key={oi}>Answer {oi+1}</option>)}</select></label><button type="button" className="repo-action" onClick={()=>update(part.id,{questions:part.questions.filter(q=>q.id!==question.id)})}>Remove question</button></fieldset>)}<button type="button" className="repo-action" onClick={()=>update(part.id,{questions:[...part.questions,{id:crypto.randomUUID(),prompt:"",options:["","","",""],correctIndex:0}]})}>Add question</button></div>}
      </li>)}</ol>
      {certification&&<details open><summary>Additional required courses</summary><label>Find a course to add<input value={courseSearch} onChange={e=>setCourseSearch(e.target.value)}/></label>{additionalCourses.map(c=><label className="augmentation-choice" key={c.id}><input type="checkbox" checked={courseIds.includes(c.id)} onChange={e=>setCourseIds(e.target.checked?[...courseIds,c.id]:courseIds.filter(id=>id!==c.id))}/>{c.title}</label>)}</details>}
    </fieldset>
    {certification&&<p>Company certification standard: these additions apply to every employee assigned this certification, including future assignments.</p>}
    <label>Company augmentation policy<textarea maxLength={10000} rows={3} aria-describedby="augmentation-policy-description" value={policy} onChange={e=>setPolicy(e.target.value)}/></label>
    <p id="augmentation-policy-description">Explain why your company requires these additions, what employees must complete, and optionally reference a company procedure or policy number.</p>
    <p>{certification?"The original certification stays intact. Assigned people must complete its courses and every company-required addition.":"The original course stays intact. Assigned people must finish it and every company-required part."}</p>
    {error&&<p role="alert">{error}</p>}
    <div className="augmentation-actions"><button className="repo-action" disabled={repo.pending}>Save augmentation</button><button type="button" className="repo-action" disabled={repo.pending} onClick={onClose}>Cancel</button></div>
  </form>;
}
