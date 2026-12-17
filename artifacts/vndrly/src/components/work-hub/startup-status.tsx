import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { Bell, BriefcaseBusiness, CalendarDays, CheckSquare2, ClipboardList, Hash, Mail, MessageSquare, Phone, Radio, Users } from "lucide-react";
import { WorkHubSurface, WorkHubCardTitle } from "./chrome";
import "./home.css";
import "./startup-status.css";

/** No account data is rendered until the router's authentication check completes. */
export function WorkHubStartupStatus({ phase = "page" }: { phase?: "session" | "page" }) {
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith("es");
  const [delayed, setDelayed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setDelayed(false);
    const timer = setTimeout(() => setDelayed(true), 20000);
    return () => clearTimeout(timer);
  }, [attempt, phase]);
  const sections = [
    [ClipboardList, es ? "Encuestas" : "Polls"], [Hash, es ? "Canales" : "Channels"],
    [MessageSquare, es ? "Chats" : "Chats"], [Phone, es ? "Llamadas" : "Calls"],
    [CalendarDays, es ? "Reuniones" : "Meetings"], [Bell, es ? "Notificaciones" : "Notifications"],
    [Mail, es ? "Correos" : "Emails"],
  ] as const;
  return <main className="hub-startup-shell" data-testid="work-hub-loading-shell">
    <WorkHubSurface><section className="work-hub-home" aria-label="Work Hub workspace">
      <header className="work-hub-dashboard-heading"><BriefcaseBusiness aria-hidden="true"/><h1>Workhub Dashboard</h1></header>
      <section className="hub-home-card hub-startup-shift" aria-label={es ? "Turno" : "Shift"} aria-busy="true">
        <span>{es ? "Turno" : "Shift"}</span><span className="hub-startup-placeholder" aria-hidden="true"/><span>{es ? "Disponibilidad" : "Availability"}</span>
      </section>
      <div className="hub-home-columns">
        <section className="hub-home-card" aria-busy="true">
          <h2><WorkHubCardTitle icon={Radio}>Comms</WorkHubCardTitle></h2>
          <div className="hub-startup-comms-tabs">{sections.map(([Icon, label]) => <button type="button" disabled key={label} aria-label={label}><Icon aria-hidden="true"/></button>)}</div>
          <div className="hub-startup-comms-body">{sections.map(([Icon, label]) => <div className="hub-home-row" key={label}><Icon aria-hidden="true"/><span>{label}</span><span className="hub-startup-placeholder" aria-hidden="true"/></div>)}</div>
        </section>
        <section className="hub-home-card" aria-busy="true"><h2><WorkHubCardTitle icon={CalendarDays}>{es ? "Calendario de trabajo" : "Work calendar"}</WorkHubCardTitle></h2><div className="hub-startup-calendar" aria-hidden="true">{Array.from({length: 35}, (_, i) => <span key={i}/>)}</div></section>
        <section className="hub-home-card" aria-busy="true"><h2><WorkHubCardTitle icon={CheckSquare2}>{es ? "Mis tareas" : "My tasks"}</WorkHubCardTitle></h2><div className="hub-startup-records" aria-hidden="true"><span/><span/><span/></div></section>
        <section className="hub-home-card" aria-busy="true"><h2><WorkHubCardTitle icon={Users}>{es ? "Tareas" : "Tasks"}</WorkHubCardTitle></h2><div className="hub-startup-records" aria-hidden="true"><span/><span/><span/></div></section>
      </div>
    <p role="status" aria-live="polite">{delayed
      ? (es ? "Los datos aún no están disponibles. Reintentando…" : "Workspace data is not available yet. Retrying…")
      : (es ? "Cargando los datos de su espacio de trabajo…" : "Loading your workspace data…")}</p>
    {delayed && <ProfileActionButton style={{ height: 32, minHeight: 32, fontFamily: "Inter, sans-serif", fontSize: 12, fontWeight: 400 }} onClick={() => {
      if (phase === "page") { window.location.reload(); return; }
      window.dispatchEvent(new Event("vndrly:authentication-required"));
      setAttempt(value => value + 1);
    }}>{es ? "Reintentar" : "Retry"}</ProfileActionButton>}
    </section></WorkHubSurface>
  </main>;
}
