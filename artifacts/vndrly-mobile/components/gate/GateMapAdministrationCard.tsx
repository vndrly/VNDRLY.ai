import {router} from "expo-router";
import GateFormNotice from "./GateFormNotice";
import { gateDashboardCardTitle, gateDashboardRowTitle, gateDashboardTitleIcon } from "./gate-dashboard-density";
import React, { useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PhysicalGate } from "@workspace/gate-booth";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import GateSelectField from "@/components/GateSelectField";
import TogglePillButton from "@/components/TogglePillButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { type AskVControlOutcome, subscribeAskVGateCreateDraft } from "@/lib/askv-client-tools";
import { useAskVSection, type AskVSurfaceControl } from "@/lib/askv-page-surface";
import { changeOverRequest } from "@/lib/change-over-api";
import { useGateSelection } from "@/lib/gate-selection";

type Method = "gps" | "coordinates" | "address";
type Topology = NonNullable<PhysicalGate["topology"]>;
type Destination = NonNullable<Topology["destinations"]>[number];
type LinkSite = { partnerName?: string | null; id: number; name: string; partnerId?: number; gateLinkId?: string | null; gateLinkName?: string | null };
type LinkDraft = { mode: "none" | "new" | "existing"; name: string; targetSiteId: string };
const emptyLink: LinkDraft = { mode: "none", name: "", targetSiteId: "" };
const independent: Topology = { kind: "independent", area: "", parentGateId: null, parallelGateId: null };
const linkPayload = (value: LinkDraft) => value.mode === "none" ? undefined : value.mode === "existing" ? { targetSiteId: Number(value.targetSiteId) } : { name: value.name.trim() };

function partnerSiteLabel(site: { name: string; partnerName?: string | null }) {
  const partner = site.partnerName?.trim().replace(/\s+Energy(?:\s+Group)?$/i, "");
  if (!partner || site.name.toLowerCase().startsWith(partner.toLowerCase() + " ") || site.name.toLowerCase() === partner.toLowerCase()) return site.name;
  return `${partner} ${site.name}`;
}

export async function forwardGeocode(query: string) {
  const q = query.trim();
  if (!q) return null;
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=0&q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const data = (await res.json()) as { lat: string; lon: string; display_name: string }[];
    const top = data[0];
    if (!top || !Number.isFinite(Number(top.lat)) || !Number.isFinite(Number(top.lon))) return null;
    return { latitude: Number(top.lat), longitude: Number(top.lon), displayName: top.display_name };
  } catch { return null; }
}

async function devicePosition() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== "granted") return null;
  const point = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return point.coords;
}

