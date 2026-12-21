import { getGetVendorQueryKey, getGetPartnerQueryKey } from "@workspace/api-client-react";
import GateSelectField from "@/components/GateSelectField";
import GateMapStaffLocationsCard from "./GateMapStaffLocationsCard";
import { sortGateMapStaff, type StaffSort } from "@/lib/gate-map-staff-sort";
import GateDashboardWorkdayCard from "./GateDashboardWorkdayCard";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import AskVPttButton from "@/components/AskVPttButton";
import GateFormNotice from "./GateFormNotice";
import { getDeviceId } from "@/lib/deviceId";
import { mapCameraAt, mapControlOption, readVoicePageContext, subscribeVoicePageContext, waitForGateMapView, selectMapStaffTarget, expandDeviceStaff, deviceStaffPointId } from "@workspace/gate-booth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import * as Location from "expo-location";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, ScrollView, Text, View, useWindowDimensions } from "react-native";
import MapboxNativeMap from "@/components/MapboxNativeMap";
import type { MapCamera } from "@/components/MapCameraControls";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import SphereBackButton from "@/components/SphereBackButton";
import { useAuth } from "@/hooks/use-auth";
import { pageBack } from "@/lib/page-back";
import { AskVScrollTarget, AskVSection, AskVSurfaceProvider, type AskVSurfaceControl, type AskVSurfaceSection } from "@/lib/askv-page-surface";
import {useBrand} from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";
import { changeOverRequest } from "@/lib/change-over-api";
import { useGateSelection } from "@/lib/gate-selection";
import {
  LAST_COLOR, LIVE_COLOR, SAMPLE_COLOR, askVMapView, liveMapPoints, parseSavedMapView,
  personPosition, personStatus, staffGroups, phoneLocatorLines, watchPresence, type LiveCoverage, type LiveStaff, type SavedMapView,
} from "@/lib/gate-live-map";
import type { EquipmentItem } from "@workspace/api-zod";
import { apiFetch } from "@/lib/api";
import { useEquipmentData } from "@/lib/equipment";
import { gateMapLinkLines, gateMapPhysicalLines, gateMapSiteBoundaryCircles, siteRadiusCircles, type RadiusSite } from "@/lib/gate-map-overlays";
import { gateStyle } from "./GateCard";
import { useGateHeaderActions } from "./GateHeaderActions";
import GatePageNextSteps, { type GatePageWorkflow } from "./GatePageNextSteps";
import DismissibleModal from "@/components/DismissibleModal";
import NativeGateMapPopup from "./NativeGateMapPopup";
import GateMapActivityPanelNative from "./GateMapActivityPanelNative";
import GateMapAdministrationCard, {forwardGeocode} from "./GateMapAdministrationCard";
import GateMapCreateGateNative, { type GateMapGateForm } from "./GateMapCreateGateNative";
import GateMapPinFlyoutNative, { type GateMapPinForm } from "./GateMapPinFlyoutNative";
import GateMapTimeControlNative from "./GateMapTimeControlNative";
import GateMapToolbar, { thinDarkScrollbar } from "./GateMapToolbar";
import GateMapDirectionsNative from "./GateMapDirectionsNative";

