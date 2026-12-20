import React,{createContext,useContext} from "react";
import {Linking,StyleSheet,View,type ViewStyle} from "react-native";
import {Feather} from "@expo/vector-icons";
import {openIosAdminRoute} from "@/lib/ios-admin-host";
import {useBrand} from "@/hooks/use-brand";
import LocalDateTimeField from "@/components/work-hub/LocalDateTimeField";
import SphereBackButton from "@/components/SphereBackButton";
import {CatalogBox,CatalogText,CatalogAction,CardHeading,WorkHubMiniCardButton} from "./CatalogNativeUI";
export {CardHeading};
type Props={children?:React.ReactNode;[key:string]:any};
export const OfferNavigation=createContext<(path:string)=>void>(openIosAdminRoute);
const FormSubmit=createContext<(()=>void)|undefined>(undefined);
export function OfferBox(props:Props){
 const {primary}=useBrand();const name=props.className??"";const style:ViewStyle={};
 if(name.includes("marketplace-job-inbox"))Object.assign(style,{padding:6,borderWidth:2,borderColor:primary,borderRadius:14,backgroundColor:"#242426",gap:8});
 if(name.includes("marketplace-job-inbox-header"))Object.assign(style,{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,minHeight:32,padding:0,borderWidth:0});
 if(name.includes("vwin-job-tickets"))Object.assign(style,{padding:6,borderWidth:2,borderColor:primary,borderRadius:14,backgroundColor:"#242426",gap:8});
 if(props.element === "article")Object.assign(style,{padding:6,borderWidth:2,borderColor:primary,borderRadius:14,backgroundColor:"#38383d",gap:8});
 if(name.includes("vwin-form-grid"))Object.assign(style,{flexDirection:"row",flexWrap:"wrap",gap:8});
 const content=<CatalogBox {...props} style={{...StyleSheet.flatten(props.style),...style}}>{props.children}</CatalogBox>;
 return props.element === "form"?<FormSubmit.Provider value={()=>props.onSubmit?.({preventDefault(){}})}>{content}</FormSubmit.Provider>:content;
}
export const OfferText=CatalogText;
export function OfferLink({href,children,...props}:Props){const navigate=useContext(OfferNavigation);return <CatalogAction {...props} onPress={()=>{if(href.startsWith("https://"))void Linking.openURL(href);else navigate(href);}}>{children}</CatalogAction>;}
export function PngPillButton(props:Props){const submit=useContext(FormSubmit);return <WorkHubMiniCardButton {...props} onPress={props.onPress??props.onClick??(props.type === "submit"?submit:undefined)}/>;}
export const TogglePillButton=PngPillButton;
export function SiteComMiniButton({icon,...props}:Props){const {primary}=useBrand();const overlay=React.isValidElement<Props>(icon)?React.cloneElement(icon,{color:"#ffffff",size:16.5}):icon;return <SphereBackButton size={33} color={props.active===false?"#70747c":primary} overlay={overlay} disabled={props.disabled} onPress={props.onClick??props.onPress} accessibilityLabel={props["aria-label"]??props.accessibilityLabel??props.title} accessibilityState={{selected:props.active}} testID={props["data-testid"]??props.testID}/>;}
export function RefreshCw({color,size=16.5}:Props){const {primary}=useBrand();return <Feather name="refresh-cw" size={size} color={color??primary}/>;}
export function ClipboardList(){const {primary}=useBrand();return <Feather name="clipboard" size={20} color={primary}/>;}
export function TicketDateInput(props:Props){return <LocalDateTimeField label={props.label??""} hideLabel value={props.value} disabled={props.disabled} onChange={value=>props.onChange?.({target:{value}})}/>;}
