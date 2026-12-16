import React,{useState} from "react";
import {Alert,Image,Platform,Text,View} from "react-native";
import {router} from "expo-router";
import {catalogDisplayTitle,type CatalogProfile} from "@workspace/api-zod/catalog-profile";
import {expirationShield} from "@workspace/api-zod/profile-status";
import {ModalPressable as Pressable,ModalTextInput as TextInput} from "@/components/ModalDraft";
import EmployeeDialogContent from "@/components/EmployeeDialogContent";
import BrandedDateField from "@/components/BrandedDateField";
import {useColors} from "@/hooks/useColors";
import {apiFetch} from "@/lib/api";
import {captureAuthScope} from "@/lib/auth";
import {GateRow} from "../gate/GateChrome";
import Button from "../work-hub/WorkHubMiniCardButton";
import StatusShield from "../StatusShield";
import ImagePill from "../ImagePill";
import CredentialExpiryIndicator from "./CredentialExpiryIndicator";

type Program=CatalogProfile["programs"][number];
const expiryColors={green:"#00db8b",yellow:"#fbbf24",red:"#ef4444",grey:"#a1a1aa"};
const text={color:"#ececec",fontFamily:"Inter_400Regular",fontSize:14,lineHeight:20} as const;

/** Native controls for the existing web profile-catalog-training surface. */
export default function CatalogTrainingRecords({programs=[],extra=[],onChanged}:{programs?:Program[];extra?:CatalogProfile["courses"];onChanged?:()=>void}) {
  const colors=useColors(),[scope]=useState(captureAuthScope);
  const [open,setOpen]=useState<string[]>([]),[editing,setEditing]=useState<Program|null>(null);
  const [form,setForm]=useState({certNumber:"",awardedAt:"",expiresAt:""});
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[removed,setRemoved]=useState<string[]>([]);
  const toggle=(id:string)=>setOpen(ids=>ids.includes(id)?ids.filter(value=>value!==id):[...ids,id]);
  const link=(label:string,href:string)=><Pressable accessibilityRole="link" accessibilityLabel={label} onPress={()=>router.push(href as never)}><Text style={[text,{color:colors.primary,textDecorationLine:"underline"}]}>{label}</Text></Pressable>;
  function edit(p:Program){setError("");setForm({certNumber:p.certNumber??"",awardedAt:p.awardedAt?.slice(0,10)??"",expiresAt:p.expiresAt?.slice(0,10)??""});setEditing(p);}
  async function save(){if(!editing)return;setBusy(true);setError("");try{await apiFetch(`/api/work-hub/catalog/programs/${editing.id}/credential`,{method:"PATCH",body:JSON.stringify({...form,awardedAt:form.awardedAt||null,expiresAt:form.expiresAt||null})},scope);setEditing(null);onChanged?.();}catch(e){setError(e instanceof Error?e.message:"Could not save");}finally{setBusy(false);}}
  async function removeConfirmed(p:Program){setBusy(true);setError("");try{await apiFetch(`/api/work-hub/catalog/programs/${p.id}/credential`,{method:"DELETE"},scope);setRemoved(ids=>[...ids,p.id]);onChanged?.();}catch(e){setError(e instanceof Error?e.message:"Could not remove");}finally{setBusy(false);}}
  function remove(p:Program){const message=`Remove ${catalogDisplayTitle(p.title)} from your profile?`;if(Platform.OS==="web"){if(window.confirm(message))void removeConfirmed(p);}else Alert.alert(message,undefined,[{text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:()=>void removeConfirmed(p)}]);}
  const courses=(rows:CatalogProfile["courses"])=>rows.map(course=><View key={course.id}>
    <GateRow label={catalogDisplayTitle(course.title)} expanded={open.includes(course.id)} onPress={()=>toggle(course.id)} trailing={<View style={{flexDirection:"row",alignItems:"center",gap:8}}><ImagePill accessibilityLabel={String(course.percent)+"%"} color={course.percent===100?"green":course.percent?"amber":"grey"}>{course.percent}%</ImagePill><StatusShield status={course.percent===100?"green":course.percent?"yellow":"grey"} label={course.percent===100?"Completed":course.percent?"In progress":"Not started"}/></View>}/>
    {open.includes(course.id)&&<View style={{paddingVertical:8,paddingLeft:16,gap:8}}>{link("View Course",`/work-hub/course/${course.id}`)}{course.score!==null&&<Text style={text}>Coursework: {course.score}%</Text>}{course.benchmarks.map(b=><View key={b.id} style={{flexDirection:"row",justifyContent:"space-between",gap:12}}><Text style={[text,{flex:1}]}>{catalogDisplayTitle(b.title)}</Text><Text style={text}>{b.complete?"Completed":"Pending"}{b.reviewedAt?` · ${new Date(b.reviewedAt).toLocaleDateString()}`:""}</Text></View>)}</View>}
  </View>);
  const metadata=(p:Program)=><>{p.certNumber&&<Text style={text}>Certificate number: {p.certNumber}</Text>}{p.score!==null&&<Text style={text}>Final assessment: {p.score}%</Text>}<View style={{flexDirection:"row",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>{p.awardedAt&&<Text style={text}>Completed: {p.awardedAt.slice(0,10)}</Text>}{p.expiresAt&&<Text style={[text,{color:expiryColors[expirationShield(p.expiresAt)]}]}>Expires: {p.expiresAt.slice(0,10)}</Text>}</View></>;
  return <View accessibilityLabel="My VNDRLY/U training" style={{gap:8}}>
    {programs.filter(p=>!p.profileHidden&&!removed.includes(p.id)).map(p=>p.complete?<View key={p.id} style={{marginVertical:12,padding:12,borderWidth:2,borderColor:colors.primary,borderRadius:14,backgroundColor:"#242426",gap:8}}>
      <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><View style={{flex:1,flexDirection:"row",alignItems:"center",gap:8}}><Image source={require("@/assets/images/vndrly-u-wordmark.png")} accessibilityLabel="VNDRLY/U" resizeMode="contain" style={{width:96,height:17}}/><Text style={[text,{flex:1,fontFamily:"Inter_700Bold",fontWeight:"700"}]}>{catalogDisplayTitle(p.title).replace(/^VNDRLY\s*\/\s*U\s*[-–—:]?\s*/i,"")}</Text></View><CredentialExpiryIndicator expires={p.expiresAt}/></View>
      {metadata(p)}<GateRow label="Certification details" expanded={open.includes(p.id)} onPress={()=>toggle(p.id)}/>{open.includes(p.id)&&<View style={{paddingTop:8}}>{link("View Certification",`/work-hub/bundle/${p.id}`)}{courses(p.courses)}</View>}
      <View style={{flexDirection:"row",justifyContent:"flex-end",gap:8}}><Button disabled={busy} onPress={()=>edit(p)}>Edit</Button><Button disabled={busy} onPress={()=>remove(p)}>Remove</Button></View>
    </View>:<View key={p.id}><GateRow label={catalogDisplayTitle(p.title)} expanded={open.includes(p.id)} onPress={()=>toggle(p.id)} trailing={<View style={{flexDirection:"row",alignItems:"center",gap:8}}><ImagePill accessibilityLabel={String(p.percent)+"%"} color={p.percent?"amber":"grey"}>{p.percent}%</ImagePill><StatusShield status={p.percent?"yellow":"grey"} label={p.percent?"In progress":"Not started"}/></View>}/>{open.includes(p.id)&&<View style={{paddingVertical:8,paddingLeft:16}}>{link("View Certification",`/work-hub/bundle/${p.id}`)}{metadata(p)}{courses(p.courses)}</View>}</View>)}
    {courses(extra)}{!!error&&!editing&&<Text accessibilityRole="alert" style={text}>{error}</Text>}
    <EmployeeDialogContent visible={!!editing} title="Edit certification" onClose={()=>setEditing(null)} busy={busy} draftValue={form}><Text style={text}>{editing&&catalogDisplayTitle(editing.title)}</Text>
        <View style={{gap:6}}><Text style={text}>Certificate number</Text><TextInput accessibilityLabel="Certificate number" value={form.certNumber} onChangeText={value=>setForm({...form,certNumber:value})} style={[text,{height:40,minHeight:40,maxHeight:40,paddingVertical:8,borderWidth:1,borderColor:colors.primary,borderRadius:999,paddingHorizontal:12,backgroundColor:"#303034"}]}/></View>
        <BrandedDateField compact compactHeight={40} label="Completion date" value={form.awardedAt} onChange={value=>setForm({...form,awardedAt:value})}/><BrandedDateField compact compactHeight={40} label="Expiration date" value={form.expiresAt} onChange={value=>setForm({...form,expiresAt:value})}/>
        {!!error&&<Text accessibilityRole="alert" style={text}>{error}</Text>}
      <View style={{flexDirection:"row",justifyContent:"flex-end",gap:8}}><><Button disabled={busy} onPress={()=>setEditing(null)}>Cancel</Button><Button disabled={busy} onPress={()=>void save()}>Save</Button></></View>
    </EmployeeDialogContent>
  </View>;
}

