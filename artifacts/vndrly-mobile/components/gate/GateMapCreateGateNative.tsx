import GateFormNotice from "./GateFormNotice";
import React, { useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import DismissibleModal from "@/components/DismissibleModal";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import TogglePillButton from "@/components/TogglePillButton";
import { changeOverRequest } from "@/lib/change-over-api";
import { useAskVSection, type AskVSurfaceControl } from "@/lib/askv-page-surface";
import { thinDarkScrollbar } from "./GateMapToolbar";

type Kind = "independent" | "parallel" | "series";
export type GateMapGateForm = { latitude: number; longitude: number; siteId: number; sites: { id: number; name: string }[]; gates: { id: string; name: string; siteId: number }[] };

/** The website's "Create Gate Here" card for a spot dropped on the map, as a native form. */
export default function GateMapCreateGateNative({ form, es, primary, onClose, onSaved }: { form: GateMapGateForm; es: boolean; primary: string; onClose: () => void; onSaved: () => void }) {
  const c = (en: string, spanish: string) => (es ? spanish : en);
  const cache = useQueryClient();
  const [siteId, setSiteId] = useState(form.siteId);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("independent");
  const [area, setArea] = useState("");
  const [relatedId, setRelatedId] = useState<string | null>(null);
  const [latitude, setLatitude] = useState(form.latitude.toFixed(6));
  const [longitude, setLongitude] = useState(form.longitude.toFixed(6));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const lat = Number(latitude), lng = Number(longitude);
  const siteGates = form.gates.filter(gate => gate.siteId === siteId);
  const valid = name.trim().length > 0 && form.sites.some(site => site.id === siteId) && latitude.trim() !== "" && longitude.trim() !== ""
    && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const field = { minHeight: 42, borderWidth: 1, borderColor: primary, borderRadius: 7, color: "#f4f4f4", paddingHorizontal: 10 } as const;
  const choice = (key: string, label: string, checked: boolean, onPress: () => void) => (
    <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked }} disabled={busy} onPress={onPress}
      style={{ minHeight: 34, justifyContent: "center", borderWidth: 1, borderColor: checked ? primary : "#3a3a3a", borderRadius: 7, paddingHorizontal: 10 }}>
      <Text style={{ color: checked ? primary : "#f4f4f4" }}>{label}</Text>
    </Pressable>
  );
  const save = async () => {
    if (!valid || saving.current) return;
    saving.current = true; setBusy(true); setError("");
    try {
      const topology = { kind, area: kind === "series" ? area.trim() : "", parentGateId: kind === "series" ? relatedId : null, parallelGateId: kind === "parallel" ? relatedId : null };
      await changeOverRequest("/stations", { siteId, name: name.trim(), location: { latitude: lat, longitude: lng }, topology });
      await Promise.all(["gate-station-management-sites", "change-over-state", "gate-coverage-map"].map(key => cache.invalidateQueries({ queryKey: [key] })));
      onSaved();
    } catch (failure) { setError(failure instanceof Error ? failure.message : c("The gate could not be created.", "No se pudo crear el acceso.")); }
    finally { saving.current = false; setBusy(false); }
  };
  const kinds: { value: Kind; label: string }[] = [
    { value: "independent", label: c("Independent — site entrance", "Independiente — entrada al sitio") },
    { value: "parallel", label: c("Parallel — another entrance to the same area", "Paralelo — otra entrada a la misma área") },
    { value: "series", label: c("Series — secure area beyond another gate", "En serie — área segura después de otro acceso") },
  ];
  const relatedLabel = kind === "series" ? c("Gate people pass through first", "Acceso por el que pasan primero") : c("Share the controlled area of", "Compartir el área controlada de");
  useAskVSection(() => {
    const text = (id: string, label: string, value: string, set: (value: string) => void, max = 100): AskVSurfaceControl =>
      ({ id, label, kind: "text", value, disabled: busy, run: next => { if (next === undefined) return "Say the text to enter."; set(next.slice(0, max)); return true; } });
    return {
      id: "create-gate-here", title: c("Create Gate Here", "Crear acceso aquí"), lines: [
        `${c("Site", "Sitio")}: ${form.sites.find(site => site.id === siteId)?.name ?? "—"}`,
        `${c("New gate name", "Nombre del nuevo acceso")}: ${name || "—"}`,
        `${c("Gate relationship", "Relación del acceso")}: ${kinds.find(row => row.value === kind)?.label}`,
        ...(kind === "series" ? [`${c("Secure area name", "Nombre del área segura")}: ${area || "—"}`] : []),
        ...(kind !== "independent" ? [`${relatedLabel}: ${siteGates.find(gate => gate.id === relatedId)?.name ?? (siteGates.length ? "—" : c("This site has no other gates yet.", "Este sitio aún no tiene otros accesos."))}`] : []),
        `${c("Latitude", "Latitud")}: ${latitude} · ${c("Longitude", "Longitud")}: ${longitude}`,
        ...(error ? [error] : []),
      ], controls: [
        { id: "create-here-site", label: c("Site", "Sitio"), kind: "choice", value: form.sites.find(site => site.id === siteId)?.name, options: form.sites.map(site => site.name), disabled: busy,
          run: value => { const site = form.sites.find(row => row.name === value); if (site) { setSiteId(site.id); setRelatedId(null); } return true; } },
        text("create-here-name", c("New gate name", "Nombre del nuevo acceso"), name, setName, 80),
        { id: "create-here-relationship", label: c("Gate relationship", "Relación del acceso"), kind: "choice", value: kinds.find(row => row.value === kind)?.label, options: kinds.map(row => row.label), disabled: busy,
          run: value => { const row = kinds.find(item => item.label === value); if (row) { setKind(row.value); setRelatedId(null); } return true; } },
        ...(kind === "series" ? [text("create-here-area", c("Secure area name", "Nombre del área segura"), area, setArea)] : []),
        ...(kind !== "independent" ? [{ id: "create-here-related", label: relatedLabel, kind: "choice" as const, value: siteGates.find(gate => gate.id === relatedId)?.name, options: siteGates.map(gate => gate.name), disabled: busy,
          run: (value?: string) => { const gate = siteGates.find(row => row.name === value); if (gate) setRelatedId(gate.id); return true; } }] : []),
        text("create-here-latitude", c("Latitude", "Latitud"), latitude, value => setLatitude(value.trim()), 40),
        text("create-here-longitude", c("Longitude", "Longitud"), longitude, value => setLongitude(value.trim()), 40),
        { id: "create-here-save", label: c("Create Gate", "Crear acceso"), kind: "button", saves: true, disabled: !valid || busy, run: () => { void save(); return true; } },
        { id: "create-here-cancel", label: c("Cancel", "Cancelar"), kind: "button", disabled: busy, run: () => { onClose(); return true; } },
      ],
    };
  });
  return <DismissibleModal visible transparent animationType="fade" dismissDisabled={busy} onRequestClose={() => { if (!busy) onClose(); }}>
    <View style={{ flex: 1, backgroundColor: "#0009", justifyContent: "center", padding: 16 }}>
      <View style={{ maxHeight: "85%", borderWidth: 2, borderColor: primary, borderRadius: 14, backgroundColor: "#242426", padding: 16 }}>
        <ScrollView keyboardShouldPersistTaps="handled" indicatorStyle="white" style={thinDarkScrollbar} contentContainerStyle={{ gap: 8 }}>
          <Text accessibilityRole="header" style={{ color: "#f4f4f4", fontSize: 18, fontWeight: "700" }}>{c("Create Gate Here", "Crear acceso aquí")}</Text>
          <Text style={{ color: "#ddd" }}>{c("Site", "Sitio")}</Text>
          {form.sites.map(site => choice(`site:${site.id}`, site.name, siteId === site.id, () => { setSiteId(site.id); setRelatedId(null); }))}
          <Text style={{ color: "#ddd" }}>{c("New gate name", "Nombre del nuevo acceso")}</Text>
          <TextInput accessibilityLabel={c("New gate name", "Nombre del nuevo acceso")} value={name} onChangeText={setName} maxLength={80} editable={!busy} style={field} />
          <Text style={{ color: "#ddd" }}>{c("Gate relationship", "Relación del acceso")}</Text>
          {kinds.map(row => choice(row.value, row.label, kind === row.value, () => { setKind(row.value); setRelatedId(null); }))}
          {kind === "series" && <>
            <Text style={{ color: "#ddd" }}>{c("Secure area name", "Nombre del área segura")}</Text>
            <TextInput accessibilityLabel={c("Secure area name", "Nombre del área segura")} value={area} onChangeText={setArea} maxLength={100} editable={!busy} style={field} />
          </>}
          {kind !== "independent" && <>
            <Text style={{ color: "#ddd" }}>{relatedLabel}</Text>
            {siteGates.map(gate => choice(`gate:${gate.id}`, gate.name, relatedId === gate.id, () => setRelatedId(gate.id)))}
            {!siteGates.length && <Text style={{ color: "#aaa", fontSize: 12 }}>{c("This site has no other gates yet.", "Este sitio aún no tiene otros accesos.")}</Text>}
          </>}
          <Text style={{ color: "#ddd" }}>{c("Latitude", "Latitud")}</Text>
          <TextInput accessibilityLabel={c("Latitude", "Latitud")} value={latitude} onChangeText={setLatitude} keyboardType="numbers-and-punctuation" editable={!busy} style={field} />
          <Text style={{ color: "#ddd" }}>{c("Longitude", "Longitud")}</Text>
          <TextInput accessibilityLabel={c("Longitude", "Longitud")} value={longitude} onChangeText={setLongitude} keyboardType="numbers-and-punctuation" editable={!busy} style={field} />
          {!!error && <GateFormNotice message={error} />}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <TogglePillButton disabled={!valid || busy} onPress={() => void save()}>{busy ? c("Saving…", "Guardando…") : c("Create Gate", "Crear acceso")}</TogglePillButton>
            <TogglePillButton disabled={busy} onPress={onClose}>{c("Cancel", "Cancelar")}</TogglePillButton>
          </View>
        </ScrollView>
      </View>
    </View>
  </DismissibleModal>;
}
