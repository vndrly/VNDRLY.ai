import SiteShiftAdministration from "./work-hub/site-shift-administration";
import {WorkHubFullscreenProvider} from "./work-hub/sitecom-fullscreen";
import {isWorkHubAdmin} from "@/lib/work-hub-client";
import {canViewSiteComAdministration} from "@/lib/sitecom-administration-access";
import { useAskVSurfaceControls } from "@/hooks/use-askv-surface-controls";
import { GateOnCallRow } from "./gate-on-call-row";
import "./sitecom-surface.css";
import {mapControlOption,mapCameraAt,waitForGateMapView} from "@workspace/gate-booth";
import {readAskVPageContext,subscribeAskVPageContext} from "@/lib/askv-page-context";
import {FullscreenAskV} from "./gate-map-fullscreen-askv";
import SphereBackButton from "./sphere-back-button";
import { GateSurfaceNotice } from "@/components/gate-surface-notice";
import { selectMapStaffTarget, expandDeviceStaff, deviceStaffPointId, type StaffDeviceLocation } from "@workspace/gate-booth";
import { evaluateGpsFence } from "@workspace/gate-booth";
import { VNDRLY_LOGO_SQUARE } from "@/lib/vndrly-brand-assets";
import { useGetVendor, useGetPartner, getGetVendorQueryKey, getGetPartnerQueryKey, getSiteLocation, getPartner } from "@workspace/api-client-react";
import { useGateCompanyHome } from "@/hooks/use-gate-company-home";
import { MapLayerControls } from "./map-layer-controls";
import { readGateSelection, saveGateSelection, useGateSelection } from "@/lib/gate-selection";
import { GateMovementLocationSummary } from './gate-area-traffic';
import { GateDropdown } from "./gate-dropdown";
import { gateDashboardSelectorLabel, gateLocationLabel } from "@/lib/warwick-gate-label";
import { EquipmentListResponseSchema, type EquipmentItem } from "@workspace/api-zod";
import { equipmentRequest } from "./equipment/client";
import { GateMapRevealEquipment, EquipmentMapDetails } from "./gate-map-reveal-equipment";
import { Package, Settings2 } from "lucide-react";
import * as Dialog from '@/components/ui/task-dialog-primitives';
import GateCreateCard from './gate-create-card';
import { GateAdministrationWindow } from './gate-administration-window';
import { VendorEditFlyout } from './vendor-edit-flyout';
import { MapViewport } from "./map-viewport";
import { GateMapPinRemoval } from "./gate-map-pin-removal";

import { gateMapLinkLines, gateMapSiteBoundaryCircles } from "@/lib/gate-map-overlays";
import "./workday-controls.css";
import { CardHeading } from "@/components/ui/card-heading";
import { LocateFixed, MapPinned, MapPin, Users, ShieldCheck, Phone, LogIn, Maximize2, Minimize2, Scan, RefreshCw, Settings } from "lucide-react";
import { WorkspacePanel } from "@/components/work-hub/workspace-panel";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueries, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import type { GateMapVehicle } from "@workspace/api-zod";
import { gateMapVehiclePopup } from "@/lib/gate-map-vehicle-popup";
import "./gate-dashboard.css";
import { MapboxMap, type MapboxPoint } from "@/components/mapbox-map";
import { GateMapActivityPanel } from "./gate-map-activity-panel";
import { ProfileActionButton } from "./gate-profile-chrome";
import { Eye } from "lucide-react";
import { GateMapActivityPopup, gateMapActivityQuery } from "./gate-map-activity-popup";
import { GateMapTimeControl } from "./gate-map-time-control";
import { changeOverRequest } from "@/lib/change-over-api";
import { useBrand } from "@/hooks/use-brand";
import { GateMapPinFlyout, type GateMapPin } from "./gate-map-pin-flyout";
import { GateMapPinShare } from "./gate-map-pin-share";
import { GateMapDirections } from "./gate-map-directions";
import { sortGateMapStaff, type StaffSort } from "@/lib/gate-map-staff-sort";
import GateSiteGateSelect from "./gate-site-gate-select";
import { GateMapRevealStaff, hasMapLocation, type RevealStaffPerson } from "./gate-map-reveal-staff";
import { useCardNextSteps } from "./card-next-steps";
import { useNextSteps } from "./next-steps";
import { useGuidedTarget } from "./guided-target";
import { gateGuideMatches, gateGuideScope } from "@/lib/gate-operational-helpers";

export type Coverage = {
  at: string; pins?: GateMapPin[];
  gates: { id: string; name: string; siteId: number; siteName: string; partnerName?: string | null; geofenceRadiusM?: number | null; linkGroupId?:string|null; siteRadiusMeters?:number|null; topology?:{destinations?:{id:string;name:string;gateId:string|null;latitude?:number;longitude?:number;active?:boolean}[];boundaryCenter?:"site";kind:string;area:string;parentGateId:string|null;parallelGateId:string|null}|null; active?: boolean; latitude?: number | null; longitude?: number | null; siteLatitude?: number | null; siteLongitude?: number | null }[];
  staff: (RevealStaffPerson & { deviceId?: string; markerOffset?: [number,number]; deviceLocations?: StaffDeviceLocation[]; email?: string | null; phone?: string | null; onShift?: boolean; onDuty?: boolean; dutyStartedAt?: string | null; onCallStartedAt?: string | null; assignment: string; onWatch?: boolean; onCall?: boolean; locationReason: string; locationSource?: "mobile_app" | null; lastKnownLocation?: RevealStaffPerson["location"]; motion?: PhoneMotion | null; drives?: PhoneDrive[] })[];
  vehicles?: GateMapVehicle[]; vehicleFeedUnavailable?: boolean; vehiclesTruncated?: boolean;
  duties: { id: string; userId?: number; stationId: string; name: string; startedAt: string; coverage: { status?: string } }[];
};
type PhoneMotion = { state: "moving" | "stopped"; speedMps: number; capturedAt: string; stoppedSince?: string };
type PhoneDrive = { startedAt: string; endedAt: string | null; coordinates: [number, number][] };
type PhoneDetails = { motion?: PhoneMotion | null; drives?: PhoneDrive[]; observedStopMinutes?: number };

function phoneMotionText(person: PhoneDetails & { lastKnown?: boolean }, es: boolean) {
  if (person.lastKnown || !person.motion || Date.now() - Date.parse(person.motion.capturedAt) > locationFreshMs) {
    return "";
  }
  const { state, speedMps, stoppedSince, capturedAt } = person.motion;
  const parts = [state === "moving" ? es ? "En movimiento" : "Moving" : es ? "Detenido" : "Stopped",
    (speedMps * 2.2369362921).toFixed(1) + " mph"];
  if (state === "stopped" && stoppedSince) {
    const minutes = Math.floor((Date.parse(capturedAt) - Date.parse(stoppedSince)) / 60_000);
    parts.push((es ? "En esta ubicación al menos " : "At this location at least ") + minutes + " min");
  }
  return parts.join(" · ");
}
function locatorLines(person: PhoneDetails & { name: string; deviceId?: string; lastKnown?: boolean; onShift?: boolean; onDuty?: boolean; onWatch?: boolean; dutyStartedAt?: string | null; location?: { latitude: number; longitude: number } | null }, es: boolean) {
  const moving = !person.lastKnown && person.motion?.state === "moving" && Date.now() - Date.parse(person.motion.capturedAt) <= locationFreshMs;
  const stoppedSince = person.motion?.state === "stopped" ? person.motion.stoppedSince : undefined;
  const minutes = stoppedSince && person.motion ? Math.max(0, Math.floor((Date.parse(person.motion.capturedAt) - Date.parse(stoppedSince)) / 60000)) : person.observedStopMinutes ?? null;
  const shiftStart = person.dutyStartedAt ? Date.parse(person.dutyStartedAt) : NaN;
  const shiftMinutes = (person.onShift || person.onDuty || person.onWatch) && Number.isFinite(shiftStart) && shiftStart <= Date.now() ? Math.max(0, Math.floor((Date.now() - shiftStart) / 60000)) : 0;
  const locationLabel = person.lastKnown ? es ? "Última ubicación conocida" : "Last known location" : es ? "Ubicación actual" : "Current location";
  const locationValue = person.location ? `${person.location.latitude.toFixed(5)}, ${person.location.longitude.toFixed(5)}` : "";
  const lines = [`${person.name} VNDRLY app`, `${locationLabel}${locationValue ? ": " + locationValue : ""}`,
    ...(!person.deviceId || person.motion || (person.observedStopMinutes ?? 0)>0 ? [(es ? "Tiempo en ubicación: " : "Time on location: ") + (minutes ?? 0) + " min"] : []),
    (es ? "En turno: " : "On shift: ") + shiftMinutes + " min"];
  const motionAge = person.motion ? Date.now() - Date.parse(person.motion.capturedAt) : Infinity;
  const currentMotion = !person.lastKnown && Number.isFinite(motionAge) && motionAge >= -30000 && motionAge <= locationFreshMs;
  if (currentMotion && person.motion?.state === "moving") {
    lines.push(es ? "Movimiento detectado" : "Movement detected");
    if (Number.isFinite(person.motion.speedMps) && person.motion.speedMps >= 0 && person.motion.speedMps <= 70) lines.push((es ? "Viajando a " : "Traveling at ") + (person.motion.speedMps * 2.2369362921).toFixed(1) + " mph");
    const drive = person.drives?.find(drive => !drive.endedAt);
    if (drive && drive.coordinates.length) {
      lines.push((es ? "Origen registrado: " : "Recorded origin: ") + drive.coordinates[0].map(value => value.toFixed(5)).join(", "));
      lines.push((es ? "Ruta grabada: " : "Recorded route: ") + drive.coordinates.length + (es ? " puntos" : " points"));
      lines.push((es ? "Seguimiento desde: " : "Tracking since: ") + new Date(drive.startedAt).toLocaleString());
    }
  } else if (currentMotion && person.motion?.state === "stopped") {
    lines.push(es ? "Estacionario" : "Stationary");
  }
  return lines;
}
function locatorHtml(lines: string[], company?: { name: string; logoUrl?: string | null; fallbackLogoUrl?: string }) {
  const escape = (value: string) => value.replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));
  const header = company ? '<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;text-align:left">' + (company.logoUrl ? '<img src="'+escape(company.logoUrl)+'" data-locator-fallback="'+escape(company.fallbackLogoUrl ?? VNDRLY_LOGO_SQUARE)+'" alt="" style="width:18px;height:18px;object-fit:contain;flex:none">' : '') + '<strong>'+escape(company.name)+'</strong></div>' : '';
  return '<section class="gate-map-activity-card" style="text-align:left">' + header + lines.map((line, index) => index === 0 ? '<strong>'+escape(line)+'</strong>' : '<p>'+escape(line)+'</p>').join('') + '</section>';
}
const gateMapFitPadding = { top: 76, right: 44, bottom: 48, left: 44 };
const locationFreshMs = 120_000;
const desktopLastKnownMs = 5 * 60_000;
const appLastKnownMs = 12 * 60 * 60_000;
type StaffVisibility = { visible: boolean; hiddenAt: number };
const hiddenStaff: StaffVisibility = { visible: false, hiddenAt: 0 };
const shownStaff: StaffVisibility = { visible: true, hiddenAt: 0 };

function readStaffVisibility(key: string | null): StaffVisibility {
  if (!key) return hiddenStaff;
  try {
    const value = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
    if (typeof value?.visible === "boolean" && Number.isSafeInteger(value.hiddenAt) && value.hiddenAt >= 0) return value;
  } catch { /* A blocked session store must not affect the map. */ }
  return shownStaff;
}

