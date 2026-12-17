import React from "react";
import { pageSideInset } from "@/lib/screen-insets";
import { ScrollView, View } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import AskVPttButton from "@/components/AskVPttButton";
import InPageHeader from "@/components/InPageHeader";
import { ManagedCrews } from "@/components/implementation-a/ManagedCrews";
import EquipmentWorkbench from "@/components/EquipmentWorkbench";
import NativeFileLibrary from "./NativeFileLibrary";
import {useLocalSearchParams} from 'expo-router';


type Module="managed-crews"|"files"|"assets";
export default function NativeWorkHubModule({module}:{module:Module}) {
 const {user,activeMembershipId}=useAuth();
 return user?<NativeModuleContent key={`${user.id}:${activeMembershipId}:${user.vendorId}:${user.partnerId}:${module}`} module={module}/>:null;
}
function NativeModuleContent({module}:{module:Module}) {
 const {user,activeMembershipId}=useAuth();
 const params=useLocalSearchParams<{equipmentId?:string;assetId?:string}>();
 return <ScrollView testID={`native-work-hub-${module}`} style={{flex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingHorizontal:pageSideInset(16),gap:16,paddingBottom:20}}>
  <InPageHeader title={module==="files"?"File Library":module==="assets"?"Equipment & Tracking":"Tasks & Crews"} right={module==="files"||module==="assets"||module==="managed-crews"?<View style={{flexShrink:0}}><AskVPttButton logo testID={module==="files"?"file-library-askv":module==="assets"?"inventory-askv":"tasks-crews-askv"}/></View>:undefined}/>
  <View style={{gap:12}}>
   {module==="managed-crews"&&<ManagedCrews/>}
   {module==="files"&&<NativeFileLibrary/>}
   {module==="assets"&&<EquipmentWorkbench initialAssetId={params.equipmentId??params.assetId}/>}
  </View>
 </ScrollView>;
}
