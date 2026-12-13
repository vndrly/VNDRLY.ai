import type { GateRecognition } from "@workspace/plate-state";
import { gateReviewReasons } from "@workspace/gate-booth";
import { apiFetch } from "./api";
import type { AssignedGateSitesResponse } from "./gate-default-site";
import type { ActiveVisit, SiteContext } from "./guest";
import type { PlateStateCode } from "@workspace/plate-state";
import { parseDurationMinutes } from "./visitorCheckin";

export type GatekeeperVisitInput = {
  ctx: SiteContext;
  /** Legacy caller compatibility; Gate host is derived from the selected site's partner. */
  hostKey?: string;
  firstName: string;
  lastName: string;
  company: string;
  vehiclePlate: string;
  plateState: PlateStateCode | null;
  purpose: string;
  notes?: string;
  durationStr: string;
  platePhotoUrl?: string;
  vehiclePhotoUrl?: string;
  gateCapture?: { images: { objectPath: string; originalPath: string; kind: "plate" | "vehicle" | "crop"; capturedAt: string }[]; arrivalRunId?: string };
  coordinates?: { latitude: number; longitude: number } | null;
  gateStationId?: string;
  destinationId?: string;
  destinationGateId?: string;
};

export type GatekeeperSubmitResult =
  | { ok: true; visitId: number; /** What the server flagged the saved entry for. */ flags?: string[] }
  | {
      ok: false;
      reason: "location-denied";
    };

export type PreferredPlateStatesResponse = {
  preferred: PlateStateCode[];
};

type GateVisitScope = { siteLocationId?: number; gateStationId?: string };
function visitScopeQuery(scope:GateVisitScope = {}) {
  const query=new URLSearchParams();
  // A gate's server scope includes its authorized parallel entrances.
  if(scope.gateStationId)query.set("gateStationId",scope.gateStationId);
  else if(scope.siteLocationId)query.set("siteLocationId",String(scope.siteLocationId));
  return query;
}
export async function fetchGatekeeperVisits(scope?:GateVisitScope): Promise<ActiveVisit[]> {
  const query=visitScopeQuery(scope);query.set("activeOnly","true");query.set("limit","1000");
  return apiFetch<Array<ActiveVisit & { checkOutTime?: string | null }>>(
    `/api/visits?${query}`,
  );
}

export async function fetchAssignedGateSites(): Promise<AssignedGateSitesResponse> {
  return apiFetch("/api/visits/gate/assigned-sites");
}

export async function fetchPreferredPlateStates(
  siteId: number,
  siteCode?: string,
): Promise<PreferredPlateStatesResponse> {
  const proof = siteCode ? `?siteCode=${encodeURIComponent(siteCode)}` : "";
  return apiFetch(`/api/visits/sites/${siteId}/preferred-plate-states${proof}`);
}

export async function fetchGatekeeperHistory(
  fromIso: string,
): Promise<ActiveVisit[]> {
  return fetchVisitPages(`from=${encodeURIComponent(fromIso)}`);
}

export async function fetchGatekeeperRecentVisits(scope?:GateVisitScope): Promise<ActiveVisit[]> {
  const query=visitScopeQuery(scope);
  query.set("from",new Date(Date.now()-7*86_400_000).toISOString());
  query.set("to",new Date().toISOString());
  return fetchVisitPages(query.toString());
}

async function fetchVisitPages(prefix: string): Promise<ActiveVisit[]> {
  const rows: ActiveVisit[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const query = [prefix, `limit=${pageSize}`, `offset=${offset}`]
      .filter(Boolean)
      .join("&");
    const page = await apiFetch<ActiveVisit[]>(`/api/visits?${query}`);
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export type PlateOcrCandidate = GateRecognition & {
  plate: string | null;
  state: PlateStateCode | null;
  plateConfidence: number | null;
  stateConfidence: number | null;
};

export async function readGatePlate(
  objectPath: string,
  mode: "plate" | "vehicle" = "plate",
): Promise<PlateOcrCandidate> {
  return apiFetch<PlateOcrCandidate>("/api/visits/gate/read-plate", {
    method: "POST",
    body: JSON.stringify({ objectPath, mode }),
  });
}

export async function deleteGateEvidence(
  objectPath: string | null,
): Promise<void> {
  if (!objectPath) return;
  await apiFetch("/api/storage/uploads", {
    method: "DELETE",
    body: JSON.stringify({ objectPath }),
  });
}

export async function gatekeeperCheckOut(
  visitId: number,
  notes?: string,
  evidence?: { coordinates?: { latitude: number; longitude: number } | null; gateStationId?: string; gateCapture?: GatekeeperVisitInput["gateCapture"] },
): Promise<void> {
  // Use the device observation already available on the operator's screen.
  // Waiting for a new fix must never prevent recording a gate crossing.
  await apiFetch(`/api/visits/gate/${visitId}/check-out`, {
    method: "POST",
    body: JSON.stringify({ latitude: evidence?.coordinates?.latitude, longitude: evidence?.coordinates?.longitude, gateStationId: evidence?.gateStationId, gateCapture:evidence?.gateCapture, notes }),
  });
}

export async function gateAdmit(visitId: number): Promise<void> {
  await apiFetch(`/api/visits/gate/${visitId}/admit`, { method: "POST" });
}

export async function submitGatekeeperVisit(
  input: GatekeeperVisitInput,
): Promise<GatekeeperSubmitResult> {
  // A crossing is recorded with whatever is known. The server flags what is missing; nothing is held here.
  const res = await apiFetch<{ id: number; conflictReason?: string | null }>("/api/visits/gate/check-in", {
    method: "POST",
    body: JSON.stringify({
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      company: input.company.trim() || undefined,
      siteLocationId: input.ctx.site.id,
      vehiclePlate: input.vehiclePlate.trim() || undefined,
      plateState: input.plateState ?? undefined,
      purpose: input.purpose.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      expectedDurationMinutes: parseDurationMinutes(input.durationStr),
      ...(input.platePhotoUrl ? { platePhotoUrl: input.platePhotoUrl } : {}),
      ...(input.gateCapture ? { gateCapture: input.gateCapture } : {}),
      ...(input.vehiclePhotoUrl
        ? { vehiclePhotoUrl: input.vehiclePhotoUrl }
        : {}),
      latitude: input.coordinates?.latitude,
      longitude: input.coordinates?.longitude,
      gateStationId: input.gateStationId,
      destinationId: input.destinationId,
      destinationGateId: input.destinationGateId,
    }),
  });
  const flags = gateReviewReasons(res);
  return { ok: true, visitId: res.id, ...(flags.length ? { flags } : {}) };
}

export async function observeGateCrossing(input: {
  siteLocationId: number;
  direction: "entry" | "exit";
  source: "camera" | "gatekeeper" | "geofence" | "driver";
  observedAt: string;
  plate?: string;
  plateState?: string;
}): Promise<ActiveVisit> {
  return apiFetch("/api/visits/gate/observations", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function reconcileGateVisit(
  visitId: number,
  input: {
    firstName: string;
    lastName: string;
    company: string;
    plate?: string;
    plateState?: string;
    overrideReason?: string;
  },
): Promise<ActiveVisit> {
  return apiFetch("/api/visits/gate/" + visitId + "/reconcile", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
