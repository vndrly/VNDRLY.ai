import type { NativeMapCircle, NativeMapLine } from "@/components/MapboxNativeMap";

/** Same overlay rules as the website Gate Map (`artifacts/vndrly/src/lib/gate-map-overlays.ts`). */
export type GateMapLocation = {
  id: string; siteId: number; linkGroupId?: string | null; active?: boolean;
  latitude?: number | null; longitude?: number | null; siteLatitude?: number | null; siteLongitude?: number | null;
  siteRadiusMeters?: number | null; topology?: { boundaryCenter?: "site"; parentGateId?: string | null } | null;
};
export type RadiusSite = { id: number; latitude: number | null; longitude: number | null; siteRadiusMeters: number | null; isActive?: boolean | null };

const valid = (latitude: unknown, longitude: unknown): latitude is number =>
  typeof latitude === "number" && typeof longitude === "number" && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
function located(gate: GateMapLocation) {
  const latitude = gate.latitude ?? gate.siteLatitude, longitude = gate.longitude ?? gate.siteLongitude;
  return valid(latitude, longitude) ? { ...gate, latitude, longitude: longitude as number } : null;
}
function haversine(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180, lat = (b.latitude - a.latitude) * rad, lng = (b.longitude - a.longitude) * rad;
  return Math.sin(lat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(lng / 2) ** 2;
}

/** One minimum spanning tree per linked group, including gates at other sites. */
export function gateMapLinkLines(gates: GateMapLocation[], brand: string): NativeMapLine[] {
  const groups = new Map<string, NonNullable<ReturnType<typeof located>>[]>();
  for (const gate of gates) { const point = located(gate); if (!point || !gate.linkGroupId) continue; const group = groups.get(gate.linkGroupId) ?? []; group.push(point); groups.set(gate.linkGroupId, group); }
  const lines: NativeMapLine[] = [];
  for (const points of groups.values()) {
    points.sort((a, b) => a.id.localeCompare(b.id)); if (points.length < 2) continue;
    const included = new Set([0]), best = points.map((point, index) => ({ from: 0, cost: index ? haversine(points[0], point) : Infinity }));
    while (included.size < points.length) {
      let next = -1;
      for (let i = 0; i < points.length; i++) if (!included.has(i) && (next < 0 || best[i].cost < best[next].cost)) next = i;
      const a = points[best[next].from], b = points[next];
      lines.push({ id: `gate-link:${[a.id, b.id].sort().join(":")}`, coordinates: [[a.latitude, a.longitude], [b.latitude, b.longitude]], color: a.active === false || b.active === false ? "#9ca3af" : brand, width: 2 });
      included.add(next);
      for (let i = 0; i < points.length; i++) { if (included.has(i)) continue; const cost = haversine(b, points[i]); if (cost < best[i].cost) best[i] = { from: next, cost }; }
    }
  }
  return lines;
}

/** An inner gate is drawn joined to the gate it sits behind. */
export function gateMapPhysicalLines(gates: GateMapLocation[], brand: string): NativeMapLine[] {
  return gates.flatMap(gate => {
    const parent = gates.find(row => row.id === gate.topology?.parentGateId);
    return parent && valid(gate.latitude, gate.longitude) && valid(parent.latitude, parent.longitude)
      ? [{ id: `physical:${gate.id}`, coordinates: [[parent.latitude as number, parent.longitude as number], [gate.latitude as number, gate.longitude as number]] as Array<[number, number]>, color: brand, width: 3 }] : [];
  });
}

/** Explicit site-centered boundaries keep physical gate pins on their own circle's edge. */
export function gateMapSiteBoundaryCircles(gates: GateMapLocation[], brand: string): NativeMapCircle[] {
  const circles: NativeMapCircle[] = [], sites = new Set<number>();
  for (const gate of gates) {
    if (gate.active === false || gate.topology?.boundaryCenter !== "site") continue;
    const center = located({ ...gate, latitude: gate.siteLatitude, longitude: gate.siteLongitude }), point = located(gate);
    if (!center || !point || gate.latitude == null || gate.longitude == null) continue;
    if (!sites.has(gate.siteId) && typeof gate.siteRadiusMeters === "number" && Number.isFinite(gate.siteRadiusMeters) && gate.siteRadiusMeters > 0) {
      sites.add(gate.siteId); circles.push({ id: `site-boundary:${gate.siteId}`, latitude: center.latitude, longitude: center.longitude, radiusMeters: gate.siteRadiusMeters, color: brand, opacity: 0.025 });
    }
    const radiusMeters = 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, haversine(center, point)))));
    if (radiusMeters > 0) circles.push({ id: `gate-boundary:${gate.id}`, latitude: center.latitude, longitude: center.longitude, radiusMeters, color: brand, opacity: 0.045 });
  }
  return circles;
}

/** The "Site Locations" layer: every authorized site's saved radius, once per site. */
export function siteRadiusCircles(sites: RadiusSite[]): NativeMapCircle[] {
  return [...new Map(sites.map(site => [site.id, site])).values()].flatMap(site =>
    site.isActive !== false && valid(site.latitude, site.longitude) && typeof site.siteRadiusMeters === "number" && Number.isFinite(site.siteRadiusMeters) && site.siteRadiusMeters > 0
      ? [{ id: `site-radius:${site.id}`, latitude: site.latitude as number, longitude: site.longitude as number, radiusMeters: site.siteRadiusMeters, color: "#38bdf8", opacity: 0.12 }] : []);
}
