import ModalHalftoneBackground from "@/components/ModalHalftoneBackground";
import GateLogExportNative from "./GateLogExportNative";
import WorkHubMiniCardButton from "../work-hub/WorkHubMiniCardButton";
import GateVisitCorrectionEditor from "./GateVisitCorrectionEditor";
import { gateRecordFlags, gateRecordLocation, type GateGpsEvidence } from "@/lib/gate-record-flags";
import GateFormNotice from "./GateFormNotice";
import React, { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Feather } from "@expo/vector-icons";
import DismissibleModal from "@/components/DismissibleModal";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import AuthedImage from "@/components/AuthedImage";
import { apiFetch, getApiBase } from "@/lib/api";
import { formatPlateForDisplay } from "@/lib/plate-display";
import { useAuth } from "@/hooks/use-auth";
import { useAskVSection } from "@/lib/askv-page-surface";
import type { GateLogExportFilters } from "./GateLogExportNative";

type RecordDetail = {
  checkInGpsEvidence?: GateGpsEvidence | null; conflictReason?: string | null;
  id: string; name?: string | null; company?: string | null; vehiclePlate?: string | null; plateState?: string | null;
  checkInTime?: string | null; checkOutTime?: string | null; reconciliationState?: string | null;
  admissionStatus?: string | null; gateName?: string | null; exitGateName?: string | null;
  gateAssociationSource?: string | null; checkOutGpsEvidence?: GateGpsEvidence | null;
  expectedMinutes?: number | null; purpose?: string | null; notes?: string | null;
};
type CrossingImage = { objectPath: string; originalPath: string; kind: string; capturedAt: string };
type VisitDetail = { firstName?: string; lastName?: string; company?: string | null; vehiclePlate?: string | null; plateState?: string | null; siteName?: string | null; checkInTime?: string; checkOutTime?: string | null; purpose?: string | null; notes?: string | null; gateCapture?: { images?: CrossingImage[] } | null };

