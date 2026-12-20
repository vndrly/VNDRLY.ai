import {useRepository} from "./repository-client";
import AugmentationCompletion from "./augmentation-completion";
import {assessmentProgress} from "@workspace/api-zod/augmentation";
import {BookOpen} from "lucide-react";
export default function CourseAugmentationMaterials({courseId}:{courseId:string}){
 const repo=useRepository();
 const additions=repo.data?.augmentations.filter(a=>(a.data.userIds??[]).includes(repo.user?.userId)&&(a.data.baseItemId===courseId||(a.data.courseIds??[]).includes(courseId)||(a.data.baseCourseIds??[]).includes(courseId)))??[];
 if(!additions.length)return null;
 const requirements=additions.flatMap(a=>(a.data.requirements??[]).filter((part:any)=>["supervisor","practical"].includes(part.kind)).map((part:any)=>{const result=(repo.data?.augmentationResults??[]).filter(record=>record.data.augmentationId===a.id&&record.data.requirementId===part.id&&record.data.revision===part.revision&&record.data.userId===repo.user?.userId).sort((x,y)=>Date.parse(y.createdAt)-Date.parse(x.createdAt))[0];return assessmentProgress({...part,criteria:part.criteria??[]},result?{...result.data,createdAt:result.createdAt}:undefined,a.data.cycleStarts?.[String(repo.user?.userId)]);}));
 const completed=requirements.filter(item=>item.state==="complete").length;
 return <section className="vendor-repository space-y-3" aria-label="Company course additions"><h2><BookOpen size={20}/>Company course additions</h2>{requirements.length>0&&<p>{completed} / {requirements.length} assessments and practicals complete · {Math.round(100*completed/requirements.length)}%</p>}{additions.map(a=><section key={a.id}><h3>{a.data.title}</h3><AugmentationCompletion augmentation={a}/></section>)}</section>;
}
