import React,{useState} from "react";
import {ScrollView,Text,View} from "react-native";
import {useQuery} from "@tanstack/react-query";
import {ModalPressable as Pressable} from "@/components/ModalDraft";
import EquipmentWorkbench from "@/components/EquipmentWorkbench";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import {useAuth} from "@/hooks/use-auth";
import {useColors} from "@/hooks/useColors";
import {apiFetch,apiFetchRaw} from "@/lib/api";
import {captureAuthScope,isAuthScopeCurrent} from "@/lib/auth";
import {downloadAndShareProtectedFile} from "@/lib/meeting-files";
import {mobileOwner,type MobileWorkHubCapabilities} from "@/lib/work-hub-mobile";
import {NativeRepository} from "./NativeRepository";
import {FilesInventory} from "./FilesInventory";
const noActions:MobileWorkHubCapabilities={canUploadFile:false,canCreateNote:false,canEditNote:false,canCreateAsset:false,canManageAsset:false,canCheckOutAsset:false,canVerifyIssuedAsset:false,canViewExports:false,allowedExportDatasets:[],canManageGateLocations:false};
type Tab="files"|"travel"|"notes"|"equipment"|"existing";
export default function NativeFileLibrary(){
 const {user,activeMembershipId}=useAuth(),colors=useColors(),owner=mobileOwner(user);
 const [tab,setTab]=useState<Tab>("files");
 const identity=[user?.id,activeMembershipId,user?.vendorId,user?.partnerId];
 const home=useQuery({queryKey:["native-library-capabilities",...identity],queryFn:({signal})=>apiFetch<{capabilities:Partial<MobileWorkHubCapabilities>}>("/api/work-hub/home",{signal}),enabled:!!user&&tab==="notes",retry:false});
 const notes=useQuery({queryKey:["native-library-notes",...identity],enabled:!!user&&tab==="notes",retry:false,queryFn:async()=>{
  const channels:any[]=[];let before:any=null;const seen=new Set<string>();
  while(true){const suffix=before?.continuationCursor?`&cursor=${encodeURIComponent(before.continuationCursor)}`:before?`&before=${encodeURIComponent(before.updatedAt)}&beforeId=${encodeURIComponent(before.id)}`:"";const page=await apiFetch<any[]>(`/api/work-hub/channels?limit=100${suffix}`);channels.push(...page);if(page.length<100)break;const last=page.at(-1);if(!last||seen.has(last.id))throw Error("Channel pagination did not advance");seen.add(last.id);before=last;}
  const rows:any[]=[];for(let i=0;i<channels.length;i+=10){const batch=await Promise.all(channels.slice(i,i+10).map(channel=>apiFetch<any[]>(`/api/work-hub/channels/${encodeURIComponent(channel.id)}/notes`)));rows.push(...batch.flat());}return{channels,notes:rows};
 }});
 const legacy=useQuery({queryKey:["native-library-existing",...identity],enabled:!!user&&tab==="existing",retry:false,queryFn:({signal})=>apiFetch<{id:string;fileName:string;contentType:string;byteSize:number|null;finalizedAt:string|null;uploaderName?:string}[]>("/api/work-hub/file-library/legacy",{signal})});
 const [opening,setOpening]=useState(false);
 const open=async(file:NonNullable<typeof legacy.data>[number],preview=false)=>{if(opening)return;setOpening(true);const scope=captureAuthScope(),assertCurrent=()=>{if(!isAuthScopeCurrent(scope))throw Error("Account changed");};try{const path=`/api/work-hub/file-library/legacy/${encodeURIComponent(file.id)}/download${preview?"?preview=1":""}`;let byteSize=file.byteSize,contentType=file.contentType;if(byteSize===null){const head=await apiFetchRaw(path,{method:"HEAD"},scope);assertCurrent();byteSize=Number(head.headers.get("content-length"));contentType=head.headers.get("content-type")??contentType;}await downloadAndShareProtectedFile({fileName:file.fileName,contentType,byteSize,authScope:scope,assertCurrent},path);}catch{/* Keep the listing and actions stable; the transport retains its error handling. */}finally{setOpening(false);}};
 return <View testID="native-file-library" style={{gap:12}}>
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{(["files","travel","notes","equipment","existing"] as Tab[]).map(key=><Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:tab===key}} onPress={()=>setTab(key)} style={{minHeight:40,paddingHorizontal:10,justifyContent:"center",borderBottomWidth:tab===key?2:0,borderBottomColor:colors.primary}}><Text style={{color:tab===key?colors.primary:"#fff"}}>{{files:"File library",travel:"Travel",notes:"Notes",equipment:"Equipment",existing:"Existing uploads"}[key]}</Text></Pressable>)}</ScrollView>
  {(tab==="files"||tab==="travel")&&<NativeRepository libraryMode={tab}/>}
  {tab==="equipment"&&<EquipmentWorkbench/>}
  {tab==="notes"&&owner&&<FilesInventory notesOnly owner={owner} capabilities={{...noActions,...home.data?.capabilities}} files={[]} assets={[]} notes={notes.data?.notes??[]} channels={notes.data?.channels??[]} onRefresh={async()=>{await notes.refetch();}}/>}
  {tab==="existing"&&<View style={{gap:8}}>{legacy.data?.map(file=><View key={file.id} style={{borderWidth:1,borderColor:colors.primary,borderRadius:12,padding:12,gap:8}}><Text style={{color:"#fff",fontWeight:"600"}}>{file.fileName}</Text><Text style={{color:colors.mutedForeground}}>{[file.uploaderName,file.finalizedAt?new Date(file.finalizedAt).toLocaleString():null].filter(Boolean).join(" · ")}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><ProfileMiniCardButton borderColor={colors.primary} disabled={opening} onPress={()=>void open(file)}>Download</ProfileMiniCardButton><ProfileMiniCardButton borderColor={colors.primary} disabled={opening} onPress={()=>void open(file,true)}>Preview</ProfileMiniCardButton></View></View>)}</View>}
 </View>;
}
