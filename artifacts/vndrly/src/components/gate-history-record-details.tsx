import { GateReportToolbar, type GateReportFilters } from "./gate-report-toolbar";
import { GateVisitCorrectionEditor } from "./gate-visit-correction-editor";
import { gateRecordFlags, gateRecordLocation, type GateGpsEvidence } from "@/lib/gate-record-flags";
import "./gate-record-details.css";
import { useState, useEffect } from "react";
import { GateVisitDetails } from "./gate-visit-details";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from "@/components/ui/dialog";
import { formatPlateForDisplay } from "@/lib/plate-display";

export type GateHistoryRecord = {
  id: string; name?: string; company?: string | null; vehiclePlate?: string | null;
  plateState?: string | null; checkInTime?: string; checkOutTime?: string | null;
  reconciliationState?: string | null; admissionStatus?: string | null; kind?: string;
  conflictReason?: string | null;
  entryClearanceAt?: string | null;
  notes?: string | null; purpose?: string | null; expectedMinutes?: number | null;
  gateStationId?: string | null;
  gateName?: string | null;
  exitGateName?: string | null;
  siteLocationId?: number;
  gateAssociationSource?: "user_supplied_historical_correction" | "check_in_gps_evidence" | null;
  gateAssociationProvenance?: {
    source: string; correctionId: string; correctedAt: string; instruction: string;
  } | null;
  checkInGpsEvidence?: GateGpsEvidence | null;
  checkOutGpsEvidence?: GateGpsEvidence | null;
};

export default function GateHistoryRecordDetails({ open, record, loading, failed, onClose, showNotices = true, correctionScope, exportFilters }: {
  exportFilters?: GateReportFilters | null;
  correctionScope?: {siteId:number;gateId:string};
  open: boolean; record?: GateHistoryRecord; loading: boolean; failed: boolean; showNotices?: boolean; onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [actionHost,setActionHost]=useState<HTMLSpanElement|null>(null);
  const [evidenceVisitId,setEvidenceVisitId]=useState<number|null>(null);
  useEffect(()=>setEvidenceVisitId(null),[open,record?.id]);
  const c = (en: string, es: string) => i18n?.language?.startsWith("es") ? es : en;
  const time = (value?: string | null) => value ? new Date(value).toLocaleString() : "";
  return <><Dialog open={open} onOpenChange={value => { if (!value) onClose(); }}><DialogContent hideClose className="gate-visit-details max-w-2xl" footerContent={<div className="gate-visit-details-footer">
      {record && /^visit:[1-9]\d*$/.test(record.id) && <button type="button" className="gate-history-filter" onClick={()=>setEvidenceVisitId(Number(record.id.slice(6)))}>{c("View crossing photos", "Ver fotos del cruce")}</button>}
      <span className="gate-visit-details-footer-right"><span ref={setActionHost}/><DialogClose asChild><button type="button" className="gate-history-filter">{c("Cancel", "Cancelar")}</button></DialogClose></span>
    </div>}>
    <DialogHeader className="gate-visit-details-heading"><DialogTitle>{record?.name || c("Gate record", "Registro de acceso")}</DialogTitle>
    {record && exportFilters && <GateReportToolbar compact dropdown showNotices={showNotices} reportKind="history" filters={{...exportFilters,recordType:"all",recordId:record.id,search:undefined}}/>}
    {showNotices && <DialogDescription>{c("Recorded details for this gate crossing.", "Detalles registrados de este cruce de acceso.")}</DialogDescription>}</DialogHeader>
    {showNotices && loading && <p role="status">{c("Loading gate record…", "Cargando registro de acceso…")}</p>}
    {showNotices && failed && <p role="alert">{c("The gate record could not be loaded. Close and reopen to retry.", "No se pudo cargar el registro. Cierra y vuelve a abrir para reintentar.")}</p>}
    {<dl className="gate-record-facts gate-visit-details-facts text-sm">
      {[
        [c("Record", "Registro"), record?.id],
        [c("Entry gate", "Acceso de entrada"), record ? record.gateName || c("Unknown", "Desconocido") : ""],
        [c("Exit gate", "Acceso de salida"), record?.exitGateName || record?.checkOutGpsEvidence?.gateName],
        [c("Gate association source", "Origen de la asociación del acceso"), record?.gateName ? (
          record?.gateAssociationSource === "user_supplied_historical_correction"
            ? c("User-supplied historical correction", "Corrección histórica proporcionada por el usuario")
            : record?.gateAssociationSource === "check_in_gps_evidence"
              ? c("Recorded gate selection", "Selección de acceso registrada")
              : c("Unknown", "Desconocido")
        ) : null],
        [c("Company", "Empresa"), record?.company],
        [c("Vehicle plate", "Placa del vehículo"), record?.vehiclePlate ? formatPlateForDisplay(record?.plateState, record?.vehiclePlate, t("gatekeeper.plateStateUnconfirmed")) : null],
        [c("Check-in", "Entrada"), time(record?.checkInTime)],
        [c("Check-out", "Salida"), !record ? "" : record.reconciliationState === "confirmed_off_site" ? c("Departure time unknown", "Hora de salida desconocida") : time(record?.checkOutTime) || (record?.admissionStatus === "pending" ? c("Pending admission", "Admisión pendiente") : c("On Site", "En el sitio"))],
        [c("Check-in GPS", "GPS de entrada"), gateRecordLocation({checkInGpsEvidence:record?.checkInGpsEvidence})?.title.replace(/^[^·]*· /, "")],
        [c("Check-out GPS", "GPS de salida"), gateRecordLocation({checkOutGpsEvidence:record?.checkOutGpsEvidence})?.title.replace(/^[^·]*· /, "")],
        [c("Expected minutes", "Minutos previstos"), record?.expectedMinutes == null ? null : String(record?.expectedMinutes)],
        [c("Purpose", "Propósito"), record?.purpose],
        [c("Notes", "Notas"), record?.notes],
      ].filter(([,value])=>value != null && value !== "").map(([label, value]) => <div key={label} className={label===c("Notes","Notas") ? "gate-visit-details-wide" : undefined}><dt>{label}</dt><dd className="whitespace-pre-wrap">{value}</dd></div>)}
    </dl>}
    {record && gateRecordFlags(record, i18n.language?.startsWith("es")).map(flag=><p key={flag.key} className="text-xs text-amber-400">{flag.label}{flag.title ? ` · ${flag.title}` : ""}</p>)}
    {record && correctionScope && /^visit:[1-9]\d*$/.test(record.id) && <GateVisitCorrectionEditor key={record.id} visitId={Number(record.id.slice(6))} scope={correctionScope} actionHost={actionHost}/>}

  </DialogContent></Dialog>{evidenceVisitId !== null && <GateVisitDetails showNotices={showNotices} visitId={evidenceVisitId} onClose={()=>setEvidenceVisitId(null)}/>}</>;
}
