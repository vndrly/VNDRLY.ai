import React from "react";
import {Pressable,Text,View} from "react-native";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/hooks/use-auth";
import {useBrand} from "@/hooks/use-brand";
import {apiFetch} from "@/lib/api";
import {ticketStatusMeta} from "@workspace/ticket-status-meta";
import {useVendorTranslation} from "./VendorTranslation";
import {TICKET_STATUS_HEX,readableIndicatorColor} from "./TicketIndicatorColors";
import {WorkHubMiniCardButton} from "./CatalogNativeUI";
type FlaggedTicket={ticketId:number;trackingNumber:string;status:string;siteName:string|null;vendorName:string|null;reason:string|null;flaggedAt:string;flaggedByName:string|null};
const text={fontFamily:"Inter_400Regular",fontSize:14,lineHeight:20,color:"#ececec"} as const;
export default function TicketWorkspaceFlagged({onNavigate}:{onNavigate:(path:string)=>void}){
 const {user,activeMembershipId}=useAuth(),{t}=useVendorTranslation(),brand=useBrand();
 const query=useQuery({queryKey:["flagged-tickets",user?.id,activeMembershipId??user?.activeMembershipId,user?.vendorId,user?.partnerId],enabled:!!user,queryFn:()=>apiFetch<{tickets:FlaggedTicket[]}>("/api/tickets/flagged"),refetchInterval:30000});
 const rows=query.data?.tickets??[];
 return <View testID="card-flagged-tickets" accessibilityLabel="Flagged Tickets" style={{gap:8}}>{query.isLoading?<Text style={[text,{color:"#b8bec6"}]}>{t("common.loading")}</Text>:query.isError?<View style={{gap:8}}><Text accessibilityRole="alert" style={text}>Flagged tickets could not be loaded.</Text><WorkHubMiniCardButton onClick={()=>void query.refetch()}>Retry</WorkHubMiniCardButton></View>:!rows.length?<Text style={[text,{color:"#b8bec6"}]}>{t("flagged.empty")}</Text>:rows.map(ticket=>{const meta=ticketStatusMeta[ticket.status],hue=readableIndicatorColor(TICKET_STATUS_HEX[meta?.badgeColor??"grey"]);return <Pressable key={ticket.ticketId} accessibilityRole="link" onPress={()=>onNavigate(`/tickets/${ticket.ticketId}`)} style={{padding:12,borderWidth:2,borderColor:"#55555b",borderRadius:14,backgroundColor:"#303034",gap:4}}><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10}}><Text style={[text,{fontFamily:"Inter_500Medium",fontWeight:"500",flexShrink:1}]}>{ticket.trackingNumber}</Text><View style={{flexDirection:"row",alignItems:"center",gap:5,borderRadius:999,paddingHorizontal:10,paddingVertical:3,minHeight:26,backgroundColor:`${hue}42`}}><View style={{width:6,height:6,borderRadius:3,backgroundColor:hue}}/><Text style={{fontFamily:"Inter_600SemiBold",fontSize:12,lineHeight:18,color:hue}}>{meta?t(meta.badgeLabelKey):ticket.status}</Text></View></View><Text style={[text,{fontSize:12,color:"#b8bec6"}]}>{ticket.siteName??t("flagged.unknownSite")}{ticket.vendorName?` · ${ticket.vendorName}`:""}</Text>{ticket.reason&&<Text style={[text,{fontSize:12}]}>{ticket.reason}</Text>}<Text style={[text,{fontSize:12,color:"#b8bec6"}]}>{t("flagged.flaggedBy",{name:ticket.flaggedByName??t("flagged.someone"),date:new Date(ticket.flaggedAt).toLocaleString()})}</Text></Pressable>;})}</View>;
}
