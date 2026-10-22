import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock3, NotebookPen } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChangeOverState, ShiftNotesResponse } from "@workspace/gate-booth";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";

export default function GateWatchSummary({ stationId, current }: { stationId: string; current?: ChangeOverState }) {
  const { user } = useAuth(), { i18n } = useTranslation(), es = (i18n?.language ?? "en").startsWith("es");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  const notes = useQuery({ queryKey: ["gate-watch-previous-notes", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, stationId], queryFn: () => changeOverRequest<ShiftNotesResponse>(`/${stationId}/notes?days=30`), enabled: Boolean(stationId), retry: false, throwOnError: false });
  const roster = useQuery({ queryKey: ["gate-watch-own-duty", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, stationId], queryFn: () => changeOverRequest<{ roster: { userId: number; startedAt: string }[] }>(`/${stationId}/roster`), enabled: Boolean(stationId), retry: false, throwOnError: false, refetchInterval: 30000 });
  const own = roster.data?.roster?.find(duty => duty.userId === user?.userId);
  const minutes = own ? Math.max(0, Math.floor((now - Date.parse(own.startedAt)) / 60000)) : null;
  const previous = notes.data?.rows?.[0];
  const followUps = previous?.snapshot.openItems.filter(item => item.status === "open") ?? [];
  const c = (en: string, spanish: string) => es ? spanish : en;
  return <div className="grid gap-4 md:grid-cols-2" aria-label={c("Watch overview", "Resumen de vigilancia")}>
    <section className="rounded-2xl border-2 border-[color:var(--brand-primary)] bg-[#242426] p-4 text-[#ececec]">
      <h2 className="flex items-center gap-2 font-bold !text-[#ececec]"><Clock3 className="h-5 w-5 text-[var(--brand-primary)]" />{c("My watch", "Mi vigilancia")}</h2>
      <p className="mt-3 text-2xl font-bold">{!current || roster.isPending || roster.isError ? c("Unavailable", "No disponible") : minutes === null ? c("Not on watch", "Sin vigilancia") : minutes >= 1440 ? c("Open watch needs review", "Revisar vigilancia abierta") : `${Math.floor(minutes / 60)}h ${minutes % 60}m`}</p>
      <p className="mt-1 text-sm text-[#b3b3b3]">{own ? `${c("Assumed", "Iniciada")} ${new Date(own.startedAt).toLocaleString()}` : c("Time at this gate during your current watch.", "Tiempo en este acceso durante su vigilancia actual.")}</p>
      {stationId && <a className="mt-3 inline-block text-sm text-[var(--brand-primary)] underline" href={`/gate/history?stationId=${stationId}&range=current_shift`}>{c("Open watch log", "Abrir registro de vigilancia")}</a>}
    </section>
    <section className="rounded-2xl border-2 border-[color:var(--brand-primary)] bg-[#242426] p-4 text-[#ececec]">
      <h2 className="flex items-center gap-2 font-bold !text-[#ececec]"><NotebookPen className="h-5 w-5 text-[var(--brand-primary)]" />{c("Previous watch", "Vigilancia anterior")}</h2>
      {notes.isPending ? <p className="mt-3 text-sm">{c("Loading handoff notes…", "Cargando notas del relevo…")}</p> : notes.isError ? <p role="status" className="mt-3 text-sm">{c("Handoff notes unavailable.", "Notas del relevo no disponibles.")}</p> : previous ? <>
        <p className="mt-3 text-sm text-[#b3b3b3]">{previous.outgoing_name} · {new Date(previous.acknowledged_at).toLocaleString()}</p>
        <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm">{previous.notes || c("No written notes in this handoff.", "Este relevo no tiene notas escritas.")}</p>
        {followUps.length > 0 && <p className="mt-2 text-sm text-[#b3b3b3]">{followUps.length} {c("open follow-ups carried forward", "pendientes transferidos")}</p>}
      </> : <p className="mt-3 text-sm text-[#b3b3b3]">{c("No recorded handoff in the last 30 days.", "No hay relevos registrados en los últimos 30 días.")}</p>}
      {stationId && <a className="mt-3 inline-block text-sm text-[var(--brand-primary)] underline" href={`/gate/shift-notes?stationId=${stationId}`}>{c("Read shift notes", "Leer notas del turno")}</a>}
    </section>
  </div>;
}
