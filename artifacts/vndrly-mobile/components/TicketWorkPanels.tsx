import React, { Children, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useBrand } from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";
import GateSelectField from "./GateSelectField";
import SphereBackButton from "./SphereBackButton";
import AskVPttButton from "./AskVPttButton";

/** One job card; preserve visited panel drafts and defer unopened heavy content. */
export default function TicketWorkPanels({title,children}:{title:string;children:ReactNode}) {
  const panels=Children.toArray(children).filter(isValidElement) as ReactElement<{title:string;children:ReactNode}>[];
  const [selected,setSelected]=useState(0),[visited,setVisited]=useState(()=>new Set([0]));
  const colors=useColors(),brand=useBrand();
  const choose=(index:number)=>{setSelected(index);setVisited(prior=>new Set([...prior,index]));};
  return <View testID="ticket-work-panels" style={{borderWidth:2,borderColor:brand.primary,borderRadius:14,backgroundColor:colors.card,marginBottom:12}}>
    <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",padding:12,gap:8}}>
      <SphereBackButton size={33} overlay={<Feather name="copy" size={17} color="white"/>} accessibilityLabel={title} onPress={()=>choose((selected+1)%panels.length)}/>
      <Feather name="clipboard" size={20} color={brand.primary}/>
      <Text style={{flex:1,fontFamily:"Inter_700Bold",fontSize:17,lineHeight:22,color:colors.foreground}}>{title}</Text>
      <View style={{marginLeft:16}}><AskVPttButton scale={1.25}/></View>
      <View style={{width:"100%"}}><GateSelectField testID="ticket-work-panel-select" label={title} value={String(selected)} options={panels.map((panel,index)=>({value:String(index),label:panel.props.title}))} onChange={value=>choose(Number(value))}/></View>
    </View>
    {panels.map((panel,index)=>visited.has(index)?<View key={index} accessibilityElementsHidden={selected!==index} importantForAccessibility={selected===index?"auto":"no-hide-descendants"} style={{display:selected===index?"flex":"none",padding:12,paddingTop:0}}>{panel.props.children}</View>:null)}
  </View>;
}
