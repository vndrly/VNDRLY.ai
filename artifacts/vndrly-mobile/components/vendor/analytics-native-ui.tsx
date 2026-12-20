import SelectionPopup,{type SelectionAnchor} from "@/components/SelectionPopup";
import React, { Children, createContext, useContext, useState, useRef, type ReactNode } from "react";
import { View, Text, ScrollView, Pressable, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle, type TextStyle } from "react-native";
import { useBrand } from "@/hooks/use-brand";
import SphereBackButton from "@/components/SphereBackButton";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { pageBack } from "@/lib/page-back";
import { openIosAdminRoute } from "@/lib/ios-admin-host";
import { Icon } from "../../../vwin-admin-native/src/shared/ui";

const Parent = createContext("");
type SurfaceProps = {children?:ReactNode;variant?:string;element?:string;style?:StyleProp<ViewStyle>;testID?:string;accessibilityLabel?:string};
export function SurfaceBox({children,variant="",element="div",style,testID,accessibilityLabel}:SurfaceProps) {
  const brand=useBrand(), {width}=useWindowDimensions(), parent=useContext(Parent);
  const metric=parent==="vendor-insight-metrics"&&!variant;
  const key=metric?"metric":variant || (element==="header"?"panel-header":parent);
  const layout:ViewStyle[]=[{minWidth:0,gap:8}];
  if(variant.includes("vendor-insight-grid")||variant==="vendor-insight-metrics")layout.push({flexDirection:"row",flexWrap:"wrap",alignItems:"flex-start",gap:12});
  if(variant.includes("vendor-insight-panel")||metric)layout.push({borderWidth:2,borderColor:brand.primary,borderRadius:14,padding:6,backgroundColor:"#242424",width:metric?(width>1100?"24%":width>420?"48%":"100%"):parent==="vendor-insight-grid"&&width>760?"48%":"100%"});
  if(variant.includes("insight-wide"))layout.push({width:"100%"});
  if(element==="header"||variant.includes("heading")||variant==="insight-context"||variant==="insight-tabs"||variant==="insight-attention-summary")layout.push({flexDirection:"row",alignItems:"center",flexWrap:"wrap"});
  if(variant==="vendor-insights-heading"||variant==="insight-context")layout.push({justifyContent:"space-between"});
  if(variant==="vendor-insights-period")layout.push({flexDirection:"row",alignItems:"center",flexWrap:"wrap",marginLeft:"auto"});
  if(variant==="insight-aging"||variant==="insight-delivery")layout.push({flexDirection:"row",flexWrap:"wrap"});
  if(variant==="insight-evidence-grid")layout.push({flexDirection:"row",flexWrap:"wrap",gap:16});
  if(!variant&&(parent==="insight-aging"||parent==="insight-evidence-grid"))layout.push({width:"47%",flexDirection:"column",gap:6});
  if(variant==="insight-stage-row"||(!variant&&parent==="insight-stage-list"))layout.push({flexDirection:"row",justifyContent:"space-between",paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#ffffff20"});
  if(!variant&&parent==="insight-attention-list")layout.push({gap:4});
  if(variant==="insight-balance")layout.push({flexDirection:"row",alignItems:"baseline",justifyContent:"space-between",marginBottom:16});
  if(variant==="insight-callout")layout.push({marginTop:16,padding:12,borderRadius:8,backgroundColor:"#303034",gap:6});
  if(variant==="insight-meter")layout.push({height:5,borderRadius:4,backgroundColor:"#44484e",overflow:"hidden",gap:0});
  if(element==="i")layout.push({height:5,borderRadius:4,backgroundColor:brand.primary});
  if(element==="tr")layout.push({flexDirection:"row",gap:0,minHeight:40,borderBottomWidth:1,borderBottomColor:"#ffffff20"});
  if(element==="table"||element==="thead"||element==="tbody")layout.push({gap:0});
  if(element==="header")layout.push({marginBottom:8,minHeight:22});
  if(variant==="insight-tabs")layout.push({marginBottom:14});
  if(variant==="insight-subtitle")layout.push({marginBottom:14});
  if(variant==="insight-chart-error")layout.push({minHeight:230,flexDirection:"row",justifyContent:"space-between",alignItems:"center"});

  if(variant.includes("vendor-insight-panel"))layout.push({gap:0});
  if(variant==="insight-stage-list")layout.push({gap:0});
  if(variant==="vendor-insights-heading")layout.push({gap:16});
  if(variant==="vendor-insights-heading-copy")layout.push({gap:12,alignItems:width<=760?"flex-start":"center"});
  if(variant==="vendor-insights-period"&&width<=760)layout.push({marginLeft:0});
  if(variant==="insight-context")layout.push({columnGap:16,paddingBottom:4});
  if(variant==="insight-attention-summary")layout.push({marginBottom:12});
  if(variant==="insight-aging")layout.push({gap:14});
  const parts=Children.toArray(children);
  const renderedChildren=element==="tr"?parts.map((child,index)=>React.isValidElement<{style?:StyleProp<TextStyle>}>(child)?React.cloneElement(child,{style:[child.props.style,{textAlign:index===0?"left":"right"}]}):child):children;
  const content=<Parent.Provider value={key}>{metric&&parts.length>=4?<><View style={{flexDirection:"row",alignItems:"center",gap:8}}>{parts.slice(0,2)}</View>{parts.slice(2)}</>:renderedChildren}</Parent.Provider>;
  if(variant.includes("vendor-insights "))return <ScrollView testID={testID} keyboardShouldPersistTaps="handled" style={{flex:1,backgroundColor:"#3a3d42"}} contentContainerStyle={{padding:6,paddingBottom:24,gap:12}}>{content}</ScrollView>;
  if(variant==="insight-attention-list")return <ScrollView style={{maxHeight:350}} nestedScrollEnabled contentContainerStyle={{gap:0}}>{content}</ScrollView>;
  if(variant==="insight-table-wrap")return <ScrollView horizontal><View style={{minWidth:420,flexGrow:1}}>{content}</View></ScrollView>;
  return <View testID={testID} accessibilityLabel={accessibilityLabel} style={[layout,style]}>{content}</View>;
}
export function SurfaceText({children,variant="",element="span",style}:Omit<SurfaceProps,"style"> & {style?:StyleProp<TextStyle>}) {
  const parent=useContext(Parent),brand=useBrand();
  const text:TextStyle[]=[s.text];
  if(["small","time","dt","label"].includes(element)||/subtitle|footnote|record-kind|context|empty/.test(variant)||parent==="insight-context")text.push(s.muted);
  if(element==="h1")text.push({fontFamily:"Inter_700Bold",fontWeight:"700",fontSize:24,lineHeight:28});
  if(element==="h2"||(parent==="metric"&&element==="span"))text.push(s.title);
  if(element==="strong"||element==="b")text.push({fontFamily:"Inter_700Bold",fontWeight:"700",fontSize:parent==="metric"?28:16,lineHeight:parent==="metric"?36:22});
  if(element==="strong"&&parent==="insight-callout")text.push({fontSize:22,lineHeight:28});
  if(element==="strong"&&(parent==="insight-balance"||parent==="insight-evidence-grid"))text.push({fontSize:24,lineHeight:30});
  if((parent==="insight-evidence-grid"&&(element==="span"||element==="small"))||(parent==="insight-aging"&&element==="span"))text.push({fontSize:12,lineHeight:18,color:"#b8bec6"});
  if(parent==="insight-callout"&&element==="span")text.push({fontSize:13});
  if(parent==="insight-callout"&&element==="small")text.push({fontSize:11,lineHeight:17});
  if(parent==="insight-balance"&&element==="span")text.push({fontSize:13});
  if(parent==="insight-attention-summary")text.push({fontSize:11,paddingVertical:5,paddingHorizontal:8,borderWidth:1,borderColor:"#60656c",borderRadius:6});
  if(element==="td"||element==="th")text.push({flex:1,minWidth:100,paddingHorizontal:8,paddingVertical:10,fontSize:element==="th"?12:13});
  if(parent==="insight-stage-row"||parent==="insight-stage-list")text.push({fontSize:13,lineHeight:20,color:"#ececec",...(element==="dt"?{flex:1,minWidth:0}:{flexShrink:0,textAlign:"right"})});
  if(element==="th")text.push({fontFamily:"Inter_500Medium",fontWeight:"500",color:"#b8bec6"});
  if(element==="dd")text.push({fontFamily:"Inter_700Bold",fontWeight:"700"});
  if(parent==="insight-aging"&&element==="strong")text.push({fontSize:17,lineHeight:22});
  if(parent==="insight-attention-list"&&element==="strong")text.push({fontSize:13,lineHeight:18});
  if(parent==="insight-attention-list"&&element==="b")text.push({fontSize:15,lineHeight:20});
  if((parent==="insight-attention-list"&&element==="small")||variant==="insight-record-kind")text.push({fontSize:11,lineHeight:16});
  if(variant==="insight-empty")text.push({paddingVertical:20,fontSize:13});
  if(variant==="insight-subtitle")text.push({marginBottom:14,lineHeight:19});
  if(variant==="insight-error")text.push({borderWidth:1,borderColor:brand.primary,borderRadius:8,padding:12});
  if(variant==="insight-footnote")text.push({marginTop:14});
  return <Text selectable accessibilityRole={element==="h1"||element==="h2"?"header":variant==="insight-error"?"alert":undefined} style={[text,style]}>{children}</Text>;
}
export function Skeleton({variant=""}:{variant?:string}) { return <View accessibilityLabel="Loading" style={{height:variant.includes("230")?230:variant.includes("h-8")?32:128,width:"100%",backgroundColor:"#414247",borderRadius:8}}/>; }
export function PageBackButton(_props:{fallbackHref?:string}) {return <SphereBackButton onPress={()=>pageBack()} size={40}/>;}
export function SiteComMiniButton({icon,onClick,disabled,accessibilityLabel,title}:{icon:ReactNode;onClick:()=>void;disabled?:boolean;accessibilityLabel?:string;title?:string;[key:string]:unknown}) {const overlay=React.isValidElement<{color?:string;size?:number}>(icon)?React.cloneElement(icon,{color:"#ffffff",size:16.5}):icon;return <SphereBackButton size={33} overlay={overlay} accessibilityLabel={accessibilityLabel || title || "Refresh"} disabled={disabled} onPress={onClick}/>;}
export function WorkHubMiniCardButton({children,onClick,"aria-pressed":pressed}:{children:ReactNode;onClick:()=>void;"aria-pressed"?:boolean}) {const brand=useBrand();return <ProfileMiniCardButton borderColor={brand.primary} selected={pressed} onPress={onClick} inHeader>{Children.toArray(children).join("")}</ProfileMiniCardButton>;}
export function Link({href,children}:{href:string;children:ReactNode}) {const parts=Children.toArray(children);return <Pressable accessibilityRole="link" onPress={()=>openIosAdminRoute(href)} style={{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:12,borderTopWidth:1,borderTopColor:"#ffffff20"}}><View style={{flex:1,minWidth:0,gap:4}}>{parts[0]}</View><View style={{alignItems:"flex-end",gap:4}}>{React.isValidElement<{style?:StyleProp<ViewStyle>}>(parts[1])?React.cloneElement(parts[1],{style:[parts[1].props.style,{alignItems:"flex-end"}]}):parts[1]}</View>{parts.slice(2)}</Pressable>;}
export function NativeOption(_props:{value:string;children:ReactNode}) {return null;}
export function BrandedSelect({value,onChange,children,accessibilityLabel="Activity period",displayValue}:{accessibilityLabel?:string;displayValue?:string;id?:string;value:string;onChange:(event:{target:{value:string}})=>void;children:ReactNode}) {
  const brand=useBrand(),[open,setOpen]=useState(false),[anchor,setAnchor]=useState<SelectionAnchor|null>(null),triggerRef=useRef<View>(null);
  const options=Children.toArray(children).filter(React.isValidElement).map(child=>(child as React.ReactElement<{value:string;children:ReactNode}>).props);
  return <><Pressable ref={triggerRef} accessibilityRole="combobox" accessibilityLabel={accessibilityLabel} accessibilityState={{expanded:open}} onPress={()=>triggerRef.current?.measureInWindow((x,y,width,height)=>{setAnchor({x,y,width,height});setOpen(true);})} style={{height:36,minWidth:140,borderWidth:2,borderColor:brand.primary,borderRadius:999,paddingHorizontal:12,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}><Text style={s.text}>{displayValue ?? options.find(option=>option.value===value)?.children}</Text><Icon name="chevron-down" size={16}/></Pressable>{open&&<SelectionPopup visible label={accessibilityLabel} anchor={anchor} onClose={()=>setOpen(false)}><ScrollView keyboardShouldPersistTaps="handled">{options.map(option=><Pressable key={option.value} accessibilityRole="button" accessibilityState={{selected:option.value===value}} onPress={()=>{onChange({target:{value:option.value}});setOpen(false);}} style={{minHeight:32,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:10}}><View style={{width:14}}>{option.value===value&&<Icon name="check" size={14}/>}</View><Text style={s.text}>{option.children}</Text></Pressable>)}</ScrollView></SelectionPopup>}</>;
}
export const BarChart3=()=> <Icon name="bar-chart3" size={20}/>;
export const Clock=()=> <Icon name="clock" size={20}/>;
export const CircleDollarSign=()=> <Icon name="circle-dollar-sign" size={20}/>;
export const ClipboardCheck=()=> <Icon name="clipboard-check" size={20}/>;
export const AlertTriangle=()=> <Icon name="triangle-alert" size={20}/>;
export const Users=()=> <Icon name="users" size={20}/>;
export const MapPin=()=> <Icon name="map-pin" size={20}/>;
export const BriefcaseBusiness=()=> <Icon name="briefcase-business" size={20}/>;
export const Database=()=> <Icon name="database" size={20}/>;
export const ChevronRight=()=> <Icon name="chevron-right" size={16}/>;
export const RefreshCw=({color,size=20}:{color?:string;size?:number})=> <Icon name="refresh-cw" color={color} size={size}/>;
const s=StyleSheet.create({text:{fontFamily:"Inter_400Regular",fontWeight:"400",fontSize:14,lineHeight:20,color:"#ececec"},muted:{fontFamily:"Inter_400Regular",fontSize:12,lineHeight:18,color:"#b8bec6"},title:{fontFamily:"Inter_700Bold",fontWeight:"700",fontSize:17,lineHeight:22},backdrop:{flex:1,padding:20,backgroundColor:"#0009",justifyContent:"center",alignItems:"center"},menu:{borderWidth:2,borderRadius:14,padding:12,gap:10,backgroundColor:"#242424",width:"100%",maxWidth:420}});
