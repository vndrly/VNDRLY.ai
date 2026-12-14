import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { profileRequest } from "../gate-profile-chrome";
import { WorkHubMiniCardButton } from "./chrome";

type Note = { id: number; body: string; author: string | null; createdAt: string; metadata?: Record<string, unknown> | null };
type Incident = { number: string; location: string; reporter: string; reportedAt: string; description: string;
  status: string; clearedAt: string | null; clearedBy: string | null; canClear: boolean; notes: Note[] };

export default function SafetyNotificationDetail({ eventId, sample, reportedAt, actions }: { eventId: number | null; sample: boolean; reportedAt: string; actions?: { markRead: ReactNode; close: ReactNode } }) {
  const { user } = useAuth();
  const [draft, setDraft] = useState("");
  const [resolution, setResolution] = useState("");
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [demo, setDemo] = useState<Incident>(() => ({ number: "DEMO-SAFETY-001", location: "Demo site · Pad 12 walkway",
    reporter: "Sample site supervisor", reportedAt, description: "A slip was reported on the walkway. The area was secured for assessment.",
    status: "open", clearedAt: null, clearedBy: null, canClear: true,
    notes: [{ id: 1, body: "Sample restriction: walkway cordoned off pending inspection. The supervisor must verify corrective actions before reopening.", author: "Sample site security", createdAt: reportedAt }],
  }));
  const query = useQuery({ queryKey: ["safety-notification-detail", user?.userId, user?.activeMembershipId, eventId],
    enabled: !sample && !!eventId, retry: false,
    queryFn: ({ signal }) => profileRequest<Incident>(`/implementation-a/safety/incidents/${eventId}/detail`, { signal }),
  });
  const incident = sample ? demo : query.data;
  async function submit(kind: "note" | "clear") {
    const value = (kind === "note" ? draft : resolution).trim();
    if (!value || busy || !incident || (kind === "clear" && !incident.canClear)) return;
    setBusy(true); setError("");
    try {
      if (sample) {
        const now = new Date().toISOString();
        setDemo(current => ({ ...current,
          ...(kind === "clear" ? { status: "closed", clearedAt: now, clearedBy: "Sample authorized reviewer" } : {}),
          notes: [{ id: Date.now(), body: value, author: "Sample reviewer", createdAt: now, metadata: { type: kind === "clear" ? "closure" : "note" } }, ...current.notes],
        }));
      } else {
        await profileRequest(`/implementation-a/safety/incidents/${eventId}/${kind === "clear" ? "close" : "evidence"}`, {
          method: "POST", body: JSON.stringify(kind === "clear" ? { resolution: value } : { kind: "note", value }),
        });
        await query.refetch({ throwOnError: true });
      }
      if (kind === "note") setDraft(""); else { setResolution(""); setClearing(false); }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not confirm the update."); }
    finally { setBusy(false); }
  }
  if (!incident) return <p role="status">{query.isError ? "Incident details could not load." : "Loading incident details…"}</p>;
  return <div className="hub-safety-incident-detail">
    {sample && <p className="hub-safety-demo">Sample incident. Changes here stay in this preview.</p>}
    <dl>
      <div><dt>Incident</dt><dd>{incident.number}</dd></div>
      <div><dt>Location</dt><dd>{incident.location || "Not recorded"}</dd></div>
      <div><dt>Reported date and time</dt><dd>{new Date(incident.reportedAt).toLocaleString()}</dd></div>
      <div><dt>Reported by</dt><dd>{incident.reporter || "Not recorded"}</dd></div>
      <div><dt>People involved</dt><dd>{sample ? "Sample worker; sample site supervisor" : "See the incident report and notes; no separate participant list is recorded here."}</dd></div>
      <div><dt>Status</dt><dd>{incident.status === "closed" ? "Incident report cleared" : incident.status}</dd></div>
      <div><dt>Cleared by</dt><dd>{incident.clearedBy || "Not yet cleared"}</dd></div>
      <div><dt>Cleared date and time</dt><dd>{incident.clearedAt ? new Date(incident.clearedAt).toLocaleString() : "Not yet cleared"}</dd></div>
    </dl>
    <section><h3>What happened</h3><p>{incident.description}</p></section>
    <section><h3>Incident notes and restrictions</h3>
      {!incident.notes.length && <p>No notes recorded.</p>}
      {incident.notes.map(note => <article key={note.id}><strong>{note.metadata?.type === "closure" ? "Resolution steps" : "Incident note"}</strong><p>{note.body}</p><small>{note.author || "Recorded author"} · {new Date(note.createdAt).toLocaleString()}</small></article>)}
      <label>Add incident note<textarea aria-label="Incident note" value={draft} maxLength={8000} disabled={busy} onChange={e => setDraft(e.target.value)} placeholder="Record specific hazards, access restrictions, actions taken, or relevant observations." /></label>
      <WorkHubMiniCardButton disabled={busy || !draft.trim()} onClick={() => void submit("note")}>Add note</WorkHubMiniCardButton>
    </section>
    <div className="hub-ticket-notification-actions" role="group" aria-label="Incident report actions">
      {actions?.markRead}
      {incident.status !== "closed" && incident.canClear && !clearing && <WorkHubMiniCardButton onClick={() => setClearing(true)}>Clear incident report</WorkHubMiniCardButton>}
      {actions?.close}
    </div>
    {incident.status !== "closed" && incident.canClear && clearing && <section>
        <label>Resolution steps<textarea aria-label="Resolution steps" value={resolution} maxLength={4000} disabled={busy} onChange={e => setResolution(e.target.value)} placeholder="Explain what was done, what was verified, and how the incident was resolved." /></label>
        <p>Confirm clearance only after the required corrective actions and checks are complete.</p>
        <div className="hub-ticket-notification-actions"><WorkHubMiniCardButton disabled={busy || !resolution.trim()} onClick={() => void submit("clear")}>Confirm clear incident report</WorkHubMiniCardButton><WorkHubMiniCardButton disabled={busy} onClick={() => setClearing(false)}>Cancel</WorkHubMiniCardButton></div>
    </section>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
