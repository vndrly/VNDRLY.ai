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
/** Assistant-only projection. Canonical handoff snapshots and the history UI stay intact. */
export function projectGateNoteHistory(history: History, limit = 5) {
  const selected = history.rows.slice(0, limit);
  const rows = selected.map(row => ({
    ...fields(row, ["id", "preparation_id", "incoming_shift_id", "incoming_user_id", "outgoing_user_id", "outgoing_name", "incoming_name", "acknowledged_at", "filed_at", "started_at", "ended_at", "station_id", "station_name", "site_id", "viewed_at"]),
    notes: text(row.notes, 4000),
    notesLength: typeof row.notes === "string" ? row.notes.length : 0,
    notesTruncated: typeof row.notes === "string" && row.notes.length > 4000,
    summary: typeof row.summary === "string" ? text(row.summary, 2000) : row.summary && typeof row.summary === "object"
      ? Object.fromEntries(Object.entries(row.summary).filter(([key, value]) => ["source", "text", "summary", "narrative"].includes(key) && typeof value === "string").map(([key, value]) => [key, text(value, 2000)])) : null,
    summaryDetailsOmitted: Boolean(row.summary && typeof row.summary === "object" && Object.keys(row.summary).some(key => !["source", "text", "summary", "narrative"].includes(key))),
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
