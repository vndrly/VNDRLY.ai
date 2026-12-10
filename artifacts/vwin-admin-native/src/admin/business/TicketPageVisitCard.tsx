import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { openExternal, saveFile, useAdmin } from "../../shared/context";
import { useCachedRemote } from "../../shared/data";
import { Card, Icon, Notice } from "../../shared/ui";
import { utf8Base64 } from "./model";
import { VwinPill } from "./vwinControls";

type VisitPerson = {
  key: string;
  role: string;
  employeeId: number;
  employeeName: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  onSiteMinutes: number | null;
  travelMinutes: number | null;
  checkInLatitude: number | null;
  checkInLongitude: number | null;
  checkInDistanceMeters: number | null;
  insideGeofence: boolean | null;
  replayDate: string | null;
};
type MapLocation = { id: string; name: string; latitude: number; longitude: number; recordedAt: string };
type VisitSummary = {
  finished?: boolean;
  trackingNumber?: string;
  status?: string;
  lifecycleState?: string | null;
  site: { name: string | null; latitude: number; longitude: number; siteRadiusMeters?: number } | null;
  timeline: { enRouteAt: string | null; arrivedAt: string | null; checkInTime: string | null; checkOutTime: string | null };
  route: { id: number; latitude: number; longitude: number; recordedAt: string }[];
  people: VisitPerson[];
  personLocations?: MapLocation[];
  equipment?: MapLocation[];
  totals: { peopleCount: number; onSiteCount?: number; totalOnSiteMinutes: number };
  roadDistance?: { originName: string | null; miles: number | null; reason: string | null };
  roadRoute?: { origin: { name: string; latitude: number; longitude: number } | null; coordinates: [number, number][] };
};

function minutes(value: number | null | undefined) {
  if (value == null) return "—";
  if (value < 60) return `${value} min`;
  return `${Math.floor(value / 60)}h ${value % 60}m`;
}

function when(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : value;
}