/** Server-authorized Gate locations and company-shared pins. */
export function GateCoverageMap({ showGateSelector = false, showGateSelectorCard = false, showActivityFooter = true, siteList, expandedHeader, fullscreenAccessory, allowedSiteIds, manageableSiteIds, embedded = false, showActivityPanel = true, showStaffLocations = true, activityInMap = false, administrationInMap = false, siteListInMap = false, suspended = false, onHandoff }: { siteListInMap?: boolean; showStaffLocations?: boolean; administrationInMap?: boolean; activityInMap?: boolean; showActivityPanel?: boolean; suspended?: boolean; onHandoff?: () => void; embedded?: boolean; siteList?: ReactNode; allowedSiteIds?: number[]; manageableSiteIds?: number[]; showGateSelector?: boolean; showGateSelectorCard?: boolean; showActivityFooter?: boolean; expandedHeader?: (close: () => void) => ReactNode; fullscreenAccessory?: ReactNode }) {
  const [siteActivityOpen,setSiteActivityOpen]=useState(false);
  const [administrationOpen,setAdministrationOpen]=useState(false);
  const [locationsOpen,setLocationsOpen]=useState(false);
  const { user } = useAuth();
  const [siteComAdminOpen,setSiteComAdminOpen]=useState(false);
  const siteComAdminContainer=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(siteComAdminOpen)siteComAdminContainer.current?.scrollIntoView({behavior:"smooth",block:"start"});},[siteComAdminOpen]);
  const siteComCompany=useQuery<{categories:string[]}>({queryKey:["company-operations",user?.vendorId],enabled:Boolean(user?.vendorId&&isWorkHubAdmin(user)),queryFn:async()=>{const response=await fetch(`/api/company-operations?vendorId=${user!.vendorId}`,{credentials:"include"});if(!response.ok)throw Error("Company operations unavailable");return response.json();}});
  const siteComAdminAllowed=canViewSiteComAdministration(user,siteComCompany.data?.categories.includes("gate")===true);

  const [adminOpen,setAdminOpen]=useState(false);
  const queryClient = useQueryClient();
  const sharedSelection=useGateSelection(user);
  const brand = useBrand();
  const companyVendor = useGetVendor(user?.vendorId ?? 0, { query: { queryKey: getGetVendorQueryKey(user?.vendorId ?? 0), enabled: Boolean(user?.vendorId), staleTime: 300_000 } });
  const companyPartner = useGetPartner(user?.partnerId ?? 0, { query: { queryKey: getGetPartnerQueryKey(user?.partnerId ?? 0), enabled: !user?.vendorId && Boolean(user?.partnerId), staleTime: 300_000 } });
  const companyProfile = user?.vendorId ? companyVendor.data : companyPartner.data;
  const companyMembership = user?.availableMemberships?.find(membership => membership.orgType === (user.vendorId ? "vendor" : "partner") && membership.orgId === (user.vendorId ?? user.partnerId));
  const locatorCompanyName = companyProfile?.name ?? companyMembership?.orgName;
  const locatorCompany = locatorCompanyName ? { name: locatorCompanyName, logoUrl: companyProfile?.logoSquareUrl || companyProfile?.logoUrl || (brand.isOrgBranded && brand.name === locatorCompanyName ? brand.logoSquareUrl || brand.logoUrl : null) || VNDRLY_LOGO_SQUARE, fallbackLogoUrl: VNDRLY_LOGO_SQUARE } : undefined;
  const [gateDraft,setGateDraft]=useState<{latitude:number;longitude:number;gateId?:string;siteId?:number}|null>(null);
  const [directionsPoint, setDirectionsPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [movingPin, setMovingPin] = useState<GateMapPin | null>(null);
  const [editingPin, setEditingPin] = useState<{pin: GateMapPin; latitude: number; longitude: number} | null>(null);
  const placeMovedPin = (latitude: number, longitude: number) => {
    if (!movingPin) return;
    setEditingPin({pin: movingPin, latitude, longitude}); setMovingPin(null);
  };
  const [movingGate,setMovingGate]=useState<string|null>(null);
  const management=useQuery({queryKey:['gate-station-management-sites',user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId],queryFn:()=>changeOverRequest<{sites:{id:number;name:string}[]}>('/station-management/sites'),enabled:!!user?.userId,retry:false,staleTime:30000});
  const managementSites = (management.data?.sites ?? []).filter(site => !manageableSiteIds || manageableSiteIds.includes(site.id));
  const { i18n } = useTranslation();
  const es = i18n.language?.startsWith("es");
  const c = es ? { live: "En vivo", paused: "Sin conexión en vivo", refresh: "Actualizar", satellite: "Satélite", street: "Calles", fit: "Ver toda la cobertura", expand: "Ampliar mapa", close: "Reducir mapa", all: "Todos", staffed: "Con personal", unstaffed: "Sin turno registrado", gates: "Accesos", staff: "Personal con ubicación actual", missing: "Ubicación pendiente o antigua", details: "Detalles del acceso", select: "Seleccione un acceso en el mapa", noDuty: "No hay turno registrado", noPoints: "No hay ubicaciones disponibles para este filtro" } : { live: "Live", paused: "Not live", refresh: "Refresh", satellite: "Satellite", street: "Street", fit: "Fit to coverage", expand: "Expand map", close: "Collapse map", all: "All", staffed: "Staffed", unstaffed: "No recorded duty", gates: "Gates", staff: "Current staff locations", missing: "Missing or stale locations", details: "Gate details", select: "Select a gate on the map", noDuty: "No duty recorded", noPoints: "No mapped locations for this filter" };
  const [callSort, setCallSort] = useState<StaffSort>("nearest");
  const [origin, setOrigin] = useState<{latitude: number; longitude: number} | null>(null);
  const originRequested = useRef(false);
  const [locationError, setLocationError] = useState("");
  const [pinChanging, setPinChanging] = useState(false), [pinError,setPinError] = useState("");
  const [removedPinId,setRemovedPinId] = useState<string|null>(null);
  const iosMap = new URLSearchParams(window.location.search).get("gateDevice") === "ios";
  const selectorAboveMap = showGateSelector && showGateSelectorCard && !iosMap;
  const companyHome = useGateCompanyHome(showGateSelector && showGateSelectorCard);
  const deviceScope = user?.userId && user.vendorId ? [user.userId, user.vendorId, user.activeMembershipId].join(":") : null;
  const staffVisibilityKey = selectorAboveMap && deviceScope ? "vndrly:gate-map:staff:" + deviceScope : null;
  const [liveTarget, setLiveTarget] = useState<HTMLSpanElement | null>(null);
  const [toolbarTarget, setToolbarTarget] = useState<HTMLDivElement | null>(null);
  const [droppingGate, setDroppingGate] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [draftPin, setDraftPin] = useState<{latitude:number;longitude:number} | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("pinId"));
  const [selectionGateId,setSelectionGateId]=useState<string|null>(() => new URLSearchParams(window.location.search).get("stationId") ?? readGateSelection(user)?.stationId ?? null);
  const navigationSearch = useSearch();
  const [virtualMapRequest,setVirtualMapRequest]=useState<Record<string,string>|null>(null);
  const [cameraCenter,setCameraCenter]=useState<[number,number]|null>(null);
  useEffect(()=>setVirtualMapRequest(null),[navigationSearch]);
  const [centerOnMe,setCenterOnMe]=useState(false),[centeringMe,setCenteringMe]=useState(false);
  const [centerError,setCenterError]=useState("");
  const centerRequest=useRef(0);
  const cancelCenterRequest=()=>{centerRequest.current++;setCenteringMe(false);setCenterError("");};
  const [styleKind, setStyleKind] = useState<"satellite" | "street">("street");
  const [showSiteLocations, setShowSiteLocations] = useState(true);
  const [showLinks,setShowLinks]=useState(true);
  const [darkMode,setDarkMode]=useState(true);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [revealOpen,setRevealOpen]=useState(false),[revealedStaffIds,setRevealedStaffIds]=useState<number[]|null>(null);
  const [staffChoice, setStaffChoice] = useState(() => ({ scope: staffVisibilityKey, ...readStaffVisibility(staffVisibilityKey) }));
  const { visible: staffVisible, hiddenAt: staffHiddenAt } = staffChoice.scope === staffVisibilityKey
    ? staffChoice : readStaffVisibility(staffVisibilityKey);
  const chooseStaffVisibility = (visible: boolean) => {
    const choice = { visible, hiddenAt: !visible && staffVisibilityKey ? Date.now() : staffHiddenAt };
    setStaffChoice({ scope: staffVisibilityKey, ...choice });
    if (!staffVisibilityKey) return;
    try { window.sessionStorage.setItem(staffVisibilityKey, JSON.stringify(choice)); } catch { /* State still applies in this view. */ }
  };
  const [equipmentOpen,setEquipmentOpen]=useState(false),[equipmentVisible,setEquipmentVisible]=useState(()=>!!new URLSearchParams(window.location.search).get("equipmentId")),[equipmentIds,setEquipmentIds]=useState<string[]|null>(()=>{const id=new URLSearchParams(window.location.search).get("equipmentId");return id?[id]:null;}),[selectedEquipmentId,setSelectedEquipmentId]=useState<string|null>(()=>new URLSearchParams(window.location.search).get("equipmentId"));
  const [selectedGate, setSelectedGate] = useState<string | null>(selectionGateId);
  const [focusedGateId, setFocusedGateId] = useState<string | null>(selectionGateId);
  const [focusedDeviceId, setFocusedDeviceId] = useState<string | undefined>();
  const [focusedStaffId, setFocusedStaffId] = useState<number | null>(null);
  const [cameraRevision, requestCameraRevision] = useState(0);
  const sharedStationId = sharedSelection?.stationId;
  useEffect(() => {
    if (!sharedStationId || sharedStationId === selectionGateId) return;
    setSelectionGateId(sharedStationId);
    setSelectedGate(sharedStationId);
    setFocusedGateId(sharedStationId);
    setFocusedStaffId(null);
    requestCameraRevision(value => value + 1);
  }, [sharedStationId]);
  const requestedStationId = new URLSearchParams(navigationSearch).get("stationId");
  useEffect(() => {
    if (!requestedStationId) return;
    setSelectionGateId(requestedStationId);
    setSelectedGate(requestedStationId);
    setFocusedGateId(requestedStationId);
    setFocusedStaffId(null);
    requestCameraRevision(value => value + 1);
  }, [requestedStationId]);
  const [activityGateId, setActivityGateId] = useState<string | null>(null);
  const [activityVisit, setActivityVisit] = useState(0);
  const pinnedActivity = useRef(false), leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepActivity = () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); };
  const closeActivity = () => { keepActivity(); pinnedActivity.current = false; setActivityGateId(null); setDirectionsPoint(null); };
  const selectMapGate = (gateId: string) => { setSelectedEquipmentId(null); setEquipmentIds(null); closeActivity(); cancelCenterRequest(); setCenterOnMe(false); setSelectionGateId(gateId || null); requestCameraRevision(value => value + 1); setSelectedPinId(null); setFocusedGateId(gateId || null); setSelectedGate(gateId || null); setFocusedStaffId(null); };
  useEffect(() => {
    const receiveNativeSelection = (event: Event) => {
      const gateId = (event as CustomEvent<unknown>).detail;
      if (typeof gateId === "string") selectMapGate(gateId);
    };
    window.addEventListener("gate-native-map-selection", receiveNativeSelection);
    return () => window.removeEventListener("gate-native-map-selection", receiveNativeSelection);
  });
  const leaveActivity = () => { keepActivity(); if (!pinnedActivity.current) leaveTimer.current = setTimeout(() => setActivityGateId(null), 250); };
  const openActivity = (gateId: string, pinned: boolean) => {
    keepActivity(); cancelCenterRequest(); setSelectedPinId(null); setCenterOnMe(false);
    if (pinnedActivity.current && !pinned) return;
    pinnedActivity.current = pinned;
    if (activityGateId === gateId) return;
    setActivityGateId(gateId); setActivityVisit(value => value + 1);
  };
  useEffect(() => () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); }, []);
  const [expanded, setExpanded] = useState(false);
  const iosView = new URLSearchParams(window.location.search).get("gateDevice") === "ios" || /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const closeExpanded = () => setExpanded(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const toggleExpanded = async () => {
    if (expanded) { closeExpanded(); return; }
    setFullscreenError("");
    const native = (window as Window & { ReactNativeWebView?: unknown }).ReactNativeWebView;
    if (!native) {
      try {
        // Request directly from the click, while browser user activation is valid.
        if (!document.documentElement.requestFullscreen) throw new Error("unsupported");
        await document.documentElement.requestFullscreen();
      } catch {
        setFullscreenError(es ? "Este navegador no permite pantalla completa. Abra el mapa en un navegador compatible." : "This browser does not allow true fullscreen. Open the map in a browser that supports fullscreen.");
        return;
      }
    }
    setExpanded(true);
  };
  useLayoutEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") closeExpanded(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [expanded]);
  const [at, setAt] = useState("");
  const instant = at || null;
  const desktopBrowser = selectorAboveMap && /Windows|Macintosh|X11|Linux/i.test(navigator.userAgent) &&
    !/Mobile|Mobi|Android|iPad|iPhone/i.test(navigator.userAgent) && !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const [devicePosition, setDevicePosition] = useState<{ userId: number; scope: string; latitude: number; longitude: number; capturedAt: string; lastKnown: boolean; accuracy: number; stoppedSince?: string; stoppedLatitude?: number; stoppedLongitude?: number; locationMoved?: boolean } | null>(null);
  const [locationClock, setLocationClock] = useState(() => Date.now());
  useEffect(() => {
    setDevicePosition(null);
    if (instant || !user?.userId || !deviceScope || !navigator.geolocation?.watchPosition || (selectorAboveMap && !desktopBrowser)) return;
    let active = true;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    let forget: ReturnType<typeof setTimeout> | undefined;
    let permission: PermissionStatus | undefined;
    const revoke = () => { clearTimeout(expiry); clearTimeout(forget); setDevicePosition(null); };
    const permissionChanged = () => { if (permission?.state === "denied") revoke(); };
    const markLastKnown = () => setDevicePosition(previous => selectorAboveMap && previous ? { ...previous, lastKnown: true } : null);
    if (selectorAboveMap) void navigator.permissions?.query({ name: "geolocation" }).then(value => {
      if (!active) return;
      permission = value;
      permissionChanged();
      permission.addEventListener("change", permissionChanged);
    }).catch(() => {});
    const watch = navigator.geolocation.watchPosition(position => {
      if (!active || permission?.state === "denied") return;
      const { latitude, longitude, accuracy } = position.coords;
      const age = Date.now() - position.timestamp;
      if (!Number.isFinite(age) || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100 || age > locationFreshMs || age < -30000) {
        markLastKnown();
        return;
      }
      clearTimeout(expiry);
      clearTimeout(forget);
      setDevicePosition(previous => {
        const capturedAt = new Date(position.timestamp).toISOString();
        const distance = previous ? Math.hypot((latitude - (previous.stoppedLatitude ?? previous.latitude)) * 111320, (longitude - (previous.stoppedLongitude ?? previous.longitude)) * 111320 * Math.cos(latitude * Math.PI / 180)) : Infinity;
        const continuous = previous && !previous.lastKnown && previous.scope === deviceScope && accuracy <= 15 && previous.accuracy <= 15 && position.timestamp - Date.parse(previous.capturedAt) <= 180000 && distance <= Math.max(10, accuracy + previous.accuracy);
        return { userId: user.userId, scope: deviceScope, latitude, longitude, capturedAt, accuracy, lastKnown: false,
          stoppedSince: accuracy <= 15 ? continuous ? previous.stoppedSince ?? previous.capturedAt : capturedAt : undefined,
          stoppedLatitude: continuous ? previous.stoppedLatitude ?? previous.latitude : latitude, stoppedLongitude: continuous ? previous.stoppedLongitude ?? previous.longitude : longitude,
          locationMoved: Boolean(previous?.locationMoved || (previous && previous.scope === deviceScope && accuracy <= 15 && previous.accuracy <= 15 && distance > Math.max(10, accuracy + previous.accuracy))) };
      });
      expiry = setTimeout(markLastKnown, Math.max(0, locationFreshMs - age));
      if (selectorAboveMap) forget = setTimeout(revoke, Math.max(0, desktopLastKnownMs - age));
    }, error => {
      if (!active) return;
      if (!selectorAboveMap || error.code === 1) revoke();
      else markLastKnown();
    }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 15000 });
    return () => {
      active = false;
      clearTimeout(expiry); clearTimeout(forget);
      permission?.removeEventListener("change", permissionChanged);
      navigator.geolocation.clearWatch(watch);
    };
  }, [instant, user?.userId, deviceScope, desktopBrowser, selectorAboveMap]);
  useEffect(() => {
    const setNativeTime = (event: Event) => {
      const value = (event as CustomEvent<string | null>).detail;
      if (value === null || typeof value === "string" && !Number.isNaN(Date.parse(value))) setAt(value ?? "");
    };
    window.addEventListener("gate-native-map-time", setNativeTime);
    return () => window.removeEventListener("gate-native-map-time", setNativeTime);
  }, []);
  const coverage = useQuery({
    queryKey: selectorAboveMap
      ? ["gate-coverage-map", user?.userId, user?.activeMembershipId, instant, user?.vendorId]
      : ["gate-coverage-map", user?.userId, user?.activeMembershipId, instant],
    queryFn: async () => {
      const result = await changeOverRequest<Coverage>(`/coverage-map${instant ? `?at=${encodeURIComponent(instant)}` : selectorAboveMap ? "?phoneMotion=true" : ""}`);
      if (!Array.isArray(result.staff) || !Array.isArray(result.gates)) throw new Error("Invalid authorized map response");
      return result;
    },
    enabled: !!user?.vendorId,
    retry: false,
    staleTime: 10_000,
    refetchInterval: instant ? false : 30000,
  });
  const activeWatches = useQuery({
    queryKey: ["gate-active-watches", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    queryFn: () => changeOverRequest<{ watches: { stationId: string; userId: number; name: string; startedAt: string }[] }>("/watches"),
    enabled: Boolean(user?.userId) && !instant, retry: false, staleTime: 4000, refetchInterval: 15000,
    refetchOnWindowFocus: false,
  });
  const gateLocations = useQuery({
    queryKey: ["gate-map-locations", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    queryFn: () => changeOverRequest<{ gates: Coverage["gates"] }>("/map"),
    enabled: !!user?.vendorId && !instant,
    retry: false,
    staleTime: 30000,
  });
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; pinId?: string }>).detail;
      if (detail?.action === "close") { setEditingPin(null); setDraftPin(null); }
      if (detail?.action === "saved" && typeof detail.pinId === "string") {
        setEditingPin(null); setDraftPin(null); setSelectedPinId(detail.pinId);
        requestCameraRevision(value => value + 1);
        void coverage.refetch();
      }
    };
    window.addEventListener("gate-native-map-pin-flyout", receive);
    return () => window.removeEventListener("gate-native-map-pin-flyout", receive);
  }, [coverage.refetch]);
  const equipmentQuery=useQuery({queryKey:["equipment",user?.userId,user?.vendorId,user?.activeMembershipId],queryFn:async({signal})=>EquipmentListResponseSchema.parse(await equipmentRequest("",{signal})),enabled:!!user?.vendorId&&!instant,retry:false,refetchInterval:instant?false:30000});
  const equipment=equipmentQuery.data?.equipment??[];
  const trackedEquipment=equipment.filter(item=>item.profile.trackOnMap&&!['retired','merged'].includes(item.status));
  const revealEquipment=(items:EquipmentItem[])=>{if(instant)return;const located=items.filter(item=>item.location&&item.profile.trackOnMap);if(!located.length)return;setEquipmentOpen(false);setEquipmentVisible(true);setEquipmentIds(located.map(item=>item.id));setSelectedEquipmentId(located.length===1?located[0].id:null);setRevealOpen(false);closeActivity();cancelCenterRequest();setCenterOnMe(false);setSelectedPinId(null);setSelectedGate(null);setFocusedGateId(null);setFocusedStaffId(null);requestCameraRevision(value=>value+1);};
  const gates = useMemo(() => {
    const candidates = instant ? coverage.data?.gates ?? []
      : [...new Map([...(coverage.data?.gates ?? []), ...(gateLocations.data?.gates ?? [])].map(gate => [gate.id, gate])).values()];
    return candidates.filter(gate => !allowedSiteIds || allowedSiteIds.includes(gate.siteId));
  }, [instant, coverage.data?.gates, gateLocations.data?.gates, allowedSiteIds]);
  const physicalLines=gates.flatMap(g=>{const parent=gates.find(p=>p.id===g.topology?.parentGateId);return parent&&g.latitude!=null&&g.longitude!=null&&parent.latitude!=null&&parent.longitude!=null?[{id:`physical:${g.id}`,coordinates:[[parent.latitude,parent.longitude],[g.latitude,g.longitude]] as Array<[number,number]>,color:brand.primary,width:3}]:[];});
  const linkedLines=useMemo(()=>gateMapLinkLines(gates,brand.primary),[gates,brand.primary]);
  const sites = [...new Map(gates.map(gate => [gate.siteId, { id: gate.siteId, name: gate.siteName, partnerName: gate.partnerName }])).values()];
  const focusedGate = gates.find(gate => gate.id === focusedGateId);
  const selectionGate = gates.find(gate => gate.id === selectionGateId);
  const initialActivityGate = selectionGate ?? (gates.length === 1 ? gates[0] : undefined);
  useEffect(() => {
    if (!selectorAboveMap || !user?.userId || !initialActivityGate || instant) return;
    void queryClient.prefetchQuery({
      ...gateMapActivityQuery(user.userId, user.activeMembershipId, initialActivityGate.siteId, initialActivityGate.id),
      staleTime: 30_000,
    });
  }, [selectorAboveMap, queryClient, user?.userId, user?.activeMembershipId, initialActivityGate?.id, initialActivityGate?.siteId, instant]);
  useEffect(() => {
    // Persist only an authorized gate returned by this account's map endpoint.
    if (selectionGate && !instant) saveGateSelection(user, selectionGate.siteId, selectionGate.id);
  }, [selectionGate?.id, selectionGate?.siteId, instant, user?.userId, user?.activeMembershipId]);
  const duties = coverage.data?.duties ?? [];
  const coverageStatus = (coverage.error as (Error & { status?: number }) | null)?.status;
  const coverageRedacted = coverageStatus === 401 || coverageStatus === 403;
  const ownDevice = !instant && (!selectorAboveMap || !coverageRedacted) && devicePosition?.scope === deviceScope ? devicePosition : null;
  useEffect(() => {
    if (!selectorAboveMap || instant || !coverage.data) return;
    const now = Date.now();
    const timers = new Set<number>();
    for (const person of coverage.data.staff) {
      const fix = person.location ?? person.lastKnownLocation;
      if (!fix || person.demonstration) continue;
      const timestamp = Date.parse(fix.capturedAt);
      for (const limit of [locationFreshMs, appLastKnownMs]) {
        const remaining = timestamp + limit - now;
        if (remaining > 0) timers.add(remaining + 1);
      }
    }
    const scheduled = [...timers].map(delay => setTimeout(() => setLocationClock(Date.now()), delay));
    return () => scheduled.forEach(clearTimeout);
  }, [coverage.data, instant, selectorAboveMap]);
  const phoneObservations = useRef(new Map<string, { latitude: number; longitude: number; since: number; last: number }>());
  if (coverageRedacted || instant) phoneObservations.current.clear();
  const appStaff = expandDeviceStaff(coverage.data?.staff ?? []).map((person): Coverage["staff"][number] & PhoneDetails => {
    if (!selectorAboveMap || instant) return person;
    const observationKey = `${deviceScope}:${deviceStaffPointId(person)}`;
    if (coverageRedacted || coverage.dataUpdatedAt <= staffHiddenAt) {
      phoneObservations.current.delete(observationKey);
      return { ...person, location: null, lastKnownLocation: null, fresh: false, demonstration: false };
    }
    if (person.demonstration) return person;
    if (["sharing_off", "off_duty", "no_report"].includes(person.locationReason)) { phoneObservations.current.delete(observationKey); return { ...person, location: null, lastKnownLocation: null, fresh: false }; }
    const fix = person.location ?? person.lastKnownLocation;
    const age = fix ? Math.max(Date.now(), locationClock) - Date.parse(fix.capturedAt) : Infinity;
    if (!fix || !Number.isFinite(age) || age < -30_000 || age > appLastKnownMs) return { ...person, location: null, fresh: false };
    const lastKnown = !person.fresh || age > locationFreshMs || coverage.isError;
    const captured = Date.parse(fix.capturedAt);
    const previous = phoneObservations.current.get(observationKey);
    const distance = previous ? Math.hypot((fix.latitude - previous.latitude) * 111320, (fix.longitude - previous.longitude) * 111320 * Math.cos(fix.latitude * Math.PI / 180)) : Infinity;
    const continuing = previous && captured >= previous.last && captured - previous.last <= 180000 && distance <= 25 && person.motion?.state !== "moving";
    const observed = continuing ? { ...previous, last: captured } : { latitude: fix.latitude, longitude: fix.longitude, since: captured, last: captured };
    phoneObservations.current.set(observationKey, observed);
    return { ...person, location: fix, fresh: !lastKnown, lastKnown, observedStopMinutes: Math.max(0, Math.floor((observed.last - observed.since) / 60000)) };
  });
  const staff = appStaff.map(person => ownDevice && !person.deviceId && person.userId === ownDevice.userId && (!selectorAboveMap || !hasMapLocation(person))
    ? { ...person, fresh: !ownDevice.lastKnown, lastKnown: ownDevice.lastKnown, demonstration: false, location: ownDevice, locationReason: ownDevice.lastKnown ? "last_known_this_device" : "current_this_device" }
    : person);
  if (ownDevice && !staff.some(person => person.userId === ownDevice.userId)) staff.push({ userId: ownDevice.userId, name: user?.displayName || (es ? "Yo" : "Me"), fresh: !ownDevice.lastKnown, lastKnown: ownDevice.lastKnown, location: ownDevice, locationReason: ownDevice.lastKnown ? "last_known_this_device" : "current_this_device", assignment: es ? "Este dispositivo" : "This device" });
  staff.sort((a,b) => a.name.localeCompare(b.name, es ? "es" : "en", { sensitivity: "base" }) || a.userId-b.userId);
  const onWatch = (person: Coverage["staff"][number]) => person.onWatch || duties.some(duty => duty.userId === person.userId);
  useEffect(()=>setVirtualMapRequest(null),[navigationSearch]);
  const mapRequest = new URLSearchParams(navigationSearch);
  if(virtualMapRequest){for(const key of ["staffUserId","staffDeviceId","equipmentId","reveal"])mapRequest.delete(key);for(const[key,value]of Object.entries(virtualMapRequest))mapRequest.set(key,value);}
  const requestedStaffDeviceId=mapRequest.get("staffDeviceId");
  const requestedStaffId = Number(mapRequest.get("staffUserId")) || null;
  const requestedEquipmentId = mapRequest.get("equipmentId");
  const requestedReveal = mapRequest.get("reveal");
  const appliedMapRequest = useRef("");
  useEffect(() => {
    const key = JSON.stringify([user?.userId, user?.activeMembershipId, mapRequest.toString()]);
    if (appliedMapRequest.current === key) return;
    if (requestedStaffId || requestedReveal === "staff") {
      if (!coverage.isSuccess) return;
      appliedMapRequest.current = key;
      if (requestedStaffId) { const person = selectMapStaffTarget(staff, requestedStaffId, person=>(!requestedStaffDeviceId||person.deviceId===requestedStaffDeviceId)&&hasMapLocation(person)); if (person) focusStaff(person); }
      else revealStaff(staff);
    } else if (requestedEquipmentId || requestedReveal === "equipment") {
      if (!equipmentQuery.isSuccess) return;
      appliedMapRequest.current = key;
      revealEquipment(trackedEquipment.filter(item => !requestedEquipmentId || item.id === requestedEquipmentId));
    } else appliedMapRequest.current = "";
  }, [navigationSearch, virtualMapRequest, coverage.data, equipmentQuery.data, user?.userId, user?.activeMembershipId]);
  const mapTarget = requestedStaffId ? `staff:${requestedStaffId}${requestedStaffDeviceId?":device:"+encodeURIComponent(requestedStaffDeviceId):""}` : requestedEquipmentId ? `equipment:${requestedEquipmentId}` : requestedReveal ?? "";
  const requestedStaff = requestedStaffId ? staff.filter(person => person.userId === requestedStaffId&&(!requestedStaffDeviceId||person.deviceId===requestedStaffDeviceId)) : staff;
  const requestedEquipment = requestedEquipmentId ? trackedEquipment.filter(item => item.id === requestedEquipmentId) : trackedEquipment;
  const mapFocusState = requestedStaffId || requestedReveal === "staff"
    ? coverage.isError ? "error" : !coverage.isSuccess ? "loading" : !requestedStaff.some(hasMapLocation) ? "unavailable" : staffVisible && (requestedStaffId ? focusedStaffId === requestedStaffId&&(!requestedStaffDeviceId||focusedDeviceId===requestedStaffDeviceId)&&mapCameraAt(cameraCenter,requestedStaff.find(person=>person.deviceId===focusedDeviceId)?.location) : revealedStaffIds !== null) ? "displayed" : "loading"
    : requestedEquipmentId || requestedReveal === "equipment"
      ? equipmentQuery.isError ? "error" : !equipmentQuery.isSuccess ? "loading" : instant || !requestedEquipment.some(item => item.location) ? "unavailable" : equipmentVisible && (requestedEquipmentId ? selectedEquipmentId === requestedEquipmentId&&mapCameraAt(cameraCenter,requestedEquipment[0]?.location) : equipmentIds !== null) ? "displayed" : "loading"
      : "none";
  const groups = [
    { id: "watch", title: es ? "De guardia" : "On Watch", people: staff.filter(onWatch) },
    { id: "call", title: es ? "Disponible" : "On Call", people: sortGateMapStaff(staff.filter(person => !onWatch(person) && person.onCall), callSort, origin, es ? "es" : "en") },
    { id: "other", title: es ? "Todos los demás" : "Everyone else", people: staff.filter(person => !onWatch(person) && !person.onCall) },
  ];
  const focusStaff = (person: Coverage["staff"][number]) => {
    if (!hasMapLocation(person)) return;
    setSelectedEquipmentId(null);setEquipmentIds(null);setRevealOpen(false);chooseStaffVisibility(true);setRevealedStaffIds([person.userId]);
    closeActivity(); cancelCenterRequest();setCenterOnMe(false); setSelectedPinId(null); setSelectedGate(null); setFocusedGateId(null); setFocusedDeviceId(person.deviceId); setFocusedStaffId(person.userId); requestCameraRevision(value => value + 1);
  };
  const revealStaff=(people:RevealStaffPerson[])=>{
    const current=people.filter(person=>hasMapLocation(person));if(!current.length)return;
    setSelectedEquipmentId(null);setEquipmentIds(null);setRevealOpen(false);chooseStaffVisibility(true);setRevealedStaffIds(current.map(person=>person.userId));
    closeActivity();cancelCenterRequest();setCenterOnMe(false);setSelectedPinId(null);setSelectedGate(null);setFocusedGateId(null);setFocusedDeviceId(current.length===1?current[0].deviceId:undefined);setFocusedStaffId(current.length===1?current[0].userId:null);requestCameraRevision(value=>value+1);
  };
  useEffect(()=>{
    if(callSort!=="nearest"||originRequested.current)return;
    originRequested.current=true;
    if(!navigator.geolocation){setLocationError(es?"GPS no disponible":"Your location is unavailable");return;}
    navigator.geolocation.getCurrentPosition(position=>setOrigin({latitude:position.coords.latitude,longitude:position.coords.longitude}),()=>setLocationError(es?"No se pudo obtener su ubicación; lista por nombre.":"Your location could not be obtained; showing names in order."),{maximumAge:60000,timeout:10000});
  },[callSort,es]);
  const toggleStaffVisibility=()=>{
    if (selectorAboveMap && !staffVisible && staffHiddenAt && coverage.dataUpdatedAt <= staffHiddenAt) void coverage.refetch();
    chooseStaffVisibility(!staffVisible);
    setFocusedStaffId(null);
    if(!staffVisible)setRevealedStaffIds(null);
  };
  const pins = coverage.data?.pins ?? [];
  const selectedPin = pins.find(pin => pin.id === selectedPinId);
  const pinEditAction = selectedPin && !instant && (
    <button type="button" className="gate-history-filter" onClick={() => {
      setEditingPin({ pin: selectedPin, latitude: selectedPin.latitude, longitude: selectedPin.longitude });
      setMovingPin(null);
    }}>
      {selectorAboveMap ? (es ? "Editar pin" : "Edit Pin") : (es ? "Editar detalles" : "Edit Details")}
    </button>
  );
  function sortOnCall(value: StaffSort) {
    setCallSort(value); setLocationError("");
    if (value === "nearest") {
      if (!navigator.geolocation) { setLocationError(es ? "GPS no disponible" : "Your location is unavailable"); return; }
      originRequested.current=true;
      navigator.geolocation.getCurrentPosition(position => setOrigin({latitude:position.coords.latitude,longitude:position.coords.longitude}), () => {setOrigin(null);setLocationError(es ? "No se pudo obtener su ubicación; lista por nombre." : "Your location could not be obtained; showing names in order.");}, {maximumAge:60000,timeout:10000});
    }
  }
  useEffect(() => {
    const applyNativeSort = (event: Event) => {
      const value = (event as CustomEvent<string>).detail;
      if (["name", "nearest", "first", "latest"].includes(value)) sortOnCall(value as StaffSort);
    };
    window.addEventListener("gate-native-map-staff-sort", applyNativeSort);
    return () => window.removeEventListener("gate-native-map-staff-sort", applyNativeSort);
  }, []);
  function recenterMe() {
    setSelectedEquipmentId(null);setEquipmentIds(null);
    if(centeringMe)return;setCenterError("");
    if(!navigator.geolocation){setCenterError(es?"GPS no disponible":"Your location is unavailable");return;}
    setCenteringMe(true);const request=++centerRequest.current;
    navigator.geolocation.getCurrentPosition(position=>{
      if(request!==centerRequest.current)return;
      closeActivity();setOrigin({latitude:position.coords.latitude,longitude:position.coords.longitude});setLocationError("");
      setSelectedPinId(null);setFocusedStaffId(null);setFocusedGateId(null);setSelectedGate(null);setCenterOnMe(true);requestCameraRevision(value=>value+1);setCenteringMe(false);
    },()=>{if(request!==centerRequest.current)return;setCenterError(es?"No se pudo obtener su ubicación.":"Your location could not be obtained.");setCenteringMe(false);},{maximumAge:0,timeout:10000,enableHighAccuracy:true});
  }
  async function changePinRemoval(pinId:string,removed:boolean) {
    if(pinChanging)return; setPinChanging(true);setPinError("");
    try {await changeOverRequest(`/map-pins/${pinId}/removal`,{removed});setSelectedPinId(removed?null:pinId);setRemovedPinId(removed?pinId:null);await coverage.refetch();}
    catch(error){setPinError(error instanceof Error?error.message:"Pin could not be changed");}
    finally{setPinChanging(false);}
  }
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; pinId?: string }>).detail;
      if (!detail || !selectedPin || detail.pinId !== selectedPin.id) return;
      if (detail.action === "close") setSelectedPinId(null);
      else if (!instant && detail.action === "edit") { setEditingPin({pin:selectedPin,latitude:selectedPin.latitude,longitude:selectedPin.longitude}); setMovingPin(null); }
      else if (!instant && detail.action === "move") { setMovingPin(selectedPin); setMovingGate(null); setDropping(false); setSelectedPinId(null); closeActivity(); }
      else if (!instant && detail.action === "remove") void changePinRemoval(selectedPin.id,true);
    };
    window.addEventListener("gate-native-map-pin-detail",receive);
    return () => window.removeEventListener("gate-native-map-pin-detail",receive);
  },[selectedPin,instant,pinChanging]);
  const shownGates = gates;
  const activityGate = gates.find(gate => gate.id === activityGateId);
  const selected = shownGates.find(gate => gate.id === selectedGate);
  const personIcon = (person?: { compliance?: { color: "red" | "amber" | "green" } }) => `${import.meta.env.BASE_URL}images/map-people/${person?.compliance?.color ?? "red"}.png`;
  const appPointId = (userId: number, deviceId?: string) => (selectorAboveMap ? "staff:app:" : "staff:") + userId + (deviceId ? ":device:" + encodeURIComponent(deviceId) : "");
  const desktopPointId = (userId: number) => selectorAboveMap ? "staff:pc:" + userId : "staff:" + userId;
  const lastKnownLabel = es ? "Última ubicación conocida" : "Last known location";
  const ownAppLocation = selectorAboveMap ? appStaff.find(person => person.userId === user?.userId && !person.demonstration && hasMapLocation(person))?.location : null;
  const separateMarkers = Boolean(ownDevice && ownAppLocation && Math.abs(ownDevice.latitude - ownAppLocation.latitude) < 0.0002 && Math.abs(ownDevice.longitude - ownAppLocation.longitude) < 0.0002);
  const selectedPhone = selectorAboveMap && staffVisible && focusedStaffId !== null
    ? appStaff.find(person => person.userId === focusedStaffId && (!focusedDeviceId || person.deviceId === focusedDeviceId) && hasMapLocation(person) && !person.demonstration) : undefined;
  const selectedPhoneRoutes = useQuery({
    queryKey: ["gate-map-phone-routes", deviceScope, selectedPhone?.userId],
    queryFn: () => changeOverRequest<Coverage>("/coverage-map?phoneMotion=true&routeUserId=" + selectedPhone!.userId),
    enabled: !!selectedPhone && !selectedPhone.deviceId && !instant && !coverageRedacted && selectedPhone.locationReason !== "sharing_off",
    refetchInterval: 30_000, retry: false, gcTime: 0,
  });
  const phoneRoutes = selectedPhone && !selectedPhone.deviceId && !coverageRedacted && !selectedPhoneRoutes.isError
    ? selectedPhoneRoutes.data?.staff.find(person => person.userId === selectedPhone.userId)?.drives ?? [] : [];
  const points: MapboxPoint[] = [
    ...shownGates.flatMap(gate => {
      const latitude = gate.latitude ?? gate.siteLatitude, longitude = gate.longitude ?? gate.siteLongitude;
      const staffed = duties.some(duty => duty.stationId === gate.id);
      const permittedWatchRows = [
        ...(!coverageRedacted ? duties : []),
        ...(![401, 403].includes((activeWatches.error as { status?: number } | null)?.status ?? 0) ? activeWatches.data?.watches ?? [] : []),
      ];
      const watchStanders = gate.active !== false && !instant ? [...new Map(permittedWatchRows.filter(watch => String(watch.stationId).trim().toLowerCase() === String(gate.id).trim().toLowerCase()).map(watch => [watch.userId ?? watch.name, watch])).values()].map(duty => {
        const person = appStaff.find(person => person.userId === duty.userId);
        const appFix = person?.fresh && !person.lastKnown && !person.demonstration ? person.location : null;
        const appPerson = Boolean(person && !person.demonstration && person.locationSource !== null);
        const fix = appFix ?? (!appPerson && duty.userId === user?.userId && ownDevice && !ownDevice.lastKnown ? ownDevice : null);
        const accuracy = fix ? (fix as { accuracy?: number }).accuracy : undefined;
        const age = fix ? Date.now() - Date.parse(fix.capturedAt) : Infinity;
        const reportAge = person?.location ? Date.now() - Date.parse(person.location.capturedAt) : Infinity;
        const plottedLocationEvidence = Boolean(person && !person.demonstration && hasMapLocation(person) && person.location && Number.isFinite(reportAge) && reportAge >= -30000 && reportAge <= locationFreshMs);
        const ownSessionEvidence = Boolean(user?.userId) && duty.userId === user?.userId && !user?.offlineOnly && !coverageRedacted;
        let presence: "on" | "off" | "unconfirmed" | "unavailable" = plottedLocationEvidence || ownSessionEvidence || Boolean(fix) ? "unconfirmed" : "unavailable";
        if (fix && Number.isFinite(age) && age >= -30000 && age <= locationFreshMs && typeof accuracy === "number" && accuracy >= 0 && accuracy <= 100 && typeof gate.latitude === "number" && typeof gate.longitude === "number" && Number.isFinite(gate.latitude) && Number.isFinite(gate.longitude) && typeof gate.geofenceRadiusM === "number" && Number.isFinite(gate.geofenceRadiusM) && gate.geofenceRadiusM > 0) {
          const fence = evaluateGpsFence({ gps: "locked", origin: fix, site: { latitude: gate.latitude, longitude: gate.longitude, siteRadiusMeters: gate.geofenceRadiusM } });
          const distance = (fence.milesToSite ?? Infinity) * 1609.344;
          presence = distance + accuracy <= gate.geofenceRadiusM ? "on" : distance - accuracy > gate.geofenceRadiusM ? "off" : "unconfirmed";
        }
        return { name: duty.name.trim(), presence };
      }).filter(stander => stander.name) : [];
      const watchLine = gate.active !== false ? `${es ? "En vigilancia" : "On watch"}: ${watchStanders.map(stander => stander.name + " ✓").join(", ")}` : "";
      // John confirmed these two gates belong to MidCon; the schema has no owner field.
      const confirmedMidConGate = user?.vendorId === 1054 && gate.siteName.toLowerCase().replace(/[^a-z0-9]/g, "") === "longhornsuperior420" && ["outercircle", "innercircle"].includes(gate.name.toLowerCase().replace(/[^a-z0-9]/g, ""));
      return typeof latitude === "number" && typeof longitude === "number" ? [{ id: `gate:${gate.id}`, latitude, longitude, title: [gateLocationLabel({ name: gate.siteName, partnerName: gate.partnerName }, gate, gates), gate.active === false ? es ? "Inactivo" : "Inactive" : coverage.isSuccess ? staffed ? c.staffed : c.unstaffed : null].filter(Boolean).join(" · "), label: "G", locationIcon: "gate" as const, fullLabel: [`${gate.siteName}`, `${gate.name} ${gate.active === false ? es ? "Inactivo" : "Inactive" : es ? "Activo" : "Active"}`, watchLine].filter(Boolean).join("\n"), watchStanders: gate.active !== false ? watchStanders : undefined, watchLabel: es ? "En vigilancia" : "On watch", companyHeader: confirmedMidConGate ? locatorCompany : undefined, fullLabelMinZoom: 9.9, color: gate.active === false ? "#9ca3af" : brand.primary, onHover: () => openActivity(gate.id, true), onLeave: leaveActivity, onClick: () => { openActivity(gate.id, true); setSelectedEquipmentId(null);setEquipmentIds(null);setSelectedGate(gate.id); setSelectionGateId(gate.id); setFocusedGateId(gate.id); setFocusedStaffId(null); requestCameraRevision(value => value + 1); } }] : [];
    }),
    ...appStaff.flatMap((person): MapboxPoint[] => {
      if (!staffVisible || (!selectorAboveMap && ownDevice && person.userId === user?.userId && !person.deviceId) || !hasMapLocation(person) || !person.location ||
        (revealedStaffIds !== null && !revealedStaffIds.includes(person.userId))) return [];
      // Existing coverage builds use the same native work-duty feed without a source field.
      const appMarker = selectorAboveMap && !person.demonstration && person.locationSource !== null;
      const sourceLabel = appMarker ? (es ? "App VNDRLY" : "VNDRLY app") : "";
      const caption = appMarker
        ? locatorLines({ ...person, drives: selectedPhone?.userId === person.userId && !person.deviceId ? phoneRoutes : person.drives }, Boolean(es))
        : [person.name, sourceLabel, person.lastKnown ? lastKnownLabel : ""].filter(Boolean);
      return [{ id: appPointId(person.userId, person.deviceId), latitude: person.location.latitude, longitude: person.location.longitude,
        title: [...caption, person.demonstration ? "Sample location" : "", ...(person.compliance?.reasons ?? [])].filter(Boolean).join(" · "),
        label: "●", fullLabel: caption.join("\n"), fullLabelMinZoom: 9.9,
        companyHeader: appMarker ? locatorCompany : undefined,
        popupHtml: appMarker ? locatorHtml(caption, locatorCompany) : undefined, popupOnHover: appMarker, popupClassName: "gate-map-activity-popup",
        imageUrl: appMarker ? import.meta.env.BASE_URL + "images/map-people/green.png" : personIcon(person), personMarker: true,
        color: appMarker || person.onShift ? "#22c55e" : brand.primary, lastKnown: person.lastKnown,
        markerOffset: person.markerOffset ?? (separateMarkers && person.userId === user?.userId ? [14, 0] : undefined), onClick: () => focusStaff(person) }];
    }),
  ];
  const vehiclePoints = (coverage.data?.vehicles ?? []).map(vehicle => ({ id: `vehicle:${vehicle.runId}`, latitude: vehicle.latitude, longitude: vehicle.longitude,
    title: `${vehicle.vehicleLabel || "Vehicle"} · ${vehicle.driverName || vehicle.title}`, label: "T", color: brand.primary,
    popupHtml: gateMapVehiclePopup(vehicle, es), popupOnHover: true, popupClassName: "gate-map-vehicle-popup" }));
  const pinPoints = pins.map(pin => ({id:`pin:${pin.id}`,latitude:pin.latitude,longitude:pin.longitude,title:pin.label,label:"P",color:brand.primary,onClick:()=>{closeActivity();cancelCenterRequest();setCenterOnMe(false);setSelectedPinId(pin.id);setSelectedEquipmentId(null);setEquipmentIds(null);setSelectedGate(null);setFocusedGateId(null);setFocusedStaffId(null);requestCameraRevision(value => value + 1);}}));
  const myPoint = centerOnMe && origin ? {id:"my-location",...origin,title:user?.displayName || (es?"Mi ubicación":"My location"),label:"●",color:"#ffffff",imageUrl:personIcon(staff.find(person=>person.userId===user?.userId)),personMarker:true} : null;
  const equipmentPoints=!instant&&equipmentVisible?trackedEquipment.flatMap(item=>item.location&&(equipmentIds===null||equipmentIds.includes(item.id))?[{id:`equipment:${item.id}`,latitude:item.location.latitude,longitude:item.location.longitude,title:item.name,label:item.profile.equipmentType==="booth"?"B":item.profile.equipmentType==="trailer"?"T":"E",fullLabel:item.name,fullLabelMinZoom:9.9,color:item.location.freshness==="last_known"?"#9ca3af":brand.primary,onClick:()=>revealEquipment([item])}]:[]):[];
  const selectedEquipment=equipmentVisible&&!instant?trackedEquipment.find(item=>item.id===selectedEquipmentId):undefined;
  const ownPerson = staff.find(person => person.userId === user?.userId);
  const ownName = ownPerson?.name || user?.displayName || (es ? "Yo" : "Me");
  const desktopLabel = es ? "Esta computadora" : "This PC";
  const signedInMinutes = typeof user?.iat === "number" && user.iat > 0 && user.iat * 1000 <= Date.now() ? Math.floor((Date.now() - user.iat * 1000) / 60000) : null;
  const pcMinutes = ownDevice?.locationMoved
    ? ownDevice.stoppedSince ? Math.max(0, Math.floor(((ownDevice.lastKnown ? Date.parse(ownDevice.capturedAt) : Date.now()) - Date.parse(ownDevice.stoppedSince)) / 60000)) : null
    : signedInMinutes;
  const desktopLocationLabel = ownDevice?.lastKnown ? lastKnownLabel : es ? "Ubicación actual" : "Current location";
  const desktopLocationValue = ownDevice ? `${ownDevice.latitude.toFixed(5)}, ${ownDevice.longitude.toFixed(5)}` : "";
  const desktopCaption = [`${ownName} PC`, `${desktopLocationLabel}${desktopLocationValue ? ": " + desktopLocationValue : ""}`,
    (es ? "Tiempo en ubicación: " : "Time at location: ") + (pcMinutes !== null ? pcMinutes + " min" : "—"),
    (es ? "Sesión iniciada hace: " : "Signed-in session: ") + (signedInMinutes === null ? "—" : signedInMinutes + " min")];
  const selfPoint: MapboxPoint | null = ownDevice && staffVisible && (revealedStaffIds === null || revealedStaffIds.includes(ownDevice.userId))
    ? { id: desktopPointId(ownDevice.userId), ...ownDevice,
      title: [...desktopCaption, ...(ownPerson?.compliance?.reasons ?? [])].join(" · "),
      fullLabel: selectorAboveMap ? desktopCaption.join("\n") : ownName, fullLabelMinZoom: 0,
      companyHeader: selectorAboveMap ? locatorCompany : undefined,
      popupHtml: selectorAboveMap ? locatorHtml(desktopCaption, locatorCompany) : undefined, popupOnHover: selectorAboveMap, popupClassName: "gate-map-activity-popup",
      locationIcon: selectorAboveMap ? "desktop" : undefined, imageUrl: selectorAboveMap ? undefined : personIcon(ownPerson),
      personMarker: !selectorAboveMap, color: selectorAboveMap ? "#38a6ff" : undefined, markerOffset: separateMarkers ? [-14, 0] : undefined } : null;
  const staffFocusPointId = focusedStaffId == null ? null : points.find(point => point.id === appPointId(focusedStaffId, focusedDeviceId))?.id ?? desktopPointId(focusedStaffId);
  const staffFitPoints = selectorAboveMap && selfPoint ? [...points, selfPoint] : points;
  const phoneRouteLines = phoneRoutes.map((drive, index) => ({
    id: "phone-route:" + selectedPhone!.userId + ":" + index,
    coordinates: drive.coordinates,
    color: "#22c55e", width: 4, opacity: index === 0 ? 0.95 : 0.5,
  }));
  const mapSites = [...new Map(gates.map(gate => [gate.siteId, gate])).values()];
  const siteOwnerDetails = useQueries({ queries: mapSites.map(gate => ({
    queryKey: ["gate-map-site-owner", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, gate.siteId],
    queryFn: () => getSiteLocation(gate.siteId), enabled: showSiteLocations && Boolean(user?.userId), staleTime: 300_000, retry: false as const,
  })) });
  const partnerOwnerIds = [...new Set(siteOwnerDetails.flatMap(query => query.data && Number.isSafeInteger(query.data.partnerId) && query.data.partnerId > 0 ? [query.data.partnerId] : []))];
  const siteOwnerProfiles = useQueries({ queries: partnerOwnerIds.map(partnerId => ({
    queryKey: ["gate-map-partner-owner", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, partnerId],
    queryFn: () => getPartner(partnerId), enabled: showSiteLocations && Boolean(user?.userId), staleTime: 300_000, retry: false as const,
  })) });
  const sitePoints: MapboxPoint[] = showSiteLocations ? mapSites.flatMap((gate, index) => {
    if (typeof gate.siteLatitude !== "number" || typeof gate.siteLongitude !== "number") return [];
    const site = siteOwnerDetails[index]?.data;
    const owner = siteOwnerProfiles.find(query => query.data?.id === site?.partnerId)?.data;
    const companyName = owner?.name ?? gate.partnerName;
    const siteName = site?.name ?? gate.siteName;
    const state = typeof site?.isActive === "boolean" ? site.isActive ? es ? "Activo" : "Active" : es ? "Inactivo" : "Inactive" : "";
    return [{ id: `site:${gate.siteId}`, latitude: gate.siteLatitude, longitude: gate.siteLongitude, title: gate.siteName, label: gate.siteName,
      fullLabel: [siteName, state].filter(Boolean).join(" "), fullLabelMinZoom: 9.9, locationIcon: "site" as const, color: brand.primary,
      companyHeader: companyName ? { name: companyName, logoUrl: owner?.logoSquareUrl || owner?.logoUrl || VNDRLY_LOGO_SQUARE, fallbackLogoUrl: VNDRLY_LOGO_SQUARE } : undefined }];
  }) : [];
  const destinationPoints: MapboxPoint[] = [...new Map(gates.flatMap(gate => (gate.topology?.destinations ?? []).map(destination => [`${gate.siteId}:${destination.id}`, { destination, siteId: gate.siteId }] as const))).values()].flatMap(({destination, siteId}) => {
    const linkedGate = gates.find(gate => gate.id === destination.gateId);
    const latitude = destination.latitude ?? linkedGate?.latitude;
    const longitude = destination.longitude ?? linkedGate?.longitude;
    if (latitude == null || longitude == null) return [];
    return [{id:`destination:${siteId}:${destination.id}`, latitude, longitude, title:destination.name, label:destination.name,
      fullLabel:destination.name, fullLabelMinZoom:9.9, locationIcon:"site" as const,
      color:destination.active === false ? "#9ca3af" : brand.primary}];
  });
  const allPoints: MapboxPoint[] = [...sitePoints, ...destinationPoints, ...staffFitPoints, ...equipmentPoints, ...vehiclePoints, ...pinPoints, ...(myPoint && staffVisible && !selfPoint ? [myPoint] : []), ...(!selectorAboveMap && selfPoint ? [selfPoint] : [])];
  const nativeMapPoints = allPoints.map(point => ({ id:point.id, latitude:point.latitude, longitude:point.longitude, title:point.title, label:point.label, color:point.color, fullLabel:"fullLabel" in point ? point.fullLabel : undefined }));
  const nativeMapFitPoints = (equipmentVisible&&equipmentIds!==null&&!instant?equipmentPoints:staffFitPoints.filter(point=>point.id.startsWith(!staffVisible||revealedStaffIds===null?"gate:":"staff:"))).map(point => ({ id:point.id, latitude:point.latitude, longitude:point.longitude, title:point.title, label:point.label, color:point.color }));
  const nativeMapLines = [...(showLinks?linkedLines:[]),...physicalLines];
  const nativeMapCircles = gateMapSiteBoundaryCircles(gates,brand.primary);
  const selectedPointId = selectedEquipment ? `equipment:${selectedEquipment.id}` : myPoint ? myPoint.id : selectedPin ? `pin:${selectedPin.id}` : staffFocusPointId != null ? staffFocusPointId : selected ? `gate:${selected.id}` : null;
  const focusedPoint = (selectedEquipment ? equipmentPoints.find(point=>point.id===`equipment:${selectedEquipment.id}`):undefined) ?? myPoint ?? allPoints.find(point => point.id === (selectedPin ? `pin:${selectedPin.id}` : staffFocusPointId != null ? staffFocusPointId : `gate:${focusedGateId}`));
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; id?: string; latitude?: number; longitude?: number }>).detail;
      if (!detail || typeof detail.action !== "string") return;
      const latitude = detail.latitude, longitude = detail.longitude;
      const validLocation = typeof latitude === "number" && Number.isFinite(latitude) && Math.abs(latitude) <= 90 && typeof longitude === "number" && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
      if (detail.action === "point" && typeof detail.id === "string") {
        const id = detail.id;
        if (id.startsWith("gate:")) { const gate = gates.find(row => `gate:${row.id}` === id); if (!gate) return; openActivity(gate.id,true); setSelectedEquipmentId(null);setEquipmentIds(null);setSelectedGate(gate.id);setSelectionGateId(gate.id);setFocusedGateId(gate.id);setFocusedStaffId(null);requestCameraRevision(value=>value+1); }
        else if (id.startsWith("staff:")) { const person = staff.find(row => appPointId(row.userId, row.deviceId) === id || desktopPointId(row.userId) === id); if (person && staffVisible && hasMapLocation(person)) focusStaff(person); }
        else if (id.startsWith("equipment:")) { const item = trackedEquipment.find(row => `equipment:${row.id}` === id); if (item && equipmentVisible && !instant) revealEquipment([item]); }
        else if (id.startsWith("pin:")) { const pin = pins.find(row => `pin:${row.id}` === id); if (!pin) return;closeActivity();cancelCenterRequest();setCenterOnMe(false);setSelectedPinId(pin.id);setSelectedEquipmentId(null);setEquipmentIds(null);setSelectedGate(null);setFocusedGateId(null);setFocusedStaffId(null);requestCameraRevision(value=>value+1); }
      } else if (detail.action === "tap" && validLocation) {
        if (droppingGate && !instant) {setGateDraft({latitude,longitude,siteId:selectionGate?.siteId && managementSites.some(s=>s.id===selectionGate.siteId)?selectionGate.siteId:managementSites[0]?.id});setDroppingGate(false);closeExpanded();}
        else if (movingPin) placeMovedPin(latitude,longitude);
        else if (movingGate) {const gate=gates.find(row=>row.id===movingGate);setGateDraft({latitude,longitude,gateId:movingGate,siteId:gate?.siteId});setMovingGate(null);closeExpanded();}
        else if (dropping && !instant) {setDraftPin({latitude,longitude});setDropping(false);setExpanded(false);}
      } else if (detail.action === "drag" && validLocation && typeof detail.id === "string") {
        if (movingPin && detail.id === `pin:${movingPin.id}`) placeMovedPin(latitude,longitude);
        else if (movingGate && detail.id === `gate:${movingGate}`) {const gate=gates.find(row=>row.id===movingGate);setGateDraft({latitude,longitude,gateId:movingGate,siteId:gate?.siteId});setMovingGate(null);closeExpanded();}
      } else if (detail.action === "longpress" && validLocation && !instant && managementSites.length) {
        setGateDraft({latitude,longitude,siteId:selectionGate?.siteId??managementSites[0]?.id});closeExpanded();
      }
    };
    window.addEventListener("gate-native-map-action",receive);
    return () => window.removeEventListener("gate-native-map-action",receive);
  }, [droppingGate,dropping,movingPin,movingGate,instant,managementSites,selectionGate,gates,staff,staffVisible,equipmentVisible,trackedEquipment,pins]);
  const helper = useNextSteps();
  const guideContext = { siteId: selectionGate?.siteId ?? helper?.selected?.context?.siteId, stationId: selectionGate?.id ?? helper?.selected?.context?.stationId, siteName: selectionGate?.siteName, stationName: selectionGate?.name };
  const scopeId = gateGuideScope("map", guideContext);
  const guided = gateGuideMatches(helper?.selected, "gate-map-and-log", guideContext);
  useGuidedTarget({ scopeId, targetId: showActivityFooter && selectionGate ? "open-log" : "choose-gate", prompt: showActivityFooter && selectionGate ? "Read the last gate-confirmed location separately from intended destination, then open this gate's recorded log. Map positions are not live vehicle GPS." : "Choose the gate to inspect its saved locations and movements." }, guided && coverage.isSuccess && (showActivityFooter || !selectionGate), 25);
  useCardNextSteps({
    choices: [
      { id: "staff", title: "Reveal staff", prepare: () => { setRevealOpen(true); setEquipmentOpen(false); setSettingsOpen(false); } },
      { id: "equipment", title: "Reveal equipment", prepare: () => { setRevealOpen(false); setEquipmentOpen(true); setSettingsOpen(false); } },
      { id: "controls", title: "Use map controls", prepare: () => { setRevealOpen(false); setEquipmentOpen(false); setSettingsOpen(true); } },
    ],
    card: "gate-map", task: revealOpen ? "staff" : equipmentOpen ? "equipment" : "controls", scope: scopeId,
    enabled: Boolean(user?.vendorId) && coverage.isSuccess,
    title: revealOpen ? "Reveal staff" : equipmentOpen ? "Reveal equipment" : "Use the Gate Map",
    steps: revealOpen ? ["Use SHOW to reveal staff locations, or HIDE to hide them.", "Expand a group and use its location control to focus the available people. Use All to include everyone.", "Only current, shared locations can be pinned. On Shift alone does not provide GPS. Staff without a current location remain in the list."] : equipmentOpen ? ["Use SHOW to reveal tracked equipment, or HIDE to hide it.", "Choose a category or item to focus its recorded location. Equipment must be configured for map tracking and have a recorded location.", "Check whether the position is current or last known. A last-known position is not proof that equipment is still there."] : ["Use Site | Gate to select a gate, or All for the full coverage view.", "The people and equipment icons open Reveal Staff and Reveal Equipment. SHOW/HIDE controls their pins.", "Settings controls map layers. Center on Me requests your device GPS. Fit to coverage returns to the full view.", "The expand control enlarges the map. In Live mode staff and equipment refresh every 30 seconds; Day of shows a historical snapshot. Vehicle records are gate-confirmed positions, not continuous vehicle GPS."],
    target: instant || coverage.isError ? null : revealOpen ? "staff-visibility" : equipmentOpen ? "equipment-visibility" : "map-settings",
    prompt: instant ? "Historical view is selected. Return to Live for current equipment and automatic updates." : revealOpen ? (staffVisible ? "Staff locations are shown. A person still needs a current shared location to appear." : "Staff locations are hidden. Use SHOW in Reveal Staff.") : equipmentOpen ? (equipmentQuery.isError ? "Equipment could not load. Use Retry in the equipment menu." : equipmentVisible ? "Tracked equipment locations are shown. Read the freshness before relying on a position." : "Equipment locations are hidden. Use SHOW in Reveal Equipment.") : "Choose the map control for your task. Help follows the staff and equipment menus when you open them.",
  });
  useAskVSurfaceControls(() => {
    if(suspended || !user?.vendorId)return [];
    const result=(message:string)=>({ok:true,message});
    const toggle=(id:string,label:string,on:boolean,set:(value:boolean)=>void)=>({id,label,section:"map",kind:"toggle" as const,value:on?"on":"off",options:["on","off"],run:(value:string)=>{set(value==="on");return result(`Requested ${label}: ${value}.`);}});
    const reveal=(request:Record<string,string>)=>{setVirtualMapRequest(request);return waitForGateMapView(`${window.location.pathname}?${new URLSearchParams(request)}`,()=>readAskVPageContext(window.location.pathname),subscribeAskVPageContext);};
    return [
      toggle("map-settings","Map settings",settingsOpen,value=>{setRevealOpen(false);setEquipmentOpen(false);setSettingsOpen(value);}),
      toggle("staff-panel","Reveal Staff menu",revealOpen,value=>{setEquipmentOpen(false);setSettingsOpen(false);setRevealOpen(value);}),
      toggle("equipment-panel","Reveal Equipment menu",equipmentOpen,value=>{setRevealOpen(false);setSettingsOpen(false);setEquipmentOpen(value);}),
      toggle("staff-markers","Staff markers",staffVisible,chooseStaffVisibility),
      toggle("equipment-markers","Equipment markers",equipmentVisible,setEquipmentVisible),
      toggle("links","Links",showLinks,setShowLinks),toggle("site-locations","Site locations",showSiteLocations,setShowSiteLocations),
      toggle("dark-mode","Dark mode",darkMode,setDarkMode),
      toggle("full-map","Full map",expanded,value=>{if(value)setExpanded(true);else closeExpanded();}),
      {id:"map-style",label:"Map style",section:"map",kind:"choice" as const,value:styleKind==="satellite"?"Satellite":darkMode?"Dark streets":"Streets",options:["Dark streets","Streets","Satellite"],run:(value:string)=>{setStyleKind(value==="Satellite"?"satellite":"street");if(value!=="Satellite")setDarkMode(value==="Dark streets");return result(`Requested ${value} map style.`);}},
      {id:"reveal-person",label:"Reveal and focus an authorized staff report",section:"map",kind:"choice" as const,options:staff.filter(hasMapLocation).map(person=>mapControlOption(person.name,deviceStaffPointId(person))),run:(value:string)=>{const matches=staff.filter(person=>hasMapLocation(person)&&mapControlOption(person.name,deviceStaffPointId(person))===value);if(matches.length!==1)return {ok:false,message:"Choose one exact authorized staff/device report."};const person=matches[0];return reveal({staffUserId:String(person.userId),...(person.deviceId?{staffDeviceId:person.deviceId}:{})});}},
      {id:"reveal-equipment",label:"Reveal and focus tracked equipment",section:"map",kind:"choice" as const,options:trackedEquipment.filter(item=>item.location).map(item=>mapControlOption(item.name,item.id)),run:(value:string)=>{const matches=trackedEquipment.filter(item=>item.location&&mapControlOption(item.name,item.id)===value);return matches.length===1?reveal({equipmentId:matches[0].id}):{ok:false,message:"Choose one exact tracked equipment report."};}},
      {id:"show-gate",label:"Show a gate on the map",section:"map",kind:"choice" as const,options:gates.map(gate=>mapControlOption(`${gate.siteName} | ${gate.name}`,gate.id)),run:(value:string)=>{const matches=gates.filter(gate=>mapControlOption(`${gate.siteName} | ${gate.name}`,gate.id)===value);if(matches.length!==1)return {ok:false,message:"Choose one exact authorized gate."};selectMapGate(matches[0].id);return result("Selected the requested gate on the map.");}},
      {id:"center-on-me",label:"Center on me",section:"map",kind:"button" as const,options:["activate"],disabled:centeringMe,run:()=>{recenterMe();return result("Requested this device's permitted location. Check the map for its current fix.");}},
      {id:"fit-map",label:"Fit to coverage",section:"map",kind:"button" as const,options:["activate"],run:()=>{setSelectedEquipmentId(null);setEquipmentIds(null);setRevealedStaffIds(null);closeActivity();cancelCenterRequest();setCenterOnMe(false);setFocusedGateId(null);setFocusedStaffId(null);setSelectedPinId(null);requestCameraRevision(value=>value+1);return result("Requested the full coverage view.");}},
      ...(embedded?[toggle("administration","Administrative functions",adminOpen,setAdminOpen)]:[]),
    ];
  });
  if (user && !user.vendorId) return null;
  const pinSites = sites.length ? sites : managementSites;
  const openDirections = (latitude: number, longitude: number) => {
    if (droppingGate || dropping || movingGate || movingPin) return;
    closeActivity();
    setFocusedStaffId(null);
    setSelectedPinId(null);
    setSelectedEquipmentId(null);
    setDirectionsPoint({ latitude, longitude });
  };
  const fullScreenTimeRow = expanded && (selectorAboveMap || embedded) && !iosView;
  const gatePicker = expanded &&
    (showGateSelector || embedded) &&
    allPoints.some((point) => point.id.startsWith("gate:")) && (
      <GateDropdown
        aria-label={es ? "Sitio | Acceso" : "Site | Gate"}
        className="gate-map-fullscreen-gate-picker"
        value={activityGateId ?? ""}
        options={[
          { value: "", label: es ? "Todos los accesos" : "All gates" },
          ...gates
            .filter((gate) =>
              allPoints.some((point) => point.id === `gate:${gate.id}`),
            )
            .map((gate) => ({
              value: gate.id,
              label: `${gate.siteName} | ${gate.name}`,
            })),
        ]}
        onValueChange={(id) => {
          if (!id) closeActivity();
          else
            allPoints.find((point) => point.id === `gate:${id}`)?.onClick?.();
        }}
      />
    );
  const onCallPeople =
    groups.find((group) => group.id === "call")?.people ?? [];
  const onCallRow = <GateOnCallRow es={es} callSort={callSort} sortOnCall={sortOnCall} ready={coverage.isSuccess} locationError={locationError} onCallPeople={onCallPeople} focusStaff={focusStaff}/>;
  const refreshButton = <button type="button" className="gate-presence-refresh gate-map-refresh group" aria-label={c.refresh} title={c.refresh} onClick={() => void coverage.refetch({cancelRefetch:false})}><SphereBackButton size={33} backStyle overlay={<RefreshCw size={16.5}/>}/></button>;
  const refreshControl = <span className="gate-map-header-actions">
    {activityInMap && showActivityPanel && <button type="button" className="gate-presence-refresh gate-map-site-activity-toggle group" aria-label={es ? "Actividad del sitio" : "Site Activity"} title={es ? "Actividad del sitio" : "Site Activity"} aria-expanded={siteActivityOpen} aria-controls="gate-map-site-activity-layer" onClick={()=>{setLocationsOpen(false);setAdministrationOpen(false);setSiteActivityOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<Eye aria-hidden="true" size={16.5}/>} /></button>}
    {siteListInMap && siteList && <button type="button" className="gate-presence-refresh group" aria-label={es ? "Ubicaciones de sitios" : "Site locations"} title={es ? "Ubicaciones de sitios" : "Site locations"} aria-expanded={locationsOpen} aria-controls="gate-map-locations-layer" onClick={()=>{setSiteActivityOpen(false);setAdministrationOpen(false);setLocationsOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<MapPin aria-hidden="true" size={16.5}/>} /></button>}
    {embedded && !expanded && <button type="button" className="gate-presence-refresh group" aria-label={es ? "Funciones administrativas" : "Administrative functions"} aria-expanded={adminOpen} aria-controls="gate-administration" onClick={()=>{if(iosView)closeExpanded();setAdminOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<Settings2 size={16.5}/>} /></button>}
    {administrationInMap && <button type="button" className="gate-presence-refresh group" aria-label={es ? "Funciones administrativas" : "Administrative functions"} title={es ? "Funciones administrativas" : "Administrative functions"} aria-expanded={administrationOpen} aria-controls="gate-map-administration-layer" onClick={()=>{setLocationsOpen(false);setSiteActivityOpen(false);setAdministrationOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<Settings2 aria-hidden="true" size={16.5}/>} /></button>}
    {refreshButton}
  </span>;
  const mapTimeControl = <div key="coverage-time" id="gate-map-time-native-slot" hidden={!expanded && Boolean(toolbarTarget)} data-instant={instant ?? ""} data-live-connected={coverage.isSuccess && coverage.fetchStatus !== "paused" ? "1" : "0"}>
    <GateMapTimeControl instant={instant} onChange={value => setAt(value ?? "")} liveConnected={coverage.isSuccess && coverage.fetchStatus !== "paused"} liveTarget={!expanded && !activityInMap ? liveTarget : null} toolbarTarget={!expanded ? toolbarTarget : null} es={Boolean(es)} clockAction={expanded || (!expanded && !selectorAboveMap) ? undefined : refreshControl} />
  </div>;
  const gateSelector = showGateSelector && <GateSiteGateSelect sites={sites} siteId={selectionGate?.siteId ?? 0}
    gate={selectionGate} gateOptions={gates} gpsStatus="unavailable" allOptionLabel={c.all} testId="select-gate-map-location"
    showGateStatus={selectorAboveMap} formatOptionLabel={selectorAboveMap ? gateDashboardSelectorLabel : undefined}
    onChange={(_siteId, gateId) => selectMapGate(gateId)} />;
  return <>
  {siteComAdminAllowed && siteComAdminOpen && <div ref={siteComAdminContainer} id="gate-map-calendar-container" className="gate-map-calendar-container" role="region" aria-label="Map calendar container"><WorkHubFullscreenProvider><div className="hub-calendar-page"><SiteShiftAdministration gateDefinitions initialSiteId={selectionGate?.siteId}/></div></WorkHubFullscreenProvider></div>}
  {selectorAboveMap && <section aria-label={es ? "Sitio | Acceso" : "Site | Gate"} className="shift-card shift-card--selector-only">
    <div className="shift-card-center">{gateSelector}</div>
    <div className="shift-card-feedback" />
  </section>}
  <section data-askv-map data-map-target={mapTarget} data-focus-state={mapFocusState} data-guidance-scope={scopeId} data-card-layout aria-label="Gate coverage map" data-gate-workspace-panel className="gate-map-compact space-y-3 rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-4">
    {fullscreenError && <GateSurfaceNotice><p role="alert">{fullscreenError}</p></GateSurfaceNotice>}
    {(!expandedHeader || showGateSelector) && <div id="gate-map-header-native-slot" data-sites={JSON.stringify(sites.map(site => ({ id: site.id, name: site.name })))} data-site-id={selectionGate?.siteId ?? 0} data-gate-id={selectionGate?.id ?? ""} data-gate-name={selectionGate?.name ?? ""} data-show-title={!expanded ? "1" : "0"} data-show-selector={showGateSelector && !selectorAboveMap ? "1" : "0"} className="gate-map-selector-row">
    {!expanded && <div className="gate-map-title-row flex items-center gap-3"><CardHeading as="h2" className="flex items-center gap-2 text-lg font-semibold"><MapPin aria-hidden="true" className="h-5 w-5 text-[var(--brand-primary)]" />{es ? "Mapa" : "Map"}</CardHeading>{!activityInMap && <span ref={setLiveTarget} className="gate-map-title-live" />}{!selectorAboveMap && <>{!activityInMap && <div ref={setToolbarTarget} className="gate-map-title-inline-time"/>}<span className="gate-map-title-refresh">{refreshControl}</span></>}{selectorAboveMap && <div ref={setToolbarTarget} className="gate-map-title-time" />}</div>}
    {!selectorAboveMap && !activityInMap && gateSelector}

    </div>}
    <div className="gate-map-card-body">
    <div className="gate-map-base-layer" inert={(activityInMap && siteActivityOpen) || administrationOpen || locationsOpen ? true : undefined} style={(activityInMap && siteActivityOpen) || administrationOpen || locationsOpen ? {visibility:"hidden"} : undefined}>
    {activityInMap && !selectorAboveMap && gateSelector}
    {activityInMap && !expanded && <div ref={setToolbarTarget} className="gate-map-third-row"/>}
    <MapViewport expanded={expanded} onExitFullscreen={closeExpanded}><div style={{ "--brand-primary": brand.primary } as React.CSSProperties} className={expanded ? "gate-map-fullscreen" : "space-y-3"}>
      {expanded && !fullScreenTimeRow && <>{expandedHeader?.(closeExpanded)}{gatePicker}</>}
      {!fullScreenTimeRow && mapTimeControl}
      {centerError && <GateSurfaceNotice><p role="alert">{centerError}</p></GateSurfaceNotice>}
      {pinError && <GateSurfaceNotice><p role="alert">{es ? "No se pudo guardar el cambio del pin. Reintenta." : "The pin change could not be saved. Try again."}</p></GateSurfaceNotice>}
      {movingPin && <div><button type="button" className="gate-history-filter" onClick={()=>{setSelectedPinId(movingPin.id);setMovingPin(null);}}>{es ? "Cancelar" : "Cancel move"}</button></div>}
      {removedPinId && <div><button type="button" disabled={pinChanging} onClick={()=>void changePinRemoval(removedPinId,false)}>{es ? "Deshacer" : "Undo"}</button></div>}
      {droppingGate && <div><button type="button" className="gate-history-filter" onClick={() => setDroppingGate(false)}>{es ? "Cancelar" : "Cancel"}</button></div>}
      {dropping && <></>}
      {!iosMap&&!instant&&!!managementSites.length&&movingGate&&<p className="text-xs text-muted-foreground">{es?'Arrastre el pin del acceso o toque su nueva ubicación.':'Drag the gate pin or click its new location.'}<button className="ml-3 text-[var(--brand-primary)]" onClick={()=>setMovingGate(null)}>{es?'Cancelar movimiento':'Cancel move'}</button></p>}
      {fullScreenTimeRow && <div className="gate-map-fullscreen-header gate-map-fullscreen-time-row"><div className="gate-map-fullscreen-time-group"><CardHeading as="h2"><MapPin aria-hidden="true"/>{es ? "Mapa" : "Map"}</CardHeading>{mapTimeControl}</div>{gatePicker}{fullscreenAccessory ?? <FullscreenAskV/>}</div>}
        <div id="gate-map-canvas-native-slot" data-points={JSON.stringify(nativeMapPoints)} data-fit-points={JSON.stringify(nativeMapFitPoints)} data-lines={JSON.stringify(nativeMapLines)} data-circles={JSON.stringify(nativeMapCircles)} data-selected-point-id={selectedPointId ?? ""} data-pin-detail={selectedPin ? JSON.stringify({ id:selectedPin.id,label:selectedPin.label,notes:selectedPin.notes,latitude:selectedPin.latitude,longitude:selectedPin.longitude,createdAt:selectedPin.createdAt,historical:!!instant,pending:pinChanging,error:pinError,es:!!es }) : ""} data-center={JSON.stringify(focusedPoint ? [focusedPoint.longitude,focusedPoint.latitude] : null)} data-style-kind={styleKind === "street" ? darkMode ? "dark" : "street" : "satellite"} data-camera-revision={cameraRevision} data-expanded={expanded ? "1" : "0"} data-instant={instant ?? ""} data-show-links={showLinks ? "1" : "0"} data-show-site-locations={showSiteLocations ? "1" : "0"} data-staff-visible={staffVisible ? "1" : "0"} data-equipment-visible={equipmentVisible ? "1" : "0"} data-settings-open={settingsOpen ? "1" : "0"} data-reveal-open={revealOpen ? "1" : "0"} data-equipment-open={equipmentOpen ? "1" : "0"} data-dropping-gate={droppingGate ? "1" : "0"} data-dropping-pin={dropping ? "1" : "0"} data-moving-point-id={movingPin ? `pin:${movingPin.id}` : movingGate ? `gate:${movingGate}` : ""} data-management-allowed="1" data-site-available={sites.length ? "1" : "0"} data-web-detail-open="0" data-es={es ? "1" : "0"} className="gate-map-frame overflow-hidden rounded-xl border-2 border-[color:var(--brand-primary)]">
          <MapboxMap askvControlPrefix="sitecom-map" onCameraIdle={center=>setCameraCenter(previous=>previous?.[0]===center[0]&&previous?.[1]===center[1]?previous:center)} fallbackCenter={companyHome} requireKnownCenter={showGateSelector && showGateSelectorCard} showSiteLocations={showSiteLocations} recoverBasemap={selectorAboveMap} className={`gate-map-canvas${darkMode ? " is-dark-mode" : ""}${iosView ? " is-ios-map" : ""}`} customZoomControls topControls={<>{settingsOpen && <MapLayerControls id="gate-map-settings" es={Boolean(es)} showLinks={showLinks} onToggleLinks={()=>setShowLinks(value=>!value)} showSiteLocations={showSiteLocations} onToggleSiteLocations={()=>setShowSiteLocations(value=>!value)} satellite={styleKind === "satellite"} onToggleSatellite={()=>setStyleKind(value=>value === "street" ? "satellite" : "street")} dark={darkMode} onToggleDark={()=>setDarkMode(value=>!value)} />}{revealOpen&&<GateMapRevealStaff people={staff} es={Boolean(es)} staffVisible={staffVisible} onToggleVisibility={toggleStaffVisibility} onReveal={revealStaff} onClose={()=>setRevealOpen(false)}/>} {equipmentOpen&&<GateMapRevealEquipment items={trackedEquipment} visible={equipmentVisible} es={Boolean(es)} historical={!!instant} error={equipmentQuery.isError?equipmentQuery.error.message:undefined} onRetry={()=>void equipmentQuery.refetch()} onToggle={()=>{setEquipmentVisible(!equipmentVisible);setEquipmentIds(null);setSelectedEquipmentId(null);}} onReveal={revealEquipment} onClose={()=>setEquipmentOpen(false)}/>}</>} lines={[...(showLinks?linkedLines:[]),...physicalLines,...phoneRouteLines]} circles={gateMapSiteBoundaryCircles(gates,brand.primary)} bottomControls={<>
          <div className="gate-map-control-group gate-map-settings-control"><button type="button" className="gate-map-plain-control" aria-label={es?"Configuración del mapa":"Map settings"} title={es?"Configuración del mapa":"Map settings"} data-guidance-id="map-settings" aria-controls="gate-map-settings" aria-expanded={settingsOpen} onClick={()=>{setRevealOpen(false);setEquipmentOpen(false);setSettingsOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<Settings aria-hidden="true" />}/></button><button type="button" data-map-reveal-toggle className="gate-map-plain-control" aria-label={es?"Mostrar personal":"Reveal Staff"} title={es?"Mostrar personal":"Reveal Staff"} aria-expanded={revealOpen} onClick={()=>{setEquipmentOpen(false);setSettingsOpen(false);setRevealOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<Users aria-hidden="true"/>}/></button><button type="button" data-map-equipment-toggle className="gate-map-plain-control" aria-label={es?"Mostrar equipos":"Reveal Equipment"} title={es?"Mostrar equipos":"Reveal Equipment"} aria-expanded={equipmentOpen} onClick={()=>{setSettingsOpen(false);setRevealOpen(false);setEquipmentOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<Package aria-hidden="true"/>}/></button>{siteComAdminAllowed&&<button type="button" className="gate-map-plain-control" aria-label="SiteCom administration" title="SiteCom administration" aria-controls="gate-map-calendar-container" aria-expanded={siteComAdminOpen} onClick={()=>{if(expanded)closeExpanded();setSiteComAdminOpen(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<Settings2 aria-hidden="true"/>}/></button>}</div>
          <div className="gate-map-tool-center">{<button type="button" className="gate-map-plain-control" aria-label={es ? "Colocar acceso" : "Drop Gate"} title={es ? "Colocar acceso" : "Drop Gate"} aria-pressed={droppingGate} style={droppingGate ? { color: brand.primary, outline: `2px solid ${brand.primary}`, borderRadius: 6 } : undefined} onClick={() => { closeActivity(); setMovingGate(null); setMovingPin(null); setDropping(false); setDroppingGate(value => !value); }}><SphereBackButton size={33} backStyle overlay={<MapPin aria-hidden="true" />}/></button>}<button type="button" className="gate-map-plain-control" aria-label={es?"Centrar en mí":"Center on Me"} title={es?"Centrar en mí":"Center on Me"} disabled={centeringMe} onClick={recenterMe}><SphereBackButton size={33} backStyle overlay={<LocateFixed aria-hidden="true" />}/></button>{!instant && sites.length > 0 && <button type="button" className="gate-map-plain-control" aria-label={es ? "Agregar pin" : "Drop Pin"} title={es ? "Agregar pin" : "Drop Pin"} aria-pressed={dropping} onClick={()=>{closeActivity();setSelectedPinId(null);setDroppingGate(false);setDropping(value=>!value);}}><SphereBackButton size={33} backStyle overlay={<MapPinned aria-hidden="true" />}/></button>}</div>
          <div className="gate-map-control-group gate-map-view-controls" role="group" aria-label="Map view">
            <button type="button" className="gate-map-plain-control" aria-label={expanded ? c.close : c.expand} title={expanded ? c.close : c.expand} aria-pressed={expanded} onClick={toggleExpanded}><SphereBackButton size={33} backStyle overlay={expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}/></button>
            <button type="button" className="gate-map-plain-control" aria-label={c.fit} title={c.fit} onClick={() => { setSelectedEquipmentId(null);setEquipmentIds(null);setRevealedStaffIds(null);closeActivity(); cancelCenterRequest();setCenterOnMe(false);setSelectionGateId(null); setFocusedGateId(null); setSelectedGate(null); setFocusedStaffId(null); setSelectedPinId(null); requestCameraRevision(value => value + 1); }}><SphereBackButton size={33} backStyle overlay={<Scan aria-hidden="true" />}/></button>
          </div>
          </>} cameraRevision={cameraRevision} points={allPoints} fitPoints={equipmentVisible&&equipmentIds!==null&&!instant?equipmentPoints:staffFitPoints.filter(point=>point.id.startsWith(!staffVisible||revealedStaffIds===null?"gate:":"staff:"))} selectedPointId={selectedPointId} panToSelectedPoint enhancedStreetContrast styleKind={styleKind === "street" ? darkMode ? "dark" : "street" : "satellite"}
            onMapContext={selectorAboveMap ? openDirections : !iosMap&&!instant&&managementSites.length?(latitude,longitude,pointId)=>{const gate=gates.find(g=>`gate:${g.id}`===pointId);if(gate&&!managementSites.some(s=>s.id===gate.siteId))return;setGateDraft({latitude:gate?.latitude??latitude,longitude:gate?.longitude??longitude,gateId:gate?.id,siteId:gate?.siteId??selectionGate?.siteId??managementSites[0]?.id});closeExpanded();}:undefined}
            touchHoldForMapClick={selectorAboveMap}
            draggablePointId={movingPin ? `pin:${movingPin.id}` : movingGate?`gate:${movingGate}`:undefined}
            onPointDrag={movingPin ? (id,latitude,longitude)=>{if(id===`pin:${movingPin.id}`)placeMovedPin(latitude,longitude);} : movingGate?(id,latitude,longitude)=>{if(id!==`gate:${movingGate}`)return;const gate=gates.find(g=>g.id===movingGate);setGateDraft({latitude,longitude,gateId:movingGate,siteId:gate?.siteId});setMovingGate(null);closeExpanded();}:undefined}
            onMapClick={droppingGate ? (latitude,longitude)=>{setGateDraft({latitude,longitude,siteId:selectionGate?.siteId && managementSites.some(s=>s.id===selectionGate.siteId) ? selectionGate.siteId : managementSites[0]?.id});setDroppingGate(false);closeExpanded();} : movingPin ? placeMovedPin : movingGate?(latitude,longitude)=>{const gate=gates.find(g=>g.id===movingGate);setGateDraft({latitude,longitude,gateId:movingGate,siteId:gate?.siteId});setMovingGate(null);closeExpanded();}:dropping ? (latitude,longitude)=>{setDraftPin({latitude,longitude});setDropping(false);setExpanded(false);} : selectorAboveMap ? openDirections : undefined}
            anchoredPopup={selectedPhone ? { pointId: appPointId(selectedPhone.userId, selectedPhone.deviceId), className: "gate-map-activity-popup", maxWidth: "344px", onClose: () => setFocusedStaffId(null), content: <section className="gate-map-activity-card" style={{ textAlign: "left" }}>{locatorCompany && <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>{locatorCompany.logoUrl && <img src={locatorCompany.logoUrl} alt="" onError={event => { const image = event.currentTarget; if (image.dataset.fallbackApplied) return; image.dataset.fallbackApplied = "1"; if (image.src !== new URL(VNDRLY_LOGO_SQUARE, window.location.href).href) image.src = VNDRLY_LOGO_SQUARE; }} style={{ width: 18, height: 18, objectFit: "contain", flex: "none" }} />}<strong>{locatorCompany.name}</strong></div>}{locatorLines({ ...selectedPhone, drives: phoneRoutes }, Boolean(es)).map((line, index) => index === 0 ? <CardHeading as="h3" key={index}><Users aria-hidden="true" />{line}</CardHeading> : <p key={index}>{line}</p>)}{!selectedPhone.lastKnown && selectedPhone.motion?.state === "moving" && Date.now() - Date.parse(selectedPhone.motion.capturedAt) <= locationFreshMs && <>{selectedPhone.location && <p>{es ? "Posición actual" : "Current position"}: {selectedPhone.location.latitude.toFixed(5)}, {selectedPhone.location.longitude.toFixed(5)}</p>}</>}{phoneRoutes.length > 0 && <details><summary>{es ? "Recorridos grabados" : "Recorded phone routes"}</summary>{phoneRoutes.map(drive => <p key={drive.startedAt}>{new Date(drive.startedAt).toLocaleString()} – {drive.endedAt ? new Date(drive.endedAt).toLocaleString() : es ? "En curso" : "In progress"}</p>)}</details>}</section> } : directionsPoint ? {
              coordinates: directionsPoint, className: "gate-map-activity-popup gate-map-directions-popup", closeButton: false, onClose: () => setDirectionsPoint(null),
              content: <section className="gate-map-activity-card"><GateMapDirections {...directionsPoint} origin={ownDevice?.lastKnown ? null : ownDevice} es={Boolean(es)} presentation="popup" onSaveLocation={!instant ? () => {
                setDraftPin(directionsPoint);
                setDirectionsPoint(null);
              } : undefined} /></section>,
            } : selectedEquipment ? {pointId:`equipment:${selectedEquipment.id}`,className:"gate-map-activity-popup",maxWidth:"344px",onClose:()=>setSelectedEquipmentId(null),content:<EquipmentMapDetails item={selectedEquipment} items={equipment} es={Boolean(es)}/>} : selectedPin ? {pointId:`pin:${selectedPin.id}`,className:selectorAboveMap ? "gate-map-activity-popup gate-map-directions-popup" : "gate-map-activity-popup",closeButton:!selectorAboveMap,maxWidth:"344px",onClose:()=>setSelectedPinId(null),content:<section data-card-layout className="gate-map-activity-card"><CardHeading as="h3"><MapPin aria-hidden="true" />{selectedPin.label}</CardHeading>{!selectorAboveMap && <p>{selectedPin.latitude.toFixed(6)}, {selectedPin.longitude.toFixed(6)}</p>}{selectedPin.notes && <p className="gate-map-pin-notes">{selectedPin.notes}</p>}<p>{new Date(selectedPin.createdAt).toLocaleString()}</p>{!instant && <div className="flex flex-wrap gap-2 my-2">{!selectorAboveMap && pinEditAction}<button type="button" className="gate-history-filter" onClick={()=>{setMovingPin(selectedPin);setMovingGate(null);setDropping(false);setSelectedPinId(null);closeActivity();}}>{es ? "Recoger y mover" : "Pick-Up & Move"}</button></div>}<GateMapDirections latitude={selectedPin.latitude} longitude={selectedPin.longitude} es={Boolean(es)} presentation={selectorAboveMap ? "popup" : "disclosure"} origin={ownDevice?.lastKnown ? null : ownDevice} onRemoveLocation={selectorAboveMap && !instant ? () => void changePinRemoval(selectedPin.id, true) : undefined} removing={pinChanging} />{!instant&&<GateMapPinShare key={selectedPin.id} pinId={selectedPin.id} es={Boolean(es)} showLoading={!selectorAboveMap} />}{!selectorAboveMap && !instant && <GateMapPinRemoval key={selectedPin.id} es={Boolean(es)} pending={pinChanging} onRemove={()=>changePinRemoval(selectedPin.id,true)} />}{pinError&&<GateSurfaceNotice><p role="alert">{es ? "No se pudo guardar el cambio del pin. Reintenta." : "The pin change could not be saved. Try again."}</p></GateSurfaceNotice>}{selectorAboveMap && pinEditAction && <footer className="gate-map-popup-actions">{pinEditAction}</footer>}</section>} : user && activityGate ? { pointId: `gate:${activityGate.id}`, className: "gate-map-activity-popup gate-map-operating-popup", maxWidth: "464px", onClose: closeActivity,
              content: <GateMapActivityPopup key={`${activityGate.id}:${activityVisit}`} stationId={activityGate.id} siteId={activityGate.siteId}
                siteName={activityGate.siteName} gateName={activityGate.name} active={activityGate.active} latitude={activityGate.latitude ?? activityGate.siteLatitude} longitude={activityGate.longitude ?? activityGate.siteLongitude} userId={user.userId} membershipId={user.activeMembershipId}
                manageOperatingStatus={selectorAboveMap && (user.role === "admin" || Boolean(user.availableMemberships?.some(membership => membership.id === user.activeMembershipId && membership.role === "admin")))}
                historical={Boolean(instant)} visit={activityVisit} es={Boolean(es)} onEnter={keepActivity} onLeave={leaveActivity} gateEntryLayout={selectorAboveMap}  /> } : undefined}
            center={focusedPoint ? [focusedPoint.longitude, focusedPoint.latitude] : undefined} zoom={focusedPoint ? 16 : 14} fitToData={!focusedPoint} fitPadding={gateMapFitPadding} height={expanded ? "100%" : "calc(var(--gate-map-height, 420px) * 1.2)"} />
        </div>
        {coverage.isSuccess && !allPoints.length && <></>}
    </div></MapViewport>
    </div>
    {user && activityInMap && showActivityPanel && <section id="gate-map-site-activity-layer" className="gate-map-site-activity-layer" aria-label={es ? "Capa de actividad del sitio" : "Site Activity layer"} hidden={!siteActivityOpen} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setSiteActivityOpen(false);}}}>
      <header><CardHeading as="h2"><Eye aria-hidden="true" />{es ? "Actividad del sitio" : "Site Activity"}</CardHeading><ProfileActionButton onClick={()=>setSiteActivityOpen(false)} aria-label={es ? "Cerrar actividad del sitio" : "Close Site Activity"}>{es ? "Cerrar" : "Close"}</ProfileActionButton></header>
      <GateMapActivityPanel contentOnly onHandoff={onHandoff} onCall={onCallRow} gates={gates} selectedGateId={focusedGateId} userId={user.userId} membershipId={user.activeMembershipId} />
    </section>}
    {siteListInMap && siteList && <section id="gate-map-locations-layer" className="gate-map-locations-layer" aria-label={es ? "Capa de ubicaciones de sitios" : "Site locations layer"} hidden={!locationsOpen} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setLocationsOpen(false);}}}>{siteList}</section>}
    {administrationInMap && <section id="gate-map-administration-layer" className="gate-map-administration-layer" aria-label={es ? "Capa de funciones administrativas" : "Administrative functions layer"} hidden={!administrationOpen} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setAdministrationOpen(false);}}}>
      <GateCreateCard allowedSiteIds={manageableSiteIds} onReveal={()=>{setLocationsOpen(false);setSiteActivityOpen(false);setAdministrationOpen(true);}} />
    </section>}
    </div>
  </section>
    <>
      {coverage.data?.vehicleFeedUnavailable && <></>}
      {coverage.data?.vehiclesTruncated && <GateSurfaceNotice><p data-gate-map-status-native-slot data-native-map-status-id="vehicles-truncated" className="text-xs text-muted-foreground">{es ? "Se muestran los primeros vehículos entrantes disponibles." : "Showing the first available tracked inbound vehicles."}</p></GateSurfaceNotice>}
      {((!embedded && showStaffLocations) || (showActivityPanel && !activityInMap)) && <div className="gate-map-rosters gate-map-support-cards">
        {!embedded && showStaffLocations && <div id="gate-map-staff-native-slot" data-groups={JSON.stringify(groups)} data-location-error={locationError} data-staff-sort={callSort}>
        <WorkspacePanel title={es ? "Ubicaciones del personal" : "Staff locations"} subtitle="" icon={Users}>
          {coverage.isPending && <></>}
          {coverage.isError && <GateSurfaceNotice><p role="alert">{es ? "No se pudo cargar la cobertura del mapa." : "Map coverage could not be loaded."}</p></GateSurfaceNotice>}
          {groups.map(group => <details key={group.id} data-group={group.id} className="gate-panel-disclosure gate-map-staff-group" open={group.id === "watch" ? true : undefined}>
            <summary>{group.id === "watch" ? <ShieldCheck aria-hidden="true" /> : group.id === "call" ? <Phone aria-hidden="true" /> : <Users aria-hidden="true" />}<span>{group.title}</span>{group.id === "call" && <select className="gate-map-call-sort" aria-label={es ? "Ordenar disponibles" : "Sort On Call"} value={callSort} onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()} onChange={event=>sortOnCall(event.target.value as StaffSort)}>
              <option value="name">{es ? "Nombre" : "Name"}</option><option value="nearest">{es ? "Más cercano" : "Nearest"}</option><option value="first">{es ? "Primero disponible" : "First on call"}</option><option value="latest">{es ? "Último disponible" : "Latest on call"}</option>
            </select>}<small>{coverage.isPending || coverage.isError ? "" : group.people.length}</small></summary>
            {group.id === "call" && locationError && <GateSurfaceNotice><p role="status">{locationError}</p></GateSurfaceNotice>}
            <ul>{group.people.map(person => <li key={deviceStaffPointId(person)} className="gate-map-person" data-user-id={person.userId} data-on-shift={person.onShift === true}>
              <button type="button" className="gate-map-staff-link" disabled={!hasMapLocation(person)}
                title={hasMapLocation(person) ? es ? "Ver ubicación en el mapa" : "Show location on map" : es ? "No hay ubicación compartida actual" : "No current shared location"}
                onClick={() => focusStaff(person)}><strong>{person.name}</strong>{group.id !== "call" && <span>{person.assignment} · {person.locationReason.replaceAll("_", " ")}</span>}</button>
              {group.id === "call" && <><div className="gate-map-person-contact">
                {person.phone ? <a href={`tel:${person.phone.replace(/[^+0-9]/g, "")}`}>{person.phone}</a> : <span>{es ? "Sin teléfono" : "No phone"}</span>}<span aria-hidden="true"> · </span>
                {person.email ? <a href={`mailto:${person.email}`}>{person.email}</a> : <span>{es ? "Sin correo" : "No email"}</span>}
              </div><button type="button" className="gate-map-person-assignment" disabled={!hasMapLocation(person)} onClick={()=>focusStaff(person)} title={person.assignment}>{person.assignment} · {person.locationReason.replaceAll("_", " ")}{person.location && ` · ${new Date(person.location.capturedAt).toLocaleString()}`}</button></>}
            </li>)}</ul>
            {coverage.isSuccess && !group.people.length && <GateSurfaceNotice><p className="pb-3 text-xs text-muted-foreground">{es ? "Ningún empleado" : "No employees"}</p></GateSurfaceNotice>}
          </details>)}
          
        </WorkspacePanel>
        </div>}
        {user && showActivityPanel && !activityInMap && <GateMapActivityPanel onHandoff={onHandoff} onCall={onCallRow} gates={gates} selectedGateId={focusedGateId} userId={user.userId} membershipId={user.activeMembershipId} />}
      </div>}
    </>
    {showActivityFooter && selectionGate && <>
      {!instant && <GateMovementLocationSummary siteId={selectionGate.siteId} gateId={selectionGate.id} />}
      <div className="text-sm"><a data-guidance-id="open-log" className="gate-log-text-link" href={`/gate/history?${new URLSearchParams({ siteId: String(selectionGate.siteId), stationId: selectionGate.id, recordType: "all" })}`}>{es ? "Abrir registro de este acceso" : "Open this gate’s recorded log"}</a></div>
    </>}
    {!siteListInMap && siteList}
    {embedded && <GateAdministrationWindow floating={expanded && !iosView} open={adminOpen} onClose={()=>setAdminOpen(false)} es={Boolean(es)} primary={brand.primary}><GateCreateCard onReveal={()=>{setAdminOpen(true);if(iosView)closeExpanded();}} key={`${selectionGate?.siteId ?? "all"}:${selectionGate?.id ?? ""}`} allowedSiteIds={manageableSiteIds} initialSiteId={selectionGate?.siteId} /></GateAdministrationWindow>}
    {editingPin && <GateMapPinFlyout pin={editingPin.pin} latitude={editingPin.latitude} longitude={editingPin.longitude} siteId={editingPin.pin.siteId} sites={sites} es={Boolean(es)} onClose={()=>setEditingPin(null)} onSaved={pin=>{setEditingPin(null);setSelectedPinId(pin.id);requestCameraRevision(value => value + 1);void coverage.refetch();}} />}
    {draftPin && <GateMapPinFlyout {...draftPin} siteId={focusedGate?.siteId ?? pinSites[0]?.id ?? 0} sites={pinSites} es={Boolean(es)} onClose={()=>setDraftPin(null)} onSaved={pin=>{setDraftPin(null);setSelectedPinId(pin.id);requestCameraRevision(value => value + 1);void coverage.refetch();}} />}
    {gateDraft&&<Dialog.Root open onOpenChange={open=>{if(!open)setGateDraft(null);}}><VendorEditFlyout className="gate-administration-flyout" title={gateDraft.gateId?(es?'Administrar acceso':'Manage Gate'):(es?'Crear acceso aquí':'Create Gate Here')} logoSrc={brand.logoSquareUrl||brand.logoUrl||undefined} logoAlt={`${brand.name} logo`} onClose={()=>setGateDraft(null)}>
      <div id="gate-map-gate-native-slot" data-native-authorized={managementSites.length ? "1" : "0"} data-gate-id={gateDraft.gateId ?? ""}>
        {gateDraft.gateId&&<button className="gate-history-filter mb-3" onClick={()=>{setMovingGate(gateDraft.gateId!);setGateDraft(null);}}>{es?'Mover pin en el mapa':'Move pin on map'}</button>}
        <GateCreateCard allowedSiteIds={manageableSiteIds} initialLocation={{latitude:gateDraft.latitude,longitude:gateDraft.longitude}} initialSiteId={gateDraft.siteId} initialGateId={gateDraft.gateId} onSaved={()=>{setGateDraft(null);void coverage.refetch();}} />
      </div>
    </VendorEditFlyout></Dialog.Root>}

  </>;
}

