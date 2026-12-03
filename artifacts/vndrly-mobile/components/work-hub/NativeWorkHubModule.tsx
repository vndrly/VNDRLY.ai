import React from "react";
import { ScrollView, View } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import InPageHeader from "@/components/InPageHeader";
import { ManagedCrews } from "@/components/implementation-a/ManagedCrews";
import EquipmentWorkbench from "@/components/EquipmentWorkbench";
import NativeFileLibrary from "./NativeFileLibrary";


type Module="managed-crews"|"files"|"assets";
export default function NativeWorkHubModule({module}:{module:Module}) {
 const {user,activeMembershipId}=useAuth();
 return user?<NativeModuleContent key={`${user.id}:${activeMembershipId}:${user.vendorId}:${user.partnerId}:${module}`} module={module}/>:null;
}
function NativeModuleContent({module}:{module:Module}) {
 const {user,activeMembershipId}=useAuth();
 return <ScrollView testID={`native-work-hub-${module}`} style={{flex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:16,paddingBottom:20}}>
  <InPageHeader title={module==="files"?"File Library":module==="assets"?"Inventory":"Tasks & Crews"}/>
  <View style={{gap:12}}>
   {module==="managed-crews"&&<ManagedCrews/>}
   {module==="files"&&<NativeFileLibrary/>}
   {module==="assets"&&<EquipmentWorkbench/>}
  </View>
 </ScrollView>;
}
