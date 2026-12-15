import React from "react";
import {ActivityIndicator,Text,View,type PressableProps,type StyleProp,type TextStyle} from "react-native";
import {ModalPressable as Pressable} from "./ModalDraft";
import {useBrand} from "@/hooks/use-brand";
const miniLabelStyle={fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400" as const,lineHeight:16};
function miniLabels(node:React.ReactNode):React.ReactNode {
 return React.Children.map(node,child=>{
  if(typeof child==="string"||typeof child==="number")return <Text style={[{color:"#ececec"},miniLabelStyle]}>{child}</Text>;
  if(!React.isValidElement(child))return child;
  const element=child as React.ReactElement<{style?:StyleProp<TextStyle>;children?:React.ReactNode}>;
  if(element.type===Text)return React.cloneElement(element,{style:[element.props.style,miniLabelStyle]},miniLabels(element.props.children));
  return element.props.children ? React.cloneElement(element,{},miniLabels(element.props.children)) : element;
 });
}
/** Ticket-only miniature card action explicitly requested in place of pill chrome. */
export default function TicketMiniCardButton({children,disabled,loading,busy,style,textStyle,color,height:_height,inactive:_inactive,passive,compactOnTablet:_compact,solid:_solid,...props}:Omit<PressableProps,"children">&{children?:React.ReactNode;loading?:boolean;busy?:boolean;textStyle?:StyleProp<TextStyle>;color?:string;height?:number;inactive?:boolean;passive?:boolean;compactOnTablet?:boolean;solid?:boolean}){
 const brand=useBrand(),blocked=!!disabled||!!loading||!!busy,idleState={pressed:false,hovered:false};
 if(passive)return <View testID={props.testID} style={[{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:10,borderWidth:1,borderColor:brand.primary,backgroundColor:"#2b2b2f"},typeof style==="function"?style(idleState):style,{height:32,minHeight:32,maxHeight:32,paddingVertical:0,borderRadius:8}]}>{miniLabels(children)}</View>;
 return <Pressable {...props} accessibilityRole="button" accessibilityState={{...props.accessibilityState,disabled:blocked,busy:!!loading||!!busy}} disabled={blocked} style={state=>[{
  flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:10,
  borderWidth:1,borderColor:color?.startsWith("#")?color:brand.primary,backgroundColor:"#2b2b2f",opacity:blocked?0.5:state.pressed?0.75:1,
 },typeof style==="function"?style(state):style,{height:32,minHeight:32,maxHeight:32,paddingVertical:0,borderRadius:8}]}>
 {loading||busy?<ActivityIndicator size="small" color="#ececec"/>:null}
 {miniLabels(children)}
 </Pressable>;
}
