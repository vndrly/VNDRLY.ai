/** Bounded, persisted observations. Never approvals or authority. */
export function continuationContext(rows: Array<{ id: number; createdAt: Date; toolCalls: unknown }>, allowedNames: ReadonlySet<string>, organizationKey: string): string {
  const observations: unknown[] = [];
  for (const row of rows.slice(-24)) {
    if (!Array.isArray(row.toolCalls)) continue;
    for (const call of row.toolCalls) {
      if (!call || call.organizationKey !== organizationKey || !allowedNames.has(call.name) || typeof call.output !== "string") continue;
      try {
        const result = JSON.parse(call.output);
        if (result?.privatePersonalResult) continue;
        let entry = { messageId: row.id, observedAt: row.createdAt, tool: call.name, arguments: call.input, result, clientReceipt: call.clientReceipt };
        // Keep exact query/cursor pairs even when row details are too large.
        // The compact form is explicitly incomplete and never action authority.
        if (JSON.stringify(entry).length > 12_000) {
          const compact = compactListResult(result);
          if (!compact) continue;
          entry = { ...entry, result: compact };
        }
        if (JSON.stringify(entry).length <= 12_000) observations.push(entry);
      } catch { /* Unreadable receipts are not continuation state. */ }
    }
  }
  let selected = observations.slice(-8);
  while (JSON.stringify(selected).length > 24_000) selected = selected.slice(1);
  return JSON.stringify(selected);
}

const LIST_KEYS = new Set(["items", "rows", "results", "matches", "visits", "tasks", "sites", "stations", "records", "entries", "data"]);
const PAGE_KEYS = new Set(["ok", "status", "cursor", "nextCursor", "previousCursor", "offset", "nextOffset", "previousOffset", "limit", "hasMore", "count", "total", "totalCount", "page", "pageSize", "totalPages", "pagination", "filters", "filter", "sort", "query"]);
const REFERENCE_KEYS = new Set(["id", "name", "title", "firstName", "lastName", "company", "vehiclePlate", "plateState", "status", "siteLocationId", "gateStationId", "version", "expectedVersion"]);
/** Preserve ordered references, not blobs or a misleading partial record. */
function compactListResult(result: unknown): Record<string, unknown> | null {
  if (!result || typeof result !== "object") return null;
  const source = Array.isArray(result) ? { items: result } : result as Record<string, unknown>;
  const compact: Record<string, unknown> = {};
  const counts: Record<string, { returned: number; retained: number }> = {};
  for (const [key, value] of Object.entries(source)) {
    if (PAGE_KEYS.has(key)) {
      // Cursors and filters are never shortened or fabricated.
      if (JSON.stringify(value).length > 3000) return null;
      compact[key] = value;
    } else if (LIST_KEYS.has(key) && Array.isArray(value)) {
      const references: unknown[] = [];
      for (const item of value.slice(0, 32)) {
        const reference = item && typeof item === "object" && !Array.isArray(item)
          ? Object.fromEntries(Object.entries(item).filter(([field, scalar]) => REFERENCE_KEYS.has(field) &&
            (scalar === null || typeof scalar === "number" || typeof scalar === "boolean" || typeof scalar === "string" && scalar.length <= 500)))
          : item;
        // Stop at the first unrepresentable row so ordinal positions stay exact.
        if (reference === undefined || JSON.stringify(reference).length > 2000 ||
            JSON.stringify([...references, reference]).length > 6000) break;
        references.push(reference);
      }
      compact[key] = references;
      counts[key] = { returned: value.length, retained: references.length };
    }
  }
  if (!Object.keys(counts).length) return null;
  compact._continuation = { partialResult: true, requiresFreshReadForDetails: true, collections: counts };
  return compact;
}
