import type { ShiftNote } from "@workspace/gate-booth";
import { GateActivityCard } from "./gate-activity-card";

const disclaimer = /\[gatego-operations-v2\]\s*Fictional GateGo test data; no real attendance, GPS proof, payroll approval or payment\.?/gi;
export function cleanShiftText(text: string) { return text.replace(disclaimer, "").trim(); }
export function GateShiftNoteContent({ note }: { note: ShiftNote }) {
  const notes = cleanShiftText(note.notes ?? "");
  return <>
    <div className="gate-shift-activity-records"><GateActivityCard contentOnly snapshot={note.snapshot} historyBaseHref={`/gate/history?siteId=${note.site_id ?? ""}`} showAllLogLink={false} /></div>
    {notes && <p className="whitespace-pre-wrap">{notes}</p>}
  </>;
}
