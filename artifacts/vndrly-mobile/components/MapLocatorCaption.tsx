import React,{useEffect,useState} from "react";
import {Image,Text,View,type StyleProp,type ViewStyle} from "react-native";
import type {NativeMapPoint} from "./MapboxNativeMap";
export default function MapLocatorCaption({point,style,onLoad=()=>{}}:{point:NativeMapPoint;style?:StyleProp<ViewStyle>;onLoad?:()=>void}){
 const [broken,setBroken]=useState(false);useEffect(()=>setBroken(false),[point.companyHeader?.logoUrl]);
 if(!point.fullLabel)return null;
 return <View style={[{position:"absolute",maxWidth:point.multilineLabel?250:170,borderRadius:4,paddingHorizontal:5,paddingVertical:2,backgroundColor:"#202428",alignItems:"flex-start"},style]}>
  {point.companyHeader&&<View style={{flexDirection:"row",gap:5,alignItems:"center",marginBottom:3}}><Image source={point.companyHeader.logoUrl&&!broken?{uri:point.companyHeader.logoUrl}:require("@/assets/images/vndrly-logo-amber.png")} onError={()=>{if(!broken)setBroken(true);}} onLoad={onLoad} style={{width:18,height:18}} resizeMode="contain"/><Text numberOfLines={point.interactiveCaption ? 1 : undefined} style={{color:"#fff",fontSize:10,fontWeight:"700",flexShrink:1}}>{point.companyHeader.name}</Text></View>}
  {(point.interactiveCaption ? point.fullLabel.split("\n") : [point.fullLabel]).map((line,index)=>
    <Text key={index} numberOfLines={point.interactiveCaption || !point.multilineLabel ? 1 : undefined}
      style={{color:"#f4f4f4",fontSize:10,fontFamily:"Inter_700Bold",textAlign:"left",alignSelf:"stretch"}}>{line}</Text>)}
  {!!point.watchStanders?.length&&<Text numberOfLines={point.interactiveCaption ? 1 : undefined} style={{color:"#fff",fontSize:10,textAlign:"left",alignSelf:"stretch"}}>On watch: {point.watchStanders.map((stander,index)=><Text key={`${stander.name}:${index}`}>{index?", ":""}{stander.name} <Text accessibilityLabel={stander.presence==="on"?"On location":stander.presence==="off"?"Off location":stander.presence==="unconfirmed"?"On watch; location not confirmed":"Location unavailable"} style={{color:({on:"#22c55e",off:"#ef4444",unconfirmed:"#f59e0b",unavailable:"#9ca3af"})[stander.presence]}}>✓</Text></Text>)}</Text>}
 </View>;
}
