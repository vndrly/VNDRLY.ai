import React, { createContext, useContext, useState, useRef, useImperativeHandle } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type ViewStyle, type TextStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import {Icon as SharedIcon} from "../../../vwin-admin-native/src/shared/ui";
import { useBrand } from "@/hooks/use-brand";
import SelectionPopup,{type SelectionAnchor} from "@/components/SelectionPopup";

type Props = { children?: React.ReactNode; className?: string; style?: unknown; onChange?:(event:{target:{value:string;checked?:boolean}})=>void;onValueChange?:(value:string)=>void;onCheckedChange?:(value:boolean)=>void; [key: string]: any };
const DisabledContext=createContext(false);
const LabelContext=createContext<string|undefined>(undefined);
const DetailsContext=createContext<{open:boolean;toggle:()=>void}|null>(null);
function plainLabel(children:React.ReactNode):string {return React.Children.toArray(children).map(child=>typeof child === "string"||typeof child === "number"?String(child):React.isValidElement<Props>(child)?plainLabel(child.props.children):"").join("");}
export type CatalogContentHandle = { scrollToTestId: (testId: string) => void; focusTestId: (testId: string) => void };
type RegisteredNode = View | TextInput;
const ContentRegistry = createContext<Map<string, RegisteredNode> | null>(null);
const FinderContext = createContext(false);
const textStyle = { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20, color: "#ececec" } as const;
function childrenText(children: React.ReactNode): React.ReactNode {
  return React.Children.map(children, child => typeof child === "string" || typeof child === "number" ? <Text style={textStyle}>{child}</Text> : child);
}
function identity(props: Props) { return { testID: props.testID ?? props["data-testid"], accessibilityLabel: props.accessibilityLabel ?? props["aria-label"] ?? props.title }; }
function nativeStyle(style: unknown): StyleProp<ViewStyle> {
  if (!style || typeof style !== "object") return undefined;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(style)) if (key !== "color" && !key.startsWith("--") && !(typeof value === "string" && /var\(|color-mix\(/.test(value))) result[key === "background" ? "backgroundColor" : key] = value;
  return result as ViewStyle;
}
/** Catalog-scoped translation of the web utility layouts. Semantic catalog rules
 * are applied after utility rules, matching vendor-catalog.css specificity. */
export function catalogLayout(className = "", primary = "#f58220", selected = false): ViewStyle {
  const style: ViewStyle = {};
  const tokens = className.split(/\s+/);
  for (const token of tokens) {
    if (token === "flex-row" || token === "inline-flex") style.flexDirection = "row";
    if (token === "flex-col") style.flexDirection = "column";
    if (token === "flex-wrap") style.flexWrap = "wrap";
    if (token === "items-center") style.alignItems = "center";
    if (token === "items-start") style.alignItems = "flex-start";
    if (token === "justify-between") style.justifyContent = "space-between";
    if (token === "justify-end") style.justifyContent = "flex-end";
    if (token === "flex-1") style.flex = 1;
    if (token === "min-w-0") style.minWidth = 0;
    if (token === "w-full") style.width = "100%";
    if (token === "rounded") style.borderRadius = 4;
    if (token === "rounded-lg") style.borderRadius = 8;
    if (token === "border") { style.borderWidth = 1; style.borderColor = "#ffffff26"; }
    const spacing = /^(gap|space-y|p|px|py|pt|pb|mt|ml)-(\d+(?:\.\d+)?)$/.exec(token);
    if (spacing) {
      const value = Number(spacing[2]) * 4;
      const property = ({gap:"gap", "space-y":"gap", p:"padding", px:"paddingHorizontal", py:"paddingVertical", pt:"paddingTop", pb:"paddingBottom", mt:"marginTop", ml:"marginLeft"} as const)[spacing[1] as "gap"];
      Object.assign(style, { [property]: value });
    }
  }
  if (tokens.includes("catalog-category")) Object.assign(style, { gap: 10 });
  if (tokens.includes("catalog-service-card")) Object.assign(style, { padding: 16, borderWidth: 2, borderColor: selected ? primary : "transparent", borderRadius: 14, backgroundColor: "#38383d",shadowColor:"#000",shadowOpacity:0.24,shadowRadius:6,shadowOffset:{width:0,height:3} });
  if (tokens.includes("catalog-service-title-row")) Object.assign(style, {flexDirection:"row",alignItems:"center",gap:12,minWidth:0});
  if (tokens.includes("catalog-service-heading")) Object.assign(style, { flexDirection: "row", alignItems: "flex-start", gap: 12 });
  if (tokens.includes("catalog-pricing-fields")) Object.assign(style, { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#ffffff26" });
  if (tokens.includes("vendor-afe-row")) Object.assign(style, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 12, paddingVertical: 8 });
  if (tokens.includes("vwin-catalog-footer")) Object.assign(style, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#ffffff26" });
  if(tokens.includes("catalog-pricing-summary"))Object.assign(style,{gap:8,minHeight:0,marginTop:8,paddingTop:8,borderTopWidth:1,borderTopColor:"#414145"});
  if(tokens.includes("catalog-pricing-summary-service"))Object.assign(style,{gap:4});
  if(tokens.includes("catalog-pricing-summary-rate"))Object.assign(style,{flexDirection:"row",justifyContent:"space-between",gap:12,width:"100%"});
  if(tokens.includes("catalog-service-area-footer"))Object.assign(style,{marginTop:8,borderTopWidth:1,borderTopColor:"#414145"});
  if(tokens.includes("catalog-service-area-controls"))Object.assign(style,{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:8,minWidth:0,paddingTop:8});
  return style;
}
export function CatalogView(props: Props) {
  const { primary } = useBrand();
  const registry=useContext(ContentRegistry);const testId=identity(props).testID;
  const disabled=useContext(DisabledContext),details=useContext(DetailsContext);const [expanded,setExpanded]=useState<boolean>(!!props.open);
  const content=childrenText(props.children);
  if(props.className?.includes("catalog-pricing-summary-results"))return <ScrollView {...identity(props)} nestedScrollEnabled style={{maxHeight:160}} contentContainerStyle={{gap:8}}>{content}</ScrollView>;
  if(props.element === "summary")return <Pressable {...identity(props)} accessibilityRole="button" accessibilityState={{expanded:details?.open}} onPress={details?.toggle} style={[{flexDirection:"row",alignItems:"center",gap:8,minHeight:36},catalogLayout(props.className,primary)]}><Text style={{color:primary,transform:[{rotate:details?.open?"90deg":"0deg"}]}}>›</Text>{content}</Pressable>;
  const filtered=props.element === "details" ? React.Children.map(props.children,child=>React.isValidElement<Props>(child)&&child.props.element === "summary" ? child : expanded?child:null):content;
  return <DisabledContext.Provider value={disabled||(props.element === "fieldset"&&!!props.disabled)}><LabelContext.Provider value={props.element === "label"?plainLabel(React.Children.toArray(props.children)[0]):undefined}><DetailsContext.Provider value={props.element === "details"?{open:expanded,toggle:()=>setExpanded(value=>!value)}:details}><View ref={node=>{if(testId) {if(node) registry?.set(testId,node);else registry?.delete(testId);}}} {...identity(props)} style={[catalogLayout(props.className, primary, !!props["data-selected"]), nativeStyle(props.style)]}>{filtered}</View></DetailsContext.Provider></LabelContext.Provider></DisabledContext.Provider>;
}
export const CatalogBox = CatalogView;
export function CatalogAction(props:Props) { return <Pressable {...identity(props)} accessibilityRole="button" disabled={props.disabled} accessibilityState={{disabled:!!props.disabled}} onPress={props.onClick ?? props.onPress} style={[catalogLayout(props.className),props.disabled&&styles.disabled,nativeStyle(props.style)]}>{childrenText(props.children)}</Pressable>; }
export function CatalogText(props: Props) {
  const {primary}=useBrand();
  const muted = props.className?.includes("text-muted-foreground");
  const sourceStyle=(props.style??{}) as Record<string,unknown>;
  const color=typeof sourceStyle.color === "string" ? sourceStyle.color.includes("var(") ? primary : sourceStyle.color : undefined;
  return <Text {...identity(props)} accessibilityRole={props.role === "alert" ? "alert" : undefined} style={[textStyle, muted && {color:"#b8bec6"}, props.className?.includes("text-xs") && {fontSize:12,lineHeight:17}, props.className?.includes("font-medium") && {fontFamily:"Inter_500Medium",fontWeight:"500"}, props.className?.includes("font-semibold") && {fontFamily:"Inter_600SemiBold",fontWeight:"600"},props.className?.includes("font-bold")&&{fontFamily:"Inter_700Bold",fontWeight:"700"}, props.className?.includes("text-destructive") && {color:"#ef4444"},nativeStyle(sourceStyle) as StyleProp<TextStyle>,color?{color}:undefined]}>{props.children}</Text>;
}
export function Card(props: Props) {
  const { primary } = useBrand(); const {height}=useWindowDimensions();const finder=props.id === "service-catalog-finder";
  return <FinderContext.Provider value={finder}><View {...identity(props)} style={[styles.card, {borderColor:primary},finder&&{height:Math.min(640,height*0.75),gap:0,overflow:"hidden",backgroundColor:"#242426"},nativeStyle(props.style)]}>{childrenText(props.children)}</View></FinderContext.Provider>;
}
export function CardHeader(props: Props) { const finder=useContext(FinderContext);return <View {...identity(props)} style={[{gap:8,paddingBottom:finder?8:12},nativeStyle(props.style)]}>{childrenText(props.children)}</View>; }
export const CardContent = React.forwardRef<CatalogContentHandle, Props>(function CardContent(props, ref) {
  const scroll=useRef<ScrollView>(null),content=useRef<View>(null),registry=useRef(new Map<string,RegisteredNode>());
  useImperativeHandle(ref,()=>({scrollToTestId(testId) {const node=registry.current.get(testId);if(node&&content.current)node.measureLayout(content.current,(_x,y)=>scroll.current?.scrollTo({y,animated:true}),()=>{});},focusTestId(testId) {const node=registry.current.get(testId);if(node&&"focus" in node)node.focus();}}),[]);
  const finder=props.className?.includes("catalog-finder-scroll");
  return <ScrollView ref={scroll} {...identity(props)} nestedScrollEnabled style={finder?{flex:1,minHeight:0,marginHorizontal:-6,backgroundColor:"#454547"}:undefined}><ContentRegistry.Provider value={registry.current}><View ref={content} collapsable={false} style={[{gap:16},catalogLayout(props.className),finder&&{padding:8},nativeStyle(props.style)]}>{childrenText(props.children)}</View></ContentRegistry.Provider></ScrollView>;
});
export function CardFooter(props: Props) { return <CatalogView {...props} className={`vwin-catalog-footer ${props.className ?? ""}`} />; }
export function CardHeading({icon,children,...props}:Props) { return <View {...identity(props)} style={styles.heading}>{icon}{React.Children.map(children, child => typeof child === "string" || typeof child === "number" ? <Text style={styles.title}>{child}</Text> : child)}</View>; }
export const CardTitle = CardHeading;
export function Skeleton(props:Props) { return <View {...identity(props)} accessibilityLabel="Loading" style={[{height:32,borderRadius:6,backgroundColor:"#3a3d42"},catalogLayout(props.className),nativeStyle(props.style)]} />; }
export function Checkbox(props:Props) {
  const {primary} = useBrand();
  const disabled=useContext(DisabledContext)||!!props.disabled;const label=useContext(LabelContext);
  return <Pressable {...identity(props)} accessibilityLabel={identity(props).accessibilityLabel??label} accessibilityRole="checkbox" accessibilityState={{checked:!!props.checked,disabled}} disabled={disabled} onPress={() => props.onCheckedChange?.(!props.checked)} style={[styles.checkbox,{borderColor:primary,backgroundColor:props.checked?primary:"#242424"},disabled&&styles.disabled]}>{props.checked && <Feather name="check" size={16} color="#fff" />}</Pressable>;
}
type InputProps={className?:string;style?:unknown;testID?:string;accessibilityLabel?:string;title?:string;id?:string;value?:string;type?:string;inputMode?:string;min?:string|number;max?:string|number;step?:string|number;maxLength?:number;placeholder?:string;disabled?:boolean;readOnly?:boolean;onChange?:(event:{target:{value:string}})=>void;onChangeText?:(value:string)=>void;[key:`data-${string}`]:unknown;[key:`aria-${string}`]:unknown};
export const Input = React.forwardRef<TextInput, InputProps>(function Input(props,ref) {
  const { primary } = useBrand();
  const registry=useContext(ContentRegistry);const testId=identity(props).testID;
  const inheritedDisabled=useContext(DisabledContext);const label=useContext(LabelContext);
  return <TextInput ref={node=>{if(typeof ref === "function")ref(node);else if(ref)ref.current=node;if(testId){if(node)registry?.set(testId,node);else registry?.delete(testId);}}} {...identity(props)} accessibilityLabel={identity(props).accessibilityLabel??label} value={props.value ?? ""} onChangeText={value => {props.onChange?.({target:{value}});props.onChangeText?.(value);}} placeholder={props.placeholder} placeholderTextColor="#b8bec6" editable={!props.disabled && !inheritedDisabled && !props.readOnly} maxLength={props.maxLength} keyboardType={props.type === "number" || props.inputMode === "decimal" ? "decimal-pad" : "default"} style={[styles.input,{borderColor:primary},(props.disabled||inheritedDisabled)&&styles.disabled,nativeStyle(props.style) as StyleProp<TextStyle>]} />;
});
type SelectState = {value:string;onValueChange:(value:string)=>void;disabled:boolean;open:boolean;setOpen:(open:boolean)=>void;options:Map<string,React.ReactNode>;anchor:SelectionAnchor|null;setAnchor:(anchor:SelectionAnchor|null)=>void;label:string;setLabel:(label:string)=>void};
const SelectContext = createContext<SelectState|null>(null);
function useSelect() { const value=useContext(SelectContext); if(!value) throw new Error("Catalog Select child requires Select"); return value; }
function collectOptions(children:React.ReactNode, options:Map<string,React.ReactNode>) { React.Children.forEach(children, child => {if(React.isValidElement<Props>(child)) {if(child.type === SelectItem) options.set(child.props.value,child.props.children); else collectOptions(child.props.children,options);}}); }
export function Select(props:Props) {
  const [open,setOpen]=useState(false); const options=new Map<string,React.ReactNode>();collectOptions(props.children,options);
  const [anchor,setAnchor]=useState<SelectionAnchor|null>(null),[label,setLabel]=useState("");
  const disabled=useContext(DisabledContext)||!!props.disabled;
  return <SelectContext.Provider value={{value:props.value,onValueChange:props.onValueChange??(()=>{}),disabled,open,setOpen,options,anchor,setAnchor,label,setLabel}}><View style={{minWidth:0}}>{props.children}</View></SelectContext.Provider>;
}
export function SelectTrigger(props:Props) {
  const state=useSelect(); const {primary}=useBrand();
  const trigger=useRef<View>(null);const fieldLabel=useContext(LabelContext);
  return <Pressable ref={trigger} {...identity(props)} accessibilityRole="combobox" accessibilityState={{disabled:state.disabled,expanded:state.open}} disabled={state.disabled} onPress={()=>trigger.current?.measureInWindow((x,y,width,height)=>{state.setAnchor({x,y,width,height});state.setLabel(identity(props).accessibilityLabel??fieldLabel??plainLabel(state.options.get(state.value))??"");state.setOpen(true);})} style={[styles.input,{borderColor:primary,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},state.disabled&&styles.disabled]}>{childrenText(props.children)}<SharedIcon name="chevron-down" size={16} color="#ececec" /></Pressable>;
}
export function SelectValue(props:Props) {const state=useSelect();return <Text style={[textStyle,{flexShrink:1}]}>{state.options.get(state.value) ?? props.placeholder}</Text>;}
export function SelectContent(props:Props) {
  const state=useSelect();
  if(!state.open||state.disabled||!state.anchor)return null;
  return <SelectionPopup visible label={state.label} anchor={state.anchor} onClose={()=>state.setOpen(false)}><ScrollView keyboardShouldPersistTaps="handled">{props.children}</ScrollView></SelectionPopup>;
}
export function SelectItem(props:Props) {
  const state=useSelect();const {primary}=useBrand();
  return <Pressable {...identity(props)} accessibilityRole="menuitem" accessibilityState={{selected:state.value===props.value,disabled:!!props.disabled}} disabled={props.disabled} onPress={()=>{state.onValueChange(props.value);state.setOpen(false);}} style={[styles.option,state.value===props.value&&{backgroundColor:primary},props.disabled&&styles.disabled]}>{childrenText(props.children)}</Pressable>;
}
const DialogContext=createContext<{dismiss:()=>void}|null>(null);
export function Dialog(props:Props) {
  return <Modal visible={!!props.open} transparent animationType="fade" onRequestClose={()=>props.onOpenChange?.(false)}><DialogContext.Provider value={{dismiss:()=>props.onOpenChange?.(false)}}><View style={styles.backdrop}>{props.children}</View></DialogContext.Provider></Modal>;
}
export function DialogContent(props:Props) {
  const state=useContext(DialogContext);const {primary}=useBrand();
  return <View {...identity(props)} accessibilityViewIsModal style={[styles.dialog,{borderColor:primary}]}><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={state?.dismiss} style={styles.close}><Feather name="x" size={20} color="#ececec" /></Pressable><ScrollView contentContainerStyle={{gap:12}}>{childrenText(props.children)}</ScrollView></View>;
}
export const DialogHeader=CardHeader;
export const DialogTitle=CardHeading;
export function WorkHubMiniCardButton(props:Props) {
  const {primary}=useBrand();
  const disabled=useContext(DisabledContext)||!!props.disabled;
  return <Pressable {...identity(props)} accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={props.onClick ?? props.onPress} style={[styles.mini,{borderColor:primary},disabled&&styles.disabled,nativeStyle(props.style)]}>{React.Children.map(props.children,child=>typeof child === "string"||typeof child === "number" ? <Text style={styles.miniText}>{child}</Text>:child)}</Pressable>;
}
export const GreyButton=WorkHubMiniCardButton;
export function AfePill(props:Props) {return <View {...identity(props)} style={styles.afe}><View style={{width:6,height:6,borderRadius:3,backgroundColor:"#60A5FA"}}/><Text style={[styles.miniText,{color:"#60A5FA",fontFamily:"Inter_600SemiBold",fontWeight:"600"}]}>{props.children}</Text></View>;}
function icon(name:string) {return function CatalogIcon(props:Props) {const {primary}=useBrand();return <SharedIcon name={name} size={props.size ?? 20} color={props.color ?? primary} />;};}
export const AlertCircle=icon("alert-circle");
export const Info=icon("info");
export const Search=icon("search");
export const ShoppingCart=icon("shopping-cart");
export const ShieldCheck=icon("shield-check");
const styles=StyleSheet.create({
  card:{padding:6,borderWidth:2,borderRadius:14,backgroundColor:"#242424",gap:12,minWidth:0},
  heading:{flexDirection:"row",alignItems:"center",gap:8,minWidth:0},
  title:{fontFamily:"Inter_700Bold",fontSize:17,lineHeight:22,fontWeight:"700",color:"#ececec",flexShrink:1},
  input:{height:36,minHeight:36,borderWidth:2,borderRadius:999,paddingHorizontal:12,paddingVertical:4,backgroundColor:"#303236",fontFamily:"Inter_400Regular",fontSize:14,lineHeight:20,color:"#ececec",minWidth:0},
  checkbox:{width:18,height:18,borderWidth:1,borderRadius:4,marginTop:2,alignItems:"center",justifyContent:"center"},
  mini:{height:32,minHeight:32,maxHeight:32,paddingHorizontal:10,borderWidth:1,borderRadius:8,backgroundColor:"#2b2b2f",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8,alignSelf:"flex-start",maxWidth:"100%"},
  miniText:{fontFamily:"Inter_400Regular",fontSize:12,lineHeight:16,fontWeight:"400",color:"#ececec"},
  disabled:{opacity:0.5},
  backdrop:{flex:1,backgroundColor:"#0009",alignItems:"center",justifyContent:"center",padding:16},
  dialog:{width:"100%",maxWidth:640,maxHeight:"90%",borderWidth:2,borderRadius:14,padding:16,paddingTop:42,backgroundColor:"#242424"},
  close:{position:"absolute",right:8,top:6,height:32,width:32,alignItems:"center",justifyContent:"center"},
  menu:{width:"100%",maxWidth:520,maxHeight:"60%",borderWidth:2,borderRadius:14,padding:4,backgroundColor:"#303034"},
  option:{minHeight:32,paddingVertical:6,paddingHorizontal:10,borderRadius:8,flexDirection:"row",alignItems:"center",gap:8},
  afe:{borderRadius:999,minWidth:88,minHeight:26,paddingHorizontal:10,paddingVertical:3,backgroundColor:"rgba(96,165,250,0.26)",alignSelf:"flex-start",flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5},
});