function gpsCsv(points: { latitude: number; longitude: number; recordedAt: string }[]) {
  const valid = points.filter((point) =>
    Number.isFinite(point.latitude) && point.latitude >= -90 && point.latitude <= 90 &&
    Number.isFinite(point.longitude) && point.longitude >= -180 && point.longitude <= 180,
  );
  const sorted = valid.slice().sort((left, right) => Date.parse(left.recordedAt) - Date.parse(right.recordedAt));
  const rows = ["point,recordedAt,latitude,longitude", ...sorted.map((point, index) => {
    const time = Date.parse(point.recordedAt);
    return `${index + 1},${Number.isFinite(time) ? new Date(time).toISOString() : ""},${point.latitude},${point.longitude}`;
  })];
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

export default function TicketPageVisitCard({ id }: { id: number }) {
  const { api, navigate } = useAdmin();
  const summary = useCachedRemote<VisitSummary>(`ticket-visit:${id}`, () => api.get(`/api/tickets/${id}/site-visit-summary`));
  const [selected, setSelected] = useState<string | null>(null);
  const [exportError, setExportError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => void summary.reload(), 30000);
    return () => clearInterval(timer);
  }, [summary.reload]);
  if (!Number.isInteger(id) || id < 1) return <Notice>This ticket link is not valid.</Notice>;
  const data = summary.data;
  const people = Array.isArray(data?.people) ? data.people : [];
  const route = Array.isArray(data?.route) ? data.route : [];
  async function exportTimeline() {
    try {
      await saveFile(`V-${String(id).padStart(8, "0")}-gps-timeline.csv`, utf8Base64(gpsCsv(route)), "text/csv");
      setExportError("");
    } catch {
      setExportError("The GPS timeline could not be saved.");
    }
  }
  const road = data?.roadDistance;
  const roadNote = [
    road?.originName || "Company/yard location not configured",
    road?.reason === "route_unavailable" ? "Route unavailable" : "",
    road?.reason === "missing_site" ? "Site coordinates missing" : "",
  ].filter(Boolean).join(" · ");
  return (
    <Card
      title="Site visit summary"
      icon="map-pin"
      testID="card-site-visit-summary"
      style={styles.card}
      actions={<VwinPill disabled={!route.length} onPress={() => void exportTimeline()}>Export CSV</VwinPill>}
    >
      {summary.error && !data ? <Notice>{summary.error}</Notice> : null}
      <View style={styles.stats} testID="ticket-map-stats">
        <Stat label={data?.finished ? "People on ticket" : "On site"} value={data ? String(data.finished ? data.totals?.peopleCount ?? 0 : data.totals?.onSiteCount ?? 0) : "—"} />
        <Stat label="Combined time on site" value={data ? minutes(data.totals?.totalOnSiteMinutes) : "—"} />
        <Stat label="Road miles to ticket site" value={road?.miles != null ? `${road.miles.toLocaleString()} mi` : "—"} note={data ? roadNote : ""} />
      </View>
      {data ? <VisitMap data={data} /> : <View style={[styles.mapFrame, { borderColor: "#20b8cd" }]} />}
      <View style={styles.people}>
        <Text style={styles.peopleTitle}>People on this ticket</Text>
        {!data ? <Text style={styles.muted}>—</Text> : people.length === 0 ? <Text style={styles.muted}>No check-ins recorded for this ticket yet.</Text> : people.map((row) => {
          const active = selected === row.key;
          return (
            <View key={row.key} style={styles.person}>
              <Pressable accessibilityRole="button" testID={`site-visit-person-${row.employeeId}`} onPress={() => setSelected(active ? null : row.key)}>
                <View style={styles.personLine}>
                  <Text style={styles.personName}>{row.employeeName}</Text>
                  <Text style={styles.role}>{row.role === "lead" ? "Lead" : "Crew"}</Text>
                  {row.insideGeofence === true ? <Icon name="circle-check" size={16} color="#34c27d" /> : null}
                  {row.insideGeofence === false ? <Icon name="alert-triangle" size={16} color="#fbbf24" /> : null}
                </View>
                <Text style={styles.muted}>{`${minutes(row.onSiteMinutes)} · ${when(row.checkInAt)}${row.checkOutAt ? ` → ${when(row.checkOutAt)}` : data.finished ? "" : " · live"}`}</Text>
              </Pressable>
              {active ? (
                <View style={styles.personDetail}>
                  {row.travelMinutes != null ? <Text style={styles.muted}>{`Travel: ${minutes(row.travelMinutes)}`}</Text> : null}
                  {row.checkInDistanceMeters != null ? <Text style={styles.muted}>{`${row.checkInDistanceMeters} m from site at check-in`}</Text> : null}
                  <View style={styles.pills}>
                    {row.replayDate ? <VwinPill onPress={() => navigate(`/mapping/crew/${row.employeeId}?date=${row.replayDate}`)}>Route replay</VwinPill> : null}
                    {row.checkInLatitude != null && row.checkInLongitude != null ? (
                      <VwinPill onPress={() => void openExternal(`https://www.google.com/maps/search/?api=1&query=${row.checkInLatitude},${row.checkInLongitude}`)}>Check-in on map</VwinPill>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {data?.timeline?.enRouteAt ? (
        <View style={styles.timeline}>
          <Text style={styles.muted}>{`En route: ${when(data.timeline.enRouteAt)}`}</Text>
          <Text style={styles.muted}>{`Arrived: ${when(data.timeline.arrivedAt)}`}</Text>
          <Text style={styles.muted}>{`Checked in: ${when(data.timeline.checkInTime)}`}</Text>
          <Text style={styles.muted}>{`Checked out: ${when(data.timeline.checkOutTime)}`}</Text>
        </View>
      ) : null}
      {exportError ? <Notice>{exportError}</Notice> : null}
    </Card>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  const { brand } = useAdmin();
  return (
    <View style={[styles.stat, { borderColor: brand.primary }]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {note ? <Text style={styles.statLabel}>{note}</Text> : null}
    </View>
  );
}

function VisitMap({ data }: { data: VisitSummary }) {
  const { api, brand } = useAdmin();
  const config = useCachedRemote<{ mapboxAccessToken?: string }>("ticket-map-config", () => api.get("/api/public-config"));
  const hole = useRef<View>(null);
  const last = useRef("");
  const token = config.data?.mapboxAccessToken ?? "";
  const drive = (data.roadRoute?.coordinates ?? []).filter((pair) => pair.length === 2 && pair.every((value) => Number.isFinite(value)));
  const payload = {
    brand: brand.primary,
    token,
    finished: !!data.finished,
    trackingNumber: data.trackingNumber ?? "",
    status: data.status ?? "",
    lifecycleState: data.lifecycleState ?? "",
    miles: data.roadDistance?.miles ?? null,
    originName: data.roadDistance?.originName ?? data.roadRoute?.origin?.name ?? "",
    site: data.site,
    origin: data.roadRoute?.origin ?? null,
    drive,
    people: data.personLocations ?? [],
    equipment: data.equipment ?? [],
  };
  const signature = JSON.stringify(payload);
  useEffect(() => {
    let alive = true;
    const send = (visible: boolean, rect?: { x: number; y: number; width: number; height: number }) => {
      const body = { visible, x: rect?.x ?? 0, y: rect?.y ?? 0, width: rect?.width ?? 0, height: rect?.height ?? 0, ...payload };
      const key = JSON.stringify(body);
      if (visible && key === last.current) return;
      last.current = visible ? key : "";
      void api.request("POST", "/api/vwin/ticket-map", body);
    };
    const tick = () => {
      if (!alive) return;
      const node = hole.current as (View & { measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void }) | null;
      if (token && node && typeof node.measureInWindow === "function") {
        node.measureInWindow((x, y, width, height) => { if (alive) send(width > 2 && height > 2, { x, y, width, height }); });
      }
    };
    const timer = setInterval(tick, 250);
    tick();
    return () => { alive = false; clearInterval(timer); };
  }, [api, signature, token]);
  useEffect(() => () => { void api.request("POST", "/api/vwin/ticket-map", { visible: false, x: 0, y: 0, width: 0, height: 0 }); }, [api]);
  return (
    <View style={styles.mapBlock}>
      {!data.site && !data.roadRoute?.origin ? <Text style={styles.muted}>No recorded work GPS or configured site coordinates.</Text> : null}
      {!token && !config.loading ? <Notice>Map configuration could not be loaded.</Notice> : null}
      <View style={[styles.mapFrame, { borderColor: brand.primary }]}>
        <View ref={hole} collapsable={false} style={styles.mapHole} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, overflow: "hidden", borderRadius: 14 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: { flexGrow: 1, flexBasis: 140, minWidth: 0, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 1, borderRadius: 12, backgroundColor: "rgba(39,70,95,0.5)" },
  statLabel: { color: "#bdc7d2", fontSize: 11, lineHeight: 16 },
  statValue: { color: "#ececec", fontSize: 14, lineHeight: 20, fontWeight: "700" },
  mapBlock: { marginTop: 12, gap: 8 },
  mapFrame: { height: 284, borderWidth: 2, borderRadius: 12, overflow: "hidden", backgroundColor: "#203247" },
  mapHole: { flex: 1, margin: 0 },
  people: { marginTop: 12, borderWidth: 1, borderColor: "#ffffff38", borderRadius: 12, overflow: "hidden" },
  peopleTitle: { paddingHorizontal: 10, paddingVertical: 8, color: "#c4cdd7", fontSize: 13, fontWeight: "600", borderBottomWidth: 1, borderBottomColor: "#ffffff26" },
  person: { paddingHorizontal: 10, paddingVertical: 8, gap: 2, borderBottomWidth: 1, borderBottomColor: "#ffffff26" },
  personLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  personName: { color: "#ececec", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  role: { color: "#bdc7d2", fontSize: 10, letterSpacing: 0.6, textTransform: "uppercase" },
  personDetail: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#ffffff26", gap: 6 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  timeline: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 8 },
  muted: { color: "#bdc7d2", fontSize: 13, lineHeight: 18 },
});
