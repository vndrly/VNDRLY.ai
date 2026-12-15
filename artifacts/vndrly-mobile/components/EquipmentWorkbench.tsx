import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import React, { useEffect, useRef, useState } from "react";
import { ActionSheetIOS, ActivityIndicator, Alert, Image, Platform, ScrollView, Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import type { EquipmentItem, EquipmentType, EquipmentActivity, EquipmentOptions, EquipmentOperation } from "@workspace/api-zod";
import { CreateEquipmentSchema, EquipmentOperationSchema, UpdateEquipmentSchema, EquipmentItemSchema, EquipmentOptionsSchema } from "@workspace/api-zod";
import BaseTogglePillButton, { type TogglePillButtonProps } from "./TogglePillButton";
import SphereBackButton from "./SphereBackButton";
import WorkHubIcon from "./work-hub/WorkHubIcon";
import { gateDashboardCardTitle } from "./gate/gate-dashboard-density";
import WorkHubMiniCardButton from "./work-hub/WorkHubMiniCardButton";
import FleetChoiceField from "./FleetChoiceField";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, getApiBase } from "@/lib/api";
import { captureAuthScope, getToken, isAuthScopeCurrent, subscribeToken, subscribeUser } from "@/lib/auth";
import { captureAndUploadImage, uploadAsset } from "@/lib/photos";
import { equipmentActivities, equipmentLabel, equipmentTypes, useEquipmentData } from "@/lib/equipment";
import { equipmentPhotoPath } from "@/lib/equipment-photo";

type Pending = { path: string; method: "POST" | "PATCH"; body: string };
function TogglePillButton(props: TogglePillButtonProps) {
  return <BaseTogglePillButton {...props} height={32} textStyle={[props.textStyle, { fontFamily: "Inter_400Regular", fontSize: 12, fontWeight: "400" }]} />;
}
function EquipmentPhoto({ uri }: { uri: string }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => { let alive = true; const scope = captureAuthScope(); void getToken().then(value => { if (alive && isAuthScopeCurrent(scope)) setToken(value); }); return () => { alive = false; }; }, [uri]);
  const base = getApiBase(), url = new URL(uri, base), own = url.origin === new URL(base).origin;
  return <Image accessibilityLabel="Equipment photo" source={{ uri: url.href, ...(own && token ? { headers: { Authorization: `Bearer ${token}` } } : {}) }} style={{ width: 150, height: 110, borderRadius: 10 }} resizeMode="cover" />;
}

