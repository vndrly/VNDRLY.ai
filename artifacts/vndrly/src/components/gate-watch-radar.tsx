import { Radar } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useGateStaffingAlerts } from "@/hooks/use-gate-staffing-alerts";
import { GateStaffingAlertCard } from "./gate-staffing-alerts";

export default function GateWatchRadar() {
  const { i18n } = useTranslation();
  const es = (i18n?.language ?? "en").startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const staffing = useGateStaffingAlerts();
  const alerts = (staffing.data?.alerts ?? []).filter(alert => alert.status !== "resolved");
  const count = staffing.isPending ? "" : staffing.isError ? "" : alerts.length;

  return <details className="gate-panel-disclosure gate-watch-radar">
    <summary><Radar aria-hidden="true" /><span>{c("Watch Radar", "Radar de vigilancia")}</span><small>{count}</small></summary>
    <div className="gate-panel-detail space-y-3">
      {staffing.isPending && <></>}
      {staffing.isError && <p role="alert">{c("Staffing alerts could not be loaded.","No se pudieron cargar las alertas de personal.")}</p>}
      {alerts.map(alert => <GateStaffingAlertCard key={`${staffing.scope}:${alert.id}`} alert={alert} paused={staffing.data?.notificationsPaused} queryKey={staffing.queryKey} showContacts />)}
      {!staffing.isPending && !staffing.isError && !alerts.length && <></>}
    </div>
  </details>;
}
