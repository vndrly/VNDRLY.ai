import {useState} from "react";
import {ClipboardList} from "lucide-react";
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter} from "@/components/ui/dialog";
type Criterion={id:string;label:string};
export default function AssessmentCreator({criteria,title,baseId,options,targetLabel,onSave,allowNotApplicable=false,kind="supervisor",submitLabel="Use assessment items"}:{criteria:Criterion[];title:string;baseId:string;options:{id:string;title:string}[];targetLabel:"Course"|"Certification"|"Course or certification";allowNotApplicable?:boolean;kind?:"supervisor"|"practical";submitLabel?:string;onSave:(value:{criteria:Criterion[];title:string;baseId:string;allowNotApplicable:boolean})=>void|Promise<void>}){
 const [open,setOpen]=useState(false),[text,setText]=useState(""),[error,setError]=useState(""),[draftTitle,setDraftTitle]=useState(""),[draftBase,setDraftBase]=useState(""),[saving,setSaving]=useState(false),[allowNA,setAllowNA]=useState(false);
 const creatorName=kind==="practical"?"Practical Creator":"Assessment Creator";
 return <>
  <button type="button" className="repo-action" onClick={()=>{setText(criteria.map(item=>item.label).join("\n"));setDraftTitle(title);setDraftBase(baseId);setAllowNA(allowNotApplicable);setError("");setOpen(true);}}>{creatorName}</button>
  {criteria.length>0&&<p>{criteria.length} assessment items</p>}
  <Dialog open={open} onOpenChange={setOpen}><DialogContent hideClose className="library-page vendor-repository assessment-creator">
   <DialogHeader><DialogTitle className="assessment-creator-title"><ClipboardList aria-hidden="true"/>{creatorName}</DialogTitle><DialogDescription>Enter one skill or task per line. Each line becomes a completion checkbox and a skill-assessment notes box for the Company Training Assessor or company administrator.</DialogDescription></DialogHeader>
   <div className="augmentation-form"><label>{targetLabel}<select aria-label={targetLabel} value={draftBase} onChange={e=>setDraftBase(e.target.value)}><option value="">Choose a {targetLabel.toLowerCase()}…</option>{options.map(option=><option key={option.id} value={option.id}>{option.title}</option>)}</select></label><label>{kind==="practical"?"Practical title":"Assessment title"}<input maxLength={160} value={draftTitle} onChange={e=>setDraftTitle(e.target.value)}/></label><label>{kind==="practical"?"Practical steps — one per line":"Assessment items — one per line"}<textarea aria-label={kind==="practical"?"Practical steps — one per line":"Assessment items — one per line"} rows={8} maxLength={100000} value={text} onChange={e=>setText(e.target.value)} placeholder={"Inspect equipment before use\nDemonstrate safe shutdown\nExplain emergency actions"}/></label><p>Write observable actions. Blank lines are ignored. The assessor records completion and observations for each item.</p><label className="augmentation-choice"><input type="checkbox" checked={allowNA} onChange={e=>setAllowNA(e.target.checked)}/>Allow an assessor to mark an item not applicable, with a reason</label></div>
   {error&&<p role="alert">{error}</p>}
   <DialogFooter><button type="button" className="repo-action" onClick={()=>setOpen(false)}>Cancel</button><button type="button" className="repo-action" disabled={saving} onClick={async()=>{
    if(!draftBase||!draftTitle.trim()){setError(`Choose a ${targetLabel.toLowerCase()} and enter an assessment title.`);return;}
    const lines=text.split("\n").map(line=>line.trim()).filter(Boolean);
    if(!lines.length||lines.length>100||lines.some(line=>line.length>1000)){setError("Enter 1–100 items, with no more than 1,000 characters per line.");return;}
    setSaving(true);try{await onSave({criteria:lines.map((label,index)=>({id:criteria[index]?.id??crypto.randomUUID(),label})),title:draftTitle.trim(),baseId:draftBase,allowNotApplicable:allowNA});setOpen(false);}catch(error){setError(error instanceof Error?error.message:"Could not save assessment");}finally{setSaving(false);}
   }}>{saving?"Saving…":submitLabel}</button></DialogFooter>
  </DialogContent></Dialog>
 </>;
}
