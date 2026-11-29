export interface ChangeOverFact {
  id: string;
  text: string;
}
export interface ChangeOverSnapshot {
  linkedHandoffs?: {stationId:string;siteId:number;gateName:string;siteName:string;id:string;notes:string;createdAt:string;operatorName:string}[];
  linkedScope?: {siteIds:number[];name:string|null;groupId:string|null;stationIds?:string[];includeUnassigned?:boolean};
  generatedAt: string;
  startedAt: string;
  revision: string;
  coverage: string;
  metrics: {
    checkIns: number;
    checkOuts: number;
    onSiteVisitorRecords: number;
    onSiteEmployeeRecords: number;
    onSiteVehicles: number;
    pendingAdmission: number;
  };
  outstanding: {
    siteId?: number;
    entryGateId?: string | null;
    exitGateId?: string | null;
    id: string;
    kind: string;
    name: string;
    company: string | null;
    plate: string | null;
    checkIn: string;
    notes: string | null;
  }[];
  /** Current source records and matching counter memberships; older saved handoffs omit these. */
  records?: (ChangeOverSnapshot["outstanding"][number] & { checkOut: string | null })[];
  metricRecordIds?: Partial<Record<keyof ChangeOverSnapshot["metrics"], string[]>>;
  exceptions: { sourceId: string; code: string; text: string }[];
  openItems: { id: string; text: string; status: string; resolution?: string }[];
  taskItems?: { id: string; text: string; status: string; resolution?: string }[];
  facts: ChangeOverFact[];
}
export interface ChangeOverPreparation {
  id: string;
  notes: string;
  snapshot: ChangeOverSnapshot;
  summary: { source: string; facts: ChangeOverFact[]; signature?: { userId:number; name:string; signedAt:string; contentHash:string } };
  created_at: string;
}
export interface ChangeOverState {
  releasedWatch?: { id: string; operator_id: number; operator_name: string; started_at: string } | null;
  coverageUnconfirmed?: boolean;
  station: { id: string; name: string; site_id: number };
  site: { id: number; name: string };
  supervisor: boolean;
  shift: {
    id: string;
    operator_id: number;
    operator_name: string;
    started_at: string;
    preparation_id: string | null;
  } | null;
  preparation: ChangeOverPreparation | null;
  snapshot: ChangeOverSnapshot | null;
  stale: boolean;
  items: { id: string; text: string; status: string }[];
}
export interface ShiftNote extends ChangeOverPreparation {
  station_name?:string;
  filed_at?: string;
  outgoing_user_id?: number;
  site_id?: number;
  viewed_at?: string | null;
  acknowledged_at: string;
  outgoing_name: string;
  incoming_name: string;
  started_at: string;
  ended_at: string;
}
export interface ShiftNotesResponse {
  rows: ShiftNote[];
  nextBefore: string | null;
  nextBeforeId?: string | null;
  actions: {
    id: string;
    actor_name: string;
    text: string;
    kind: string;
    created_at: string;
  }[];
  retention: string;
}
export interface IncomingHandoffAuth {
  proof: string;
  incoming: { id: number; displayName: string };
  expiresInSeconds: number;
}
export function mayTransferHandoff(input: {
  online: boolean;
  acknowledged: boolean;
  proof: string;
  reviewedRevision: string;
  currentRevision: string;
  stale: boolean;
}) {
  return (
    input.online &&
    input.acknowledged &&
    Boolean(input.proof) &&
    Boolean(input.reviewedRevision) &&
    input.reviewedRevision === input.currentRevision &&
    !input.stale
  );
}

/** The Gate Dashboard "All gates" totals: linked gates count once, record IDs are de-duplicated. */
export function aggregateGateSnapshots(states: ChangeOverState[]): ChangeOverSnapshot | null {
  if (!states.length || states.some(state => !state.snapshot)) return null;
  if (states.length === 1) return states[0].snapshot;
  const groups = new Map<string, ChangeOverSnapshot>();
  for (const state of states) {
    const snapshot = state.snapshot!;
    const key = snapshot.linkedScope?.groupId ?? `site:${state.site.id}`;
    if (!groups.has(key) || snapshot.generatedAt > groups.get(key)!.generatedAt) groups.set(key, snapshot);
  }
  const snapshots = [...groups.values()], first = snapshots[0];
  const keys = Object.keys(first.metrics) as (keyof ChangeOverSnapshot["metrics"])[];
  const ids = Object.fromEntries(keys.map(key => [key, [...new Set(snapshots.flatMap(s => s.metricRecordIds?.[key] ?? []))]]));
  return { ...first, linkedScope: undefined,
    generatedAt: snapshots.map(s => s.generatedAt).sort()[0],
    metrics: Object.fromEntries(keys.map(key => [key, snapshots.every(s => s.metricRecordIds?.[key] !== undefined)
      ? ids[key].length : snapshots.reduce((n,s) => n+s.metrics[key],0)])) as ChangeOverSnapshot["metrics"],
    metricRecordIds: Object.fromEntries(keys.filter(key => snapshots.every(s => s.metricRecordIds?.[key] !== undefined)).map(key => [key, ids[key]])),
    records: [...new Map(snapshots.flatMap(s => s.records ?? []).map(r => [r.id,r])).values()],
    outstanding: [...new Map(snapshots.flatMap(s => s.outstanding).map(r => [r.id,r])).values()],
    exceptions: [...new Map(snapshots.flatMap(s => s.exceptions).map(r => [`${r.sourceId}:${r.code}`,r])).values()],
  };
}