export default function EquipmentWorkbench({ initialAssetId, onSaved }: { initialAssetId?: string; onSaved?: () => unknown | Promise<unknown> }) {
  const colors = useColors(), { i18n } = useTranslation(), es = i18n.language.startsWith("es"), c = (en: string, spanish: string) => es ? spanish : en;
  const { user } = useAuth();
  const query = useEquipmentData(), items = [401,403].includes((query.error as {status?:number}|null)?.status??0)?[]:query.data?.equipment ?? [];
  const [selectedId, setSelectedId] = useState(initialAssetId ?? ""), [create, setCreate] = useState(false), [search, setSearch] = useState("");
  const [name, setName] = useState(""), [legalOwner, setLegalOwner] = useState(""), [equipmentType, setEquipmentType] = useState<EquipmentType>("other"), [track, setTrack] = useState(false), [photos, setPhotos] = useState<string[]>([]), [evidencePhotos, setEvidencePhotos] = useState<string[]>([]);
  const [options, setOptions] = useState<EquipmentOptions>({ people: [], tickets: [], tasks: [], sites: [] });
  const [person, setPerson] = useState(""), [ticket, setTicket] = useState(""), [task, setTask] = useState(""), [parent, setParent] = useState(""), [activity, setActivity] = useState<EquipmentActivity>("unassigned"), [condition, setCondition] = useState("good"), [expectedReturn, setExpectedReturn] = useState(""), [note, setNote] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [pending, setPending] = useState<Pending | null>(null);
  const alive = useRef(true), request = useRef(false), pendingRef = useRef<Pending | null>(null);
  const selected = items.find(item => item.id === selectedId), locked = busy || !!pending;
  useEffect(() => { alive.current = true; const clear = () => { setSelectedId(""); setCreate(false); setOptions({ people: [], tickets: [], tasks: [], sites: [] }); setPhotos([]); setEvidencePhotos([]); setName(""); setLegalOwner(""); setPerson(""); setTicket(""); setTask(""); setParent(""); setNote(""); setError(""); setNotice(""); pendingRef.current = null; setPending(null); }; const u = subscribeUser(clear), v = subscribeToken(clear); return () => { alive.current = false; u(); v(); }; }, []);
  useEffect(() => { const scope = captureAuthScope(); let active = true; void apiFetch<EquipmentOptions>("/api/equipment/options", {}, scope).then(value => { if (active && isAuthScopeCurrent(scope)) setOptions(EquipmentOptionsSchema.parse(value)); }).catch(() => {}); return () => { active = false; }; }, [query.data]);
  useEffect(() => { if (!selected) return; setName(selected.name); setEquipmentType(selected.profile.equipmentType); setTrack(selected.profile.trackOnMap); setPhotos(selected.profile.photoUrls); setEvidencePhotos([]); setPerson(selected.profile.assignedUserId?.toString() ?? ""); setTicket(selected.profile.ticketId?.toString() ?? ""); setTask(selected.profile.taskId ?? ""); setActivity(selected.profile.activity); setCondition("good"); setExpectedReturn(""); setNote(""); }, [selected?.id, selected?.version]);
  const run = async (work: (current: () => boolean, scope: ReturnType<typeof captureAuthScope>) => Promise<void>) => {
    if (request.current) return; request.current = true; setBusy(true); setError(""); setNotice(""); const scope = captureAuthScope(), current = () => alive.current && isAuthScopeCurrent(scope);
    try { await work(current, scope); } catch (e) { if (current()) setError(e instanceof Error ? e.message : c("Equipment could not be saved.", "No se pudo guardar el equipo.")); } finally { request.current = false; if (current()) setBusy(false); }
  };
  const send = (attempt: Pending) => void run(async (current, scope) => {
    pendingRef.current = attempt; setPending(attempt);
    try {
      const saved = EquipmentItemSchema.parse(await apiFetch<EquipmentItem>(attempt.path, { method: attempt.method, body: attempt.body }, scope));
      if (!current()) return;
      pendingRef.current = null; setPending(null); setSelectedId(saved.id); setCreate(false);
      await query.refetch(); if (!current()) return; setNotice(c("Equipment saved.", "Equipo guardado."));
      if (onSaved) await onSaved();
    } catch (e) { if (current()) { const status = (e as { status?: number }).status; if (status && status < 500) { pendingRef.current = null; setPending(null); if (status === 409) await query.refetch(); } } throw e; }
  });
  const operation = (action: EquipmentOperation["action"], extra: Partial<EquipmentOperation> = {}) => {
    if (!selected || locked) return;
    try { const body = EquipmentOperationSchema.parse({ operationId: Crypto.randomUUID(), expectedVersion: selected.version, action, note: note.trim() || undefined, ...extra }); send({ path: `/api/equipment/${selected.id}/operations`, method: "POST", body: JSON.stringify(body) }); } catch (e) { setError(e instanceof Error ? e.message : "Invalid operation"); }
  };
  const custody = (action: "checkout" | "return") => { if (!selected) return; if ((action === "checkout" ? selected.policy.photosRequiredOnCheckout : selected.policy.photosRequiredOnReturn) && !evidencePhotos.length) { setError(c("Add the required condition photo.", "Agregue la foto de condición requerida.")); return; } let expectedReturnAt: string | undefined; if (action === "checkout" && expectedReturn.trim()) { const at = Date.parse(expectedReturn); if (!Number.isFinite(at)) { setError(c("Enter a valid return date and time.", "Ingrese fecha y hora de devolución válidas.")); return; } expectedReturnAt = new Date(at).toISOString(); } if (action === "checkout" && selected.policy.expectedReturnRequired && !expectedReturnAt) { setError(c("Expected return is required.", "Se requiere devolución prevista.")); return; } operation(action, { condition: condition as EquipmentOperation["condition"], photos: evidencePhotos, ...(expectedReturnAt ? { expectedReturnAt } : {}), ticketId: ticket ? Number(ticket) : null, taskId: task || null }); };
  const photo = (camera: boolean) => void run(async (current, scope) => {
    let result;
    if (camera) result = await captureAndUploadImage({ authScope: scope, maxBytes: 10 * 1024 * 1024 });
    else { const permission = await ImagePicker.requestMediaLibraryPermissionsAsync(); if (!current()) return; if (permission.status !== "granted") throw new Error(c("Photo library permission denied.", "Permiso de fotos denegado.")); const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.6 }); if (!current() || picked.canceled || !picked.assets?.[0]) return; result = await uploadAsset(picked.assets[0], 10 * 1024 * 1024, undefined, scope); }
    if (current() && result) { const url = equipmentPhotoPath(result.objectPath, getApiBase()); setPhotos(prior => [...prior, url].slice(0, 20)); setEvidencePhotos(prior => [...prior, url].slice(0, 20)); }
  });
  const locate = () => void run(async (current, scope) => { if (!selected) return; const permission = await Location.requestForegroundPermissionsAsync(); if (!current()) return; if (permission.status !== "granted") throw new Error(c("Location permission denied.", "Permiso de ubicación denegado.")); const point = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); if (!current()) return; const body = EquipmentOperationSchema.parse({ operationId: Crypto.randomUUID(), expectedVersion: selected.version, action: "location", activity, location: { latitude: point.coords.latitude, longitude: point.coords.longitude, observedAt: new Date(point.timestamp).toISOString(), source: "device", label: c("Reported from this phone", "Reportado desde este teléfono") } }); const attempt: Pending = { path: `/api/equipment/${selected.id}/operations`, method: "POST", body: JSON.stringify(body) }; pendingRef.current = attempt; setPending(attempt); try { await apiFetch(attempt.path, { method: attempt.method, body: attempt.body }, scope); if (current()) { pendingRef.current = null; setPending(null); await query.refetch(); setNotice(c("Location recorded.", "Ubicación registrada.")); } } catch (e) { const status = (e as { status?: number }).status; if (current() && status && status < 500) { pendingRef.current = null; setPending(null); } throw e; } });
  const card = { borderWidth: 2, borderColor: colors.primary, borderRadius: 14, backgroundColor: colors.card, padding: 16, gap: 10 } as const;
  const text = { color: colors.text }, muted = { color: colors.mutedForeground }, row = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;
  const input = (label: string, value: string, change: (value: string) => void) => <View style={{ gap: 4 }}><Text style={text}>{label}</Text><TextInput accessibilityLabel={label} value={value} editable={!locked} onChangeText={change} style={{ color: colors.text, borderWidth: 1, borderColor: colors.primary, borderRadius: 22, paddingHorizontal: 12, minHeight: 36 }} /></View>;
  const choice = (label: string, value: string, values: { id: string | number; label: string }[], change: (value: string) => void) => <FleetChoiceField label={label} value={value} disabled={locked} options={[{ id: "", label: c("Unassigned", "Sin asignar") }, ...values.map(item => ({ ...item, id: String(item.id) }))]} onChange={change} />;
  const takePhoto = c("Take photo", "Tomar foto"), choosePhoto = c("Photo library", "Fototeca"), cancelPhoto = c("Cancel", "Cancelar");
  const choosePhotoSource = () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions({ options: [takePhoto, choosePhoto, cancelPhoto], cancelButtonIndex: 2 }, index => {
        if (index === 0 || index === 1) photo(index === 0);
      });
      return;
    }
    Alert.alert(c("Add photo", "Agregar foto"), undefined, [
      { text: takePhoto, onPress: () => photo(true) },
      { text: choosePhoto, onPress: () => photo(false) },
      { text: cancelPhoto, style: "cancel" },
    ]);
  };
  const photoDisabled = locked || photos.length >= 20;
  const photoFields = <><View style={row}>{create
    ? <TogglePillButton color="blue" disabled={photoDisabled} onPress={choosePhotoSource}>{c("+ Add photo", "+ Agregar foto")}</TogglePillButton>
    : <><TogglePillButton color="blue" disabled={photoDisabled} onPress={() => photo(true)}>{takePhoto}</TogglePillButton><TogglePillButton color="blue" disabled={photoDisabled} onPress={() => photo(false)}>{c("Choose photo", "Elegir foto")}</TogglePillButton></>}
    </View><ScrollView horizontal contentContainerStyle={{ gap: 8 }}>{photos.map((uri, index) => <View key={`${uri}:${index}`} style={{ gap: 4 }}><EquipmentPhoto uri={uri} /><TogglePillButton color="red" disabled={locked} onPress={() => { setPhotos(prior => prior.filter((_, i) => i !== index)); setEvidencePhotos(prior => prior.filter(photo => photo !== uri)); }}>{c("Remove photo", "Quitar foto")}</TogglePillButton></View>)}</ScrollView></>;
  return <View style={card}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><WorkHubIcon name="box" color={colors.primary} /><Text accessibilityRole="header" style={gateDashboardCardTitle}>{c("Equipment", "Equipo")}</Text></View>
        <Text style={muted}>{c("Shared Inventory · Field & Gate", "Inventario compartido · Campo y Acceso")}</Text>
      </View>
      <WorkHubMiniCardButton disabled={locked} onPress={() => { setSelectedId(""); setCreate(true); setName(""); setLegalOwner(""); setEquipmentType("other"); setTrack(false); setPhotos([]); setEvidencePhotos([]); }}>{c("Add Equipment", "Agregar equipo")}</WorkHubMiniCardButton>
      <SphereBackButton size={33} accessibilityLabel={c("Refresh equipment", "Actualizar equipo")} disabled={busy} onPress={() => { void query.refetch(); }} overlay={<WorkHubIcon name="refresh-cw" color="#fff" />} />
    </View>


    {pending && <View style={{ gap: 8 }}><TogglePillButton disabled={busy} onPress={() => send(pendingRef.current!)}>{c("Retry saved operation", "Reintentar operación guardada")}</TogglePillButton></View>}
    {input(c("Search equipment", "Buscar equipo"), search, setSearch)}

    {items.filter(item => `${item.name} ${item.profile.equipmentType}`.toLowerCase().includes(search.toLowerCase())).map(item => <Pressable accessibilityRole="button" accessibilityLabel={`${c("Open equipment", "Abrir equipo")} ${item.name}`} key={item.id} disabled={locked} onPress={() => { setSelectedId(item.id); setCreate(false); setError(""); }} style={{ paddingVertical: 12, borderTopWidth: 1, borderColor: colors.border }}><Text style={{ ...text, fontWeight: "700" }}>{item.name}</Text><Text style={muted}>{equipmentLabel(item.profile.equipmentType, es)} · {equipmentLabel(item.profile.activity, es)} · {item.currentHolderDisplayName || c("Unassigned", "Sin asignar")}</Text></Pressable>)}
    <DismissibleModal draftValue={{name,legalOwner,equipmentType,track,photos,evidencePhotos,person,ticket,task,parent,activity,condition,expectedReturn,note}} dismissDisabled={locked} visible={create || !!selected} transparent animationType="fade" onRequestClose={() => { if (!locked) { setCreate(false); setSelectedId(""); } }}>
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: 16, backgroundColor: "rgba(0,0,0,0.65)" }}><View accessibilityViewIsModal style={{ ...card, width: "100%", maxWidth: 600, maxHeight: "90%" }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}><Text accessibilityRole="header" style={gateDashboardCardTitle}>{create ? c("Add new equipment", "Agregar equipo nuevo") : selected?.name}</Text><TogglePillButton disabled={locked} onPress={() => { setCreate(false); setSelectedId(""); }}>{c("Close", "Cerrar")}</TogglePillButton></View>
        <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
          
          {pending && <TogglePillButton disabled={busy} onPress={() => send(pendingRef.current!)}>{c("Retry saved operation", "Reintentar operación guardada")}</TogglePillButton>}
          {(create || selected?.capabilities.canManage) && <>{input(c("Equipment name", "Nombre del equipo"), name, setName)}{create && input(c("Legal owner", "Propietario legal"), legalOwner, setLegalOwner)}<View style={row}>{equipmentTypes.map(type => <TogglePillButton disabled={locked} key={type} solid={equipmentType === type} onPress={() => setEquipmentType(type)}>{equipmentLabel(type, es)}</TogglePillButton>)}</View></>}
          {(create || selected?.capabilities.canOperate) && <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Text style={text}>{c("Track on Map", "Mostrar en el mapa")}</Text><Switch accessibilityLabel={c("Track on Map", "Mostrar en el mapa")} disabled={locked} value={track} onValueChange={setTrack} /></View>}
          {photoFields}
          {create ? <TogglePillButton color="blue" disabled={locked || !name.trim() || !legalOwner.trim()} onPress={() => { try { const body = CreateEquipmentSchema.parse({ name, legalOwner, equipmentType, trackOnMap: track, photoUrls: photos, aliases: [], operationId: Crypto.randomUUID() }); send({ path: "/api/equipment", method: "POST", body: JSON.stringify(body) }); } catch (e) { setError(e instanceof Error ? e.message : "Invalid equipment"); } }}>{c("Save equipment", "Guardar equipo")}</TogglePillButton> : selected && <>
            {selected.capabilities.canOperate && <TogglePillButton color="blue" disabled={locked} onPress={() => { const body = UpdateEquipmentSchema.parse({ operationId: Crypto.randomUUID(), expectedVersion: selected.version, ...(selected.capabilities.canManage ? { name, equipmentType } : {}), trackOnMap: track, photoUrls: photos }); send({ path: `/api/equipment/${selected.id}`, method: "PATCH", body: JSON.stringify(body) }); }}>{c("Save equipment details", "Guardar datos del equipo")}</TogglePillButton>}
            <Text style={muted}>{selected.holds.map(hold => hold.reason).join(" · ")}</Text>
            {choice(c("Job ticket", "Ticket de trabajo"), ticket, options.tickets, setTicket)}{choice(c("Task", "Tarea"), task, options.tasks, setTask)}
            {selected.capabilities.canManage && <>{choice(c("Assign to person", "Asignar a persona"), person, options.people, setPerson)}<TogglePillButton color="blue" disabled={locked} onPress={() => operation("assign", { assignedUserId: person ? Number(person) : null, ticketId: ticket ? Number(ticket) : null, taskId: task || null })}>{c("Save assignment", "Guardar asignación")}</TogglePillButton></>}
            {(selected.capabilities.canCheckout || selected.capabilities.canReturn) && <><Text style={muted}>{c("Job checkout is separate from a Fleet trip.", "El préstamo para trabajo es independiente del viaje de Flota.")}</Text>{choice(c("Condition", "Condición"), condition, ["new", "good", "fair", "damaged", "missing", "stolen"].map(id => ({ id, label: id })), setCondition)}{selected.capabilities.canCheckout && input(c("Expected return date and time", "Fecha y hora de devolución previstas"), expectedReturn, setExpectedReturn)}<View style={row}>{selected.capabilities.canCheckout && <TogglePillButton color="blue" disabled={locked} onPress={() => custody("checkout")}>{c("Check out for my job", "Retirar para mi trabajo")}</TogglePillButton>}{selected.capabilities.canReturn && <TogglePillButton color="blue" disabled={locked} onPress={() => custody("return")}>{c("Check in equipment", "Devolver equipo")}</TogglePillButton>}</View></>}
            {selected.capabilities.canOperate && <><View style={row}>{equipmentActivities.map(value => <TogglePillButton key={value} disabled={locked} solid={activity === value} onPress={() => setActivity(value)}>{equipmentLabel(value, es)}</TogglePillButton>)}</View><TogglePillButton color="blue" disabled={locked} onPress={() => operation("location", { activity })}>{c("Save activity", "Guardar actividad")}</TogglePillButton>{input(c("Equipment note", "Nota del equipo"), note, setNote)}<TogglePillButton color="blue" disabled={locked || (selected.holderUserId !== user?.id && selected.profile.assignedUserId !== user?.id)} onPress={locate}>{c("Record location from this phone", "Registrar ubicación desde este teléfono")}</TogglePillButton>{choice(c("Record at site", "Registrar en sitio"), "", options.sites.filter(site => site.latitude !== null && site.longitude !== null), siteId => { const site = options.sites.find(item => String(item.id) === siteId); if (site?.latitude != null && site.longitude != null) operation("location", { activity, location: { latitude: site.latitude, longitude: site.longitude, observedAt: new Date().toISOString(), source: "manual", label: site.label } }); })}
              {selected.profile.parentAssetId ? <><Text style={text}>{c("Connected to", "Conectado a")}: {items.find(item => item.id === selected.profile.parentAssetId)?.name ?? selected.profile.parentAssetId}</Text><TogglePillButton color="blue" disabled={locked} onPress={() => operation("disconnect")}>{c("Detach · retain last known location", "Desconectar · conservar última ubicación")}</TogglePillButton></> : <>{choice(c("Connect to equipment", "Conectar a equipo"), parent, items.filter(item => item.id !== selected.id).map(item => ({ id: item.id, label: item.name })), setParent)}<TogglePillButton color="blue" disabled={locked || !parent} onPress={() => operation("connect", { parentAssetId: parent })}>{c("Connect equipment", "Conectar equipo")}</TogglePillButton></>}
            </>}
            <Text style={muted}>{selected.location ? `${c(selected.location.freshness === "fresh" ? "Reported location" : "Last known location", selected.location.freshness === "fresh" ? "Ubicación reportada" : "Última ubicación")} · ${selected.location.label ?? selected.location.source} · ${new Date(selected.location.observedAt).toLocaleString()}` : c("Location unavailable. No GPS report recorded.", "Ubicación no disponible. No hay reporte GPS.")}</Text>
            {selected.profile.trackOnMap && <TogglePillButton color="blue" disabled={locked} onPress={() => router.push({ pathname: "/(tabs)/gate-map", params: { equipmentId: selected.id } } as never)}>{c("View equipment on map", "Ver equipo en mapa")}</TogglePillButton>}
            <Text style={{ ...text, fontWeight: "700" }}>{c("Equipment history", "Historial del equipo")}</Text>{selected.profile.history.slice().reverse().map(event => <Text key={event.operationId} style={muted}>{new Date(event.occurredAt).toLocaleString()} · {event.action} · {event.note ?? ""}{event.location ? ` · ${event.location.latitude.toFixed(5)}, ${event.location.longitude.toFixed(5)}` : ""}</Text>)}
          </>}
        </ScrollView>
      </View></View>
    </DismissibleModal>
  </View>;
}
