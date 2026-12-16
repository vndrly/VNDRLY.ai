import React,{useState} from "react";
import {Text,View} from "react-native";
import {router} from "expo-router";
import {z} from "zod/v4";
import {AssignmentMetadataSchema} from "@workspace/api-zod";
import {CatalogProfileSchema} from "@workspace/api-zod/catalog-profile";
import {formatTrainingTitle} from "../../../vndrly/src/lib/training-title";
import {ModalPressable as Pressable} from "@/components/ModalDraft";
import {useColors} from "@/hooks/useColors";
import {useFormCampaigns} from "@/lib/use-form-campaigns";
import {GateRow,useGateCopy} from "../gate/GateChrome";
import EmployeeCertificationsPanel from "../EmployeeCertificationsPanel";
import ImagePill from "../ImagePill";
import StatusShield from "../StatusShield";
import CatalogTrainingRecords from "./CatalogTrainingRecords";
import CredentialExpiryIndicator from "./CredentialExpiryIndicator";
import {certificationLogoStatuses} from "../../../vndrly/src/lib/certification-logo-status";

const trainingSchema=z.object({items:z.array(z.object({instanceId:z.uuid(),title:z.string(),kind:z.string(),assignment:AssignmentMetadataSchema,href:z.string(),examPending:z.boolean().optional(),certifications:z.array(z.object({id:z.uuid(),title:z.string()})).optional(),individuallyAssigned:z.boolean().optional(),completionPercent:z.number().min(0).max(100).optional()}))});
const progressSchema=z.object({certifications:z.array(z.object({id:z.string(),title:z.string(),complete:z.boolean(),standalone:z.boolean().optional(),groupingOnly:z.boolean().optional()}))});
type Training=z.infer<typeof trainingSchema>["items"][number];
const text={color:"#ececec",fontFamily:"Inter_400Regular",fontSize:14,lineHeight:20} as const;