const staffVisibilityCache=new Map<string,boolean>();
type Command = { key: number; center?: [number, number]; zoom?: number };
const miles = (a: [number, number], b: { latitude: number; longitude: number }) => {
  const r = Math.PI / 180, x = Math.sin(((b.latitude - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b.latitude * r) * Math.sin(((b.longitude - a[0]) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};

/**
 * The Gate Map as a native screen: the map, the worker's own position and the camera live in the app,
 * so nothing here is lost when iOS reloads an embedded page.
 */
export default function GateLiveMap({ embedded = false, showActivityPanel = true, onFullscreenChange }: { embedded?: boolean; showActivityPanel?: boolean; onFullscreenChange?: (expanded: boolean) => void } = {}) {
  const brand=useBrand();
  const colors = useColors(), { i18n } = useTranslation(), es = !!i18n.language?.startsWith("es");
  const c = (en: string, spanish: string) => (es ? spanish : en);
  const { user, activeMembership, activeMembershipId } = useAuth();
  const routeParams = useLocalSearchParams<{ staffUserId?: string; staffDeviceId?:string; reveal?: string; stationId?: string; equipmentId?: string }>();
  const [mapRequest,setMapRequest]=useState<Record<string,string>|null>(null);
  const params=mapRequest?{...routeParams,staffUserId:undefined,staffDeviceId:undefined,equipmentId:undefined,reveal:undefined,...mapRequest}:routeParams;
  const [cameraCenter,setCameraCenter]=useState<[number,number]|null>(null);
  useEffect(()=>setMapRequest(null),[routeParams.staffUserId,routeParams.staffDeviceId,routeParams.equipmentId,routeParams.reveal]);
  const header = useGateHeaderActions(), rememberedGate = useGateSelection(user, activeMembershipId);
  const { height: windowHeight } = useWindowDimensions();
  // v2: earlier saves recorded satellite as the default; the website opens on dark streets.
  const storageKey = user ? `gate-live-map-v2:${user.id}:${activeMembershipId ?? "none"}` : "";

  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  // "Day of" asks the server for the map as it was at that moment; Live keeps refreshing.
  const [at, setAt] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["gate-live-map", user?.id, activeMembershipId, at],
    enabled: !!user,
    staleTime: 10_000,
    retry: false,
    refetchInterval: focused && !at ? 15000 : false,
    queryFn: () => changeOverRequest<LiveCoverage>("/coverage-map" + (at ? "?at=" + encodeURIComponent(at) : "?phoneMotion=true")),
  });
  const redacted=[401,403].includes((query.error as {status?:number}|null)?.status??0);
  const coverage = useMemo(() => redacted || !query.data ? undefined : {...query.data,staff:expandDeviceStaff(query.data.staff)}, [redacted,query.data]);
  const activeWatches=useQuery({queryKey:["gate-active-watches",user?.id,user?.activeMembershipId,user?.vendorId,user?.partnerId],enabled:!!user&&!at,retry:false,staleTime:4000,refetchInterval:focused&&!at?15000:false,queryFn:()=>changeOverRequest<{watches:{stationId:string;userId:number;name:string;startedAt:string}[]}>("/watches")});
  const company=useQuery({queryKey:user?.vendorId?getGetVendorQueryKey(user.vendorId):getGetPartnerQueryKey(user?.partnerId??0),enabled:!!(user?.vendorId||user?.partnerId),retry:false,staleTime:300000,queryFn:({signal})=>apiFetch<{name:string;logoSquareUrl?:string|null;logoUrl?:string|null;physicalAddress?:string}>(user?.vendorId?`/api/vendors/${user.vendorId}`:`/api/partners/${user?.partnerId}`,{signal})});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer); }, [query.dataUpdatedAt]);

  // What the map remembers: where it was left, its style, and whether the roster was open.
  const [saved, setSaved] = useState<SavedMapView | null>(null);
  const view = useRef<SavedMapView>({ styleKind: "street", listOpen: false });
  useEffect(() => {
    let active = true;
    setSaved(null);
    if (storageKey) void AsyncStorage.getItem(storageKey).catch(() => null).then(raw => { if (active) { view.current = parseSavedMapView(raw); setSaved(view.current); } });
    return () => { active = false; };
  }, [storageKey]);
  const remember = (change: Partial<SavedMapView>) => {
    view.current = { ...view.current, ...change };
    // A camera move is only written down; it must not re-render the map it came from.
    if (!("camera" in change)) setSaved(current => (current ? { ...current, styleKind: view.current.styleKind, listOpen: view.current.listOpen } : current));
    if (storageKey) void AsyncStorage.setItem(storageKey, JSON.stringify(view.current)).catch(() => {});
  };

  // The worker's own dot comes from the phone itself, not from the page or the server.
  const [localDeviceId,setLocalDeviceId] = useState<string>();
  useEffect(()=>{let active=true;void getDeviceId().then(id=>{if(active)setLocalDeviceId(id);}).catch(()=>{});return()=>{active=false;};},[user?.id,activeMembershipId]);
  const [locationAllowed, setLocationAllowed] = useState<boolean | null>(null);
  const [me, setMe] = useState<[number, number] | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      const existing = await Location.getForegroundPermissionsAsync();
      const permission = existing.status === "undetermined" ? await Location.requestForegroundPermissionsAsync() : existing;
      if (active) setLocationAllowed(permission.status === "granted");
    })().catch(() => { if (active) setLocationAllowed(false); });
    return () => { active = false; };
  }, []);

  // The shift card's Site | Gate choice; "All" is kept here because it is not a remembered gate.
  const [picked, setChosen] = useState<{ siteId: number; stationId: string } | null>(null);
  useEffect(() => { setChosen(null); }, [rememberedGate.selection]);
  const chosen = picked ?? rememberedGate.selection ?? null;
  const chosenGate = coverage?.gates.find(gate => gate.id === chosen?.stationId);

  const [callSort, setCallSort] = useState<StaffSort>("nearest");
  const [command, setCommand] = useState<Command>({ key: 0 });
  const [zoomCommand, setZoomCommand] = useState({ sequence: 0, delta: 0 });
  // Drop Gate / Drop Pin: the next tap on the map opens the form for that spot.
  const [dropping, setDropping] = useState<"gate" | "pin" | null>(null);
  const [gateForm, setGateForm] = useState<GateMapGateForm | null>(null);
  const [pinForm, setPinForm] = useState<GateMapPinForm | null>(null);
  const management = useQuery({
    queryKey: ["gate-station-management-sites", user?.id, activeMembershipId],
    enabled: !!user, retry: false, staleTime: 30000,
    queryFn: () => changeOverRequest<{ sites: { id: number; name: string }[] }>("/station-management/sites"),
  });
  const managementSites = management.data?.sites ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const [editGateId,setEditGateId]=useState<string|null>(null);
  const [directionsPoint, setDirectionsPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [popupAnchor, setPopupAnchor] = useState<[number, number] | null>(null);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const [removedPinId, setRemovedPinId] = useState<string | null>(null);
  const [pinChanging, setPinChanging] = useState(false);
  const [pinError, setPinError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [findGateOpen, setFindGateOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const setMapFullscreen = header?.setMapFullscreen;
  const ownsFullscreen = useRef(expanded);
  ownsFullscreen.current = expanded;
  useEffect(() => () => { if (ownsFullscreen.current) setMapFullscreen?.(false); }, [setMapFullscreen]);

  // The website bar's layers, Reveal Staff and Reveal Equipment.
  const [showLinks, setShowLinks] = useState(true), [showSites, setShowSites] = useState(true), [dark, setDark] = useState(true);
  const [staffVisible, setStaffVisible] = useState(true), [revealedStaffIds, setRevealedStaffIds] = useState<number[] | null>(null);
  const staffVisibilityTouched=useRef(false);
  const staffVisibilityKey=`native-map-reveal:${user?.id}:${activeMembershipId}`;
  useEffect(()=>{let active=true;staffVisibilityTouched.current=false;setStaffVisible(staffVisibilityCache.get(staffVisibilityKey)??true);void AsyncStorage.getItem(staffVisibilityKey).then(value=>{if(active&&!staffVisibilityTouched.current){staffVisibilityCache.set(staffVisibilityKey,value!=="hide");setStaffVisible(value!=="hide");}}).catch(()=>{});return()=>{active=false;};},[staffVisibilityKey]);
  const changeStaffVisible=(visible:boolean)=>{staffVisibilityTouched.current=true;staffVisibilityCache.set(staffVisibilityKey,visible);setStaffVisible(visible);void AsyncStorage.setItem(staffVisibilityKey,visible?"show":"hide").catch(()=>{});};
  const [equipmentWanted, setEquipmentWanted] = useState(false), [equipmentVisible, setEquipmentVisible] = useState(false), [equipmentIds, setEquipmentIds] = useState<string[] | null>(null);
  const equipmentQuery = useEquipmentData(equipmentWanted || equipmentVisible);
  const equipment = useMemo(() => (equipmentQuery.data?.equipment ?? []).filter(item => item.profile.trackOnMap && !["retired", "merged"].includes(item.status)), [equipmentQuery.data]);
  const siteRadii = useQuery({
    queryKey: ["map-site-radii", user?.id, activeMembershipId],
    enabled: !!user && showSites, staleTime: 30000, retry: false,
    queryFn: async ({ signal }) => { const data = await apiFetch<RadiusSite[]>("/api/site-locations", { signal }); return Array.isArray(data) ? siteRadiusCircles(data) : []; },
  });
  const gates = coverage?.gates ?? [];
  const siteOwners=useQuery({queryKey:["native-map-site-owners",user?.id,activeMembershipId,gates.map(g=>g.siteId).join(":")],enabled:!!user&&showSites&&gates.length>0,retry:false,staleTime:300000,queryFn:async()=>{
   const sites=await Promise.all([...new Set(gates.map(g=>g.siteId))].map(id=>apiFetch<{id:number;name:string;partnerId:number;isActive:boolean}>(`/api/site-locations/${id}`)));
   const owners=await Promise.all([...new Set(sites.map(site=>site.partnerId).filter(id=>Number.isSafeInteger(id)&&id>0))].map(id=>apiFetch<{id:number;name:string;logoSquareUrl?:string|null;logoUrl?:string|null}>(`/api/partners/${id}`)));
   return sites.map(site=>({...site,owner:owners.find(owner=>owner.id===site.partnerId)}));
  }});
  const routePerson=staffVisible&&!at&&!redacted&&selected?.startsWith("staff:")?coverage?.staff.find(person=>deviceStaffPointId(person)===selected&&person.locationReason!=="sharing_off"):undefined;
  const phoneRoutes=useQuery({queryKey:["native-map-phone-routes",user?.id,activeMembershipId,routePerson?.userId],enabled:!!routePerson&&!routePerson.deviceId,retry:false,gcTime:0,refetchInterval:focused?30000:false,queryFn:()=>changeOverRequest<LiveCoverage>(`/coverage-map?phoneMotion=true&routeUserId=${routePerson!.userId}`)});
  const selectedDrives=routePerson&&!routePerson.deviceId&&!phoneRoutes.isError?phoneRoutes.data?.staff.find(person=>person.userId===routePerson.userId)?.drives??[]:[];
  const lines = useMemo(() => [...(showLinks ? gateMapLinkLines(gates, colors.primary) : []), ...gateMapPhysicalLines(gates, colors.primary),...selectedDrives.filter(drive=>drive.coordinates.length>1).map((drive,index)=>({id:`phone-route:${routePerson?.userId}:${drive.startedAt}`,coordinates:drive.coordinates.map(([longitude,latitude])=>[latitude,longitude] as [number,number]),color:"#22c55e",width:index===0?4:2}))], [gates, showLinks, colors.primary, selectedDrives]);
  const circles = useMemo(() => [...gateMapSiteBoundaryCircles(gates, colors.primary), ...(showSites && Array.isArray(siteRadii.data) ? siteRadii.data : [])], [gates, showSites, siteRadii.data, colors.primary]);

  const equipmentPoints = useMemo(() => (equipmentVisible ? equipment.flatMap(item => item.location && (equipmentIds === null || equipmentIds.includes(item.id))
    ? [{ id: `equipment:${item.id}`, latitude: item.location.latitude, longitude: item.location.longitude, color: item.location.freshness === "last_known" ? "#9ca3af" : colors.primary,
      label: item.profile.equipmentType === "booth" ? "B" : item.profile.equipmentType === "trailer" ? "T" : "E", title: item.name, fullLabel: item.name }] : []) : []), [equipment, equipmentVisible, equipmentIds, colors.primary]);
  const points = useMemo(() => [
    // Like the website, the phone's own marker replaces the server's copy of me.
    ...(coverage ? liveMapPoints(coverage, now, es, colors.primary, showSites) : []).filter(point => !point.id.startsWith("staff:") || (!(!at && me && localDeviceId && point.id === deviceStaffPointId({userId:user?.id ?? 0,deviceId:localDeviceId})) && staffVisible && (revealedStaffIds === null || revealedStaffIds.includes(Number(point.id.split(":")[1]))))),
    ...equipmentPoints,
  ].map(point=>{
    const companyHeader=company.data?.name?{name:company.data.name,logoUrl:company.data.logoSquareUrl??company.data.logoUrl}:undefined;
    if(point.id.startsWith("staff:")){
     const person=coverage?.staff.find(person=>deviceStaffPointId(person)===point.id);
     if(person&&!person.demonstration&&person.locationSource!==null)return {...point,interactiveCaption:true,multilineLabel:true,personColor:"green" as const,companyHeader,fullLabel:phoneLocatorLines({...person,drives:routePerson?.userId===person.userId&&!person.deviceId?selectedDrives:person.drives},now,es).join("\n")};
    }
    if(point.id.startsWith("gate:")){
     const gate=gates.find(gate=>`gate:${gate.id}`===point.id)!;
     const watches=[...(coverage?.duties??[]),...(![401,403].includes((activeWatches.error as {status?:number}|null)?.status??0)?activeWatches.data?.watches??[]:[])];
     const watchStanders=gate.active!==false&&!at?[...new Map(watches.filter(watch=>watch.stationId.trim().toLowerCase()===gate.id.trim().toLowerCase()).map(watch=>[watch.userId,watch])).values()].flatMap(watch=>{const person=coverage?.staff.find(person=>person.userId===watch.userId),name=watch.name??person?.name;return name?[{name,presence:watchPresence(person,gate,now,user?.id,watch.userId)}]:[];}):[];
     const confirmed=user?.vendorId===1054&&gate.siteName.toLowerCase().replace(/[^a-z0-9]/g,"")==="longhornsuperior420"&&["outercircle","innercircle"].includes(gate.name.toLowerCase().replace(/[^a-z0-9]/g,""));
     return {...point,interactiveCaption:true,multilineLabel:true,companyHeader:confirmed?companyHeader:undefined,fullLabel:`${gate.siteName}\n${gate.name} ${gate.active===false?c("Inactive","Inactivo"):c("Active","Activo")}`,watchStanders};
    }
    if(point.id.startsWith("site:")){
     const site=siteOwners.data?.find(site=>`site:${site.id}`===point.id),gate=gates.find(gate=>`site:${gate.siteId}`===point.id);
     return {...point,interactiveCaption:true,multilineLabel:true,fullLabel:`${site?.name??gate?.siteName??point.fullLabel}${site?` ${site.isActive?c("Active","Activo"):c("Inactive","Inactivo")}`:""}`,companyHeader:site?.owner?{name:site.owner.name,logoUrl:site.owner.logoSquareUrl??site.owner.logoUrl}:gate?.partnerName?{name:gate.partnerName}:undefined};
    }
    return point;
  }), [coverage, now, es, colors.primary, showSites, staffVisible, revealedStaffIds, equipmentPoints, me, localDeviceId, user?.id,company.data,siteOwners.data,activeWatches.data,activeWatches.error,selectedDrives,at]);
  const homeAddress=company.data?.physicalAddress?.trim()??"";
  const companyHome=useQuery({queryKey:["native-map-company-home",user?.id,activeMembershipId,user?.vendorId,user?.partnerId,homeAddress],enabled:!!homeAddress&&!saved?.camera&&!me&&!points.length,retry:false,staleTime:Infinity,queryFn:async()=>{const location=await forwardGeocode(homeAddress);return location?[location.longitude,location.latitude] as [number,number]:null;}});
  const deferredCamera=!saved?.camera&&!command.center&&!me&&!points.length&&!companyHome.data;
  const ownPersonColor = coverage?.staff.find(person => person.userId === user?.id)?.compliance?.color ?? "red";
  const fitPoints = useMemo(() => {
    if (equipmentVisible && equipmentIds !== null) return equipmentPoints;
    if (revealedStaffIds !== null) return points.filter(point => point.id.startsWith("staff:"));
    return me ? [...points, { id: "me", latitude: me[1], longitude: me[0] }] : points;
  }, [points, me, equipmentPoints, equipmentVisible, equipmentIds, revealedStaffIds]);
  // The camera moves only when the person asks: a refresh never changes the command.
  const flyTo = (center: [number, number]) => setCommand(current => ({ key: current.key + 1, center, zoom: Math.max(15, view.current.camera?.zoom ?? 15) }));
  const focusPoint = (id: string) => {
    setDirectionsPoint(null);
    setSelected(id);
    const point = points.find(item => item.id === id) ?? (/^staff:\d+$/.test(id) ? points.find(item => item.id.startsWith(id + ":device:")) : undefined);
    if (point && point.id !== id) setSelected(point.id);
    if (point) flyTo([point.longitude, point.latitude]);
  };
  const fitAll = () => { setSelected(null); setCommand(current => ({ key: current.key + 1 })); };
  const revealStaff = (people: LiveStaff[]) => {
    if (!people.length) return;
    changeStaffVisible(true); setEquipmentIds(null); setRevealedStaffIds(people.map(person => person.userId));
    const only = people.length === 1 ? personPosition(people[0]) : null;
    if (only) { setSelected(deviceStaffPointId(people[0])); flyTo([only.longitude, only.latitude]); } else fitAll();
  };
  const revealEquipment = (items: EquipmentItem[]) => {
    const located = items.filter(item => item.location);
    if (!located.length) return;
    setEquipmentVisible(true); setRevealedStaffIds(null); setEquipmentIds(located.map(item => item.id));
    if (located.length === 1) { setSelected(`equipment:${located[0].id}`); flyTo([located[0].location!.longitude, located[0].location!.latitude]); } else fitAll();
  };

  // The map draws before the data; with no remembered view, the first data frames everyone once.
  const framedData = useRef(false);
  useEffect(() => {
    if (params.staffUserId || params.stationId || params.equipmentId || !saved || !gates.some(gate=>typeof gate.latitude==="number"&&typeof gate.longitude==="number"||typeof gate.siteLatitude==="number"&&typeof gate.siteLongitude==="number") || framedData.current) return;
    framedData.current = true;
    // Late coverage must not replace a camera command the worker already chose.
    setCommand(current => current.key === 0 ? { key: 1 } : current);
  }, [saved, points.length,gates,params.staffUserId,params.stationId,params.equipmentId]);

  // With nothing else to show and no remembered view, the first fix frames the worker instead of an empty country.
  const framedOnMe = useRef(false);
  useEffect(() => {
    if (!saved || saved.camera || !coverage || points.length || !me || framedOnMe.current) return;
    framedOnMe.current = true;
    flyTo(me);
  }, [saved, coverage, points.length, me]);

  // AskV asks for a person through the route; she is told only what the map really shows.
  const staffRequest = askVMapView(params, coverage, query.isError && !coverage, person => staffVisible && points.some(point => point.id === deviceStaffPointId(person)) && (!params.staffUserId || selected === deviceStaffPointId(person) && mapCameraAt(cameraCenter,personPosition(person))));
  const equipmentTarget=params.equipmentId?`equipment:${params.equipmentId}`:params.reveal==="equipment"?"equipment":"";
  const equipmentMatches=equipment.filter(item=>(!params.equipmentId||item.id===params.equipmentId)&&item.location);
  const requested=staffRequest??(equipmentTarget?{target:equipmentTarget,state:equipmentQuery.isError?"error" as const:!equipmentQuery.data?"loading" as const:at||!equipmentMatches.length?"unavailable" as const:equipmentVisible&&(!params.equipmentId||selected===equipmentTarget&&mapCameraAt(cameraCenter,equipmentMatches[0].location))?"displayed" as const:"loading" as const}:undefined);
  const requestedView = useRef(requested);
  requestedView.current = requested;
  const scrollRef = useRef<ScrollView>(null), mapY = useRef(0);
  const handledRequest = useRef("");
  useEffect(() => {
    const request = params.staffUserId ? `staff:${params.staffUserId}${params.staffDeviceId?":device:"+encodeURIComponent(params.staffDeviceId):""}` : params.reveal === "staff" ? "staff" : params.stationId ? `gate:${params.stationId}` : "";
    const scopedRequest = `${user?.id}:${activeMembershipId}:${request}`;
    if (!coverage || !request || handledRequest.current === scopedRequest) return;
    if (params.staffUserId) {
      const person = selectMapStaffTarget(coverage.staff, Number(params.staffUserId), item => (!params.staffDeviceId||item.deviceId===params.staffDeviceId)&&!!personPosition(item));
      if (!person) return;
      revealStaff([person]);
    } else if (request === "staff") {
      const located = coverage.staff.filter(person => personPosition(person));
      if (!located.length) return;
      revealStaff(located); remember({ listOpen: true });
    } else focusPoint(request);
    handledRequest.current = scopedRequest;
  }, [coverage, params.staffUserId, params.reveal, params.stationId, params.staffDeviceId, user?.id, activeMembershipId]);
  const handledEquipment = useRef("");
  useEffect(() => {
    const request = params.equipmentId ? `equipment:${params.equipmentId}` : params.reveal === "equipment" ? "equipment" : "";
    if (!request || handledEquipment.current === request) return;
    setEquipmentWanted(true);
    if (!equipmentQuery.data) return;
    handledEquipment.current = request;
    if (request === "equipment") { setEquipmentVisible(true); setEquipmentIds(null); return; }
    const item = equipment.find(row => row.id === params.equipmentId);
    if (item) revealEquipment([item]);
  }, [params.equipmentId, params.reveal, equipmentQuery.data, equipment]);

  if (!user) return null;
  const selectedPerson = selected?.startsWith("staff:") ? coverage?.staff.find(person => deviceStaffPointId(person) === selected) : undefined;
  const selectedGate = selected?.startsWith("gate:") ? coverage?.gates.find(gate => `gate:${gate.id}` === selected) : undefined;
  const selectedPoint = points.find(point => point.id === selected);
  const selectedPin = coverage?.pins?.find(pin => `pin:${pin.id}` === selected);
  const popupPoint = selectedPin ?? directionsPoint;
  const popupWidth = Math.min(280, Math.max(0, mapSize.width - 16));
  const popupPosition = popupAnchor && popupWidth > 0 && mapSize.height > 0
    ? { width: popupWidth, left: Math.max(8, Math.min(mapSize.width - popupWidth - 8, popupAnchor[0] - popupWidth / 2)), top: Math.max(8, Math.min(mapSize.height - 140, popupAnchor[1] - 112)) }
    : { left: 8, right: 8, bottom: 8 };
  const directions = (latitude: number, longitude: number) => void Linking.openURL(`http://maps.apple.com/?daddr=${latitude},${longitude}`);
  const dot = (person: LiveStaff) => ({ live: LIVE_COLOR, last: LAST_COLOR, sample: SAMPLE_COLOR, none: "#6b7280" })[personPosition(person)?.kind ?? "none"];
  const action = (label: string, onPress: () => void) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ paddingHorizontal: 12, minHeight: 36, borderRadius: 18, borderWidth: 1.5, borderColor: colors.primary, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: colors.primary, fontSize: 13, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
  const stale = query.isError && !!coverage;
  const pinSites = gates.length ? [...new Map(gates.map(gate => [gate.siteId, { id: gate.siteId, name: gate.siteName }])).values()] : managementSites;
  const preferredSite = (ids: number[]) => (chosen?.siteId && ids.includes(chosen.siteId) ? chosen.siteId : ids[0] ?? 0);
  const openGateForm = (latitude: number, longitude: number) => setGateForm({ latitude, longitude, siteId: preferredSite(managementSites.map(site => site.id)), sites: managementSites,
    gates: gates.map(gate => ({ id: gate.id, name: gate.name, siteId: gate.siteId })) });
  const openPinForm = (latitude: number, longitude: number) => {
    setDirectionsPoint(null);
    setPinForm({ pin: null, latitude, longitude, siteId: preferredSite(pinSites.map(site => site.id)), sites: pinSites });
  };
  const openDirections = (latitude: number, longitude: number) => {
    if (dropping) return;
    setSelected(null);
    setPopupAnchor(null);
    setDirectionsPoint({ latitude, longitude });
  };
  async function changePinRemoval(id: string, removed: boolean) {
    if (pinChanging) return;
    setPinChanging(true);
    setPinError("");
    try {
      await changeOverRequest(`/map-pins/${id}/removal`, { removed });
      setSelected(current => removed ? current === `pin:${id}` ? null : current : `pin:${id}`);
      setRemovedPinId(removed ? id : null);
      await query.refetch();
    } catch (error) {
      setPinError(error instanceof Error ? error.message : c("Pin could not be changed", "No se pudo cambiar el pin"));
    } finally {
      setPinChanging(false);
    }
  }
  const mapLongPress = (latitude: number, longitude: number) => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    if (dropping === "gate" && !at) { setDropping(null); openGateForm(latitude, longitude); return; }
    if (dropping === "pin" && pinSites.length && !at) { setDropping(null); openPinForm(latitude, longitude); return; }
    openDirections(latitude, longitude);
  };

  // What Ask V reads and can work on this screen; every action below is the same one the screen's own control runs.
  const onSelection = (siteId: number, stationId: string) => {
    if (!stationId) { setChosen({ siteId: 0, stationId: "" }); setRevealedStaffIds(null); setEquipmentIds(null); fitAll(); return; }
    setChosen({ siteId, stationId }); rememberedGate.save(siteId, stationId); focusPoint(`gate:${stationId}`);
  };
  const toggleExpanded = (next = !expanded) => { setExpanded(next); onFullscreenChange?.(next); setMapFullscreen?.(next); };
  const onOff = (on: boolean) => (on ? "on" : "off");
  const toggle = (id: string, label: string, on: boolean, set: (next: boolean) => void, disabled?: boolean): AskVSurfaceControl =>
    ({ id, label, kind: "toggle", value: onOff(on), disabled, run: value => { set(value === undefined ? !on : value === "on"); return true; } });
  const button = (id: string, label: string, run: () => void, disabled?: boolean): AskVSurfaceControl => ({ id, label, kind: "button", disabled, run: () => { run(); return true; } });
  const parsePlace = (value?: string): [number, number] | string => {
    const match = value?.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (!match) return "Send the spot as \"latitude,longitude\".";
    const latitude = Number(match[1]), longitude = Number(match[2]);
    return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? [latitude, longitude] : "That latitude or longitude is out of range.";
  };
  const onWatch = (gateId: string) => (coverage?.staff ?? []).filter(person => coverage?.duties.some(duty => duty.stationId === gateId && duty.userId === person.userId)).map(person => person.name);
  const gateOption = (gate: { siteName: string; name: string }) => `${gate.siteName} | ${gate.name}`;
  const mappedGates = gates.filter(gate => points.some(point => point.id === `gate:${gate.id}`));
  const pointName = (point: { id: string; title: string; fullLabel?: string }) => {
    const kind = point.id.split(":")[0];
    const person = kind === "staff" ? coverage?.staff.find(row => `staff:${row.userId}` === point.id) : undefined;
    return `${person?.name || point.fullLabel || point.title} (${({ staff: "person", gate: "gate", site: "site", pin: "pin", equipment: "equipment", vehicle: "vehicle" } as Record<string, string>)[kind] ?? kind})`;
  };
  const ownRecord = coverage?.staff.find(person => person.userId === user?.id);
  const away = (point: { latitude: number; longitude: number }) => (me ? ` · ${miles(me, point).toFixed(1)} mi from you (straight line)` : "");
  // "Take me to that gate": center it and bring the map into view, the same as choosing it on the map.
  const showOnMap = (id: string) => {
    if (!expanded) scrollRef.current?.scrollTo({ y: Math.max(0, mapY.current - 8), animated: true });
    focusPoint(id);
  };
  const siteNames = [...new Set(gates.map(gate => gate.siteName))];
  const peopleAtSite = (siteName: string) => {
    const gateIds = new Set(gates.filter(gate => gate.siteName === siteName).map(gate => gate.id));
    return (coverage?.staff ?? []).filter(person => personPosition(person) && (coverage?.duties.some(duty => duty.userId === person.userId && gateIds.has(duty.stationId)) || person.assignment.startsWith(siteName + " |")));
  };
  const workdaySection = (): AskVSurfaceSection => ({
    id: "workday", title: "Workday", lines: [
      `Site | Gate: ${chosenGate ? gateOption(chosenGate) : "All gates"}`,
      ...(ownRecord ? [`Your shift: ${ownRecord.onShift ? "on shift" : "off shift"}`, `Your On Call: ${ownRecord.onCall ? "on call" : "not on call"}`] : []),
      "Shift and On Call are changed with set_my_shift_status and set_my_on_call_status after the user confirms.",
    ], controls: [
      { id: "site-gate", label: "Site | Gate", kind: "choice", value: chosenGate ? gateOption(chosenGate) : "All gates", options: ["All gates", ...gates.map(gateOption)], run: value => {
        const gate = gates.find(row => gateOption(row) === value);
        onSelection(gate?.siteId ?? 0, gate?.id ?? "");
        return true;
      } },
      { id: "shift", label: "Shift", kind: "toggle", value: onOff(!!ownRecord?.onShift), run: () => "Use set_my_shift_status with the user's confirmation to start or end the shift." },
      { id: "on-call", label: "On Call", kind: "toggle", value: onOff(!!ownRecord?.onCall), run: () => "Use set_my_on_call_status with the user's confirmation to change On Call." },
    ],
  });
  const mapSection = (): AskVSurfaceSection => {
    const styleName = saved?.styleKind === "satellite" ? "Satellite" : dark ? "Dark streets" : "Streets";
    const detail = selectedPerson ? [`Selected person: ${selectedPerson.name}${selectedPerson.userId === user?.id ? " (you)" : ""} · ${selectedPerson.assignment} · ${personStatus(selectedPerson, now, es)}`]
      : selectedGate ? [`Selected gate: ${selectedGate.name} · ${selectedGate.siteName} · ${onWatch(selectedGate.id).length ? "On watch: " + onWatch(selectedGate.id).join(", ") : "No one on watch"}`]
      : selectedPoint ? [`Selected: ${pointName(selectedPoint)}`] : [];
    return {
      id: "map", title: "Map", lines: [
        at ? `Viewing the map as it was at ${at}` : "Live map",
        ...(stale ? ["Reconnecting · showing the last update"] : []),
        ...(query.isError && !coverage ? [`The map could not be loaded: ${query.error?.message ?? ""}`] : []),
        ...(!coverage && !query.isError ? ["Loading…"] : []),
        `Map style: ${styleName} · Links ${showLinks ? "shown" : "hidden"} · Site locations ${showSites ? "shown" : "hidden"}`,
        !staffVisible ? "Staff markers hidden" : revealedStaffIds ? `Staff markers: only ${(coverage?.staff ?? []).filter(person => revealedStaffIds.includes(person.userId)).map(person => person.name).join(", ")}` : "Staff markers: everyone sharing a location",
        !equipmentVisible ? "Equipment markers hidden" : equipmentIds ? `Equipment markers: only ${equipment.filter(item => equipmentIds.includes(item.id)).map(item => item.name).join(", ")}` : "Equipment markers: all tracked equipment",
        ...(dropping === "gate" ? ["Drop Gate is on: the next tap places a gate"] : dropping === "pin" ? ["Drop Pin is on: the next tap places a pin"] : []),
        locationAllowed === false ? "Your location is off for VNDRLY Gate" : locationAllowed && !me ? "Finding your location…" : me ? "Your location is shown" : "",
        ...(expanded ? ["Full map is open; the other cards are hidden"] : []),
        ...(coverage && !points.length ? ["No gate has a saved position and no one is sharing a location yet."] : []),
        ...gates.map(gate => `Gate ${gateOption(gate)}${gate.active === false ? " · inactive" : ""} · ${onWatch(gate.id).length ? "On watch: " + onWatch(gate.id).join(", ") : "No one on watch"}${gate.latitude == null || gate.longitude == null ? " · no saved position" : away({ latitude: gate.latitude, longitude: gate.longitude })}`),
        ...points.filter(point => !point.id.startsWith("gate:")).map(point => `Marker: ${pointName(point)}${point.id.startsWith("staff:") ? " · " + personStatus(coverage!.staff.find(person => deviceStaffPointId(person) === point.id)!, now, es) : ""}${away(point)}`),
        ...siteNames.map(siteName => `People at ${siteName} (on watch or assigned, with a map position): ${peopleAtSite(siteName).map(person => person.name).join(", ") || "none"}`),
        ...(me ? [] : ["Distances from you are unavailable until your location is found."]),
        ...detail,
        ...(me && selectedPoint ? [`${miles(me, selectedPoint).toFixed(1)} mi from you · straight line`] : []),
      ].filter(Boolean),
      controls: [
        {id:"reveal-person",label:"Reveal and focus an authorized staff report",kind:"choice",options:(coverage?.staff??[]).filter(person=>personPosition(person)).map(person=>mapControlOption(person.name,deviceStaffPointId(person))),run:value=>{
          const matches=(coverage?.staff??[]).filter(person=>personPosition(person)&&mapControlOption(person.name,deviceStaffPointId(person))===value);
          if(matches.length!==1)return "Choose one exact authorized staff/device report.";
          const person=matches[0],request={staffUserId:String(person.userId),...(person.deviceId?{staffDeviceId:person.deviceId}:{})};setMapRequest(request);
          return waitForGateMapView(`/gate/map?${new URLSearchParams(request)}`,()=>readVoicePageContext(embedded?"/gate":"/gate/map"),subscribeVoicePageContext);
        }},
        {id:"reveal-equipment",label:"Reveal and focus tracked equipment",kind:"choice",options:equipment.filter(item=>item.location).map(item=>mapControlOption(item.name,item.id)),run:value=>{
          const matches=equipment.filter(item=>item.location&&mapControlOption(item.name,item.id)===value);if(matches.length!==1)return "Choose one exact tracked equipment report.";
          const request={equipmentId:matches[0].id};setMapRequest(request);return waitForGateMapView(`/gate/map?${new URLSearchParams(request)}`,()=>readVoicePageContext(embedded?"/gate":"/gate/map"),subscribeVoicePageContext);
        }},
        { id: "select-marker", label: "Show a marker's details", kind: "choice", value: selectedPoint ? pointName(selectedPoint) : undefined, options: points.map(pointName), run: value => {
          const point = points.find(row => pointName(row) === value);
          if (point) focusPoint(point.id);
          return true;
        } },
        { id: "show-gate", label: "Take me to a gate on the map", kind: "choice", options: gates.filter(gate => points.some(point => point.id === `gate:${gate.id}`)).map(gateOption), run: value => {
          const gate = gates.find(row => gateOption(row) === value);
          if (gate) showOnMap(`gate:${gate.id}`);
          return true;
        } },
        { id: "directions-to", label: "Get directions to a marker (opens Apple Maps)", kind: "choice", options: points.map(pointName), run: value => {
          const point = points.find(row => pointName(row) === value);
          if (point) { showOnMap(point.id); directions(point.latitude, point.longitude); }
          return true;
        } },
        { id: "show-site-people", label: "Show who is at a site on the map", kind: "choice", options: siteNames, run: value => {
          const people = value ? peopleAtSite(value) : [];
          if (!people.length) return `No one at ${value} has a map position right now.`;
          if (!expanded) scrollRef.current?.scrollTo({ y: Math.max(0, mapY.current - 8), animated: true });
          revealStaff(people);
          return true;
        } },
        button("close-details", "Close details", () => setSelected(null), !selected),
        button("call-selected", "Call", () => void Linking.openURL(`tel:${selectedPerson!.phone!.replace(/[^+0-9]/g, "")}`), !selectedPerson?.phone),
        button("text-selected", "Text", () => void Linking.openURL(`sms:${selectedPerson!.phone!.replace(/[^+0-9]/g, "")}`), !selectedPerson?.phone),
        button("directions-selected", "Directions", () => directions(selectedPoint!.latitude, selectedPoint!.longitude), !selectedPoint),
        button("open-selected-gate", "Open Gate", () => { rememberedGate.save(selectedGate!.siteId, selectedGate!.id); router.push("/gate"); }, !selectedGate),
        { id: "map-style", label: "Map style", kind: "choice", value: styleName, options: ["Dark streets", "Streets", "Satellite"], run: value => {
          remember({ styleKind: value === "Satellite" ? "satellite" : "street" });
          if (value !== "Satellite") setDark(value === "Dark streets");
          return true;
        }, disabled: !saved },
        toggle("links", "Links", showLinks, setShowLinks),
        toggle("site-locations", "Site locations", showSites, setShowSites),
        toggle("satellite", "Satellite", saved?.styleKind === "satellite", on => remember({ styleKind: on ? "satellite" : "street" }), !saved),
        toggle("dark-mode", "Dark mode", dark, setDark),
        toggle("staff-markers", "Staff markers", staffVisible, on => { if (on) setRevealedStaffIds(null); setStaffVisible(on); }),
        toggle("equipment-markers", "Equipment markers", equipmentVisible, on => { setEquipmentVisible(on); setEquipmentIds(null); }),
        toggle("full-map", "Full map", expanded, toggleExpanded),
        button("center-on-me", "Center on me", () => { if (me) flyTo(me); else if (locationAllowed === false) void Linking.openSettings(); }),
        button("fit-everyone", "Fit everyone", () => { setRevealedStaffIds(null); setEquipmentIds(null); fitAll(); }),
        button("zoom-in", "Zoom in", () => setZoomCommand(current => ({ sequence: current.sequence + 1, delta: 1 }))),
        button("zoom-out", "Zoom out", () => setZoomCommand(current => ({ sequence: current.sequence + 1, delta: -1 }))),
        toggle("drop-gate", "Drop Gate", dropping === "gate", on => { setSelected(null); setDirectionsPoint(null); setDropping(on ? "gate" : null); }, !!at),
        toggle("drop-pin", "Drop Pin", dropping === "pin", on => { setSelected(null); setDirectionsPoint(null); setDropping(on ? "pin" : null); }, !!at || !pinSites.length),
        button("cancel-drop", "Cancel drop", () => setDropping(null), !dropping),
        { id: "place-gate", label: "Create a gate at latitude,longitude (opens the Create Gate form)", kind: "text", disabled: !!at, run: value => {
          const place = parsePlace(value);
          if (typeof place === "string") return place;
          setDropping(null); openGateForm(place[0], place[1]); return true;
        } },
        { id: "place-pin", label: "Drop a pin at latitude,longitude (opens the pin form)", kind: "text", disabled: !!at || !pinSites.length, run: value => {
          const place = parsePlace(value);
          if (typeof place === "string") return place;
          setDropping(null); setPinForm({ pin: null, latitude: place[0], longitude: place[1], siteId: preferredSite(pinSites.map(site => site.id)), sites: pinSites }); return true;
        } },
        button("open-location-settings", "Open location Settings", () => void Linking.openSettings(), locationAllowed !== false),
        button("retry-map", "Try again", () => void query.refetch(), !(query.isError && !coverage)),
      ],
    };
  };

  const step = (id: string, en: string, spanish: string, promptEn = en, promptEs = spanish): GatePageWorkflow => ({ id, title: c(en, spanish), prompt: c(promptEn, promptEs) });
  const pageWorkflows: GatePageWorkflow[] = [
    step("map-show-gate", "Take me to a gate on the map", "Llévame a un acceso en el mapa"),
    step("map-who-on-site", "Show who is on site", "Mostrar quién está en el sitio", "Who is on site right now? Show them on the map.", "¿Quién está en el sitio ahora? Muéstralos en el mapa."),
    step("map-how-far", "How far is a gate or person from me?", "¿A qué distancia está un acceso o una persona?"),
    step("map-directions", "Get directions to a gate or person", "Indicaciones a un acceso o una persona"),
    step("gate-staff-visibility", "Reveal staff on the map", "Mostrar personal en el mapa"),
    step("map-equipment", "Reveal equipment on the map", "Mostrar equipos en el mapa"),
    step("map-earlier-time", "Show the map at an earlier time", "Mostrar el mapa en una hora anterior"),
    step("gate-map-and-log", "Read the Gate map and log", "Leer el mapa y el registro del acceso", "Guide me through the Gate map and log", "Guíame por el mapa y el registro del acceso"),
    ...(!at && pinSites.length ? [step("map-drop-pin", "Drop a pin", "Agregar un pin", "Help me drop a pin on the map", "Ayúdame a agregar un pin en el mapa")] : []),
    ...(managementSites.length ? [
      step("gate-station-create", "Create a gate", "Crear un acceso", "Guide me to create a gate", "Guíame para crear un acceso"),
      step("gate-station-edit", "Edit or move a gate", "Editar o mover un acceso", "Guide me to edit or move a gate", "Guíame para editar o mover un acceso"),
      step("gate-station-remove", "Remove a gate", "Retirar un acceso", "Guide me to remove a gate from active use", "Guíame para retirar un acceso del uso activo"),
    ] : []),
  ];

  return (
    <AskVSurfaceProvider path={embedded ? "/gate" : "/gate/map"} controlPaths={embedded ? ["/gate", "/site-security", "/work-hub/site-security"] : ["/gate-map", "/gate/map"]} title="Gate Map" scroll={scrollRef}
      base={() => (requestedView.current ? { mapView: requestedView.current } : {})}
      beforeScroll={() => { if (!expanded) return false; toggleExpanded(false); return true; }}>
    <AskVSection read={() => ({ id: "page", title: "Gate Map", lines: [], controls: [button("back", "Back", () => pageBack())] })} />
    <AskVSection read={workdaySection} />
    <AskVSection read={mapSection} />
    <View testID="gate-live-map" style={{ flex: 1, ...(expanded ? null : { paddingBottom: 10, paddingTop: embedded ? 0 : iosPageLayout ? SCREEN_TOP_GAP : 10, paddingHorizontal: 2, gap: 12 }) }}>
      {!expanded && !embedded && <GatePageNextSteps workflows={pageWorkflows} />}

      {!embedded && !expanded && <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <SphereBackButton onPress={() => pageBack()} size={40} accessibilityLabel={c("Back", "Atrás")} testID="gate-map-page-back" />
        <Feather name="map-pin" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.text, fontSize: embedded ? 17 : 20, lineHeight: embedded ? 22 : undefined, fontWeight: "700", fontFamily: "Inter_700Bold" }}>{c("Gate Map", "Mapa de accesos")}</Text>
        {iosPageLayout ? <View style={{ flexShrink: 0 }}><AskVPttButton logo testID="gate-map-askv" /></View> : null}
      </View>}

      <ScrollView ref={scrollRef} testID="gate-live-map-scroll" scrollEnabled={!expanded} style={[{ flex: 1 }, thinDarkScrollbar]} indicatorStyle="black" contentContainerStyle={expanded ? { flex: 1 } : { flexGrow: 1, gap: 12, paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
      {!embedded && !expanded && (
        <AskVScrollTarget id="workday" title="Workday">
          <GateDashboardWorkdayCard siteId={chosen?.siteId ?? 0} stationId={chosen?.stationId ?? ""} gateName={chosenGate?.name ?? ""} onSelection={onSelection} />
        </AskVScrollTarget>
      )}

      <AskVScrollTarget id="map" title="Map" style={expanded ? { flex: 1 } : undefined} onY={y => { mapY.current = y; }}>
      <View testID="gate-live-map-card" style={expanded ? { flex: 1, backgroundColor: "#242426" } : { gap: 12, paddingTop: 6, paddingBottom: 8, paddingHorizontal: 6, borderWidth: 2, borderColor: colors.primary, borderRadius: 14, backgroundColor: "#242426" }}>
      <View style={expanded ? { flex: 1 } : { height: (Math.max(380, windowHeight * 0.62) - 32) * 1.2, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1 }}>
          {expanded ? <GateMapTimeControlNative instant={at} onChange={value => { setAt(value); setSelected(null); setDirectionsPoint(null); }} liveConnected={!!coverage && !query.isError}
            onRefresh={() => void query.refetch({cancelRefetch:false})} refreshing={!!query.isFetching} es={es} primary={colors.primary} hideRefresh /> : <View testID="gate-map-title-row" style={{flexDirection:"row",alignItems:"center",gap:8}}><Feather name="map-pin" size={20} color={colors.primary}/><Text accessibilityRole="header" style={{flex:1,color:"#ececec",fontFamily:"Inter_700Bold",fontSize:17,lineHeight:22,fontWeight:"700"}}>{c("Map","Mapa")}</Text><SphereBackButton size={33} appearance="askv" accessibilityLabel={c("Refresh","Actualizar")} overlay={<Feather name="refresh-cw" size={16.5} color="#fff"/>} onPress={()=>void query.refetch({cancelRefetch:false})}/></View>}
        </View>
        {<>
        {embedded && !expanded && <SphereBackButton
          size={33}
          appearance="askv"
          accessibilityLabel={adminOpen ? c("Close administrative functions", "Cerrar funciones administrativas") : c("Administrative functions", "Funciones administrativas")}
          style={{ width: 33, height: 33, minWidth: 33, minHeight: 33, maxWidth: 33, maxHeight: 33, flexShrink: 0, padding: 0, borderWidth: 0, marginLeft: 0 }}
          overlay={<Feather name="settings" size={16.5} color="#fff" />}
          onPress={() => { if (expanded) toggleExpanded(false); setAdminOpen(open => !open); }}
        />}
        </>}
        {expanded && <View style={{width:"42%",maxWidth:480,minWidth:180,marginLeft:"auto",paddingRight:8}}><GateSelectField testID="fullscreen-map-gate" label={c("Site | Gate","Sitio | Acceso")} value={chosenGate?.id??""} options={[{value:"",label:c("All gates","Todos los accesos")},...gates.map(gate=>({value:gate.id,label:gateOption(gate)}))]} onChange={id=>{const gate=gates.find(gate=>gate.id===id);onSelection(gate?.siteId??0,id);}} /></View>}
      </View>
      {!expanded && <View testID="gate-map-selector-row" style={{marginTop:-10}}><GateSelectField label={c("Site | Gate","Sitio | Acceso")} value={chosenGate?.id??""} options={[{value:"",label:c("All gates","Todos los accesos")},...gates.map(gate=>({value:gate.id,label:gateOption(gate)}))]} onChange={id=>{const gate=gates.find(gate=>gate.id===id);onSelection(gate?.siteId??0,id);}} /></View>}
      {!expanded && <View testID="gate-map-time-row"><GateMapTimeControlNative instant={at} onChange={value=>{setAt(value);setSelected(null);setDirectionsPoint(null);}} liveConnected={!!coverage&&!query.isError} onRefresh={()=>void query.refetch({cancelRefetch:false})} refreshing={!!query.isFetching} es={es} primary={colors.primary} hideRefresh /></View>}
      <View onLayout={event => { const { width, height } = event.nativeEvent.layout; setMapSize({ width, height }); }} style={{ flex: 1, minHeight: 180, borderRadius: expanded ? 0 : 12, overflow: "hidden" }}>
        {saved && (
          <>
            <MapboxNativeMap controls showControls={false} borderless={expanded} height="100%" points={points} fitPoints={fitPoints} lines={lines} circles={circles} selectedPointId={selected}
              styleKind={saved.styleKind === "street" ? (dark ? "dark" : "street") : "satellite"} initialCamera={saved.camera} deferInitialCamera={deferredCamera} center={command.center??(!saved.camera&&!points.length?me??companyHome.data??undefined:undefined)} zoom={command.zoom ?? 15} viewKey={String(command.key)} cameraAnimationDuration={600}
              userLocation={!at && locationAllowed === true && !points.some(point=>point.id===`staff:${user?.id}`) && coverage?.staff.find(person=>person.userId===user?.id)?.locationReason!=="sharing_off"} userPersonColor={ownPersonColor} onUserLocation={setMe} onCameraIdle={(camera: MapCamera) => {remember({ camera });setCameraCenter(previous=>previous?.[0]===camera.center[0]&&previous?.[1]===camera.center[1]?previous:camera.center);}}
              onPointPress={id => { setDirectionsPoint(null); setPopupAnchor(null); setSelected(id); }} zoomCommand={zoomCommand}
              onMapLongPress={mapLongPress} anchorCoordinate={popupPoint ? [popupPoint.longitude, popupPoint.latitude] : undefined}
              onAnchorPosition={(x, y) => setPopupAnchor([x, y])} />
            <GateMapToolbar es={es} primary={colors.primary} now={now}
              showLinks={showLinks} onToggleLinks={() => setShowLinks(value => !value)}
              showSites={showSites} onToggleSites={() => setShowSites(value => !value)}
              satellite={saved.styleKind === "satellite"} onToggleSatellite={() => remember({ styleKind: saved.styleKind === "satellite" ? "street" : "satellite" })}
              dark={dark} onToggleDark={() => setDark(value => !value)}
              staff={coverage?.staff ?? []} staffVisible={staffVisible} onRevealStaff={revealStaff}
              onToggleStaff={() => { if (!staffVisible) setRevealedStaffIds(null); changeStaffVisible(!staffVisible); }}
              equipment={equipment} equipmentVisible={equipmentVisible} equipmentError={equipmentQuery.isError ? equipmentQuery.error?.message : undefined}
              onRetryEquipment={() => void equipmentQuery.refetch()} onEquipmentOpen={() => setEquipmentWanted(true)} onRevealEquipment={revealEquipment}
              onToggleEquipment={() => { setEquipmentVisible(!equipmentVisible); setEquipmentIds(null); }}
              onCenterMe={() => { if (me) flyTo(me); else if (locationAllowed === false) void Linking.openSettings(); }}
              onFit={() => { setRevealedStaffIds(null); setEquipmentIds(null); fitAll(); }}
              expanded={expanded} onToggleExpanded={() => toggleExpanded()}
              canDropGate={true} droppingGate={dropping === "gate"} onDropGate={() => { setSelected(null); setDirectionsPoint(null); setDropping(value => (value === "gate" ? null : "gate")); }}
              canDropPin={!at && pinSites.length > 0} droppingPin={dropping === "pin"} onDropPin={() => { setSelected(null); setDirectionsPoint(null); setDropping(value => (value === "pin" ? null : "pin")); }}
              onZoom={delta => setZoomCommand(current => ({ sequence: current.sequence + 1, delta }))} />
            {dropping && (
              <View accessibilityRole="alert" style={{ position: "absolute", top: 50, left: 10, right: 52, flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderRadius: 10, backgroundColor: "#202428ee" }}>
                <Text style={[gateStyle.muted, { flex: 1 }]}>{dropping === "gate" ? c("Press and hold to place the gate. You can still pan and zoom.", "Mantenga presionado para colocar el acceso. Puede mover y ampliar el mapa.") : c("Press and hold the map to place your pin.", "Mantenga presionado el mapa para ubicar el pin.")}</Text>
                <Pressable accessibilityRole="button" onPress={() => setDropping(null)} style={{ minHeight: 28, justifyContent: "center" }}><Text style={{ color: colors.primary, fontWeight: "700" }}>{c("Cancel", "Cancelar")}</Text></Pressable>
              </View>
            )}
            {!embedded && locationAllowed === false && (
              <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} style={{ position: "absolute", top: 62, left: 10, right: 52, padding: 10, borderRadius: 10, backgroundColor: "#202428ee" }}>
                <Text style={gateStyle.muted}>{c("Location is off for VNDRLY Gate, so your own position cannot be shown. Tap to open Settings.", "La ubicación está desactivada para VNDRLY Gate; no se puede mostrar su posición. Toque para abrir Ajustes.")}</Text>
              </Pressable>
            )}
            {query.isError && !coverage && (
              <View style={[gateStyle.card, { position: "absolute", left: 8, right: 8, bottom: 8, borderColor: colors.primary }]}>
                <GateFormNotice message={c("Live map records could not be loaded. Try again.", "No se pudieron cargar los registros del mapa. Inténtalo de nuevo.")} />
                <View style={{ flexDirection: "row", gap: 8 }}>{action(c("Try again", "Reintentar"), () => void query.refetch())}</View>
              </View>
            )}
            {coverage && !points.length && <></>}
            {popupPoint && (
              <View style={[gateStyle.card, { position: "absolute", borderColor: colors.primary }, popupPosition]}>
                {selectedPin && <Text style={gateStyle.title}>{selectedPin.label}</Text>}
                <GateMapDirectionsNative point={popupPoint} origin={me} primary={colors.primary} es={es}
                  onSave={!selectedPin && !at && pinSites.length && directionsPoint ? () => openPinForm(directionsPoint.latitude, directionsPoint.longitude) : undefined}
                  onRemove={selectedPin && !at ? () => void changePinRemoval(selectedPin.id, true) : undefined} removing={pinChanging} />
                {!!pinError && <GateFormNotice message={pinError} />}
              </View>
            )}
            {removedPinId && <Pressable accessibilityRole="button" disabled={pinChanging} onPress={() => void changePinRemoval(removedPinId, false)} style={{ position: "absolute", bottom: 8, left: 8, backgroundColor: "#242426", padding: 8 }}><Text style={{ color: colors.primary }}>{c("Undo pin removal", "Deshacer eliminación del pin")}</Text></Pressable>}
            {selectedGate&&<View style={{position:"absolute",left:8,right:8,bottom:8,maxHeight:Math.max(180,mapSize.height-16)}}>
             <ScrollView keyboardShouldPersistTaps="handled"><NativeGateMapPopup key={selectedGate.id} gate={selectedGate} userId={user.id} membershipId={activeMembershipId} es={es} historical={!!at} editAllowed={false} manageOperatingStatus={user.role === "admin" || activeMembership?.role === "admin"} onEdit={()=>setEditGateId(selectedGate.id)} onOpenGate={()=>{rememberedGate.save(selectedGate.siteId,selectedGate.id);router.push("/gate");}}/></ScrollView>
             <Pressable accessibilityRole="button" accessibilityLabel={c("Close details","Cerrar detalles")} onPress={()=>setSelected(null)} style={{position:"absolute",right:8,top:8,width:28,height:28,alignItems:"center",justifyContent:"center"}}><Feather name="x" size={18} color="#fff"/></Pressable>
            </View>}
            {!selectedPin && !selectedGate && (selectedPerson || selectedPoint) && (
              <View testID="gate-live-map-detail" style={[gateStyle.card, { position: "absolute", left: 8, right: 8, bottom: 8, borderColor: colors.primary }]}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={gateStyle.title}>{selectedPerson?`${selectedPerson.name} VNDRLY app`:selectedPoint?.title}{selectedPerson?.userId === user.id ? c(" (you)", " (usted)") : ""}</Text>
                    {selectedPerson && phoneLocatorLines({...selectedPerson,drives:selectedDrives},now,es).slice(1).map((line,index)=><Text key={index} style={gateStyle.text}>{line}</Text>)}
                    
                    {me && selectedPoint && <Text style={gateStyle.muted}>{miles(me, selectedPoint).toFixed(1)} {c("mi from you · straight line", "mi de usted · línea recta")}</Text>}
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={c("Close details", "Cerrar detalles")} onPress={() => setSelected(null)} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}><Feather name="x" size={20} color="#ececec" /></Pressable>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {selectedPerson?.phone && action(c("Call", "Llamar"), () => void Linking.openURL(`tel:${selectedPerson.phone!.replace(/[^+0-9]/g, "")}`))}
                  {selectedPerson?.phone && action(c("Text", "Mensaje"), () => void Linking.openURL(`sms:${selectedPerson.phone!.replace(/[^+0-9]/g, "")}`))}
                  {selectedPoint && action(c("Directions", "Cómo llegar"), () => directions(selectedPoint.latitude, selectedPoint.longitude))}
                </View>
              </View>
            )}
          </>
        )}
      </View>
      </View>

      </View>
      </AskVScrollTarget>
      {!expanded && (
        <>
          {!embedded && <AskVScrollTarget id="staff-locations" title="Staff locations">
          <GateMapStaffLocationsCard
            groups={staffGroups(coverage ?? { staff: [], duties: [] }, es).map(group => group.id === "call" ? { ...group, people: sortGateMapStaff(group.people, callSort, me ? { latitude: me[1], longitude: me[0] } : null, es ? "es" : "en") } : group)}
            loading={!coverage && !query.isError}
            locationError={callSort === "nearest" && locationAllowed === false ? c("Your location could not be obtained; showing names in order.", "No se pudo obtener su ubicación; lista por nombre.") : ""}
            sort={callSort} onSort={setCallSort} onExpandedChange={() => {}}
            onFocus={(userId,deviceId) => { const person = coverage?.staff.find(row => row.userId === userId && row.deviceId === deviceId); if (person) revealStaff([person]); }} />
          </AskVScrollTarget>}
          {showActivityPanel && <AskVScrollTarget id="gate-activity" title="Site Activity">
          <GateMapActivityPanelNative gates={gates} selectedGateId={chosen?.stationId || null} userId={user.id} membershipId={activeMembershipId} es={es}
            loadingMap={!coverage && !query.isError} mapError={!coverage && query.isError} />
          </AskVScrollTarget>}
        </>
      )}
      {<View style={{display: !expanded && (!embedded || adminOpen) ? "flex" : "none"}}>
        <AskVScrollTarget id="administration" title="Administrative functions">
          <GateMapAdministrationCard es={es} onReveal={()=>{setAdminOpen(true);if(expanded)toggleExpanded(false);}} />
        </AskVScrollTarget>
      </View>}
      </ScrollView>
      {findGateOpen && <DismissibleModal visible transparent onRequestClose={() => setFindGateOpen(false)}>
        <View style={{ flex: 1, justifyContent: "center", padding: 16, backgroundColor: "#0008" }}>
          <View style={[gateStyle.card, { width: "100%", maxWidth: 480, alignSelf: "center", padding: 12 }]}>
            <Text accessibilityRole="header" style={gateStyle.title}>{c("Find gate", "Buscar acceso")}</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {mappedGates.map(gate => <Pressable key={gate.id} accessibilityRole="button" onPress={() => {
                setFindGateOpen(false);
                focusPoint(`gate:${gate.id}`);
              }} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text numberOfLines={1} style={gateStyle.text}>{gateOption(gate)}</Text>
              </Pressable>)}
            </ScrollView>
            {action(c("Cancel", "Cancelar"), () => setFindGateOpen(false))}
          </View>
        </View>
      </DismissibleModal>}
      {editGateId&&<DismissibleModal visible transparent onRequestClose={()=>setEditGateId(null)}><ScrollView contentContainerStyle={{padding:12,paddingTop:24,flexGrow:1,backgroundColor:"#242426"}}><GateMapAdministrationCard key={editGateId} es={es} initialGateId={editGateId} initialSiteId={gates.find(gate=>gate.id===editGateId)?.siteId}/></ScrollView></DismissibleModal>}
      {gateForm && <GateMapCreateGateNative form={gateForm} es={es} primary={colors.primary} onClose={() => setGateForm(null)} onSaved={() => { setGateForm(null); void query.refetch(); }} />}
      {pinForm && <GateMapPinFlyoutNative form={pinForm} onClose={() => setPinForm(null)} onSaved={pinId => { setPinForm(null); setSelected(`pin:${pinId}`); void query.refetch(); }} />}
    </View>
    </AskVSurfaceProvider>
  );
}
