import React,{useState} from "react";
import {Image,Text,View,useWindowDimensions} from "react-native";
import {router} from "expo-router";
import {Feather} from "@expo/vector-icons";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import DismissibleModal from "./DismissibleModal";
import {ModalPressable as Pressable} from "./ModalDraft";
import ProfileMiniCardButton from "./ProfileMiniCardButton";
import NotificationsScreen from "@/app/notifications";
import {useBrand} from "@/hooks/use-brand";
import {VNDRLY_LOGO_SQUARE} from "@/lib/vndrly-brand-assets";
export default function NativeNotificationsPopup({visible,onClose}:{visible:boolean;onClose:()=>void}) {
 const brand=useBrand(),insets=useSafeAreaInsets(),{height}=useWindowDimensions();
 const [broken,setBroken]=useState(false);
 const logo=brand.logoSquareUrl??brand.logoUrl;
 return <DismissibleModal visible={visible} transparent contentHasCloseControl onRequestClose={onClose}>
  <View style={{flex:1,backgroundColor:"#0008",justifyContent:"center",paddingTop:insets.top+12,paddingBottom:insets.bottom+12,paddingHorizontal:12}}>
   <View testID="native-notifications-popup" style={{height:Math.min(640,height-insets.top-insets.bottom-24),maxHeight:"100%",backgroundColor:"#242426",borderWidth:2,borderColor:brand.primary,borderRadius:16,overflow:"hidden"}}>
    <View style={{flexDirection:"row",alignItems:"center",gap:8,padding:8}}>
     <Image source={logo&&!broken?{uri:logo}:VNDRLY_LOGO_SQUARE} onError={()=>setBroken(true)} style={{width:40,height:40}} resizeMode="contain"/>
     <Text style={{color:"#fff",fontSize:16,fontWeight:"700",flex:1}}>Notifications</Text>
     <Pressable accessibilityRole="button" accessibilityLabel="Notification settings" onPress={()=>{onClose();router.push("/work-hub/profile?section=notifications" as never);}} style={{width:32,height:32,alignItems:"center",justifyContent:"center"}}><Feather name="settings" size={18} color={brand.primary}/></Pressable>
    </View>
    {visible&&<NotificationsScreen embedded popup/>}
    <View style={{borderTopWidth:1,borderTopColor:"#ffffff26",alignItems:"flex-end",padding:10}}><ProfileMiniCardButton inHeader borderColor={brand.primary} onPress={onClose}>Cancel</ProfileMiniCardButton></View>
   </View>
  </View>
 </DismissibleModal>;
}