/** Existing web profile-credentials categories and personal training sources. */
export default function ProfileCredentials({employeeId}:{employeeId:number}) {
  const colors=useColors(),c=useGateCopy(),[assignedOpen,setAssignedOpen]=useState(false),[extraOpen,setExtraOpen]=useState(false),[completedOpen,setCompletedOpen]=useState(false),[open,setOpen]=useState<string[]>([]);
  const training=useFormCampaigns("/api/work-hub/library/to-complete",value=>trainingSchema.parse(value));
  const catalog=useFormCampaigns("/api/work-hub/catalog/training/state",value=>CatalogProfileSchema.parse(value));
  const progress=useFormCampaigns('/api/work-hub/repository/progress',value=>progressSchema.parse(value));
  const programStatuses=certificationLogoStatuses(progress.data?.certifications??[]);
  const catalogAssigned=catalog.data?.programs.filter(p=>!p.complete)??[],catalogCompleted=catalog.data?.programs.filter(p=>p.complete&&!p.profileHidden)??[],catalogExtra=catalog.data?.courses.filter(course=>course.sources.includes(course.id))??[];
  const items=training.data?.items.filter(item=>item.kind==="training")??[];
  const assigned=items.filter(item=>item.examPending||["assigned","in_progress"].includes(item.assignment.status));
  const completed=items.filter(item=>item.assignment.status==="completed"&&!item.examPending);
  const current=items.filter(item=>!["cancelled","exempted"].includes(item.assignment.status));
  const allExtra=current.filter(item=>item.individuallyAssigned??!item.assignment.bundleId);
  const certifications=new Map<string,{title:string;courses:Training[]}>();
  for(const item of current){const links=item.certifications??(item.assignment.bundleId?[{id:item.assignment.bundleId,title:c("Assigned certification","Certificación asignada")}]:[]);for(const link of links){const group=certifications.get(link.id)??{title:link.title,courses:[]};if(!group.courses.some(course=>course.instanceId===item.instanceId))group.courses.push(item);certifications.set(link.id,group);}}
  const assignedCertifications=[...certifications.entries()].filter(([,group])=>group.courses.some(course=>assigned.some(item=>item.instanceId===course.instanceId)));
  const percentage=(item:Training)=>item.assignment.status==="completed"&&!item.examPending?100:Math.min(99,item.completionPercent??0);
  const completedGroups=[...certifications.entries()].filter(([,group])=>group.courses.every(course=>percentage(course)===100));
  const ready=!training.loading&&!catalog.loading&&!training.error&&!catalog.error;
  const assignedCount=ready?new Set([...assignedCertifications.map(([id])=>id),...catalogAssigned.map(p=>p.id)]).size:"—";
  const extraCount=ready?new Set([...allExtra.map(item=>item.instanceId),...catalogExtra.map(course=>course.id)]).size:"—";
  const completedCount=new Set([...catalogCompleted.map(p=>p.id),...completedGroups.map(([id])=>id)]).size;
  const toggle=(id:string)=>setOpen(ids=>ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]);
  function completion(rows:Training[],label:string,additional:number[]=[]){const unique=[...new Map(rows.map(row=>[row.instanceId,row])).values()];const values=[...unique.map(percentage),...additional],percent=values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length):0,oldest=Math.max(0,...unique.filter(item=>percentage(item)<100).map(item=>{const at=Date.parse(item.assignment.assignedAt);return Number.isFinite(at)?Math.floor((Date.now()-at)/86400000):0;})),status=percent===0?"grey":percent===100?"green":oldest>90?"red":"yellow";return <View style={{flexDirection:"row",alignItems:"center",gap:8}}><ImagePill accessibilityLabel={label} color={status==="yellow"?"amber":status}>{percent}%</ImagePill><StatusShield status={status} label={label}/></View>;}
  const list=(rows:Training[],empty:string,showPercent=false)=>{
    if(training.error)return <Text accessibilityRole="alert" style={text}>{training.error}</Text>;
    if(training.loading)return <Text style={text}>{c("Loading training…","Cargando formación…")}</Text>;
    if(!rows.length)return <Text style={text}>{empty}</Text>;
    return <View>{rows.map(item=><View key={item.instanceId} style={{minHeight:44,flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:8,paddingVertical:8,borderBottomWidth:1,borderBottomColor:"#ffffff1a"}}>
      <Pressable accessibilityRole="link" onPress={()=>router.push(item.href as never)} style={{minWidth:0,flexShrink:1}}><Text style={[text,{color:colors.primary,textDecorationLine:"underline"}]}>{formatTrainingTitle(item.title)}</Text></Pressable>
      {showPercent?completion([item],formatTrainingTitle(item.title)+" "+c("completion","completado")):<Text style={[text,{fontSize:12,color:"#b3b3b3"}]}>{item.examPending?c("Final exam pending","Examen final pendiente"):item.assignment.status==="in_progress"?c("In progress","En curso"):item.assignment.status==="completed"?c("Completed","Completado"):c("Assigned","Asignado")}</Text>}
    </View>)}</View>;
  };
  const assignedContent=<View>
    <GateRow label={`${c("Assigned certifications","Certificaciones asignadas")} (${assignedCount})`} expanded={assignedOpen} onPress={()=>setAssignedOpen(value=>!value)} trailing={completion(assigned,c("Assigned certification completion","Porcentaje de certificaciones asignadas"),catalogAssigned.flatMap(p=>p.courses.map(course=>course.percent)))}/>
    {assignedOpen&&<View><CatalogTrainingRecords programs={catalogAssigned}/>{catalog.error&&<Text accessibilityRole="alert" style={text}>{String(catalog.error)}</Text>}{training.error?<Text accessibilityRole="alert" style={text}>{training.error}</Text>:training.loading?<Text style={text}>{c("Loading training…","Cargando formación…")}</Text>:assignedCertifications.length?assignedCertifications.map(([id,group])=><View key={id}><Text style={[text,{fontFamily:"Inter_700Bold",paddingVertical:8}]}>{group.title}</Text>{list(group.courses,"")}</View>):!catalogAssigned.length&&!catalog.loading&&<Text style={text}>{c("No assigned certifications.","No hay certificaciones asignadas.")}</Text>}</View>}
    <GateRow label={`${c("Extra training","Formación adicional")} (${extraCount})`} expanded={extraOpen} onPress={()=>setExtraOpen(value=>!value)} trailing={completion(allExtra,c("Extra training completion","Porcentaje de formación adicional"),catalogExtra.map(course=>course.percent))}/>{extraOpen&&<View><CatalogTrainingRecords extra={catalogExtra}/>{list(allExtra,catalogExtra.length?"":c("No extra training.","No hay formación adicional."),true)}</View>}
  </View>;
  const completedContent=<View><GateRow label={`${c("VNDRLY/U certifications","Certificaciones de VNDRLY/U")} (${ready?completedCount:"—"})`} expanded={completedOpen} onPress={()=>setCompletedOpen(value=>!value)}/>{completedOpen&&<View><CatalogTrainingRecords programs={catalogCompleted} onChanged={()=>void catalog.reload()}/>{completedGroups.map(([id,group])=><View key={id} style={{marginVertical:12,borderWidth:2,borderColor:colors.primary,borderRadius:14,padding:12}}><GateRow label={group.title} expanded={open.includes(id)} onPress={()=>toggle(id)} trailing={<CredentialExpiryIndicator/>}/>{open.includes(id)&&list(group.courses,"")}</View>)}{!catalogCompleted.length&&!completed.length&&!catalog.loading&&<View style={{flexDirection:"row",justifyContent:"space-between",gap:8}}><Text style={text}>{c("No VNDRLY certifications yet.","Aún no hay certificaciones de VNDRLY.")}</Text><CredentialExpiryIndicator/></View>}</View>}</View>;
  return <EmployeeCertificationsPanel employeeId={employeeId} programStatuses={programStatuses} profileTraining={{assigned:assignedContent,completed:completedContent,completedCount}}/>;
}
