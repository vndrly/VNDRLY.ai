type History = {
  rows: Record<string, unknown>[];
  actions: Record<string, unknown>[];
  nextBefore: string | null;
  nextBeforeId: string | null;
  from: string;
  retention: string;
};
function fields(row: Record<string, unknown>, names: string[]) {
  return Object.fromEntries(names.filter(name => row[name] !== undefined).map(name => [name, row[name]]));
}
function text(value: unknown, max: number) {
  return typeof value === "string" ? value.slice(0, max) : null;
}
const SUMMARY_TEXT_FIELDS = ["source", "text", "summary", "narrative"];
function projectSummary(value: unknown) {
  if (typeof value === "string") return text(value, 2000);
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const projected: Record<string, unknown> = Object.fromEntries(Object.entries(source)
    .filter(([key, item]) => SUMMARY_TEXT_FIELDS.includes(key) && typeof item === "string")
    .map(([key, item]) => [key, text(item, 2000)]));
  if (Array.isArray(source.facts)) {
    const facts = source.facts.filter((fact): fact is Record<string, unknown> =>
      Boolean(fact && typeof fact === "object" && typeof fact.id === "string" && typeof fact.text === "string"));
    // Preserve the recorded traffic/occupancy briefing even when item lists are long.
    const ordered = [...facts.filter(fact => String(fact.id).startsWith("metrics:")),
      ...facts.filter(fact => !String(fact.id).startsWith("metrics:"))];
    projected.facts = ordered.slice(0, 20).map(fact => ({id: text(fact.id, 200), idTruncated: String(fact.id).length > 200, text: text(fact.text, 600),
      textTruncated: String(fact.text).length > 600}));
    projected.factsAvailable = source.facts.length;
    projected.factsTruncated = source.facts.length > 20 || facts.length !== source.facts.length;
  }
  return projected;
}
/** Assistant-only projection. Canonical handoff snapshots and the history UI stay intact. */
export function projectGateNoteHistory(history: History, limit = 5) {
  const selected = history.rows.slice(0, limit);
  const rows = selected.map(row => ({
    ...fields(row, ["id", "preparation_id", "incoming_shift_id", "incoming_user_id", "outgoing_user_id", "outgoing_name", "incoming_name", "acknowledged_at", "filed_at", "started_at", "ended_at", "station_id", "station_name", "site_id", "viewed_at"]),
    notes: text(row.notes, 4000),
    notesLength: typeof row.notes === "string" ? row.notes.length : 0,
    notesTruncated: typeof row.notes === "string" && row.notes.length > 4000,
    summary: projectSummary(row.summary),
    summaryDetailsOmitted: Boolean(row.summary && typeof row.summary === "object" && Object.entries(row.summary).some(([key, value]) => !SUMMARY_TEXT_FIELDS.includes(key) && !(key === "facts" && Array.isArray(value)))),
    summaryTextTruncated: typeof row.summary === "string" ? row.summary.length > 2000 : Boolean(row.summary && typeof row.summary === "object" && Object.values(row.summary).some(value => typeof value === "string" && value.length > 2000)),
  }));
  const last = selected.at(-1);
  const sliced = history.rows.length > selected.length;
  const acknowledged = last?.acknowledged_at;
  const nextBefore = sliced ? acknowledged instanceof Date ? acknowledged.toISOString() : String(acknowledged) : history.nextBefore;
  const actions = history.actions.map(row => ({
    ...fields(row, ["id", "station_id", "actor_id", "actor_name", "item_id", "kind", "created_at"]),
    text: text(row.text, 2000),
    textTruncated: typeof row.text === "string" && row.text.length > 2000,
  }));
  return {
    rows, limit, hasMore: sliced || Boolean(history.nextBefore),
    nextBefore: nextBefore ?? null, nextBeforeId: sliced ? last?.id ?? null : history.nextBeforeId,
    actions, actionsTruncated: history.actions.length > actions.length, actionsReturnedBySource: history.actions.length,
    actionsPaging: "All actions returned by the canonical source are included (source cap 100). The handoff cursor does not paginate actions; a full source page does not prove no older actions exist.",
    from: history.from, retention: history.retention,
    projection: { snapshotsOmitted: true, noteTextMaxCharacters: 4000, summaryTextMaxCharacters: 2000, actionTextMaxCharacters: 2000 },
    paging: "For older handoffs reuse stationId, days and search with BOTH nextBefore as before and nextBeforeId as beforeId. Truncated text and omitted snapshot details remain available in canonical Shift Notes history.",
  };
}