/** The website Gate Map's "Administrative functions" card (gate-create-card.tsx) as native controls. */
export default function GateMapAdministrationCard({ es,initialSiteId,initialGateId,onReveal }: { es: boolean;initialSiteId?:number;initialGateId?:string;onReveal?:()=>void }) {
  const { user, activeMembershipId } = useAuth();
  const gateSelection=useGateSelection(user,activeMembershipId);
  const [newSite,setNewSite]=useState(false),[siteName,setSiteName]=useState(""),[partnerId,setPartnerId]=useState("");
  const startupOperation=useRef<{id:string;fingerprint:string}|null>(null);
  const startupOptions=useQuery({queryKey:["gate-site-startup-options",user?.id,activeMembershipId,user?.vendorId,user?.partnerId],queryFn:()=>changeOverRequest<{partners:{id:number;name:string}[]}>("/site-startups/options"),enabled:!!user?.id,retry:false});
  const reveal = useRef(onReveal); reveal.current=onReveal;
  const { primary } = useColors();
  const cache = useQueryClient();
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [selectedSite, setSelectedSite] = useState(initialSiteId?String(initialSiteId):"");
  const [topology, setTopology] = useState<Topology>(independent);
  const [link, setLink] = useState(emptyLink);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [modeOpen, setModeOpen] = useState(false);
  const [editingGate, setEditingGate] = useState<PhysicalGate | null>(null);
  const pendingCreateKey = `vndrly.gate-create.${user?.id}.${activeMembershipId}.${user?.vendorId}.${user?.partnerId}`;
  const editOperation = useRef<{ fingerprint: string; operationId: string } | null>(null);
  const [name, setName] = useState("");
  const [method, setMethod] = useState<Method>("gps");
  const [latitude, setLatitude] = useState(""), [longitude, setLongitude] = useState("");
  const [address, setAddress] = useState(""), [resolvedAddress, setResolvedAddress] = useState("");
  const [busy, setBusy] = useState(false), [locating, setLocating] = useState(false);
  const [locatingDestination, setLocatingDestination] = useState<string | null>(null);
  const [removeRequested, setRemoveRequested] = useState(false);
  const [startupTicketId,setStartupTicketId]=useState<number|null>(null);
  const [error, setError] = useState(""), [saved, setSaved] = useState("");
  const [destinationDraft, setDestinationDraft] = useState<Destination | null>(null);
  const [openDestinationId, setOpenDestinationId] = useState<string | null>(null);
  const requestRevision = useRef(0), saveLock = useRef(false);
  useEffect(() => () => { requestRevision.current += 1; }, []);
  const sites = useQuery({
    queryKey: ["gate-station-management-sites", user?.id, activeMembershipId, user?.vendorId, user?.partnerId],
    queryFn: () => changeOverRequest<{ sites: LinkSite[] }>("/station-management/sites"),
    enabled: Boolean(user?.id), retry: false,
  });
  const isMidCon = user?.vendorId === 1054;
  const available = sites.data?.sites ?? [];
  const siteLabel = (site: LinkSite) => !isMidCon ? partnerSiteLabel(site) : site.id === 411
    ? "Warwick San Roman Completions" : site.name.startsWith("Warwick ") ? site.name : `Warwick ${site.name}`;
  const canManage = available.length > 0;
  const siteId = available.find(site => String(site.id) === selectedSite)?.id ?? available[0]?.id;
  const site = available.find(row => row.id === siteId);
  const editableGates = useQuery({
    queryKey: ["gate-station-management-gates", user?.id, activeMembershipId, user?.vendorId, user?.partnerId, siteId],
    queryFn: () => changeOverRequest<{ stations: PhysicalGate[] }>(`/station-management/stations?siteId=${siteId}`),
    enabled: canManage && Boolean(siteId), retry: false,
  });
  const stations = editableGates.data?.stations ?? [];
  const initializedGate=useRef<string|undefined>(undefined);
  useEffect(()=>{if(initialGateId&&initializedGate.current!==initialGateId&&stations.some(gate=>gate.id===initialGateId)){initializedGate.current=initialGateId;setMode("edit");loadGate(initialGateId);}},[initialGateId,stations]);
  useEffect(() => { setDestinationDraft(null); setOpenDestinationId(null); }, [siteId, mode, editingGate?.id]);
  const lat = Number(latitude), lng = Number(longitude);
  const validLocation = latitude.trim() !== "" && longitude.trim() !== "" && Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
  const editable = mode === "create" || Boolean(editingGate);
  const hasEdits = Boolean(editingGate && ((mode === "edit" && name.trim() !== editingGate.name) || lat !== editingGate.latitude || lng !== editingGate.longitude));
  const fail = (failure: unknown) => setError(failure instanceof Error ? failure.message : c("The change could not be saved.", "No se pudo guardar el cambio."));
  const invalidate = (keys: string[]) => Promise.all(keys.map(key => cache.invalidateQueries({ queryKey: [key] })));
  const gateKeys = ["linked-gates", "gate-station-management-sites", "gate-coverage-map", "change-over-stations", "gate-site-gate-options", "change-over-history-stations", "gate-station-management-gates", "gate-locations"];

  const draftState = useRef({ siteId, name, latitude, longitude, address, method, mode, busy, locating, locatingDestination, canManage, available });
  draftState.current = { siteId, name, latitude, longitude, address, method, mode, busy, locating, locatingDestination, canManage, available };
  useEffect(() => subscribeAskVGateCreateDraft(async detail => {
    const now = draftState.current;
    const reply = (ok: boolean, reason: string | undefined, next: { siteId?: number; name: string; latitude: string; longitude: string; address: string; method: Method }) => {
      const locationReady = next.latitude.trim() !== "" && next.longitude.trim() !== "" && Number.isFinite(Number(next.latitude)) && Number.isFinite(Number(next.longitude)) && Math.abs(Number(next.latitude)) <= 90 && Math.abs(Number(next.longitude)) <= 180;
      const missing = [!detail.createSite && !next.siteId && "site", !next.name.trim() && "gate name", !locationReady && (next.method === "address" && next.address.trim() ? "resolve address" : "gate location")].filter((item): item is string => Boolean(item));
      return { requestId: detail.requestId, ok, reason, state: { mode: now.mode, siteId: next.siteId, missing, readyToReview: ok && missing.length === 0 } };
    };
    const current = { siteId: now.siteId, name: now.name, latitude: now.latitude, longitude: now.longitude, address: now.address, method: now.method };
    if ((detail.target ?? "administration") !== "administration") return reply(false, "The authorized create form is not ready.", current);
    if ((!now.canManage && !detail.createSite) || now.mode !== "create" || now.busy || now.locating || now.locatingDestination !== null) return reply(false, "The authorized create form is not ready.", current);
    if(detail.createSite){setNewSite(true);if(detail.siteName!==undefined)setSiteName(detail.siteName);if(detail.partnerId!==undefined)setPartnerId(String(detail.partnerId));}
    if (detail.siteId !== undefined && !now.available.some(row => row.id === detail.siteId)) return reply(false, "That site is not available for gate management.", current);
    requestRevision.current += 1;
    const next = { ...current };
    if (detail.siteId !== undefined) {
      next.siteId = detail.siteId;
      if (detail.siteId !== now.siteId) {
        Object.assign(next, { name: "", latitude: "", longitude: "", address: "", method: "gps" as Method });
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
      Object.assign(next, { method: "address" as Method, address: detail.address, latitude: "", longitude: "" });
      setMethod("address"); setAddress(detail.address); setLatitude(""); setLongitude(""); setResolvedAddress("");
    }
    if(detail.createSite && detail.address!==undefined)setAddress(detail.address);
    setError(""); setSaved("");
    reveal.current?.(); return reply(true, undefined, next);
  }), []);
  function clearLocation() {
    requestRevision.current += 1; setLatitude(""); setLongitude(""); setResolvedAddress(""); setLocating(false); setError(""); setSaved("");
  }
  function changeMode(next: "create" | "edit") {
    setModeOpen(false); setRemoveRequested(false); setMode(next); setEditingGate(null); setName(""); setAddress(""); setMethod("gps"); clearLocation();
  }
  function loadGate(gateId: string) {
    const gate = stations.find(row => row.id === gateId) ?? null;
    setRemoveRequested(false); clearLocation(); setAddress(""); setEditingGate(gate); setName(gate?.name ?? ""); setMethod("coordinates");
    setTopology(gate?.topology ?? independent);
    setLatitude(gate?.latitude == null ? "" : String(gate.latitude));
    setLongitude(gate?.longitude == null ? "" : String(gate.longitude));
  }
  async function locate() {
    const scope = captureAuthScope();
    clearLocation();
    const revision = requestRevision.current;
    setLocating(true);
    try {
      const coords = await devicePosition();
      if (!isAuthScopeCurrent(scope) || revision !== requestRevision.current) return "Location request changed. No location was applied.";
      if (!coords) throw new Error();
      setLatitude(String(coords.latitude)); setLongitude(String(coords.longitude)); setMethod("coordinates");
      return { ok: true, saved: false, message: `Location set: ${coords.latitude}, ${coords.longitude}. Gate has not been saved.` };
    } catch {
      if (revision === requestRevision.current) setError(c("Could not get GPS. Use Coordinates or Address.", "No se pudo obtener GPS. Use Coordenadas o Dirección."));
          return c("Could not get GPS. Use Coordinates or Address.", "No se pudo obtener GPS. Use Coordenadas o Dirección.");
    } finally { if (revision === requestRevision.current) setLocating(false); }
  }
  async function locateDestination(id: string) {
    const revision = requestRevision.current;
    setLocatingDestination(id); setError("");
    try {
      const coords = await devicePosition();
      if (revision !== requestRevision.current) return;
      if (!coords) throw new Error();
      setDestinationDraft(current => current?.id === id ? { ...current, latitude: coords.latitude, longitude: coords.longitude } : current);
      setTopology(current => ({ ...current, destinations: current.destinations?.map(destination => destination.id === id ? { ...destination, gateId: null, latitude: coords.latitude, longitude: coords.longitude } : destination) }));
      setSaved("");
    } catch {
      if (revision === requestRevision.current) setError(c("Could not get destination GPS. Try again.", "No se pudo obtener la ubicación del destino. Intente de nuevo."));
    } finally { setLocatingDestination(null); }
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
  async function saveGate() {
    if (!canManage || !siteId || !name.trim() || !validLocation || !editable || (mode !== "create" && !hasEdits) || saveLock.current || locating || locatingDestination !== null) return "Gate save is not available right now.";
    const authScope = captureAuthScope();
    const current = () => { if (!isAuthScopeCurrent(authScope)) throw new Error("Your active account changed. Read the gate again."); };
    saveLock.current = true; setBusy(true); setError(""); setSaved("");
    try {
      const values = { siteId, name: name.trim(), location: { latitude: lat, longitude: lng }, ...(mode === "create" ? { topology } : {}), ...(mode === "create" && link.mode !== "none" ? { link: linkPayload(link) } : {}) };
      let savedGate: PhysicalGate;
      if (mode !== "create" && editingGate) {
        const fingerprint = JSON.stringify({ ...values, id: editingGate.id, expectedVersion: editingGate.version });
        if (editOperation.current?.fingerprint !== fingerprint) editOperation.current = { fingerprint, operationId: Crypto.randomUUID() };
        savedGate = await changeOverRequest<PhysicalGate>(`/stations/${editingGate.id}/location`, { ...values, expectedVersion: editingGate.version, operationId: editOperation.current.operationId });
        current(); setEditingGate(savedGate);
      } else {
        // Create has no server idempotency receipt. Persist before dispatch and never
        // issue another POST when the response or readback is uncertain.
        const prior = Platform.OS === "web" ? localStorage.getItem(pendingCreateKey) : await SecureStore.getItemAsync(pendingCreateKey);
        if (prior) throw new Error("An earlier gate create is unresolved. Inspect the original gate before creating another; no duplicate request was sent.");
        const pending = JSON.stringify({ values, requestedAt: new Date().toISOString() });
        if (Platform.OS === "web") localStorage.setItem(pendingCreateKey, pending);
        else await SecureStore.setItemAsync(pendingCreateKey, pending);
        current();
        savedGate = await changeOverRequest<PhysicalGate & {ticketId?:number}>("/stations", values);
        if((savedGate as PhysicalGate & {ticketId?:number}).ticketId)setStartupTicketId((savedGate as PhysicalGate & {ticketId?:number}).ticketId!);
      }
      current();
      const readback = await changeOverRequest<{ stations: PhysicalGate[] }>(`/station-management/stations?siteId=${siteId}`);
      current();
      const found = readback.stations.find(row => row.id === savedGate.id);
      if (!found || found.name !== values.name || found.latitude !== lat || found.longitude !== lng) throw new Error("Canonical gate readback did not match the reviewed name and location.");
      if (mode === "create") {
        if (Platform.OS === "web") localStorage.removeItem(pendingCreateKey);
        else await SecureStore.deleteItemAsync(pendingCreateKey);
        setName(""); clearLocation(); setAddress(""); setLink(emptyLink);
      }
      await invalidate(gateKeys);
      current();
      setSaved(mode !== "create" ? c("Gate location saved.", "Ubicación del acceso guardada.") : c(`Gate created: ${values.name}`, `Acceso creado: ${values.name}`));
      return { ok: true, saved: true, message: `Gate saved and verified: ${values.name}, ${lat}, ${lng}.` };
    } catch (failure) { fail(failure); return `Gate save not verified: ${failure instanceof Error ? failure.message : "Unknown failure"}`; }
    finally { saveLock.current = false; setBusy(false); }
  }
  async function saveGateName() {
    if (!editingGate || !name.trim() || name.trim() === editingGate.name || saveLock.current) return;
    saveLock.current = true; setBusy(true); setError(""); setSaved("");
    try {
      const values = { siteId, name: name.trim(), expectedVersion: editingGate.version };
      const fingerprint = JSON.stringify({ ...values, id: editingGate.id, action: "rename" });
      if (editOperation.current?.fingerprint !== fingerprint) editOperation.current = { fingerprint, operationId: Crypto.randomUUID() };
      const updated = await changeOverRequest<PhysicalGate>(`/stations/${editingGate.id}/name`, { ...values, operationId: editOperation.current.operationId });
      setEditingGate(current => current ? { ...current, name: updated.name, version: updated.version } : current);
      await invalidate(["gate-station-management-gates", "gate-coverage-map", "change-over-stations", "gate-site-gate-options", "change-over-history-stations", "gate-locations", "gate-area-traffic"]);
      setSaved(c("Gate name saved.", "Nombre del acceso guardado."));
    } catch (failure) { fail(failure); }
    finally { saveLock.current = false; setBusy(false); }
  }
  async function saveRelationship() {
    if (!editingGate) return;
    setBusy(true); setError("");
    try {
      const result = await changeOverRequest<PhysicalGate>(`/stations/${editingGate.id}/topology`, { siteId, topology, expectedVersion: editingGate.version });
      setEditingGate({ ...editingGate, version: result.version, topology: result.topology });
      await invalidate(["gate-area-traffic", "gate-coverage-map"]);
      setSaved(c("Gate relationship saved.", "Relación guardada."));
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  async function saveLink() {
    setBusy(true); setError("");
    try {
      await changeOverRequest("/site-link", { siteId, ...linkPayload(link) });
      setLink(emptyLink);
      await invalidate(["linked-gates", "gate-station-management-sites", "change-over-state"]);
      setSaved(c("Parallel gates linked.", "Accesos paralelos vinculados."));
    } catch (failure) { fail(failure); }
    finally { setBusy(false); }
  }
  async function removeGate() {
    if (!canManage || mode !== "edit" || !editingGate || !siteId || saveLock.current) return;
    saveLock.current = true; setBusy(true); setError(""); setSaved("");
    try {
      const values = { siteId, expectedVersion: editingGate.version };
      const fingerprint = JSON.stringify({ ...values, id: editingGate.id, action: "remove" });
      if (editOperation.current?.fingerprint !== fingerprint) editOperation.current = { fingerprint, operationId: Crypto.randomUUID() };
      await changeOverRequest(`/stations/${editingGate.id}/retire`, { ...values, operationId: editOperation.current.operationId });
      setRemoveRequested(false); setEditingGate(null); setName(""); setAddress(""); clearLocation();
      await invalidate(gateKeys);
      setSaved(c("Gate removed from active use. Its history is retained.", "Acceso retirado del uso activo. Su historial se conserva."));
    } catch (failure) { fail(failure); }
    finally { saveLock.current = false; setBusy(false); }
  }

  function changeSite(value: string) { setRemoveRequested(false); setSelectedSite(value); setLink(emptyLink); setEditingGate(null); if (mode !== "create") setName(""); clearLocation(); setAddress(""); }
  function changeMethod(value: Method) { setMethod(value); clearLocation(); }
  const toggleNewLink = () => setLink(link.mode === "new" ? { ...link, mode: "none" } : { ...link, mode: "new", name: link.name || site?.gateLinkName || site?.name || "" });
  const toggleExistingLink = () => setLink({ ...link, mode: link.mode === "existing" ? "none" : "existing" });
  const addDraftDestination = () => { if (!destinationDraft) return; setTopology(current => ({ ...current, destinations: [...(current.destinations ?? []), { ...destinationDraft, name: destinationDraft.name.trim() }] })); setDestinationDraft(null); };
  const removeDestination = (id: string) => { setTopology(current => ({ ...current, destinations: current.destinations?.filter(d => d.id !== id), defaultDestinationId: current.defaultDestinationId === id ? null : current.defaultDestinationId })); setOpenDestinationId(null); };
  const otherGates = stations.filter(gate => gate.id !== editingGate?.id);
  const linkCandidates = available.filter(row => row.id !== siteId && (!site?.partnerId || row.partnerId === site.partnerId));
  const modeLabel = (value: "create" | "edit") => value === "create" ? c("Create Gate", "Crear acceso") : c("Edit a Gate", "Editar un acceso");
  const relationshipOptions: { value: Topology["kind"]; label: string }[] = [
    { value: "independent", label: c("Independent — site entrance", "Independiente — entrada al sitio") },
    { value: "parallel", label: c("Parallel — another entrance to the same area", "Paralelo — otra entrada a la misma área") },
    { value: "series", label: c("Series — secure area beyond another gate", "En serie — área segura después de otro acceso") },
  ];
  const methodOptions: { value: Method; label: string }[] = [
    { value: "gps", label: c("Current GPS", "GPS actual") },
    { value: "coordinates", label: c("Latitude / Longitude", "Latitud / Longitud") },
    { value: "address", label: c("Address", "Dirección") },
  ];
  const parallelLabel = (gate: PhysicalGate) => `${gate.name}${gate.topology?.area ? ` · ${gate.topology.area}` : ""}`;
  const linkLabel = (row: LinkSite) => row.gateLinkName ? `${row.gateLinkName} | ${siteLabel(row)}` : siteLabel(row);
  const canSaveGate = !busy && !locating && locatingDestination === null && editable && (mode === "create" || hasEdits) && !!siteId && !!name.trim() && validLocation;
  const startupPartner=partnerId || (startupOptions.data?.partners?.length===1 ? String(startupOptions.data.partners[0].id) : "");
  const canStartSite=!!startupPartner && !!siteName.trim() && !!name.trim() && validLocation && !busy;
  async function startSite(){
    if(!canStartSite || saveLock.current)return "Complete the partner, site name, gate name and location.";
    const scope=captureAuthScope();saveLock.current=true;setBusy(true);setError("");
    try{
      const payload={partnerId:Number(startupPartner),name:siteName.trim(),gateName:name.trim(),address:address.trim(),latitude:Number(latitude),longitude:Number(longitude)};
      const fingerprint=JSON.stringify({userId:user?.id,membershipId:activeMembershipId,vendorId:user?.vendorId,...payload});
      if(startupOperation.current?.fingerprint!==fingerprint)startupOperation.current={id:Crypto.randomUUID(),fingerprint};
      const result=await changeOverRequest<{siteId:number;stationId:string;ticketId:number}>("/site-startups",{operationId:startupOperation.current.id,...payload});
      if(!isAuthScopeCurrent(scope))return "Account changed. Reload the current workspace.";
      gateSelection.save(result.siteId,result.stationId);setStartupTicketId(result.ticketId);startupOperation.current=null;
      await Promise.all(["gate-live-map","gate-station-management-sites","gatekeeper-site"].map(key=>cache.invalidateQueries({queryKey:[key]})));
      router.push("/gate");return {ok:true,saved:true,message:"Site and gate created. Check-ins are ready at the selected gate."};
    }catch(failure){const message=failure instanceof Error?failure.message:"Site and gate could not be created.";setError(message);return message;}
    finally{saveLock.current=false;setBusy(false);}
  }

  useAskVSection(() => {
    const lines = [
      c("Create gates and edit gate locations.", "Crear accesos y editar sus ubicaciones."),
      `${c("Administrative function", "Función administrativa")}: ${modeLabel(mode)}`,
      `${c("Partner Site Locations", "Ubicaciones de sitios del socio")}: ${site ? siteLabel(site) : "—"}`,
      ...(mode !== "create" ? [`${c("Choose a gate", "Elegir acceso")}: ${editingGate?.name ?? "—"}`] : []),
      ...(mode !== "create" && editableGates.isError ? [c("Gates could not load. Refresh to try again.", "No se pudieron cargar los accesos. Actualice para reintentar.")] : []),
      `${mode !== "create" ? c("Gate name", "Nombre del acceso") : c("New Gate Location Name", "Nombre de la nueva ubicación del acceso")}: ${name || "—"}`,
      `${c("Gate relationship", "Relación del acceso")}: ${relationshipOptions.find(row => row.value === topology.kind)?.label}`,
      ...(topology.kind === "series" ? [`${c("Secure area name", "Nombre del área segura")}: ${topology.area || "—"}`, `${c("Gate people pass through first", "Acceso por el que pasan primero")}: ${otherGates.find(gate => gate.id === topology.parentGateId)?.name ?? "—"}`] : []),
      ...(topology.kind === "parallel" ? [`${c("Share the controlled area of", "Compartir el área controlada de")}: ${otherGates.find(gate => gate.id === topology.parallelGateId)?.name ?? "—"}`] : []),
      `${c("Site/Spur", "Sitio/Ramal")}: ${link.mode === "new" ? `${c("new link", "nuevo vínculo")} "${link.name}"` : link.mode === "existing" ? `${c("existing link", "vínculo existente")} ${linkCandidates.find(row => String(row.id) === link.targetSiteId) ? linkLabel(linkCandidates.find(row => String(row.id) === link.targetSiteId)!) : "—"}` : c("not linking", "sin vínculo")}`,
      `${c("Gate Location", "Ubicación del acceso")}: ${validLocation ? `${c("Location set", "Ubicación lista")} ${latitude}, ${longitude}` : c("Not set", "Sin establecer")} · ${c("Set location by", "Establecer ubicación con")} ${methodOptions.find(row => row.value === method)?.label}`,
      ...(method === "address" ? [`${c("Address", "Dirección")}: ${address || "—"}`] : []),
      ...(resolvedAddress ? [resolvedAddress] : []),
      ...(locating ? [c("Finding location…", "Buscando ubicación…")] : []),
      ...(topology.kind === "independent" ? [`${c("Configured destinations", "Destinos configurados")}: ${(topology.destinations ?? []).map(d => d.name + (d.latitude != null && d.longitude != null ? ` (${d.latitude.toFixed(6)}, ${d.longitude.toFixed(6)})` : "")).join("; ") || c("none", "ninguno")}`] : []),
      ...(destinationDraft ? [`${c("New destination", "Nuevo destino")}: ${destinationDraft.name || "—"}${destinationDraft.latitude != null ? ` (${destinationDraft.latitude.toFixed(6)}, ${destinationDraft.longitude!.toFixed(6)})` : ""}`] : []),
      ...(removeRequested && editingGate ? [c(`Remove ${editingGate.name} from active use? Its history will be retained.`, `¿Retirar ${editingGate.name} del uso activo? Se conservará su historial.`)] : []),
      ...(error ? [error] : []), ...(saved ? [saved] : []),
    ];
    const choice = (id: string, text: string, value: string | undefined, options: { value: string; label: string }[], set: (value: string) => void, disabled = false): AskVSurfaceControl =>
      ({ id, label: text, kind: "choice", value, options: options.map(row => row.label), disabled, run: chosen => { const row = options.find(item => item.label === chosen); if (row) set(row.value); return true; } });
    const text = (id: string, label: string, value: string, set: (value: string) => void, disabled = false, maxLength = 500): AskVSurfaceControl =>
      ({ id, label, kind: "text", value, disabled, run: next => { if (next === undefined) return "Say the text to enter."; set(next.slice(0, maxLength)); return true; } });
    const action = (id: string, label: string, run: () => AskVControlOutcome | void, disabled = false, saves = false): AskVSurfaceControl => ({ id, label, kind: "button", disabled, saves, run: async () => (await run()) ?? true });
    const destinations = topology.destinations ?? [];
    const controls: AskVSurfaceControl[] = [
      action("new-site-and-gate",c("Create Site + Gate", "Crear sitio y acceso"),()=>{setNewSite(true);reveal.current?.();return true;},busy),
      text("startup-site-name",c("New site name", "Nombre del nuevo sitio"),siteName,setSiteName,busy,200),
      choice("startup-partner",c("Partner", "Socio"),startupOptions.data?.partners?.find(partner=>String(partner.id)===startupPartner)?.name,(startupOptions.data?.partners??[]).map(partner=>({value:String(partner.id),label:partner.name})),setPartnerId,busy),
      {...action("create-site-and-start-checkins",c("Create Site + Gate and start check-ins", "Crear sitio y acceso e iniciar registros"),()=>startSite(),!canStartSite,true),options:["create-and-start-checkins"]},
      choice("admin-mode", c("Administrative function", "Función administrativa"), modeLabel(mode), [{ value: "create", label: modeLabel("create") }, { value: "edit", label: modeLabel("edit") }], value => changeMode(value as "create" | "edit"), busy),
      choice("gate-site", c("Partner Site Locations", "Ubicaciones de sitios del socio"), site ? siteLabel(site) : undefined, available.map(row => ({ value: String(row.id), label: siteLabel(row) })), changeSite, busy),
      ...(mode !== "create" ? [choice("choose-gate", c("Choose a gate", "Elegir acceso"), editingGate?.name, stations.map(gate => ({ value: gate.id, label: gate.name })), loadGate, busy || editableGates.isFetching)] : []),
      text("gate-name", mode !== "create" ? c("Gate name", "Nombre del acceso") : c("New Gate Location Name", "Nombre de la nueva ubicación del acceso"), name, value => { setName(value); setSaved(""); }, busy || !editable, 80),
      ...(mode === "edit" ? [action("save-gate-name", c("Save gate name", "Guardar nombre"), () => void saveGateName(), busy || !editingGate || !name.trim() || name.trim() === editingGate?.name, true)] : []),
      choice("gate-relationship", c("Gate relationship", "Relación del acceso"), relationshipOptions.find(row => row.value === topology.kind)?.label, relationshipOptions, value => setTopology({ ...independent, kind: value as Topology["kind"] }), busy),
      ...(topology.kind === "series" ? [
        text("secure-area", c("Secure area name", "Nombre del área segura"), topology.area, value => setTopology({ ...topology, area: value }), false, 100),
        choice("upstream-gate", c("Gate people pass through first", "Acceso por el que pasan primero"), otherGates.find(gate => gate.id === topology.parentGateId)?.name, otherGates.map(gate => ({ value: gate.id, label: gate.name })), value => setTopology({ ...topology, parentGateId: value || null })),
      ] : []),
      ...(topology.kind === "parallel" ? [choice("parallel-gate", c("Share the controlled area of", "Compartir el área controlada de"), otherGates.find(gate => gate.id === topology.parallelGateId)?.name, otherGates.map(gate => ({ value: gate.id, label: parallelLabel(gate) })), value => setTopology({ ...topology, parallelGateId: value || null }))] : []),
      ...(editingGate ? [action("save-relationship", c("Save relationship", "Guardar relación"), () => void saveRelationship(), busy || locatingDestination !== null, true)] : []),
      { id: "link-new", label: c("+ Add linked gate", "+ Agregar acceso vinculado"), kind: "toggle", value: link.mode === "new" ? "on" : "off", disabled: busy, run: () => { toggleNewLink(); return true; } },
      { id: "link-existing", label: c("+ Add to existing link", "+ Agregar a vínculo existente"), kind: "toggle", value: link.mode === "existing" ? "on" : "off", disabled: busy || !linkCandidates.length, run: () => { toggleExistingLink(); return true; } },
      ...(link.mode === "new" ? [text("link-name", c("Site/Spur link name", "Nombre del sitio / ramal"), link.name, value => setLink({ ...link, name: value }), busy, 100)] : []),
      ...(link.mode === "existing" ? [choice("link-target", c("Choose Site/Spur", "Elegir sitio / ramal"), linkCandidates.find(row => String(row.id) === link.targetSiteId) ? linkLabel(linkCandidates.find(row => String(row.id) === link.targetSiteId)!) : undefined, linkCandidates.map(row => ({ value: String(row.id), label: linkLabel(row) })), value => setLink({ ...link, targetSiteId: value }), busy)] : []),
      ...(mode !== "create" && link.mode !== "none" ? [action("save-link", c("Save link", "Guardar vínculo"), () => void saveLink(), busy || (link.mode === "new" ? !link.name.trim() : !link.targetSiteId), true)] : []),
      choice("location-method", c("Set location by", "Establecer ubicación con"), methodOptions.find(row => row.value === method)?.label, methodOptions, value => changeMethod(value as Method), busy || !editable),
      ...(method === "coordinates" ? [
        text("gate-latitude", c("Latitude", "Latitud"), latitude, value => { setLatitude(value.trim()); setError(""); setSaved(""); }, busy || !editable),
        text("gate-longitude", c("Longitude", "Longitud"), longitude, value => { setLongitude(value.trim()); setError(""); setSaved(""); }, busy || !editable),
      ] : []),
      ...(method === "address" ? [
        text("gate-address", c("Address", "Dirección"), address, value => { setAddress(value); clearLocation(); }, busy || !editable),
        action("find-location", c("Find Location", "Buscar ubicación"), () => void findAddress(), busy || locating || !editable || !address.trim()),
      ] : []),
      action("use-my-location", c("Use my location", "Usar mi ubicación"), () => locate(), busy || locating || !editable),
      { ...action("save-gate", mode === "edit" ? c("Save Gate Changes", "Guardar cambios del acceso") : c("Add gate", "Agregar entrada"), () => saveGate(), !canSaveGate, true), review: { key: JSON.stringify({ userId: user?.id, membership: activeMembershipId, vendorId: user?.vendorId, partnerId: user?.partnerId, siteId, name: name.trim(), lat, lng, topology, link, mode, gate: editingGate?.id, version: editingGate?.version }), summary: `Review ${mode === "create" ? "create" : "edit"} gate ${name.trim()} at ${site?.name}, ${latitude}, ${longitude}. Relationship: ${JSON.stringify(topology)}; link: ${JSON.stringify(link)}.` } },
      ...(mode === "edit" ? [
        action("mark-inactive", c("Mark Inactive", "Marcar inactivo"), () => setRemoveRequested(true), busy || locating || !editingGate),
        action("remove-gate", c("Remove Gate", "Retirar acceso"), () => setRemoveRequested(true), busy || locating || !editingGate),
      ] : []),
      ...(removeRequested && editingGate ? [
        action("confirm-remove", c("Confirm Remove Gate", "Confirmar retiro"), () => void removeGate(), busy, true),
        action("cancel-remove", c("Cancel", "Cancelar"), () => setRemoveRequested(false), busy),
      ] : []),
      ...(topology.kind === "independent" ? [
        choice("open-destination", c("Configured destinations", "Destinos configurados"), destinations.find(d => d.id === openDestinationId)?.name, destinations.map(d => ({ value: d.id, label: d.name })), value => setOpenDestinationId(openDestinationId === value ? null : value), busy),
        ...(openDestinationId && destinations.some(d => d.id === openDestinationId) ? [
          text("destination-name", c("Destination name", "Nombre del destino"), destinations.find(d => d.id === openDestinationId)!.name, value => setTopology(current => ({ ...current, destinations: current.destinations?.map(d => d.id === openDestinationId ? { ...d, name: value } : d) })), busy, 100),
          action("destination-use-my-location", c("Use my Location", "Usar mi ubicación"), () => void locateDestination(openDestinationId), busy || locatingDestination !== null),
          action("remove-destination", c("Remove destination", "Retirar destino"), () => removeDestination(openDestinationId), busy),
        ] : []),
        ...(destinationDraft ? [
          text("new-destination-name", c("Destination name", "Nombre del destino"), destinationDraft.name, value => setDestinationDraft({ ...destinationDraft, name: value }), busy, 100),
          action("new-destination-use-my-location", c("Use my Location", "Usar mi ubicación"), () => void locateDestination(destinationDraft.id), busy || locatingDestination !== null),
          action("add-destination-confirm", c("Add destination", "Agregar destino"), addDraftDestination, busy || locatingDestination !== null || !destinationDraft.name.trim()),
          action("cancel-destination", c("Cancel", "Cancelar"), () => { setDestinationDraft(null); setOpenDestinationId(null); }, busy),
        ] : [action("add-destination", c("Add destination", "Agregar destino"), () => { setOpenDestinationId(null); setDestinationDraft({ id: Crypto.randomUUID(), name: "", gateId: null }); }, busy)]),
      ] : []),
    ];
    return { id: "administration", title: c("Administrative functions", "Funciones administrativas"), lines, controls };
  });

  const label = { color: "#ececec", fontSize: 13, fontWeight: "400" as const, marginBottom: 4 };
  const muted = { color: "#b3b3b3", fontSize: 12 };
  const input = { height: 36, borderRadius: 18, borderWidth: 2, borderColor: primary, backgroundColor: "#303236", paddingHorizontal: 12, fontSize: 13, color: "#ececec" };
  const field = (text: string, value: string, onChange: (value: string) => void, options: { disabled?: boolean; maxLength?: number; numeric?: boolean } = {}) => <View>
    <Text style={label}>{text}</Text>
    <TextInput accessibilityLabel={text} value={value} onChangeText={onChange} editable={!options.disabled} maxLength={options.maxLength} keyboardType={options.numeric ? "numbers-and-punctuation" : "default"} style={[input, options.disabled && { opacity: 0.5 }]} />
  </View>;
  const select = (id: string, text: string, value: string, options: { value: string; label: string }[], onChange: (value: string) => void, disabled = false) => <View>
    <Text style={label}>{text}</Text>
    <GateSelectField testID={`gate-admin-${id}`} label={text} value={value} options={options} onChange={onChange} disabled={disabled} />
  </View>;
  const button = (text: string, onPress: () => void, disabled = false, pressed = false, extra?: object) => <Pressable accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ disabled, selected: pressed }} disabled={disabled} onPress={onPress}
    style={[{ height: 32, paddingHorizontal: 10, borderWidth: 1, borderColor: pressed ? primary : "#626268", borderRadius: 8, backgroundColor: "#28282a", justifyContent: "center", alignSelf: "flex-start", opacity: disabled ? 0.45 : 1 }, extra]}>
    <Text style={{ color: pressed ? primary : "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12, fontWeight: "400" }}>{text}</Text>
  </Pressable>;
  const sectionTitle = (icon: "clipboard" | "map-pin", text: string, aside?: string) => <View style={{ minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8 }}>
    <Feather name={icon} size={20} color={primary} /><Text style={[gateDashboardCardTitle, { flex: 1 }]}>{text}</Text>{aside ? <Text style={muted}>{aside}</Text> : null}
  </View>;

  return <View accessibilityLabel={c("Administrative functions", "Funciones administrativas")} style={{ backgroundColor: "#242426", borderColor: primary, borderWidth: 2, borderRadius: 14, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 6, zIndex: modeOpen ? 20 : 0 }}>
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 8, paddingBottom: 8, zIndex: 10 }}>
      <Feather name="settings" size={20} color={primary} style={gateDashboardTitleIcon} />
      <View style={{ flex: 1, minWidth: 160 }}>
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>{c("Administrative functions", "Funciones administrativas")}</Text>
        <Text style={muted}>{c("Create gates and edit gate locations.", "Crear accesos y editar sus ubicaciones.")}</Text>
      </View>
      <View style={{ marginLeft: "auto", maxWidth: "100%" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={c("Administrative function", "Función administrativa")} accessibilityState={{ expanded: modeOpen, disabled: busy }} disabled={busy} onPress={() => setModeOpen(open => !open)}
          style={{ width: 200, height: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 2, borderColor: primary, borderRadius: 18, backgroundColor: "#303236", paddingHorizontal: 14, opacity: busy ? 0.5 : 1 }}>
          <Text numberOfLines={1} style={{ color: "#dedede", fontFamily:"Inter_400Regular", fontSize: 12, fontWeight:"400" }}>{modeLabel(mode)}</Text>
          <Feather name="chevron-down" size={15} color="#dedede" />
        </Pressable>
        {modeOpen && <View accessibilityRole="menu" style={{ position: "absolute", top: 40, right: 0, width: 150, paddingVertical: 3, backgroundColor: "#303236", borderWidth: 1, borderColor: "#4a4c50", borderRadius: 6, shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 8 }}>
          {(["create", "edit"] as const).map(value => <Pressable key={value} accessibilityRole="menuitem" accessibilityLabel={modeLabel(value)} accessibilityState={{ selected: mode === value }} onPress={() => changeMode(value)}
            style={{ height: 32, justifyContent: "center", paddingHorizontal: 14, backgroundColor: mode === value ? "#3f4247" : "transparent" }}>
            <Text numberOfLines={1} style={{ color: "#dedede", fontFamily:"Inter_400Regular", fontSize: 12, fontWeight:"400" }}>{modeLabel(value)}</Text>
          </Pressable>)}
        </View>}
      </View>
    </View>

    <View style={{ gap: 8 }}>
      {button(c("Create Site + Gate", "Crear sitio y acceso"),()=>setNewSite(value=>!value),busy,newSite)}
      {newSite && <View style={{gap:8}}>
        {select("startup-partner",c("Partner", "Socio"),startupPartner,(startupOptions.data?.partners??[]).map(partner=>({value:String(partner.id),label:partner.name})),setPartnerId,busy)}
        {field(c("New site name", "Nombre del nuevo sitio"),siteName,setSiteName,{disabled:busy,maxLength:200})}
        {startupOptions.isError && <GateFormNotice message={c("Partners could not load. Retry to choose an authorized partner.", "No se pudieron cargar los socios.")} />}
        {startupOptions.isError && button(c("Retry partners", "Reintentar socios"),()=>void startupOptions.refetch())}
        {button(c("Create Site + Gate and start check-ins", "Crear sitio y acceso e iniciar registros"),()=>void startSite(),!canStartSite)}
      </View>}
      {sites.isPending && <Text style={muted}>{c("Loading site locations…", "Cargando ubicaciones…")}</Text>}
      {sites.isError && <View><GateFormNotice message={c("Site locations could not be loaded.", "No se pudieron cargar las ubicaciones.")} />{button(c("Retry", "Reintentar"), () => void sites.refetch())}</View>}
      {sectionTitle("clipboard", c("Gate Details", "Detalles del acceso"))}
      {select("site", c("Partner Site Locations", "Ubicaciones de sitios del socio"), String(siteId ?? ""), available.map(row => ({ value: String(row.id), label: siteLabel(row) })), changeSite, busy)}
      {mode !== "create" && select("gate", c("Choose a gate", "Elegir acceso"), editingGate?.id ?? "", [{ value: "", label: c("Choose a gate", "Elegir acceso") }, ...stations.map(gate => ({ value: gate.id, label: gate.name }))], loadGate, busy || editableGates.isFetching)}
      {field(mode !== "create" ? c("Gate name", "Nombre del acceso") : c("New Gate Location Name", "Nombre de la nueva ubicación del acceso"), name, value => { setName(value); setSaved(""); }, { disabled: busy || !editable, maxLength: 80 })}
      {mode === "edit" && button(c("Save", "Guardar"), () => void saveGateName(), busy || !editingGate || !name.trim() || name.trim() === editingGate?.name, false, { alignSelf: "flex-end" })}
      {mode !== "create" && !!editableGates.isError && <GateFormNotice message={c("Gates could not be loaded. Try again.", "No se pudieron cargar los accesos. Inténtalo de nuevo.")} />}

      {select("relationship", c("Gate relationship", "Relación del acceso"), topology.kind, relationshipOptions, value => setTopology({ ...independent, kind: value as Topology["kind"] }), busy)}
      {topology.kind === "series" && <>
        {field(c("Secure area name", "Nombre del área segura"), topology.area, value => setTopology({ ...topology, area: value }), { maxLength: 100 })}
        {select("parent", c("Gate people pass through first", "Acceso por el que pasan primero"), topology.parentGateId ?? "", [{ value: "", label: c("Choose upstream gate", "Elegir acceso anterior") }, ...otherGates.map(gate => ({ value: gate.id, label: gate.name }))], value => setTopology({ ...topology, parentGateId: value || null }))}
      </>}
      {topology.kind === "parallel" && select("parallel", c("Share the controlled area of", "Compartir el área controlada de"), topology.parallelGateId ?? "", [{ value: "", label: c("Choose another entrance", "Elegir otra entrada") }, ...otherGates.map(gate => ({ value: gate.id, label: parallelLabel(gate) }))], value => setTopology({ ...topology, parallelGateId: value || null }))}
      {editingGate && button(c("Save relationship", "Guardar relación"), () => void saveRelationship(), busy || locatingDestination !== null)}

      <Text style={{ color: "#ececec", fontSize: 14 }}>{c("Site/Spur", "Sitio/Ramal")}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {button(c("+ Add linked gate", "+ Agregar acceso vinculado"), toggleNewLink, busy, link.mode === "new")}
        {button(c("+ Add to existing link", "+ Agregar a vínculo existente"), toggleExistingLink, busy || !linkCandidates.length, link.mode === "existing")}
      </View>
      {link.mode === "new" && field(c("Site/Spur link name", "Nombre del sitio / ramal"), link.name, value => setLink({ ...link, name: value }), { disabled: busy, maxLength: 100 })}
      {link.mode === "existing" && select("link", c("Choose Site/Spur", "Elegir sitio / ramal"), link.targetSiteId, [{ value: "", label: c("Choose", "Elegir") }, ...linkCandidates.map(row => ({ value: String(row.id), label: linkLabel(row) }))], value => setLink({ ...link, targetSiteId: value }), busy)}
      {mode !== "create" && link.mode !== "none" && button(c("Save link", "Guardar vínculo"), () => void saveLink(), busy || (link.mode === "new" ? !link.name.trim() : !link.targetSiteId))}

      {sectionTitle("map-pin", c("Gate Location", "Ubicación del acceso"), validLocation ? c("Location set", "Ubicación lista") : c("Not set", "Sin establecer"))}
      {select("method", c("Set location by", "Establecer ubicación con"), method, methodOptions, value => changeMethod(value as Method), busy || !editable)}
      {method === "coordinates" && <>
        {field(c("Latitude", "Latitud"), latitude, value => { setLatitude(value); setError(""); setSaved(""); }, { disabled: busy || !editable, numeric: true })}
        {field(c("Longitude", "Longitud"), longitude, value => { setLongitude(value); setError(""); setSaved(""); }, { disabled: busy || !editable, numeric: true })}
      </>}
      {method === "address" && <>
        {field(c("Address", "Dirección"), address, value => { setAddress(value); clearLocation(); }, { disabled: busy || !editable, maxLength: 500 })}
        {button(locating ? c("Finding location…", "Buscando ubicación…") : c("Find Location", "Buscar ubicación"), () => void findAddress(), busy || locating || !editable || !address.trim())}
      </>}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        {button(locating ? c("Locating…", "Localizando…") : c("Use my location", "Usar mi ubicación"), () => void locate(), busy || locating || !editable)}
        {button(busy ? c("Saving…", "Guardando…") : mode === "edit" ? c("Save Gate Changes", "Guardar cambios del acceso") : c("Add gate", "Agregar entrada"), () => void saveGate(), !canSaveGate)}
      </View>
      {mode === "edit" && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        {button(c("Mark Inactive", "Marcar inactivo"), () => setRemoveRequested(true), busy || locating || !editingGate)}
        {button(c("Remove Gate", "Retirar acceso"), () => setRemoveRequested(true), busy || locating || !editingGate)}
      </View>}
      {!!resolvedAddress && <Text style={muted}>{resolvedAddress}</Text>}

      {topology.kind === "independent" && <View style={{ gap: 12, borderWidth: 1, borderColor: "#ffffff33", borderRadius: 6, padding: 12 }}>
        <Text style={{ color: "#ececec", fontSize: 14 }}>{c("Configured destinations", "Destinos configurados")}</Text>
        <Text style={muted}>{c("Leave empty to use the secure-area gates beyond this entrance. Add other destinations only after the customer confirms them.", "Deje vacío para usar las áreas seguras después de esta entrada. Agregue otros destinos solo después de la confirmación del cliente.")}</Text>
        {(topology.destinations ?? []).map(destination => <View key={destination.id} style={{ gap: 8 }}>
          {button(destination.name, () => setOpenDestinationId(openDestinationId === destination.id ? null : destination.id), busy, openDestinationId === destination.id)}
          {openDestinationId === destination.id && <View style={{ gap: 8 }}>
            {field(c("Destination name", "Nombre del destino"), destination.name, value => setTopology(current => ({ ...current, destinations: current.destinations?.map(d => d.id === destination.id ? { ...d, name: value } : d) })), { disabled: busy, maxLength: 100 })}
            {destination.latitude != null && destination.longitude != null && <Text style={muted}>{destination.latitude.toFixed(6)}, {destination.longitude.toFixed(6)}</Text>}
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              {button(locatingDestination === destination.id ? c("Locating…", "Localizando…") : c("Use my Location", "Usar mi ubicación"), () => void locateDestination(destination.id), busy || locatingDestination !== null)}
              {button(c("Remove destination", "Retirar destino"), () => removeDestination(destination.id), busy)}
            </View>
          </View>}
        </View>)}
        {destinationDraft ? <View style={{ gap: 8 }}>
          {field(c("Destination name", "Nombre del destino"), destinationDraft.name, value => setDestinationDraft({ ...destinationDraft, name: value }), { disabled: busy, maxLength: 100 })}
          {destinationDraft.latitude != null && destinationDraft.longitude != null && <Text style={muted}>{destinationDraft.latitude.toFixed(6)}, {destinationDraft.longitude.toFixed(6)}</Text>}
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 }}>
            {button(locatingDestination === destinationDraft.id ? c("Locating…", "Localizando…") : c("Use my Location", "Usar mi ubicación"), () => void locateDestination(destinationDraft.id), busy || locatingDestination !== null)}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {button(c("Add destination", "Agregar destino"), addDraftDestination, busy || locatingDestination !== null || !destinationDraft.name.trim())}
              {button(c("Cancel", "Cancelar"), () => { setDestinationDraft(null); setOpenDestinationId(null); }, busy)}
            </View>
          </View>
        </View> : button(c("Add destination", "Agregar destino"), () => { setOpenDestinationId(null); setDestinationDraft({ id: Crypto.randomUUID(), name: "", gateId: null }); }, busy)}
      </View>}

      {removeRequested && editingGate && <View accessibilityLabel={c("Confirm gate removal", "Confirmar retiro del acceso")} style={{ gap: 10, borderWidth: 1, borderColor: "#ffffff33", borderRadius: 6, padding: 12 }}>
        <Text style={{ color: "#ececec", fontSize: 14 }}>{c(`Remove ${editingGate.name} from active use? Its history will be retained.`, `¿Retirar ${editingGate.name} del uso activo? Se conservará su historial.`)}</Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <TogglePillButton color="red" disabled={busy} onPress={() => void removeGate()}>{c("Confirm Remove Gate", "Confirmar retiro")}</TogglePillButton>
          <TogglePillButton color="blue" disabled={busy} onPress={() => setRemoveRequested(false)}>{c("Cancel", "Cancelar")}</TogglePillButton>
        </View>
      </View>}
      {startupTicketId && <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><Pressable accessibilityRole="link" onPress={()=>router.push(`/ticket/${startupTicketId}` as never)}><Text style={{color:primary,fontSize:13}}>{c("Startup ticket", "Ticket de inicio")} #{startupTicketId}</Text></Pressable><Pressable accessibilityRole="link" onPress={()=>router.push("/gate-billing" as never)}><Text style={{color:primary,fontSize:13}}>{c("Invoice now / billing", "Facturar ahora / facturación")}</Text></Pressable></View>}
      {!!error && <GateFormNotice message={error} />}
      {!!saved && <Text accessibilityRole="text" style={{ color: "#4ade80", fontSize: 14 }}>{saved}</Text>}
    </View>
  </View>;
}
