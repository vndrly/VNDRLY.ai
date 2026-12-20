import React from "react";
import {Pressable,View,StyleSheet} from "react-native";
import {useBrand} from "@/hooks/use-brand";
import {CatalogBox,CatalogText,Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from "./CatalogNativeUI";
import {OfferBox,PngPillButton} from "./TicketJobOfferUI";
import {Textarea,useToast} from "./TicketHotlistUI";
export {Select,SelectTrigger,SelectValue,SelectContent,SelectItem,Textarea,PngPillButton,useToast};
export const StartText=CatalogText;
export const Label=CatalogText;
type Props={children?:React.ReactNode;[key:string]:any};
export function StartBox(props:Props){const style=StyleSheet.flatten(props.style)??{};return props.element==="form"?<OfferBox {...props}/>:<CatalogBox {...props} style={{...style,...(props.element==="label"?{flexDirection:"row",alignItems:"center",gap:8}:{}),...(props["data-testid"]==="work-types-multi"?{maxHeight:256,gap:8}:{}),...(props.className?.includes("ticket-start-face")?{gap:16}:{}),...(props.role==="status"?{borderColor:"#fcd34d",backgroundColor:"#fffbeb",borderWidth:1,borderRadius:6,paddingHorizontal:12,paddingVertical:8}:{}),}}/>;}
export function Switch(props:Props){const {primary}=useBrand();return <Pressable accessibilityRole="switch" accessibilityLabel={props["aria-label"]??props.accessibilityLabel} aria-checked={!!props.checked} accessibilityState={{checked:!!props.checked,disabled:!!props.disabled}} disabled={props.disabled} onPress={()=>props.onCheckedChange?.(!props.checked)} style={{width:36,height:20,borderRadius:999,backgroundColor:props.checked?primary:"#55555b",padding:2,alignItems:props.checked?"flex-end":"flex-start",opacity:props.disabled?0.5:1}}><View style={{width:16,height:16,borderRadius:999,backgroundColor:"#fff"}}/></Pressable>;}
