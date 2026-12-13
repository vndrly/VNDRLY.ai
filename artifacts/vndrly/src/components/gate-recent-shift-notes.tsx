import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";

export default function GateRecentShiftNotes({ stationId, siteId,previousBefore,previousAfter }: { stationId: string; siteId?: number;previousBefore?:string;previousAfter?:string }) {
  const { user } = useAuth(), { i18n } = useTranslation();
  const es = (i18n?.language ?? "en").startsWith("es"), c = (en: string, spanish: string) => es ? spanish : en;
  const [open, setOpen] = useState(false);
  const notes = useQuery({
    queryKey: ["gate-recent-shift-notes", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, stationId],
    queryFn: () => changeOverRequest<{notes:{id:string;text:string;createdAt:string;authorName:string}[]}>(`/${stationId}/notes/recent`),
    enabled: Boolean(stationId && user?.userId && open), retry: false, throwOnError: false, staleTime: 0, refetchInterval: open ? 5000 : false,
  });
  const shownNotes=(notes.data?.notes??[]).filter(note=>(!previousBefore||Date.parse(note.createdAt)<Date.parse(previousBefore))&&(!previousAfter||Date.parse(note.createdAt)>=Date.parse(previousAfter)));
  return <details className="gate-panel-disclosure" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><ClipboardList aria-hidden="true" /><span>{c("Read shift notes", "Leer notas del turno")}</span></summary>
    <div className="gate-panel-detail gate-recent-notes" aria-label={c("Recent shift notes", "Notas recientes del turno")}>
      {notes.isPending ? <></>
        : notes.isError ? <p role="alert">{c("Shift notes could not be loaded. Close and reopen to retry.","No se pudieron cargar las notas. Cierra y vuelve a abrir para reintentar.")}</p>
        : !shownNotes.length ? <></>
        : shownNotes.map(note => <article key={note.id} className="gate-recent-note">
          <strong>{note.authorName}</strong>
          <time dateTime={note.createdAt}>{new Date(note.createdAt).toLocaleString()}</time>
          <p className="whitespace-pre-wrap">{note.text}</p>
        </article>)}
      <Link className="gate-all-shift-notes" href={`/gate/shift-notes?${new URLSearchParams({ stationId, ...(siteId ? { siteId: String(siteId) } : {}) })}`}>{c("All shift notes", "Todas las notas del turno")} ›</Link>
    </div>
  </details>;
}
