import React,{createContext,useCallback,useContext,useEffect,useRef,useState} from "react";
import {Alert,Image,StyleSheet,Text,TextInput,View} from "react-native";
import {useLocalSearchParams} from "expo-router";
import {useBrand} from "@/hooks/use-brand";
import {openIosAdminRoute} from "@/lib/ios-admin-host";
import {Icon} from "../../../vwin-admin-native/src/shared/ui";
import AuthedImage from "@/components/AuthedImage";
import {useVendorTranslation} from "./VendorTranslation";
import {CatalogBox,CatalogText,CatalogAction,Card as BaseCard,CardContent as BaseContent,CardHeader,CardTitle,Skeleton,Input,Dialog,DialogContent,DialogHeader,DialogTitle,WorkHubMiniCardButton,type CatalogContentHandle} from "./CatalogNativeUI";
import {SiteComMiniButton,PngPillButton,OfferBox} from "./TicketJobOfferUI";
export {CardHeader,CardTitle,Skeleton,Input,Dialog,DialogContent,DialogHeader,DialogTitle,SiteComMiniButton,PngPillButton};
type Props={children?:React.ReactNode;[key:string]:any};
export type LiveConnectionStatus="connecting"|"live"|"reconnecting"|"refreshed";
export type PillColor="green"|"amber"|"blue"|"red"|"grey";
export type ImagePillColor=PillColor;
type Runtime={navigate:(path:string)=>void;scrollTo:(id:string)=>void;content:React.RefObject<CatalogContentHandle|null>;hash:string};
export const HotlistRuntime=createContext<Runtime>({navigate:openIosAdminRoute,scrollTo:()=>{},content:{current:null},hash:""});
export function HotlistScope({onNavigate,children}:{onNavigate?:(path:string)=>void;children:React.ReactNode}){
 const content=useRef<CatalogContentHandle>(null);const params=useLocalSearchParams<{"#"?:string}>();const hash=params["#"]?`#${params["#"].replace(/^#/,"")}`:typeof window!=="undefined"?window.location.hash:"";
 const scrollTo=useCallback((id:string)=>content.current?.scrollToTestId(id),[]);
 return <HotlistRuntime.Provider value={{navigate:onNavigate??openIosAdminRoute,scrollTo,content,hash}}>{children}</HotlistRuntime.Provider>;
}
export function Card(props:Props){return <BaseCard {...props} style={{padding:6,backgroundColor:"#242426"}}/>;}
export function CardContent(props:Props){const runtime=useContext(HotlistRuntime);return <BaseContent {...props} ref={runtime.content}/>;}
export function HotlistBox(props:Props){const {primary}=useBrand();const name=props.className??"";let style:Record<string,unknown>={};
 if(name.includes("app-card-inner-tile"))style={borderWidth:2,borderColor:"#55555b",borderRadius:14,backgroundColor:"#303034"};
 if(name.includes("hotlist-catalog-controls"))style={flexDirection:"row",flexWrap:"nowrap",alignItems:"center",justifyContent:"flex-end",gap:8};
 if(name.includes("hotlist-header-actions"))style={flexDirection:"row",alignItems:"center",justifyContent:"flex-end",gap:8,marginLeft:"auto"};
 if(name.includes("border-t-2"))Object.assign(style,{borderTopWidth:2,borderTopColor:"#9ca3af"});
 if(name.includes("opacity-60"))style.opacity=0.6;
 if(props.element === "form")return <OfferBox {...props}/>;
 return <CatalogBox {...props} style={{...StyleSheet.flatten(props.style),...style}}/>;
}
export function HotlistText(props:Props){
 const inline=props.className?.includes("flex")||React.Children.toArray(props.children).some(child=>React.isValidElement(child)&&typeof child.type!=="string"&&child.type!==CatalogText&&child.type!==HotlistText);
 return inline?<HotlistBox {...props} className={`flex-row ${props.className??""}`}>{React.Children.map(props.children,child=>typeof child==="string"||typeof child==="number"?<CatalogText className={props.className}>{child}</CatalogText>:child)}</HotlistBox>:<CatalogText {...props}/>;
}
export const HotlistAction=CatalogAction;
export function HotlistImage(props:Props){const [width,setWidth]=useState(100);return <AuthedImage uri={props.src} onLoad={event=>{const {width:w,height:h}=event.nativeEvent.source;if(h>0)setWidth(Math.min(100,23*w/h));}} accessibilityLabel={props.alt} testID={props["data-testid"]} resizeMode="contain" style={{height:23,width,maxWidth:100}}/>;}
export function Link({href,children,...props}:Props){const {navigate}=useContext(HotlistRuntime);const child=React.Children.count(children)===1?React.Children.only(children):null;if(React.isValidElement<Props>(child)&&child.type===PngPillButton)return React.cloneElement(child,{onPress:()=>navigate(href)});return <CatalogAction {...props} onPress={()=>navigate(href)}>{children}</CatalogAction>;}
export function Badge(props:Props){return <View testID={props["data-testid"]} style={{borderWidth:1,borderColor:"#55555b",borderRadius:999,paddingHorizontal:8,paddingVertical:2,alignSelf:"flex-start"}}><CatalogText className="text-xs">{props.children}</CatalogText></View>;}
const indicatorColors={green:"#4ADE80",amber:"#FBBF24",blue:"#60A5FA",red:"#F87171",grey:"#CBD5E1"};
export function ImagePill({color="grey",children,...props}:Props){const hue=indicatorColors[color as PillColor]??indicatorColors.grey;return <View testID={props.testID??props["data-testid"]} style={{flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,borderRadius:999,paddingHorizontal:10,paddingVertical:3,minHeight:26,backgroundColor:`${hue}42`,alignSelf:"flex-start"}}><View style={{width:6,height:6,borderRadius:3,backgroundColor:hue}}/><Text style={{fontFamily:"Inter_600SemiBold",fontSize:12,lineHeight:18,color:hue}}>{children}</Text></View>;}
export function LiveConnectionPill({status,testId,onRefresh,refreshCooldownMs=1500}:Props){const {t}=useVendorTranslation();const [cooling,setCooling]=useState(false);const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);const indicator=<ImagePill color={status==="reconnecting"?"red":status==="connecting"?"amber":"green"} testID={testId}>{t(`liveConnection.${status}`)}</ImagePill>;return status==="reconnecting"&&typeof onRefresh==="function"?<CatalogAction accessibilityLabel={t("liveConnection.reconnectingAction",{defaultValue:"Reconnecting — refresh now"})} disabled={cooling} onPress={()=>{if(cooling)return;setCooling(true);onRefresh();timer.current=setTimeout(()=>setCooling(false),refreshCooldownMs);}}>{indicator}</CatalogAction>:indicator;}
function icon(name:string){return function HotlistIcon(props:Props){const {primary}=useBrand();return <Icon name={name} size={props.className?.includes("w-3")?12:props.className?.includes("w-4")?16:20} color={props.color??primary}/>;};}
export const Flame=icon("flame"),MapPin=icon("map-pin"),Calendar=icon("calendar"),Clock=icon("clock"),MessageCircle=icon("message-circle"),List=icon("list"),ListChecks=icon("list-checks");
export const CARD_INNER_RULE_CLASS="border-t-2",CARD_INNER_TILE_CLASS="app-card-inner-tile",CARD_INNER_TILE_CLICKABLE_CLASS="app-card-inner-tile",CARD_SUBCARD_META_ICON_CLASS="w-4",CARD_TITLE_ICON_CLASS="w-5";
export function cn(...values:unknown[]){return values.filter(Boolean).join(" ");}
export function useToast(){return {toast:({title,description}:{title:string;description?:string;variant?:string})=>Alert.alert(title,description)};}
export const Label=CatalogText;
export function Textarea(props:Props){const {primary}=useBrand();return <TextInput accessibilityLabel={props.accessibilityLabel??"Notes"} testID={props["data-testid"]} multiline value={props.value} onChangeText={value=>props.onChange?.({target:{value}})} placeholder={props.placeholder} placeholderTextColor="#b8bec6" style={{minHeight:80,borderWidth:2,borderColor:primary,borderRadius:8,padding:8,color:"#ececec",backgroundColor:"#303236",fontFamily:"Inter_400Regular",fontSize:14}}/>;}