export default function GateLogRecordDetailsNative({ recordId, filters, onClose, canEdit = false, initialRecord, initialRecordUpdatedAt }: { initialRecord?: RecordDetail; initialRecordUpdatedAt?:number; canEdit?: boolean; recordId: string | null; filters: GateLogExportFilters | null; onClose: () => void }) {
  const { i18n, t } = useTranslation();
  const { user, activeMembershipId } = useAuth();
  const [photosOpen, setPhotosOpen] = useState(false);
  const [selectedImage, setSelectedImage] = useState<CrossingImage | null>(null);
  const c = (en: string, es: string) => i18n.language?.startsWith("es") ? es : en;
  const detail = useQuery({
    queryKey: ["native-gate-log-record-detail", user?.id, activeMembershipId, recordId, filters],
    enabled: !!recordId && !!filters,
    retry: false, staleTime:30000, refetchOnWindowFocus:false,
    initialData:()=>initialRecord?.id===recordId ? {rows:[initialRecord]} : undefined,
    initialDataUpdatedAt:initialRecordUpdatedAt,
    queryFn: () => apiFetch<{ rows: RecordDetail[] }>("/api/gate-report/query", { method: "POST", body: JSON.stringify({ reportKind: "history", filters: { ...filters!, recordType: "all", recordId } }) }),
  });
  const cachedRecord=initialRecord?.id===recordId ? initialRecord : undefined;
  const fetchedRecord=detail.data?.rows.find(row=>row.id===recordId);
  const record=(initialRecordUpdatedAt ?? 0)>detail.dataUpdatedAt ? cachedRecord ?? fetchedRecord : fetchedRecord ?? cachedRecord;
  const visitId = recordId && /^visit:[1-9]\d*$/.test(recordId) ? Number(recordId.slice(6)) : null;
  const visit = useQuery({
    queryKey: ["native-gate-log-crossing-photos", user?.id, activeMembershipId, visitId],
    enabled: photosOpen && visitId !== null,
    retry: false,
    queryFn: () => apiFetch<VisitDetail>(`/api/visits/${visitId}`),
  });
  const time = (value?: string | null) => value ? new Date(value).toLocaleString(i18n.language?.startsWith("es") ? "es-US" : "en-US") : "";
  const plate = record?.vehiclePlate ? formatPlateForDisplay(record.plateState, record.vehiclePlate, t("gatekeeper.plateStateUnconfirmed")) : "";
  const fields: [string, string | null | undefined][] = record ? [
    [c("Record", "Registro"), record.id],
    [c("Entry gate", "Acceso de entrada"), record.gateName || c("Unknown", "Desconocido")],
    [c("Exit gate", "Acceso de salida"), record.exitGateName || record.checkOutGpsEvidence?.gateName],
    [c("Gate association source", "Origen de la asociación del acceso"), record.gateName ? record.gateAssociationSource === "user_supplied_historical_correction" ? c("User-supplied historical correction", "Corrección histórica proporcionada por el usuario") : record.gateAssociationSource === "check_in_gps_evidence" ? c("Recorded gate selection", "Selección de acceso registrada") : c("Unknown", "Desconocido") : null],
    [c("Company", "Empresa"), record.company],
    [c("Vehicle plate", "Placa del vehículo"), plate],
    [c("Check-in", "Entrada"), time(record.checkInTime)],
    [c("Check-out", "Salida"), record.reconciliationState === "confirmed_off_site" ? c("Departure time unknown", "Hora de salida desconocida") : time(record.checkOutTime) || (record.admissionStatus === "pending" ? c("Pending admission", "Admisión pendiente") : c("On Site", "En el sitio"))],
    [c("Check-in GPS", "GPS de entrada"), gateRecordLocation({checkInGpsEvidence:record.checkInGpsEvidence})?.title.replace(/^[^·]*· /, "")],
    [c("Check-out GPS", "GPS de salida"), gateRecordLocation({checkOutGpsEvidence:record.checkOutGpsEvidence})?.title.replace(/^[^·]*· /, "")],
    [c("Expected minutes", "Minutos previstos"), record.expectedMinutes == null ? null : String(record.expectedMinutes)],
    [c("Purpose", "Propósito"), record.purpose],
    [c("Notes", "Notas"), record.notes],
  ] : [];
  const close = () => { setPhotosOpen(false); setSelectedImage(null); onClose(); };
  const images = visit.data?.gateCapture?.images ?? [];
  const imageName = (image: CrossingImage, index: number) => `${image.kind} ${index + 1}`;
  useAskVSection(() => recordId ? {
    id: "record-details", title: photosOpen ? c("Crossing photos", "Fotos del cruce") : record?.name || c("Gate record", "Registro de acceso"),
    lines: photosOpen
      ? [visit.isLoading ? "Loading crossing photos…" : visit.isError ? c("The record could not be loaded.", "No se pudo cargar el registro.") : images.length ? `${images.length} crossing photo(s): ${images.map((image, index) => `${imageName(image, index)} · ${time(image.capturedAt)}`).join("; ")}` : c("No crossing photos", "No hay fotos del cruce")]
      : detail.isLoading ? ["Loading the record…"] : detail.isError ? [c("The record could not be loaded.", "No se pudo cargar el registro.")] : !record ? [c("This record is unavailable in the selected site.", "Este registro no está disponible en el sitio seleccionado.")]
        : fields.filter(([, value]) => value != null && value !== "").map(([label, value]) => `${label}: ${value}`),
    controls: [
      { id: "record-photos", label: c("View crossing photos", "Ver fotos del cruce"), kind: "button", disabled: photosOpen || !record || visitId === null, run: () => { setPhotosOpen(true); return true; } },
      ...(photosOpen ? [
        { id: "record-photo-original", label: c("View original", "Ver original"), kind: "choice" as const, options: images.map(imageName), run: (value?: string) => { const image = images.find((item, index) => imageName(item, index) === value); if (!image) return "Say which photo."; setSelectedImage(image); return true; } },
        { id: "record-photos-close", label: c("Back to the record", "Volver al registro"), kind: "button" as const, run: () => { setPhotosOpen(false); setSelectedImage(null); return true; } },
      ] : []),
      { id: "record-close", label: c("Close the record", "Cerrar el registro"), kind: "button", run: () => { close(); return true; } },
    ],
  } : null);
  const footer=(action?:React.ReactNode)=><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}>
    {record && visitId !== null && <WorkHubMiniCardButton onPress={()=>setPhotosOpen(open=>!open)}>{photosOpen ? c("Back to visit","Volver a la visita") : c("View crossing photos","Ver fotos del cruce")}</WorkHubMiniCardButton>}
    <View style={{marginLeft:"auto",flexDirection:"row",alignItems:"center",gap:8}}>{action}<WorkHubMiniCardButton onPress={close}>{c("Cancel","Cancelar")}</WorkHubMiniCardButton></View>
  </View>;
  return <DismissibleModal contentHasCloseControl visible={!!recordId} transparent animationType="fade" onRequestClose={close} dismissLabel="close">
    <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "center", padding: 16 }}>
      <ScrollView style={{ flexGrow:0, maxHeight: "88%", borderWidth: 2, borderColor: "#08b5d5", borderRadius: 12, backgroundColor: "#242426" }} contentContainerStyle={{ padding: 18, gap: 12 }}>
        <ModalHalftoneBackground/>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Text style={{ color: "white", fontSize:17,lineHeight:22,fontFamily:"Inter_700Bold",fontWeight: "700", flex: 1 }}>{photosOpen ? c("Crossing photos", "Fotos del cruce") : record?.name || c("Gate record", "Registro de acceso")}</Text>{record && filters && <GateLogExportNative compact filters={{...filters,recordId:record.id,recordType:"all",search:undefined}} disabled={false} title={c("Visit", "Visita")}/>}</View>
        {!photosOpen ? <>
          <></>
          <View style={{flexDirection:"row",flexWrap:"wrap",gap:8,columnGap:12}}>{fields.filter(([,value])=>value != null && value !== "").map(([label,value])=><View key={label} style={{width:label===c("Notes","Notas")?"100%":"48%",gap:2,paddingBottom:6,borderBottomWidth:1,borderBottomColor:"#ffffff26"}}><Text style={{color:"#aaa",fontSize:12,fontFamily:"Inter_400Regular"}}>{label}</Text><Text style={{color:"white",fontSize:13,lineHeight:18,fontFamily:"Inter_400Regular"}}>{value}</Text></View>)}</View>
          {record && gateRecordFlags(record, i18n.language?.startsWith("es")).map(flag=><Text key={flag.key} style={{color:"#f59e0b",fontSize:12}}>{flag.label}{flag.title ? ` · ${flag.title}` : ""}</Text>)}
          {canEdit && visitId !== null && filters?.stationId && <GateVisitCorrectionEditor key={visitId} visitId={visitId} scope={{siteId:filters.siteId,gateId:filters.stationId}} renderActions={footer}/>}
          {(!canEdit || visitId === null || !filters?.stationId) && footer()}

        </> : <>
          {visit.isLoading ? <></> : visit.isError ? <GateFormNotice message={c("Crossing photos could not be loaded. Try again.", "No se pudieron cargar las fotos del cruce. Inténtalo de nuevo.")} /> : <>
            <Text style={{ color: "white", fontWeight: "700" }}>{[visit.data?.firstName, visit.data?.lastName].filter(Boolean).join(" ")}</Text>
            {(visit.data?.gateCapture?.images ?? []).map((image, index) => <Pressable key={image.objectPath} accessibilityRole="button" accessibilityLabel={`${image.kind} ${index + 1}`} onPress={() => setSelectedImage(image)} style={{ gap: 4 }}><AuthedImage uri={`${getApiBase()}/api/storage${image.objectPath}`} style={{ height: 160, width: "100%" }} resizeMode="contain" fallback={<></>} /><Text style={{ color: "#aaa" }}>{c("View original", "Ver original")} · {time(image.capturedAt)}</Text></Pressable>)}
            {!visit.data?.gateCapture?.images?.length && <></>}
            {selectedImage && <AuthedImage uri={`${getApiBase()}/api/storage${selectedImage.originalPath}`} style={{ height: 340, width: "100%" }} resizeMode="contain" fallback={<></>} />}
          </>}
        </>}
        {photosOpen && footer()}
      </ScrollView>
    </View>
  </DismissibleModal>;
}
