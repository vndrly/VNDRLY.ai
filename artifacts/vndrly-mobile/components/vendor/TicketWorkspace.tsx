import {formatTicketTrackingNumber} from "@workspace/db/format";
import React,{useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Alert,Pressable,Text,View,useWindowDimensions} from "react-native";
import {useLocalSearchParams} from "expo-router";
import {useQueryClient} from "@tanstack/react-query";
import {useListTickets,getListTicketsQueryKey,useListSiteLocations,getTicket,getGetTicketQueryKey,type Ticket} from "@workspace/api-client-react";
import {useAuth} from "@/hooks/use-auth";
import {openIosAdminRoute} from "@/lib/ios-admin-host";
import {useTicketsRateLimitGate} from "@/hooks/use-tickets-rate-limit-gate";
import {useTicketNudgeFlash} from "@/hooks/useTicketNudgeFlash";
import AskVPttButton from "@/components/AskVPttButton";
import HomeDashboardTasks from "@/components/work-hub/HomeDashboardTasks";
import CreateTaskButton from "@/components/work-hub/CreateTaskButton";
import NativeWorkCrews from "@/components/work-hub/NativeWorkCrews";
import {Icon} from "./VendorIcon";
import {useVendorTranslation} from "./VendorTranslation";
import {DashboardTicketJourneys} from "./TicketJourneys";
import VendorTicketHistory from "./TicketHistory";
import TicketStartForm from "./TicketStartForm";
import TicketWorkspaceFlagged from "./TicketWorkspaceFlagged";
import {useTicketLiveConnectionStatus,type TicketStreamEvent} from "./TicketLive";
import {SiteComMiniButton} from "./TicketJobOfferUI";
import {LiveConnectionPill} from "./TicketHotlistUI";
type Face="status"|"crews"|"assignments"|"history"|"flagged"|"start"|"hotlist"|"approvals";
type ListCache={items?:Ticket[];total?:number}|Ticket[]|undefined;
const ticketItems=(value:ListCache)=>Array.isArray(value)?value:value?.items??[];
export function ticketHistoryParams({page,sort,search,site,status,vendorId,partnerId}:{page:number;sort:string;search:string;site:string;status:string;vendorId?:number|null;partnerId?:number|null}){
 const [sortBy,sortDir]=sort.split(":");const params:Record<string,any>={limit:25,offset:page*25,allHistory:true,sortBy,sortDir};
 if(search.trim())params.search=search.trim().replace(/^#/,"");if(site!=="all")params.siteLocationId=Number(site);
 if(["offered","working","work_verification","payment_approval","payment"].includes(status))params.workflowStage=status;
 if(status==="approval_history")params.approvalHistory=true;
 if(["in_progress","pending_review","completed","submitted","approved","awaiting_payment","funds_dispersed","kicked_back","denied","cancelled"].includes(status))params.status=status;
 if(vendorId)params.vendorId=vendorId;if(partnerId)params.partnerId=partnerId;return params;
}
export default function TicketWorkspace({embedded=true,hotlistPanel,approvalsPanel,onNavigate,onFullscreenChange}: {embedded?:boolean;hotlistPanel?:React.ReactNode;approvalsPanel?:React.ReactNode;onNavigate?:(path:string)=>void;onFullscreenChange?:(expanded:boolean)=>void}){
 const {height}=useWindowDimensions();
 const {user,activeMembershipId}=useAuth(),{t}=useVendorTranslation(),client=useQueryClient(),params=useLocalSearchParams<{status?:string;"#"?:string}>();
 const navigate=onNavigate??openIosAdminRoute,isVendor=user?.role==="vendor"&&!!user.vendorId,isPartner=user?.role==="partner"&&!!user.partnerId,isField=user?.role==="field_employee";
 const membershipRole=user?.availableMemberships?.find(m=>m.id===(activeMembershipId??user?.activeMembershipId))?.role;
 const canBuild=!!user&&!user.managedSubcontractor&&(user.role==="admin"||("membershipRole" in user&&user.membershipRole==="admin")||membershipRole==="admin");
 const [search,setSearch]=useState(""),[site,setSite]=useState("all"),[status,setStatus]=useState(params.status??"all"),[sort,setSort]=useState("created:desc"),[page,setPage]=useState(0);
 const hash=params["#"]??(typeof window!=="undefined"?window.location.hash:"");
 const [face,setFace]=useState<Face>(()=>hash.includes("flagged-tickets")?"flagged":hash.includes("work-crews")?"crews":hash.includes("start-new-ticket")?"start":hotlistPanel&&hash.includes("hotlist")?"hotlist":"history");
 const [fullscreen,setFullscreen]=useState(false),[parked,setParked]=useState(false),[gap,setGap]=useState(false);
 useEffect(()=>{onFullscreenChange?.(fullscreen);},[fullscreen,onFullscreenChange]);
 const shown:Face=face==="approvals"&&approvalsPanel?"approvals":face==="hotlist"&&hotlistPanel?"hotlist":face==="start"&&(isVendor||isPartner)?"start":face==="assignments"&&canBuild?"assignments":face==="flagged"?"flagged":face==="crews"?"crews":face==="history"||isField?"history":"status";
 const show=(next:Face)=>setFace(shown===next?(next==="status"||next==="hotlist"||next==="approvals"||isField?"history":"status"):next);
 useEffect(()=>{if(params.status)setStatus(params.status);},[params.status]);
 useEffect(()=>setPage(0),[search,site,status,sort]);
 const listParams=ticketHistoryParams({page,sort,search,site,status,vendorId:isVendor?user?.vendorId:null,partnerId:isPartner?user?.partnerId:null});
 const list=useListTickets(listParams,{query:{queryKey:getListTicketsQueryKey(listParams),enabled:!!user&&!parked,retry:(count,error)=>((error as {status?:number})?.status!==429&&count<3)}});
 const {rateLimited}=useTicketsRateLimitGate(list.error);useEffect(()=>setParked(rateLimited),[rateLimited]);
 const listRef=useRef(listParams),gateRef=useRef(parked);listRef.current=listParams;gateRef.current=parked;
 const sites=useListSiteLocations();const items=ticketItems(list.data as ListCache);
 const filtered=useMemo(()=>{let result=[...items];if(search.trim()){const query=search.trim().replace(/^#/,"");if(query){const internal=query.replace(/^0+/,"");result=result.filter(ticket=>(internal&&/^\d+$/.test(internal)&&String(ticket.id).includes(internal))||ticket.partnerTrackingNumber?.toLowerCase().includes(query.toLowerCase()));}}if(site!=="all")result=result.filter(ticket=>String(ticket.siteLocationId)===site);return result;},[items,search,site]);
 const invalidate=useCallback(()=>{if(!gateRef.current)void client.invalidateQueries({queryKey:getListTicketsQueryKey(listRef.current)});},[client]);
 const refreshGap=useCallback(()=>{if(gateRef.current)return;setGap(true);const key=getListTicketsQueryKey(listRef.current);void client.invalidateQueries({queryKey:key}).then(()=>{if(client.getQueryState(key)?.status!=="error")setGap(false);}).catch(()=>{});},[client]);
 const lifecycle=useRef(new Map<number,string|null>()),seeded=useRef(false),timers=useRef(new Map<number,ReturnType<typeof setTimeout>>());const [flashing,setFlashing]=useState(new Set<number>());
 const flash=useCallback((id:number)=>{setFlashing(previous=>new Set([...previous,id]));const previous=timers.current.get(id);if(previous)clearTimeout(previous);timers.current.set(id,setTimeout(()=>{timers.current.delete(id);setFlashing(previous=>{const next=new Set(previous);next.delete(id);return next;});},2000));},[]);
 useEffect(()=>()=>{for(const timer of timers.current.values())clearTimeout(timer);},[]);
 useEffect(()=>{const ids=new Set<number>();for(const ticket of items){ids.add(ticket.id);const incoming=ticket.lifecycleState??null;if(!lifecycle.current.has(ticket.id)){lifecycle.current.set(ticket.id,incoming);if(seeded.current)flash(ticket.id);}else if(lifecycle.current.get(ticket.id)!==incoming){lifecycle.current.set(ticket.id,incoming);flash(ticket.id);}}seeded.current=true;for(const id of lifecycle.current.keys())if(!ids.has(id))lifecycle.current.delete(id);},[items,flash]);
 const patchTicket=useCallback((id:number)=>{const key=getListTicketsQueryKey(listRef.current),cache=client.getQueryData<ListCache>(key);if(!ticketItems(cache).some(ticket=>ticket.id===id))return;void client.fetchQuery({queryKey:getGetTicketQueryKey(id),queryFn:({signal})=>getTicket(id,{signal})}).then(fresh=>client.setQueryData<ListCache>(key,old=>Array.isArray(old)?old.map(ticket=>ticket.id===id?fresh:ticket):old?{...old,items:old.items?.map(ticket=>ticket.id===id?fresh:ticket)}:old)).catch(invalidate);},[client,invalidate]);
 const ticketEvent=useCallback((event:TicketStreamEvent)=>{if(event.event!=="ticket.unblocked")return;try{const data=JSON.parse(event.data);if(data.type!=="ticket.unblocked"||typeof data.ticketId!=="number")return;const current=client.getQueryData<ListCache>(getListTicketsQueryKey(listRef.current));if(!ticketItems(current).some(ticket=>ticket.id===data.ticketId))return;Alert.alert(t("tickets.assignmentRestoredToastForList",{ticket:formatTicketTrackingNumber(data.ticketId)}));patchTicket(data.ticketId);}catch{}},[client,patchTicket,t]);
 const live=useTicketLiveConnectionStatus({url:"/api/tickets/events",helloEventName:"ticket.hello",onHelloWithGap:refreshGap,onEvent:ticketEvent});
 const [manualStatus,setManualStatus]=useState<"refreshed"|"live"|null>(null);const manualTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>{setManualStatus(null);},[live]);
 useEffect(()=>()=>{if(manualTimer.current)clearTimeout(manualTimer.current);},[]);
 const manualRefresh=()=>{invalidate();setManualStatus("refreshed");if(manualTimer.current)clearTimeout(manualTimer.current);manualTimer.current=setTimeout(()=>setManualStatus(previous=>previous==="refreshed"?"live":previous),3000);};
 const locationEvent=useCallback((event:TicketStreamEvent)=>{if(event.event!=="location.ping")return;try{const location=JSON.parse(event.data).location;if(!location||typeof location.ticketId!=="number")return;const incoming=location.lifecycleState??null,previous=lifecycle.current.get(location.ticketId);if(previous===undefined){if(seeded.current)invalidate();return;}if(previous!==incoming){lifecycle.current.set(location.ticketId,incoming);patchTicket(location.ticketId);flash(location.ticketId);}}catch{}},[flash,invalidate,patchTicket]);
 useTicketLiveConnectionStatus({url:`/api/live-locations/events${isVendor?`?vendorId=${user?.vendorId}`:""}`,helloEventName:"location.hello",onHelloWithGap:refreshGap,onEvent:locationEvent});
 const {nudgeFlashingTicketIds}=useTicketNudgeFlash({enabled:!!user,onNudge:id=>Alert.alert(t("tickets.nudgeReceivedToastForList",{ticket:formatTicketTrackingNumber(id)}))});
 const icon=(name:string)=><Icon name={name} size={20}/>;
 const control=(name:string,label:string,next:Face,testID?:string)=><SiteComMiniButton key={next} icon={icon(name)} active={shown===next} aria-label={label} title={label} data-testid={testID} onClick={()=>show(next)}/>;
 const toolbar=<View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-end",gap:8,flexWrap:"wrap"}}>
  {hotlistPanel&&control("flame",shown==="hotlist"?"Close Hotlist":"Open Hotlist","hotlist")}
  {control("route",shown==="status"?"Return to Ticket history":"Open Ticket Status","status")}
  {shown==="start"&&control("plus","Show ticket status","start")}
  {(!canBuild||shown==="crews")&&control("users",shown==="crews"&&!isField?"Show ticket status":shown==="crews"?"Work Crews":"Open Work Crews","crews")}
  {control("history",shown==="history"&&!isField?"Show ticket status":"Open All Tickets History","history")}
  {canBuild&&control("check-square-2",shown==="assignments"?"Show ticket status":"Open Ticket Assignment Builder","assignments")}
  {control("flag",shown==="flagged"?"Show ticket status":"Open Flagged Tickets","flagged")}
  {approvalsPanel&&control("handshake",shown==="approvals"?"Close Partner Approvals":"Open Partner Approvals","approvals")}
  <SiteComMiniButton icon={icon(fullscreen?"minimize-2":"maximize-2")} aria-label={fullscreen?"Exit full screen":"Full screen"} title={fullscreen?"Exit full screen":"Full screen"} onClick={()=>setFullscreen(value=>!value)}/>
  {fullscreen&&<AskVPttButton scale={1.5}/>}
 </View>;
 const names:Record<Face,string>={approvals:"Partner Approvals",hotlist:"Hotlist",start:"Start new ticket",crews:"Current work crews",assignments:"Ticket Assignment Builder",flagged:"Flagged Tickets",history:"Ticket history",status:"Ticket Status"};
 const icons:Record<Face,string>={approvals:"handshake",hotlist:"flame",start:"plus",crews:"users",assignments:"check-square-2",flagged:"flag",history:"history",status:"route"};
 const replacement=shown==="approvals"?approvalsPanel:shown==="hotlist"?hotlistPanel:shown==="start"?<TicketStartForm listParams={listParams} onCreated={()=>setFace("status")} onCancel={()=>setFace("status")}/>:shown==="crews"?<NativeWorkCrews/>:shown==="assignments"?<View style={{gap:8}}><View style={{flexDirection:"row",alignItems:"center",justifyContent:"flex-end",gap:8}}><CreateTaskButton label="Add Ticket Assignment" requireAssignment onSaved={()=>client.invalidateQueries({queryKey:["work-hub"]})}/>{control("users","Open Work Crews","crews")}</View><HomeDashboardTasks title="Ticket Assignment Builder" ticketAttribution webCard={false}/></View>:shown==="flagged"?<TicketWorkspaceFlagged onNavigate={navigate}/>:shown==="history"?<VendorTicketHistory items={filtered} total={Array.isArray(list.data)?items.length:(list.data as {total?:number}|undefined)?.total??items.length} loading={list.isLoading} error={list.error instanceof Error?list.error.message:null} reload={invalidate} search={search} setSearch={setSearch} site={site} setSite={setSite} status={status} setStatus={setStatus} page={page} setPage={setPage} sort={sort} setSort={setSort} sites={sites.data??[]} onNavigate={navigate} flashingIds={flashing} nudgeIds={nudgeFlashingTicketIds}/>:undefined;
 const panel=<View testID="tickets-page" style={{gap:16,...(fullscreen?{height,flex:1,backgroundColor:"#242426"}:{})}}>{gap&&<View testID="text-tickets-gap-warning" accessibilityRole="alert" style={{flexDirection:"row",gap:8,backgroundColor:"#fffbeb",padding:8,borderRadius:4}}><Text style={{fontFamily:"Inter_400Regular",fontSize:12,color:"#b45309",flex:1}}>{t("tickets.listGapWarning",{defaultValue:"Reconnected to live updates — some ticket changes may have been missed. Refreshing now…"})}</Text><Pressable accessibilityRole="button" testID="button-tickets-gap-refresh" onPress={refreshGap}><Text style={{fontFamily:"Inter_400Regular",fontSize:12,color:"#b45309",textDecorationLine:"underline"}}>{t("tickets.refreshNow",{defaultValue:"Refresh now"})}</Text></Pressable></View>}<DashboardTicketJourneys scope={`${user?.id}:${activeMembershipId??user?.activeMembershipId}:${user?.role}:${user?.vendorId??user?.partnerId}`} enabled={!!user&&!isField&&!parked} showStale={isVendor} titleTrailing={<LiveConnectionPill status={rateLimited?"reconnecting":manualStatus??live} testId="tickets-live-connection-pill" onRefresh={rateLimited?undefined:manualRefresh}/>} openTicketsAction={isVendor||isPartner?control("plus","Start new ticket","start","button-start-new-ticket"):undefined} onOpenHistory={()=>show("history")} headerAction={toolbar} replacement={replacement} replacementTitle={names[shown]} replacementIcon={icon(icons[shown])}/></View>;
 return panel;
}
