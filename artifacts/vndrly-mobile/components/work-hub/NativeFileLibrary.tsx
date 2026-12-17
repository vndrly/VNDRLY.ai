import CommsUnreadIconNative from "./CommsUnreadIconNative";
import SphereBackButton from "@/components/SphereBackButton";
import WorkHubIcon from "./WorkHubIcon";
import React,{useState} from "react";
import {Text,View} from "react-native";
import {useQuery} from "@tanstack/react-query";
import {ModalPressable as Pressable} from "@/components/ModalDraft";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import {useAuth} from "@/hooks/use-auth";
import {useColors} from "@/hooks/useColors";
import {apiFetch,apiFetchRaw} from "@/lib/api";
import {captureAuthScope,isAuthScopeCurrent} from "@/lib/auth";
import {downloadAndShareProtectedFile} from "@/lib/meeting-files";
import {mobileOwner} from "@/lib/work-hub-mobile";
import {NativeRepository} from "./NativeRepository";

type Tab="files"|"channels"|"meetings"|"training"|"travel"|"existing";
export default function NativeFileLibrary({embedded=false}:{embedded?:boolean}={}){
 const {user,activeMembershipId}=useAuth(),colors=useColors(),owner=mobileOwner(user);
 const [tab,setTab]=useState<Tab>("files");
 const [showFolders,setShowFolders]=useState(false),[showUpload,setShowUpload]=useState(false);
 const identity=[user?.id,activeMembershipId,user?.vendorId,user?.partnerId];
 const legacy=useQuery({queryKey:["native-library-existing",...identity],enabled:!!user&&tab==="existing",retry:false,queryFn:({signal})=>apiFetch<{id:string;fileName:string;contentType:string;byteSize:number|null;finalizedAt:string|null;uploaderName?:string}[]>("/api/work-hub/file-library/legacy",{signal})});
 const [opening,setOpening]=useState(false);
 const open=async(file:NonNullable<typeof legacy.data>[number],preview=false)=>{if(opening)return;setOpening(true);const scope=captureAuthScope(),assertCurrent=()=>{if(!isAuthScopeCurrent(scope))throw Error("Account changed");};try{const path=`/api/work-hub/file-library/legacy/${encodeURIComponent(file.id)}/download${preview?"?preview=1":""}`;let byteSize=file.byteSize,contentType=file.contentType;if(byteSize===null){const head=await apiFetchRaw(path,{method:"HEAD"},scope);assertCurrent();byteSize=Number(head.headers.get("content-length"));contentType=head.headers.get("content-type")??contentType;}await downloadAndShareProtectedFile({fileName:file.fileName,contentType,byteSize,authScope:scope,assertCurrent},path);}catch{/* Keep the listing and actions stable; the transport retains its error handling. */}finally{setOpening(false);}};
 return <View testID="native-file-library" style={{gap:12,padding:12,borderWidth:embedded?0:1,borderColor:colors.primary,borderRadius:embedded?0:14,backgroundColor:colors.card}}>
  <View testID="file-library-panel-header" style={{flexDirection:"row",alignItems:"flex-start",height:38,minHeight:38,paddingTop:8,marginTop:-8,marginBottom:-6,gap:8,position:"relative"}}><CommsUnreadIconNative name="files" label="files" compact/><Text accessibilityRole="header" style={{color:colors.text,fontFamily:"Inter_700Bold",fontSize:16,lineHeight:20,height:24,paddingTop:2,flex:1,minWidth:0}}>File Library</Text><View style={{position:"absolute",right:0,top:7.5,flexDirection:"row",alignItems:"center",gap:8}}><SphereBackButton size={33} accessibilityLabel="Create logical folders" accessibilityState={{expanded:showFolders}} onPress={()=>{setShowFolders(value=>!value);setTab("files");}} overlay={<WorkHubIcon name="folder-plus" color="#fff"/>}/><SphereBackButton size={33} accessibilityLabel="Upload a file" accessibilityState={{expanded:showUpload}} onPress={()=>{setShowUpload(value=>!value);setTab("files");}} overlay={<WorkHubIcon name="upload" color="#fff"/>}/></View></View>
  <View accessibilityRole="tablist" style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{(["files","channels","meetings","training","travel","existing"] as Tab[]).map(key=><Pressable key={key} accessibilityRole="tab" accessibilityState={{selected:tab===key}} onPress={()=>setTab(key)} style={{height:32,minHeight:32,paddingHorizontal:10,justifyContent:"center",borderWidth:1,borderRadius:8,borderColor:colors.primary,backgroundColor:tab===key?"#303034":"transparent"}}><Text style={{color:tab===key?colors.primary:"#fff",fontFamily:"Inter_400Regular",fontSize:12,lineHeight:18}}>{{files:"File library",channels:"From Channels",meetings:"From Meetings",training:"Training Materials",travel:"Travel",existing:"Existing uploads"}[key]}</Text></Pressable>)}</View>
  {tab!=="existing"&&<NativeRepository showFolders={tab==="files"?showFolders:true} showUpload={tab==="files"?showUpload:true} uploadFirst={tab==="files"} onOpenTravel={()=>setTab("travel")} key={tab} libraryMode={tab==="travel"?"travel":"files"} filesOnly={tab==="channels"||tab==="meetings"||tab==="training"} trainingOnly={tab==="training"} sourceView={tab==="channels"?"channel":tab==="meetings"?"meeting":undefined}/> }
  {tab==="existing"&&<View style={{gap:8}}>{legacy.data?.map(file=><View key={file.id} style={{borderWidth:1,borderColor:colors.primary,borderRadius:12,padding:12,gap:8}}><Text style={{color:"#fff",fontWeight:"600"}}>{file.fileName}</Text><Text style={{color:colors.mutedForeground}}>{[file.uploaderName,file.finalizedAt?new Date(file.finalizedAt).toLocaleString():null].filter(Boolean).join(" · ")}</Text><View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}><ProfileMiniCardButton borderColor={colors.primary} disabled={opening} onPress={()=>void open(file)}>Download</ProfileMiniCardButton><ProfileMiniCardButton borderColor={colors.primary} disabled={opening} onPress={()=>void open(file,true)}>Preview</ProfileMiniCardButton></View></View>)}</View>}
 </View>;
}
