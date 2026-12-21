import { registerAskVFormControl } from "@/lib/askv-form-controls";
import { saveGateSelection } from "@/lib/gate-selection";
import { plainGateError } from "@workspace/gate-booth";
import "./gate-create-card.css";
import { gateLocationLabel, partnerSiteLabel } from "@/lib/warwick-gate-label";
import GateLinkFields, { emptyGateLink, gateLinkPayload, type LinkSite } from "./gate-link-fields";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, MapPin, Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { forwardGeocode } from "@/lib/geocoding";
import { BrandedInput, BrandedSelect } from "./work-hub/chrome";
import { WorkspacePanel } from "./work-hub/workspace-panel";
import "./gate-dashboard.css";
import "./work-hub/site-shift-administration.css";
import { useCardNextSteps } from "./card-next-steps";
import { GateDropdown } from "./gate-dropdown";
import { PngPillButton as TogglePillButton } from "./png-pill-rollover";
import type { PhysicalGate } from './gate-area-traffic';

type Method = "gps" | "coordinates" | "address";
type EditableGate = PhysicalGate;
type AskVGateDraft = {
  requestId: string;
  createSite?: boolean;
  partnerId?: number;
  siteName?: string;
  target?: "administration" | "map-draft";
  siteId?: number;
  name?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
};
const independent = {kind:'independent' as const,area:'',parentGateId:null,parallelGateId:null};
export default function GateCreateCard({initialLocation,initialGateId,initialSiteId,onSaved,allowedSiteIds,onReveal}:{allowedSiteIds?:number[];initialLocation?:{latitude:number;longitude:number};initialGateId?:string;initialSiteId?:number;onSaved?:()=>void;onReveal?:()=>void}={}) {
  const { user } = useAuth(), cache = useQueryClient();
  const { t, i18n } = useTranslation();
  const c = (en: string, es: string) => i18n.language?.startsWith("es") ? es : en;
  const [newSite, setNewSite] = useState(false);
  const [siteName, setSiteName] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const startupOperation = useRef<{fingerprint:string;operationId:string}|null>(null);
  const startupOptions = useQuery({queryKey:["sitecom-startup-options",user?.userId,user?.activeMembershipId],queryFn:()=>changeOverRequest<{partners:{id:number;name:string}[]}>("/site-startups/options"),enabled:newSite,retry:false});
  const selectedPartnerId = Number(partnerId || (startupOptions.data?.partners?.length === 1 ? startupOptions.data.partners[0].id : 0));
  const [startupTicketId,setStartupTicketId]=useState<number|null>(null);
  const [selectedSite, setSelectedSite] = useState(initialSiteId?String(initialSiteId):"");
  const [topology,setTopology]=useState<NonNullable<PhysicalGate['topology']>>(independent);
  const [link, setLink] = useState(emptyGateLink);
  const [helpRemoval, setHelpRemoval] = useState(false);
  const [mode, setMode] = useState<"create" | "edit">(initialGateId?'edit':'create');
  const [editingGate, setEditingGate] = useState<EditableGate | null>(null);
  const editOperation = useRef<{ fingerprint: string; operationId: string } | null>(null);
  const [name, setName] = useState("");
  const [method, setMethod] = useState<Method>("gps");
  const [latitude, setLatitude] = useState(""), [longitude, setLongitude] = useState("");
  const [address, setAddress] = useState(""), [resolvedAddress, setResolvedAddress] = useState("");
  const [busy, setBusy] = useState(false), [locating, setLocating] = useState(false);
  const [locatingDestination, setLocatingDestination] = useState<string | null>(null);
  const [removeRequested, setRemoveRequested] = useState(false);
  const [error, setError] = useState(""), [saved, setSaved] = useState("");
  const requestRevision = useRef(0), saveLock = useRef(false);
  useEffect(() => () => { requestRevision.current += 1; }, []);
  const sites = useQuery({
    queryKey: ["gate-station-management-sites", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    queryFn: () => changeOverRequest<{ sites: LinkSite[] }>("/station-management/sites"),
    enabled: Boolean(user?.userId), retry: false, staleTime: 30000, refetchOnWindowFocus: false,
  });
  const isMidCon = user?.vendorId === 1054;
  const available = (sites.data?.sites ?? []).filter(site => !allowedSiteIds || allowedSiteIds.includes(site.id));
  const siteLabel = (site: LinkSite) => !isMidCon ? partnerSiteLabel(site) : site.id === 411
    ? "Warwick San Roman Completions"
    : site.name.startsWith("Warwick ") ? site.name : `Warwick ${site.name}`;
  const canManage = sites.isSuccess && available.length > 0;
  const siteId = available.find(site => String(site.id) === selectedSite)?.id ?? available[0]?.id;
  const editableGates = useQuery({
    queryKey: ["gate-station-management-gates", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, siteId],
    queryFn: () => changeOverRequest<{ stations: EditableGate[] }>(`/station-management/stations?siteId=${siteId}`),
    enabled: canManage && Boolean(siteId), retry: false, refetchOnWindowFocus: false,
  });
  const stations = editableGates.data?.stations ?? [];
  const gateLabel = (gate: EditableGate) => gateLocationLabel(available.find(site => site.id === siteId) ?? { name: "" }, { ...gate, siteId: siteId! },
    stations.map(station => ({ ...station, siteId: siteId! }))) ?? gate.name;
  useEffect(()=>{if(initialGateId&&editableGates.data&&!editingGate)loadGate(initialGateId);else if(initialLocation&&!initialGateId){setMethod('coordinates');setLatitude(String(initialLocation.latitude));setLongitude(String(initialLocation.longitude));}},[initialGateId,editableGates.data,initialLocation?.latitude,initialLocation?.longitude]);
  const lat = Number(latitude), lng = Number(longitude);
  const validLocation = latitude.trim() !== "" && longitude.trim() !== "" && Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
  const editable = mode === "create" || Boolean(editingGate);
  const hasEdits = editingGate && ((mode === "edit" && name.trim() !== editingGate.name) || lat !== editingGate.latitude || lng !== editingGate.longitude);
  useEffect(() => {
    const target = initialLocation || initialGateId ? "map-draft" : "administration";
    const receiveDraft = (event: Event) => {
      const detail = (event as CustomEvent<AskVGateDraft>).detail;
      if (!detail || typeof detail.requestId !== "string" || !detail.requestId.trim() || (detail.target ?? "administration") !== target) return;
      const reply = (ok: boolean, reason: string | undefined, next: { siteId?: number; name: string; latitude: string; longitude: string; address: string; method: Method }) => {
        const locationReady = next.latitude.trim() !== "" && next.longitude.trim() !== "" && Number.isFinite(Number(next.latitude)) && Number.isFinite(Number(next.longitude)) && Math.abs(Number(next.latitude)) <= 90 && Math.abs(Number(next.longitude)) <= 180;
        const missing = [!next.siteId && "site", !next.name.trim() && "gate name", !locationReady && (next.method === "address" && next.address.trim() ? "resolve address" : "gate location")].filter(Boolean);
        window.dispatchEvent(new CustomEvent("askv:gate-create-draft-result", { detail: { requestId: detail.requestId, ok, reason, state: { mode, siteId: next.siteId, missing, readyToReview: ok && missing.length === 0 } } }));
      };
      const current = { siteId, name, latitude, longitude, address, method };
      if ((!canManage && !detail.createSite) || mode !== "create" || busy || locating || locatingDestination !== null) { reply(false, "The authorized create form is not ready.", current); return; }
      if (detail.siteId !== undefined && (!Number.isSafeInteger(detail.siteId) || !available.some(site => site.id === detail.siteId))) { reply(false, "That site is not available for gate management.", current); return; }
      if (detail.name !== undefined && (typeof detail.name !== "string" || detail.name.trim().length > 80)) { reply(false, "Gate name must be 80 characters or fewer.", current); return; }
      if (detail.address !== undefined && (typeof detail.address !== "string" || detail.address.length > 500)) { reply(false, "Address must be 500 characters or fewer.", current); return; }
      if (detail.latitude !== undefined && (typeof detail.latitude !== "number" || !Number.isFinite(detail.latitude) || Math.abs(detail.latitude) > 90)) { reply(false, "Latitude must be between -90 and 90.", current); return; }
      if (detail.longitude !== undefined && (typeof detail.longitude !== "number" || !Number.isFinite(detail.longitude) || Math.abs(detail.longitude) > 180)) { reply(false, "Longitude must be between -180 and 180.", current); return; }
      if (detail.createSite) {
        if (detail.partnerId !== undefined && (!Number.isSafeInteger(detail.partnerId) || detail.partnerId <= 0)) { reply(false,"Choose a partner.",current); return; }
        if (detail.siteName !== undefined && (typeof detail.siteName !== "string" || detail.siteName.trim().length > 200)) { reply(false,"Site name must be 200 characters or fewer.",current); return; }
        setNewSite(true);
        if(detail.partnerId !== undefined)setPartnerId(String(detail.partnerId));
        if(detail.siteName !== undefined)setSiteName(detail.siteName);
        if(detail.name !== undefined)setName(detail.name);
        if(detail.address !== undefined)setAddress(detail.address);
        if(detail.latitude !== undefined)setLatitude(String(detail.latitude));
        if(detail.longitude !== undefined)setLongitude(String(detail.longitude));
        setMethod("coordinates");onReveal?.();
        const missing=[!(detail.partnerId || selectedPartnerId)&&"partner",!(detail.siteName ?? siteName).trim()&&"site name",!(detail.name ?? name).trim()&&"gate name",!((detail.latitude !== undefined || latitude.trim()) && (detail.longitude !== undefined || longitude.trim()))&&"gate location"].filter(Boolean);
        window.dispatchEvent(new CustomEvent("askv:gate-create-draft-result",{detail:{requestId:detail.requestId,ok:true,state:{mode,missing,readyToReview:missing.length===0}}}));return;
      }
      if (detail.address !== undefined && (detail.latitude !== undefined || detail.longitude !== undefined)) { reply(false, "Use coordinates or an address in one draft update.", current); return; }
      requestRevision.current += 1;
      const next = { ...current };
      if (detail.siteId !== undefined) {
        next.siteId = detail.siteId;
        if (detail.siteId !== siteId) {
          next.name = ""; next.latitude = ""; next.longitude = ""; next.address = ""; next.method = "gps";
          setName(""); setLatitude(""); setLongitude(""); setAddress(""); setMethod("gps"); setResolvedAddress("");
        }
        setSelectedSite(String(detail.siteId));
      }
      if (detail.name !== undefined) { next.name = detail.name; setName(detail.name); }
      if (detail.latitude !== undefined || detail.longitude !== undefined) {
        next.method = "coordinates"; setMethod("coordinates");
        if (detail.latitude !== undefined) { next.latitude = String(detail.latitude); setLatitude(next.latitude); }
        if (detail.longitude !== undefined) { next.longitude = String(detail.longitude); setLongitude(next.longitude); }
        next.address = ""; setAddress(""); setResolvedAddress("");
      } else if (detail.address !== undefined) {
        next.method = "address"; next.address = detail.address; next.latitude = ""; next.longitude = "";
        setMethod("address"); setAddress(detail.address); setLatitude(""); setLongitude(""); setResolvedAddress("");
      }
      setError(""); setSaved("");
      onReveal?.();
      reply(true, undefined, next);
    };
    window.addEventListener("askv:gate-create-draft", receiveDraft);
    return () => window.removeEventListener("askv:gate-create-draft", receiveDraft);
  }, [address, available, busy, canManage, initialGateId, initialLocation, latitude, locating, locatingDestination, longitude, method, mode, name, siteId, onReveal, selectedPartnerId, siteName]);
  function clearLocation() {
    requestRevision.current += 1; setLatitude(""); setLongitude(""); setResolvedAddress(""); setLocating(false); setError(""); setSaved("");
  }
  useEffect(() => {
    const changeMode = (event: Event) => {
      const next = (event as CustomEvent<{ mode?: string }>).detail?.mode;
      if (busy || initialLocation || initialGateId || (next !== "create" && next !== "edit")) return;
      setHelpRemoval(false); setRemoveRequested(false); setMode(next); setEditingGate(null);
      setName(""); setAddress(""); setMethod("gps"); clearLocation();
    };
    window.addEventListener("gate-native-admin-mode", changeMode);
    return () => window.removeEventListener("gate-native-admin-mode", changeMode);
  }, [busy, initialLocation, initialGateId]);
  function loadGate(gateId: string) {
    const gate = stations.find(row => row.id === gateId) ?? null;
    setRemoveRequested(false); clearLocation(); setAddress(""); setEditingGate(gate); setName(gate?.name ?? ""); setMethod("coordinates");
    setTopology(gate?.topology??independent);
    setLatitude(initialLocation?String(initialLocation.latitude):gate?.latitude == null ? "" : String(gate.latitude));
    setLongitude(initialLocation?String(initialLocation.longitude):gate?.longitude == null ? "" : String(gate.longitude));
  }
  type Destination = NonNullable<NonNullable<PhysicalGate['topology']>['destinations']>[number];
  const [destinationDraft, setDestinationDraft] = useState<Destination | null>(null);
  const [openDestinationId, setOpenDestinationId] = useState<string | null>(null);
  const startDestinationAfterGateLoad = useRef(false);
  useEffect(() => {
    setDestinationDraft(startDestinationAfterGateLoad.current ? {id:crypto.randomUUID(),name:"",gateId:null} : null);
    startDestinationAfterGateLoad.current = false;
    setOpenDestinationId(null);
  }, [siteId, mode, editingGate?.id]);
  async function saveTopology() {
    if (!editingGate || saveLock.current || locatingDestination) return;
    saveLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await changeOverRequest<EditableGate>(`/stations/${editingGate.id}/topology`, { siteId, topology, expectedVersion: editingGate.version });
      setEditingGate(current => current ? { ...current, version: result.version, topology: result.topology } : current);
      setTopology(result.topology ?? independent);
      await Promise.all(["gate-area-traffic", "gate-coverage-map", "gate-station-management-sites", "gate-station-management-gates"].map(key => cache.invalidateQueries({ queryKey: [key] })));
      setSaved(c("Destinations and gate relationship saved.", "Destinos y relación del acceso guardados."));
    } catch (error) {
      setError(error instanceof Error ? error.message : c("Could not save destinations.", "No se pudieron guardar los destinos."));
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  }
  function locateDestination(id: string) {
    if (!navigator.geolocation) { setError(c("GPS is unavailable.", "GPS no disponible.")); return; }
    const revision = requestRevision.current;
    setLocatingDestination(id); setError("");
    navigator.geolocation.getCurrentPosition(position => {
      setLocatingDestination(null);
      if (revision !== requestRevision.current) return;
      setDestinationDraft(current => current?.id === id ? {...current, latitude: position.coords.latitude, longitude: position.coords.longitude} : current);
      setTopology(current => ({...current, destinations: current.destinations?.map(destination => destination.id === id ? {...destination, gateId: null, latitude: position.coords.latitude, longitude: position.coords.longitude} : destination)}));
      setSaved("");
    }, () => {
      setLocatingDestination(null);
      if (revision === requestRevision.current) setError(c("Could not get destination GPS. Try again.", "No se pudo obtener la ubicación del destino. Intente de nuevo."));
    }, {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  }
  function locate() {
    clearLocation();
    const revision = requestRevision.current;
    if (!navigator.geolocation) { setError(c("GPS is unavailable. Use Coordinates or Address.", "GPS no disponible. Use Coordenadas o Dirección.")); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      if (revision !== requestRevision.current) return;
      setLatitude(String(position.coords.latitude)); setLongitude(String(position.coords.longitude)); setMethod("coordinates"); setLocating(false);
    }, () => {
      if (revision !== requestRevision.current) return;
      setLocating(false); setError(c("Could not get GPS. Use Coordinates or Address.", "No se pudo obtener GPS. Use Coordenadas o Dirección."));
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  async function findAddress() {
    clearLocation();
    const revision = requestRevision.current;
    setLocating(true);
    const result = await forwardGeocode(address);
    if (revision !== requestRevision.current) return;
    setLocating(false);
    if (!result || Math.abs(result.latitude) > 90 || Math.abs(result.longitude) > 180) { setError(c("Address not found. Refine the address or enter coordinates.", "Dirección no encontrada. Precise la dirección o ingrese coordenadas.")); return; }
    setLatitude(String(result.latitude)); setLongitude(String(result.longitude)); setResolvedAddress(result.displayName);
  }
  const startupSaveButton = useRef<HTMLButtonElement>(null);
  const startupReceipt = useRef<{siteId:number;stationId:string;ticketId:number}|null>(null);
  useEffect(()=>{
    const element=startupSaveButton.current;if(!element || !newSite)return;
    return registerAskVFormControl(element,{kind:"button",saves:true,options:()=>["create-and-start-checkins"],run:async()=>{
      startupReceipt.current=null;await addGate({preventDefault(){}});
      const receipt=startupReceipt.current as {siteId:number;stationId:string;ticketId:number}|null;
      return receipt ? {ok:true,verified:true,message:`Site and gate created. Gate ${receipt.stationId} selected for check-ins; startup ticket ${receipt.ticketId}.`} : {ok:false,message:"Site and gate were not verified as created. The existing operation is retained for retry."};
    }});
  });
  async function addGate(event: Pick<FormEvent,"preventDefault">) {
    event.preventDefault();
    if ((!newSite && (!canManage || !siteId)) || (newSite && (!selectedPartnerId || !siteName.trim())) || !name.trim() || !validLocation || !editable || (mode !== "create" && !hasEdits) || saveLock.current || locating || locatingDestination !== null || !navigator.onLine || (!newSite && sites.isError)) return;
    saveLock.current = true; setBusy(true); setError(""); setSaved("");
    try {
      const values = { siteId, name: name.trim(), location: { latitude: lat, longitude: lng }, ...(mode === "create" ? {topology}:{}), ...(mode === "create" && link.mode !== "none" ? {link: gateLinkPayload(link)} : {}) };
      if (newSite && mode === "create") {
        const payload={partnerId:selectedPartnerId,name:siteName.trim(),address:address.trim(),latitude:lat,longitude:lng,gateName:name.trim()};
        const fingerprint=JSON.stringify(payload);
        if(startupOperation.current?.fingerprint!==fingerprint)startupOperation.current={fingerprint,operationId:crypto.randomUUID()};
        const created=await changeOverRequest<{siteId:number;stationId:string;ticketId:number}>("/site-startups",{...payload,operationId:startupOperation.current.operationId});
        startupReceipt.current=created;
        saveGateSelection(user,created.siteId,created.stationId);
        setStartupTicketId(created.ticketId);setSelectedSite(String(created.siteId));setNewSite(false);startupOperation.current=null;
      } else if (mode !== "create" && editingGate) {
        const fingerprint = JSON.stringify({ ...values, id: editingGate.id, expectedVersion: editingGate.version });
        if (editOperation.current?.fingerprint !== fingerprint) editOperation.current = { fingerprint, operationId: crypto.randomUUID() };
        const updated = await changeOverRequest<EditableGate>(`/stations/${editingGate.id}/location`, { ...values, expectedVersion: editingGate.version, operationId: editOperation.current.operationId });
        setEditingGate(updated);
      } else {
        const created=await changeOverRequest<{ticketId?:number}>("/stations", values);
        if(created.ticketId)setStartupTicketId(created.ticketId);
        setName(""); clearLocation(); setAddress(""); setLink(emptyGateLink);
      }
      await Promise.all(["linked-gates", "gate-station-management-sites", "gate-coverage-map", "change-over-stations", "gate-site-gate-options", "change-over-history-stations", "gate-station-management-gates", "gate-locations"].map(key => cache.invalidateQueries({ queryKey: [key] })));
      setSaved(mode !== "create" ? c("Gate location saved.", "Ubicación del acceso guardada.") : c(`Gate created: ${values.name}`, `Acceso creado: ${values.name}`));
      onSaved?.();
    } catch (failure) { setError(failure instanceof Error ? failure.message : t("changeOver.failed")); }
    finally { saveLock.current = false; setBusy(false); }
  }
  async function saveGateName() {
    if (!editingGate || !name.trim() || name.trim() === editingGate.name || saveLock.current || !navigator.onLine) return;
    saveLock.current = true; setBusy(true); setError(""); setSaved("");
    try {
      const values = {siteId, name:name.trim(), expectedVersion:editingGate.version};
      const fingerprint = JSON.stringify({...values, id:editingGate.id, action:"rename"});
      if (editOperation.current?.fingerprint !== fingerprint) editOperation.current = {fingerprint, operationId:crypto.randomUUID()};
      const updated = await changeOverRequest<EditableGate>(`/stations/${editingGate.id}/name`, {...values, operationId:editOperation.current.operationId});
      setEditingGate(current => current ? {...current, name:updated.name, version:updated.version} : current);
      await Promise.all(["gate-station-management-gates", "gate-coverage-map", "change-over-stations", "gate-site-gate-options", "change-over-history-stations", "gate-locations", "gate-area-traffic"].map(key => cache.invalidateQueries({queryKey:[key]})));
      setSaved(c("Gate name saved.", "Nombre del acceso guardado."));
    } catch (failure) { setError(failure instanceof Error ? failure.message : t("changeOver.failed")); }
    finally { saveLock.current = false; setBusy(false); }
  }
  async function removeGate() {
    if (!canManage || mode !== "edit" || !editingGate || !siteId || saveLock.current || !navigator.onLine) return;
    saveLock.current = true; setBusy(true); setError(""); setSaved("");
    try {
      const values = { siteId, expectedVersion: editingGate.version };
      const fingerprint = JSON.stringify({ ...values, id: editingGate.id, action: "remove" });
      if (editOperation.current?.fingerprint !== fingerprint) editOperation.current = { fingerprint, operationId: crypto.randomUUID() };
      await changeOverRequest(`/stations/${editingGate.id}/retire`, { ...values, operationId: editOperation.current.operationId });
      setRemoveRequested(false); setEditingGate(null); setName(""); setAddress(""); clearLocation();
      await Promise.all(["linked-gates", "gate-station-management-sites", "gate-coverage-map", "change-over-stations", "gate-site-gate-options", "change-over-history-stations", "gate-station-management-gates", "gate-locations"].map(key => cache.invalidateQueries({ queryKey: [key] })));
      onSaved?.();
      setSaved(c("Gate removed from active use. Its history is retained.", "Acceso retirado del uso activo. Su historial se conserva."));
    } catch (failure) { setError(failure instanceof Error ? failure.message : t("changeOver.failed")); }
    finally { saveLock.current = false; setBusy(false); }
  }
  const guide = useCardNextSteps({
    choices: [
      { id: "create", title: c("Create a gate", "Crear un acceso"), prepare: () => { if (busy || locating) return; setHelpRemoval(false); if (mode !== "create") { setEditingGate(null); setName(""); setAddress(""); clearLocation(); } setMode("create"); setRemoveRequested(false); } },
      { id: "edit", title: c("Edit or move a gate", "Editar o mover un acceso"), prepare: () => { if (busy || locating) return; setHelpRemoval(false); setMode("edit"); setRemoveRequested(false); } },
      { id: "remove", title: c("Remove a gate", "Retirar un acceso"), prepare: () => { if (busy || locating) return; setHelpRemoval(true); setMode("edit"); setRemoveRequested(false); } },
    ],
    card: "gate-administration", task: removeRequested || helpRemoval ? "remove" : mode, enabled: canManage,
    title: removeRequested || helpRemoval ? c("Remove a gate", "Retirar un acceso") : mode === "create" ? c("Create a gate", "Crear un acceso") : c("Edit or move a gate", "Editar o mover un acceso"),
    steps: removeRequested || helpRemoval ? [c("Choose the authorized site and existing gate. Use Remove Gate to open its confirmation; selecting help does not remove anything.", "Elija sitio y acceso. Retirar acceso abre su confirmación; la ayuda no retira nada."),c("Check the selected gate name before confirming removal.", "Revise el nombre del acceso antes de confirmar."), c("Confirm Remove Gate retires it from active use; existing history is retained. Cancel leaves it unchanged.", "Confirmar retira el acceso del uso activo y conserva su historial. Cancelar no lo cambia.")] : [
      c("Choose the authorized site. For Edit Gate, choose the existing gate to load its saved details.", "Elija el sitio autorizado. Para editar, elija el acceso existente para cargar sus datos."),
      c("Use the exact gate name. To move it, change Gate Location using GPS, coordinates, or a resolved address.", "Use el nombre exacto. Para moverlo, cambie Ubicación con GPS, coordenadas o una dirección resuelta."),
      c("Relationship and destinations use Save relationship when editing. Traffic-sharing links use Save link. These are separate saves.", "Al editar, relaciones y destinos usan Guardar relación; los vínculos usan Guardar vínculo. Son guardados separados."),
      c("Review the name and coordinates, then save. Selecting a gate alone is not a change. Wait for the saved result; errors do not mean success.", "Revise nombre y coordenadas y guarde. Elegir un acceso no es un cambio. Espere la confirmación; un error no significa éxito."),
      c("To remove a selected gate, use Remove Gate and review the confirmation. This retains history.", "Para retirar un acceso elegido, use Retirar acceso y revise la confirmación. Se conserva el historial."),
    ],
    target: busy || locating || error || saved ? null : removeRequested ? "confirm-remove" : mode === "edit" && !editingGate ? "choose-gate" : helpRemoval ? "remove-gate" : !name.trim() ? "gate-name" : !validLocation ? "location-method" : mode === "create" || hasEdits ? "save-gate" : "gate-name",
    prompt: error || (busy ? c("Saving. Wait for the server result.", "Guardando. Espere el resultado del servidor.") : saved) || (removeRequested ? c(`Review removal of ${editingGate?.name ?? ""}. Nothing changes until you confirm.`, `Revise el retiro de ${editingGate?.name ?? ""}. Nada cambia hasta confirmar.`) : mode === "edit" && !editingGate ? c("Choose the gate you want to edit.", "Elija el acceso que desea editar.") : helpRemoval && editingGate ? c("Use Remove Gate to review the confirmation. Nothing is removed until you confirm.", "Use Retirar acceso para revisar la confirmación. Nada se retira hasta confirmar.") : !name.trim() ? c("Enter the exact gate name.", "Ingrese el nombre exacto del acceso.") : !validLocation ? c("Set a valid location. GPS uses your device’s current position; Address requires Find Location.", "Establezca una ubicación válida. GPS usa su posición actual; Dirección requiere Buscar ubicación.") : mode === "edit" && !hasEdits ? c("Gate loaded. Change the name or location to enable Save Gate Changes. Relationship and link changes have their own save buttons.", "Acceso cargado. Cambie nombre o ubicación para habilitar Guardar. Relaciones y vínculos tienen sus propios botones.") : c("Review the name and location, then use the save button.", "Revise nombre y ubicación y use el botón Guardar.")),
  });
  return <WorkspacePanel className="gate-administration-card" title={c("Administrative functions", "Funciones administrativas")} subtitle={c("Create gates and edit gate locations.", "Crear accesos y editar sus ubicaciones.")} icon={Settings2}
    actions={<GateDropdown aria-label={c("Administrative function", "Función administrativa")} value={mode} disabled={busy}
      options={[{ value: "create", label: c("Create Gate", "Crear acceso") }, { value: "edit", label: c("Edit a Gate", "Editar un acceso") }]}
      onValueChange={value => {
        setHelpRemoval(false);
        setRemoveRequested(false);
        setMode(value as "create" | "edit");
        setEditingGate(null);
        setName("");
        setAddress("");
        setMethod("gps");
        clearLocation();
      }} />}>
    {sites.isError && <p role="alert">{c("Authorized sites could not be loaded. Please try again.", "No se pudieron cargar los sitios autorizados. Vuelve a intentarlo.")} <button type="button" className="gate-history-filter" onClick={()=>void sites.refetch()}>{c("Retry", "Reintentar")}</button></p>}
    <form data-guidance-scope={guide.scopeId} data-native-mode={mode} data-native-es={i18n.language?.startsWith("es") ? "1" : "0"} data-native-busy={busy ? "1" : "0"} onSubmit={addGate} aria-label={mode === "edit" ? c("Edit a Gate", "Editar un acceso") : t("changeOver.addGate")} className="gate-administration pb-4">
      {mode === "create" && <button type="button" className="gate-history-filter" aria-pressed={newSite} onClick={()=>setNewSite(value=>!value)}>{newSite ? c("Use existing site","Usar sitio existente") : c("Create Site and Gate","Crear sitio y acceso")}</button>}
      {newSite && <div className="grid gap-3 sm:grid-cols-2">
        <label>{c("Partner","Socio")}<BrandedSelect value={selectedPartnerId || ""} onChange={event=>setPartnerId(event.target.value)}><option value="">{c("Choose partner","Elegir socio")}</option>{startupOptions.data?.partners.map(partner=><option key={partner.id} value={partner.id}>{partner.name}</option>)}</BrandedSelect></label>
        <label>{c("Site name","Nombre del sitio")}<BrandedInput value={siteName} onChange={event=>setSiteName(event.target.value)} /></label>
        <label>{c("Site address","Dirección del sitio")}<BrandedInput value={address} onChange={event=>setAddress(event.target.value)} /></label>
        {startupOptions.isError && <button type="button" className="gate-history-filter" onClick={()=>void startupOptions.refetch()}>{c("Retry partners","Reintentar socios")}</button>}
      </div>}
      <section className="gate-panel-disclosure">
        <h3 className="gate-administration-section-title"><ClipboardList aria-hidden="true" /><span>{c("Gate Details", "Detalles del acceso")}</span></h3>
        <div className="grid gap-3 pb-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm font-medium">{c("Partner Site Locations", "Ubicaciones de sitios del socio")}<BrandedSelect data-guidance-id="gate-site" value={siteId} disabled={busy} onChange={event => { setRemoveRequested(false); setSelectedSite(event.target.value); setLink(emptyGateLink); setEditingGate(null); if (mode !== "create") setName(""); clearLocation(); setAddress(""); }}>{available.map(site => <option key={site.id} value={site.id}>{siteLabel(site)}</option>)}</BrandedSelect></label>
          {mode !== "create" && <label className="grid min-w-0 gap-1 text-sm font-medium">{c("Choose a gate", "Elegir acceso")}<BrandedSelect data-guidance-id="choose-gate" value={editingGate?.id ?? ""} disabled={busy || editableGates.isFetching} onChange={event => loadGate(event.target.value)}><option value="">{c("Choose a gate", "Elegir acceso")}</option>{stations.map(gate => <option key={gate.id} value={gate.id}>{gate.name}</option>)}</BrandedSelect></label>}
          <label className="grid min-w-0 gap-1 text-sm font-medium">{mode !== "create" ? c("Gate name", "Nombre del acceso") : c("New Gate Location Name", "Nombre de la nueva ubicación de acceso")}<BrandedInput data-guidance-id="gate-name" required value={name} maxLength={80} disabled={busy || !editable} onChange={event => { setName(event.target.value); setSaved(""); }} /></label>
          {mode === "edit" && <button type="button" className="gate-history-filter gate-name-save" disabled={busy || !editingGate || !name.trim() || name.trim() === editingGate.name || !navigator.onLine} onClick={() => void saveGateName()}>{c("Save", "Guardar")}</button>}
          {mode !== "create" && editableGates.isError && <p role="alert">{c("Gates could not be loaded. Please try again.", "No se pudieron cargar los accesos. Vuelve a intentarlo.")}</p>}
        </div>
      </section>
      <div className="pb-3">
        <div className="grid gap-3 pb-3">
          <label className="grid gap-1 text-sm">{c('Gate relationship','Relación del acceso')}<BrandedSelect value={topology.kind} disabled={busy} onChange={e=>setTopology({...independent,kind:e.target.value as typeof topology.kind})}><option value="independent">{c('Independent — site entrance','Independiente — entrada al sitio')}</option><option value="parallel">{c('Parallel — another entrance to the same area','Paralelo — otra entrada a la misma área')}</option><option value="series">{c('Series — secure area beyond another gate','En serie — área segura después de otro acceso')}</option></BrandedSelect></label>
          {topology.kind==='series'&&<><label className="grid gap-1 text-sm">{c('Secure area name','Nombre del área segura')}<BrandedInput value={topology.area} maxLength={100} onChange={e=>setTopology({...topology,area:e.target.value})}/></label><label className="grid gap-1 text-sm">{c('Gate people pass through first','Acceso por el que pasan primero')}<BrandedSelect value={topology.parentGateId??''} onChange={e=>setTopology({...topology,parentGateId:e.target.value||null})}><option value="">{c('Choose upstream gate','Elegir acceso anterior')}</option>{stations.filter(g=>g.id!==editingGate?.id).map(g=><option key={g.id} value={g.id}>{gateLabel(g)}</option>)}</BrandedSelect></label></>}
          {topology.kind==='parallel'&&<label className="grid gap-1 text-sm">{c('Share the controlled area of','Compartir el área controlada de')}<BrandedSelect value={topology.parallelGateId??''} onChange={e=>setTopology({...topology,parallelGateId:e.target.value||null})}><option value="">{c('Choose another entrance','Elegir otra entrada')}</option>{stations.filter(g=>g.id!==editingGate?.id).map(g=><option key={g.id} value={g.id}>{gateLabel(g)}{g.topology?.area?` · ${g.topology.area}`:''}</option>)}</BrandedSelect></label>}

          {editingGate && <button type="button" className="gate-history-filter justify-self-start" disabled={busy || locatingDestination !== null} onClick={() => void saveTopology()}>{c('Save relationship','Guardar relación')}</button>}
        </div>
        <section><h3 className="text-sm mb-2">{c('Site/Spur','Sitio/Ramal')}</h3>
        <GateLinkFields value={link} onChange={value => setLink(value.mode === "new" && !value.name ? {...value,name:available.find(site => site.id === siteId)?.gateLinkName ?? available.find(site => site.id === siteId)?.name ?? ""} : value)} sites={available.map(site => ({ ...site, name: siteLabel(site) }))} siteId={siteId} partnerId={available.find(site => site.id === siteId)?.partnerId} disabled={busy}/>
        {mode !== "create" && link.mode !== "none" && <button type="button" className="gate-history-filter mt-2" disabled={busy || (link.mode === "new" ? !link.name.trim() : !link.targetSiteId)} onClick={async () => {
          setBusy(true); setError(""); try { await changeOverRequest("/site-link", {siteId,...gateLinkPayload(link)}); setLink(emptyGateLink); await Promise.all(["linked-gates","gate-station-management-sites","change-over-state"].map(key => cache.invalidateQueries({queryKey:[key]}))); setSaved(c("Parallel gates linked.","Accesos paralelos vinculados.")); } catch(e) {setError(e instanceof Error ? e.message : t("changeOver.failed"));} finally {setBusy(false);}
        }}>{c("Save link", "Guardar vínculo")}</button>}
        </section>
      </div>
      <section className="gate-panel-disclosure">
        <h3 className="gate-administration-section-title"><MapPin aria-hidden="true" /><span className="flex-1">{c("Gate Location", "Ubicación del acceso")}</span><small>{validLocation ? c("Location set", "Ubicación lista") : c("Not set", "Sin establecer")}</small></h3>
        <div className="grid gap-3 pb-3">
          <label className="grid gap-1 text-sm font-medium">{c("Set location by", "Establecer ubicación con")}<BrandedSelect data-guidance-id="location-method" value={method} disabled={busy || !editable} onChange={event => { setMethod(event.target.value as Method); clearLocation(); }}><option value="gps">{c("Current GPS", "GPS actual")}</option><option value="coordinates">{c("Latitude / Longitude", "Latitud / Longitud")}</option><option value="address">{c("Address", "Dirección")}</option></BrandedSelect></label>
          {method === "coordinates" && <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">{c("Latitude", "Latitud")}<BrandedInput data-guidance-id="gate-latitude" type="number" step="any" min={-90} max={90} disabled={busy || !editable} value={latitude} onChange={event => { setLatitude(event.target.value); setError(""); setSaved(""); }} /></label><label className="grid gap-1 text-sm">{c("Longitude", "Longitud")}<BrandedInput data-guidance-id="gate-longitude" type="number" step="any" min={-180} max={180} disabled={busy || !editable} value={longitude} onChange={event => { setLongitude(event.target.value); setError(""); setSaved(""); }} /></label></div>}
          {method === "address" && <><label className="grid gap-1 text-sm">{c("Address", "Dirección")}<BrandedInput data-guidance-id="gate-address" value={address} disabled={busy || !editable} maxLength={500} onChange={event => { setAddress(event.target.value); clearLocation(); }} /></label><div><button className="gate-history-filter" type="button" disabled={busy || locating || !editable || !address.trim()} onClick={() => void findAddress()}>{locating ? c("Finding location…", "Buscando ubicación…") : c("Find Location", "Buscar ubicación")}</button></div></>}
          <div className="flex items-center justify-between gap-3"><button className="gate-history-filter" type="button" disabled={busy || locating || !editable} onClick={locate}>{locating ? c("Locating…", "Localizando…") : c("Use my location", "Usar mi ubicación")}</button>
        <button ref={startupSaveButton} id="create-site-and-start-checkins" data-guidance-id="save-gate" className="gate-history-filter ml-auto" type="submit" disabled={busy || locating || locatingDestination !== null || !editable || (mode !== "create" && !hasEdits) || (!newSite && !siteId) || (newSite && (!selectedPartnerId || !siteName.trim())) || !name.trim() || !validLocation || !navigator.onLine}>{busy ? c("Saving…", "Guardando…") : mode === "edit" ? c("Save Gate Changes", "Guardar cambios del acceso") : t("changeOver.addGate")}</button>
          </div>
      {mode === "edit" && <div className="flex items-center justify-between gap-3">
        {mode === "edit" && <><button type="button" className="gate-history-filter" disabled={busy || locating || !editingGate || !navigator.onLine} onClick={() => setRemoveRequested(true)}>{c("Mark Inactive", "Marcar inactivo")}</button><button type="button" className="gate-history-filter ml-auto" disabled={busy || locating || !editingGate || !navigator.onLine} data-guidance-id="remove-gate" onClick={() => setRemoveRequested(true)}>{c("Remove Gate", "Retirar acceso")}</button></>}
      </div>}
          {resolvedAddress && <p className="text-xs text-muted-foreground">{resolvedAddress}</p>}
        </div>
      </section>
          <fieldset className="grid gap-3 rounded border border-white/20 p-3">
            <legend className="text-sm">{c('Configured destinations','Destinos configurados')}</legend>
            <p className="text-xs text-muted-foreground">{c("Named places on this site, including storage, offices, wells and other work areas.", "Lugares del sitio, incluidos almacenes, oficinas, pozos y otras áreas de trabajo.")}</p>
            {editingGate && <button type="button" className="gate-history-filter" disabled={busy || locatingDestination !== null || Boolean(destinationDraft)} onClick={() => void saveTopology()}>{c("Save destinations", "Guardar destinos")}</button>}
            {destinationDraft ? <div className="grid gap-2">
              <label className="grid gap-1 text-sm">{c('Destination name','Nombre del destino')}<BrandedInput value={destinationDraft.name} maxLength={100} disabled={busy} onChange={event => setDestinationDraft({...destinationDraft, name:event.target.value})}/></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>{c("Latitude", "Latitud")}<BrandedInput type="number" min={-90} max={90} step="any" value={destinationDraft.latitude ?? ""} disabled={busy} onChange={event => setDestinationDraft({...destinationDraft, latitude:event.target.value === "" ? undefined : Number(event.target.value)})} /></label>
                <label>{c("Longitude", "Longitud")}<BrandedInput type="number" min={-180} max={180} step="any" value={destinationDraft.longitude ?? ""} disabled={busy} onChange={event => setDestinationDraft({...destinationDraft, longitude:event.target.value === "" ? undefined : Number(event.target.value)})} /></label>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button type="button" className="gate-history-filter" disabled={busy || locatingDestination !== null} onClick={() => locateDestination(destinationDraft.id)}>{locatingDestination === destinationDraft.id ? c('Locating…','Localizando…') : c('Use my Location','Usar mi ubicación')}</button>
                <div className="ml-auto flex items-center gap-2">
                <button type="button" className="gate-history-filter" disabled={busy || locatingDestination !== null || !destinationDraft.name.trim()} onClick={() => { setTopology(current => ({...current, destinations:[...(current.destinations ?? []), {...destinationDraft, name:destinationDraft.name.trim()}]})); setDestinationDraft(null); }}>{c('Add destination','Agregar destino')}</button>
                  <button type="button" className="gate-history-filter" disabled={busy} onClick={() => { setDestinationDraft(null); setOpenDestinationId(null); }}>{c("Cancel", "Cancelar")}</button>
                </div>
              </div>
            </div> : <button type="button" className="gate-history-filter justify-self-start" disabled={busy || !canManage || editableGates.isPending} onClick={() => { if (!editingGate && stations.length) { startDestinationAfterGateLoad.current = true; setMode("edit"); loadGate(stations.find(gate => gate.active)?.id ?? stations[0].id); } else { setOpenDestinationId(null); setDestinationDraft({id:crypto.randomUUID(),name:'',gateId:null}); } }}>{c('Add destination','Agregar destino')}</button>}
            {stations.some(gate => gate.id !== editingGate?.id && (gate.topology?.destinations?.length ?? 0) > 0) && <div className="gate-destination-directory">
              {stations.filter(gate => gate.id !== editingGate?.id).flatMap(gate => (gate.topology?.destinations ?? []).map(destination => <div key={`${gate.id}:${destination.id}`} className="gate-destination-summary">
                <div><strong>{destination.name}</strong><p>{destination.latitude != null && destination.longitude != null ? `${destination.latitude.toFixed(6)}, ${destination.longitude.toFixed(6)}` : gate.name}{destination.active === false ? c(" · Inactive", " · Inactivo") : ""}</p></div>
                <button type="button" className="gate-history-filter" disabled={busy} onClick={() => { setMode("edit"); loadGate(gate.id); }}>{c("Manage", "Administrar")}</button>
              </div>))}
            </div>}
            {(topology.destinations ?? []).map(destination => <div key={destination.id} className="gate-destination-row grid gap-2">
              <div className="gate-destination-summary">
                <div><strong>{destination.name}</strong>{destination.active === false && <span className="gate-destination-inactive">{c("Inactive", "Inactivo")}</span>}<p>{destination.latitude != null && destination.longitude != null ? `${destination.latitude.toFixed(6)}, ${destination.longitude.toFixed(6)}` : c("Location not set", "Ubicación sin establecer")}</p></div>
                <button type="button" className="gate-history-filter" aria-expanded={openDestinationId === destination.id} disabled={busy} onClick={() => setOpenDestinationId(openDestinationId === destination.id ? null : destination.id)}>{c("Edit", "Editar")}</button>
              </div>
              {openDestinationId === destination.id && <div className="grid gap-2">
                <label className="grid gap-1 text-sm">{c('Destination name','Nombre del destino')}<BrandedInput value={destination.name} maxLength={100} disabled={busy} onChange={event => setTopology(current => ({...current, destinations: current.destinations?.map(d => d.id === destination.id ? {...d, name:event.target.value} : d)}))}/></label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label>{c("Latitude", "Latitud")}<BrandedInput type="number" min={-90} max={90} step="any" value={destination.latitude ?? ""} disabled={busy} onChange={event => setTopology(current => ({...current, destinations: current.destinations?.map(item => item.id === destination.id ? {...item, gateId: null, latitude: event.target.value === "" ? undefined : Number(event.target.value)} : item)}))} /></label>
                  <label>{c("Longitude", "Longitud")}<BrandedInput type="number" min={-180} max={180} step="any" value={destination.longitude ?? ""} disabled={busy} onChange={event => setTopology(current => ({...current, destinations: current.destinations?.map(item => item.id === destination.id ? {...item, gateId: null, longitude: event.target.value === "" ? undefined : Number(event.target.value)} : item)}))} /></label>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button type="button" className="gate-history-filter" disabled={busy || locatingDestination !== null} onClick={() => locateDestination(destination.id)}>{locatingDestination === destination.id ? c('Locating…','Localizando…') : c('Use my Location','Usar mi ubicación')}</button>
                  <button type="button" className="gate-history-filter" disabled={busy} onClick={() => { setTopology(current => ({...current, destinations: current.destinations?.filter(d => d.id !== destination.id), defaultDestinationId: current.defaultDestinationId === destination.id ? null : current.defaultDestinationId})); setOpenDestinationId(null); }}>{c('Delete destination','Eliminar destino')}</button>
                  <button type="button" className="gate-history-filter" disabled={busy} onClick={() => setTopology(current => ({...current, destinations: current.destinations?.map(item => item.id === destination.id ? {...item, active: item.active === false, } : item), defaultDestinationId: destination.active !== false && current.defaultDestinationId === destination.id ? null : current.defaultDestinationId}))}>{destination.active === false ? c("Mark active", "Marcar activo") : c("Mark inactive", "Marcar inactivo")}</button>
                </div>
              </div>}
            </div>)}

          </fieldset>
      {removeRequested && editingGate && <section aria-label={c("Confirm gate removal", "Confirmar retiro del acceso")} className="rounded border border-white/20 p-3">
        <p>{c(`Remove ${editingGate.name} from active use? Its history will be retained.`, `¿Retirar ${editingGate.name} del uso activo? Se conservará su historial.`)}</p>
        <TogglePillButton type="button" color="red" data-guidance-id="confirm-remove" disabled={busy || !navigator.onLine} onClick={() => void removeGate()}>{c("Confirm Remove Gate", "Confirmar retiro")}</TogglePillButton>
        <TogglePillButton type="button" color="blue" disabled={busy} onClick={() => setRemoveRequested(false)}>{c("Cancel", "Cancelar")}</TogglePillButton>
      </section>}
      {error && <p role="alert">{plainGateError(error, t("changeOver.failed"))}</p>}
      {startupTicketId && <a className="gate-history-filter" href="/site-security">{c("Start check-ins","Iniciar registros")}</a>}
      {startupTicketId && <div className="flex items-center justify-between gap-2"><a className="gate-log-text-link" href={`/tickets/${startupTicketId}`}>{c("Startup ticket", "Ticket de inicio")} #{startupTicketId}</a><a className="gate-history-filter" href="/gate/history/billing">{c("Invoice now / billing", "Facturar ahora / facturación")}</a></div>}
      {saved && <></>}
    </form>
  </WorkspacePanel>;
}
