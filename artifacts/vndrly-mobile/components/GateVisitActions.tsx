import React, { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as Crypto from "expo-crypto";
import { useColors } from "@/hooks/useColors";
import { brandFocusRing } from "@/lib/brand-focus-ring";
import { changeOverRequest } from "@/lib/change-over-api";
import DismissibleModal from "./DismissibleModal";
import WorkHubMiniCardButton from "./work-hub/WorkHubMiniCardButton";

type Visit = {
  id: number; firstName?: string | null; lastName?: string | null; company?: string | null;
  vehiclePlate?: string | null; plateState?: string | null; checkOutTime?: string | null;
};

/** Edit and Undo check-out for one Gate log row, as on the website. */
export default function GateVisitActions({ siteId, gateId, visit, disabled, inactive, allowUndo = false }: {
  siteId: number; gateId: string; visit: Visit; disabled?: boolean; allowUndo?: boolean;
  /** Disabled only by the gate re-check, so the buttons keep their normal look. */
  inactive?: boolean;
}) {
  const { i18n } = useTranslation();
  const c = (en: string, es: string) => i18n?.language?.startsWith("es") ? es : en;
  const colors = useColors();
  const cache = useQueryClient();
  const [mode, setMode] = useState<"edit" | "undo-checkout" | null>(null);
  const [details, setDetails] = useState({ firstName: "", lastName: "", company: "", vehiclePlate: "", plateState: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const operation = useRef<{ key: string; id: string } | null>(null);
  function open(action: "edit" | "undo-checkout") {
    setDetails({ firstName: visit.firstName ?? "", lastName: visit.lastName ?? "", company: visit.company ?? "", vehiclePlate: visit.vehiclePlate ?? "", plateState: visit.plateState ?? "" });
    setError("");
    setMode(action);
  }
  async function save() {
    if (!mode || disabled || inFlight.current) return;
    if (mode === "edit" && (!details.firstName.trim() || !details.lastName.trim())) { setError(c("First and last name are required.", "El nombre y apellido son obligatorios.")); return; }
    const body = { siteId, gateId, visitId: visit.id, action: mode, ...(mode === "edit" ? { details } : { expectedCheckoutAt: visit.checkOutTime }) };
    const key = JSON.stringify(body);
    if (operation.current?.key !== key) operation.current = { key, id: Crypto.randomUUID() };
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      await changeOverRequest("/visit-corrections", { ...body, operationId: operation.current.id });
      operation.current = null;
      setMode(null);
      await Promise.all(["gate-area-traffic", "gatekeeper-visits", "gatekeeper-departures", "gatekeeper-recent-visits", "gate-history-report", "gate-coverage-map"].map(queryKey => cache.invalidateQueries({ queryKey: [queryKey] })));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : c("Could not save the correction.", "No se pudo guardar la corrección."));
    } finally { inFlight.current = false; setSaving(false); }
  }
  const labels = { firstName: c("First name", "Nombre"), lastName: c("Last name", "Apellido"), company: c("Company", "Empresa"), vehiclePlate: c("Tag", "Placa"), plateState: c("Issuing state", "Estado emisor") };
  return <>
    <WorkHubMiniCardButton testID={`gate-edit-${visit.id}`} disabled={disabled} inactive={inactive} onPress={() => open("edit")}>{c("Edit", "Editar")}</WorkHubMiniCardButton>
    {allowUndo && !!visit.checkOutTime && <WorkHubMiniCardButton testID={`gate-undo-checkout-${visit.id}`} disabled={disabled} inactive={inactive} onPress={() => open("undo-checkout")}>{c("Undo check-out", "Revertir salida")}</WorkHubMiniCardButton>}
    <DismissibleModal visible={mode !== null} transparent animationType="fade" onRequestClose={() => { if (!inFlight.current) setMode(null); }} dismissLabel="close"><View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "center", padding: 16 }}><View style={{ borderWidth: 2, borderColor: colors.primary, borderRadius: 12, backgroundColor: "#242426", padding: 18, gap: 10 }}>
      <Text style={{ color: "white", fontSize: 18, fontWeight: "700" }}>{mode === "edit" ? c("Edit visit", "Editar visita") : c("Undo check-out", "Revertir salida")}</Text>
      <Text style={{ color: "#aaa" }}>{mode === "edit" ? c("Correct the saved driver and vehicle details.", "Corrija los datos del conductor y del vehículo.") : c("Restore this driver to On Site.", "Devuelva a este conductor a En sitio.")}</Text>
      {mode === "edit" && (Object.keys(labels) as (keyof typeof labels)[]).map(key => <View key={key} style={{ gap: 4 }}><Text style={{ color: "#ddd" }}>{labels[key]}</Text><TextInput value={details[key]} onChangeText={value => setDetails(current => ({ ...current, [key]: value }))} editable={!saving} style={[{ borderWidth: 1, borderColor: colors.primary, borderRadius: 6, padding: 9, color: "white" }, brandFocusRing(colors.primary)]} /></View>)}
      {!!error && <Text accessibilityRole="alert" style={{ color: "#f87171" }}>{error}</Text>}
      <View style={{ flexDirection: "row", gap: 8 }}><WorkHubMiniCardButton disabled={saving} onPress={() => setMode(null)}>{c("Cancel", "Cancelar")}</WorkHubMiniCardButton><WorkHubMiniCardButton disabled={saving || disabled} onPress={() => void save()}>{mode === "edit" ? c("Save", "Guardar") : c("Restore to On Site", "Restaurar a En sitio")}</WorkHubMiniCardButton></View>
    </View></View></DismissibleModal>
  </>;
}
