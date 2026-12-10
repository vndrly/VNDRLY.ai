import { useTicketReadSync } from "./ticketPolling";
import React, { useEffect, useRef, useState } from "react";
import { Text, View, Image, Pressable, StyleSheet } from "react-native";
import {
  useAdmin,
  secureStore,
  createOperationId,
  saveFile,
  openExternal,
} from "../../shared/context";
import { WebsiteTicketMap } from "../../shared/host-chrome";
import { useRemote } from "../../shared/data";
import {
  Card,
  Subcard,
  Row,
  Grid,
  TextLine,
  Select,
  Button,
  Notice,
  Empty,
  Loading,
  Logo,
  Metric,
  Field,
  Check,
  formatDate,
  formatMoney,
} from "../../shared/ui";
import {
  buildTicketProofPacket,
  fieldProofPacket,
} from "../../../../../artifacts/vndrly/src/lib/proof-packet";
import {
  finalizeTicketLaborAttempt,
  TicketLaborFinalizationInputSchema,
  type TicketLaborFinalizationInput,
} from "../../../../../lib/api-zod/src/ticket-labor-finalization";
import { buildGpsTimelineCsv } from "../../../../../artifacts/vndrly/src/lib/gps-timeline-csv";
import { list, RecordData, friendlyError, options, utf8Base64 } from "./model";
export function TicketProof({
  ticket,
  lines,
  notes,
  history,
  historyError,
  revision,
  onRevision,
  onSaved,
}: {
  ticket: RecordData;
  lines: RecordData[];
  notes: RecordData[];
  history?: RecordData;
  historyError: string | null;
  revision: number | null;
  onRevision: (value: number) => void;
  onSaved: () => Promise<void>;
}) {
  const { identity } = useAdmin();
  const packet = buildTicketProofPacket(ticket, lines, notes),
    summary =
      identity.role === "field_employee"
        ? fieldProofPacket(packet, ticket.status)
        : packet;
  const selected = list(history, "submissions").find(
    (row) => row.revision === (revision ?? history?.revision),
  );
  const [records, setRecords] = useState(false);
  return (
    <Card
      title={
        identity.role === "field_employee"
          ? "Field Proof Packet"
          : "Proof-to-Pay Packet"
      }
      icon="shield-check"
      testID="ticket-proof-packet"
    >
      <Text style={styles.body}>
        {summary.status === "complete"
          ? "Core evidence is captured for ticket review, invoice defense, and payment history."
          : "Evidence is still missing before this ticket is fully defensible."}
      </Text>
      <TextLine
        label="Evidence complete"
        value={`${summary.completedCount} of ${summary.totalCount}`}
      />
      <Grid columns={3}>
        {summary.sections.map((section) => (
          <Subcard key={section.id} title={section.label}>
            <Text style={styles.body}>
              {section.complete ? "✓ Complete" : "○ Needed"}
            </Text>
            <Text style={styles.muted}>{section.detail}</Text>
          </Subcard>
        ))}
      </Grid>
      {!!summary.missingEvidence.length && (
        <Notice kind="warning">
          Missing: {summary.missingEvidence.join(", ")}
        </Notice>
      )}
      <LaborFinalize ticket={ticket} onSaved={onSaved} />
      {historyError && (
        <Notice kind="error">
          Unable to load submitted proof. Reload before reviewing.
        </Notice>
      )}
      {history && (
        <Subcard title={`Submitted Proof Sheet · Ticket #${ticket.id}`}>
          <TextLine
            label="Job"
            value={selected?.jobId ? `#${selected.jobId}` : "—"}
          />
          <TextLine label="AFE" value={selected?.afe || "Not assigned"} />
          <Select
            label="Submission revision"
            value={String(revision ?? history.revision)}
            options={list(history, "submissions").map((row) => ({
              value: String(row.revision),
              label: `${row.revision}${row.revision === history.approvedRevision ? " · Approved" : ""}`,
            }))}
            onChangeValue={(value) => onRevision(Number(value))}
          />
          {selected ? (
            <>
              <Text style={styles.muted}>
                Submitted {formatDate(selected.submittedAt)}. Saved evidence for
                this revision. Only the latest revision ({history.revision}) can
                be reviewed.
              </Text>
              {selected.job?.scope_snapshot?.scope && (
                <Text style={styles.body}>
                  {selected.job.scope_snapshot.scope}
                </Text>
              )}
              {selected.ticket?.notes && (
                <Text style={styles.body}>{selected.ticket.notes}</Text>
              )}
              {list(selected, "lineItems").map((row, index) => (
                <TextLine
                  key={row.id ?? index}
                  label={row.description}
                  value={`${row.precise_quantity ?? row.quantity} × ${row.precise_unit_price ?? row.unit_price}`}
                />
              ))}
              {list(selected, "notes").map((row, index) => (
                <EvidenceNote key={row.id ?? index} row={row} />
              ))}
              <TextLine
                label="Captured records"
                value={`${list(selected, "checkIns").length} crew sessions · ${list(selected, "gps").length} recorded location points${selected.gate ? " · Gate coverage included" : ""}`}
              />
              <Button onPress={() => setRecords(!records)}>
                {records
                  ? "Hide saved work and coverage"
                  : "View saved work and coverage records"}
              </Button>
              {records && (
                <>
                  {list(selected, "checkIns").map((row, index) => (
                    <TextLine
                      key={row.id ?? index}
                      label={`Crew #${row.employee_id}`}
                      value={`${formatDate(row.check_in_at)} to ${formatDate(row.check_out_at)}`}
                    />
                  ))}
                  {list(selected.gate?.period, "days").map((row) => (
                    <TextLine
                      key={row.day}
                      label={row.day}
                      value={`${(Number(row.staffedMilliseconds) / 3600000).toFixed(2)} hours covered · ${formatMoney(Number(row.chargeCents) / 100)}${row.hasCoverageGap ? " · Coverage gap acknowledged" : ""}`}
                    />
                  ))}
                  {list(selected, "gps").map((row, index) => (
                    <TextLine
                      key={row.id ?? index}
                      label={formatDate(row.recorded_at)}
                      value={`${row.latitude}, ${row.longitude}`}
                    />
                  ))}
                </>
              )}
              <TextLine label="Proof reference" value={selected.digest} />
            </>
          ) : (
            <Empty>
              Proof sheet will be saved when this ticket is submitted.
            </Empty>
          )}
        </Subcard>
      )}
      <GateEvidence ticketId={ticket.id} />
    </Card>
  );
}
function EvidenceNote({ row }: { row: RecordData }) {
  const { downloadFile } = useAdmin();
  const photo =
    typeof row.content === "string" && row.content.startsWith("[photo] ")
      ? row.content.slice(8).trim()
      : null;
  const attachments = [
    ...(row.attachments ?? []),
    ...(photo ? [photo] : []),
  ].filter(
    (url: unknown): url is string =>
      typeof url === "string" &&
      (/^https:\/\//i.test(url) || /^\/(?!\/)/.test(url)),
  );
  return (
    <Subcard>
      <Text style={styles.body}>{photo ? "Field photo" : row.content}</Text>
      {attachments.map((url, index) => (
        <Button
          key={url}
          onPress={() =>
            void downloadFile(url, `ticket-evidence-${row.id ?? index}`)
          }
        >
          Attachment {index + 1}
        </Button>
      ))}
    </Subcard>
  );
}
function GateEvidence({ ticketId }: { ticketId: number }) {
  const { api, contextKey, downloadFile } = useAdmin();
  const query = useRemote<RecordData>(
    `gate-proof:${contextKey}:${ticketId}`,
    () => api.get(`/api/tickets/${ticketId}/gate-proof`),
  );
  useTicketReadSync([query]);
  return (
    <Subcard title="Gate Proof">
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <Notice kind="error">Gate proof is unavailable.</Notice>
      ) : !list(query.data, "visits").length ? (
        <Empty>No Gate visit evidence recorded.</Empty>
      ) : (
        list(query.data, "visits").map((visit) => (
          <Subcard
            key={visit.id}
            title={`${visit.siteName} / ${visit.gateName || "Gate not recorded"}`}
          >
            <TextLine
              label="Entry"
              value={
                visit.admissionStatus === "pending"
                  ? "Not recorded"
                  : formatDate(visit.checkInTime)
              }
            />
            <TextLine label="Exit" value={formatDate(visit.checkOutTime)} />
            {!list(visit.capture, "images").some(
              (row) => row.phase === "entry",
            ) && <Notice kind="warning">Entry photo not recorded.</Notice>}
            {!list(visit.capture, "images").some(
              (row) => row.phase === "exit",
            ) && <Notice kind="warning">Exit photo not recorded.</Notice>}
            <Row>
              {list(visit.capture, "images").map((image) => (
                <Subcard key={image.objectPath}>
                  <Logo
                    uri={"/api/storage" + image.objectPath}
                    width={160}
                    height={128}
                  />
                  <Button
                    onPress={() =>
                      void downloadFile(
                        "/api/storage" + image.originalPath,
                        `gate-proof-${visit.id}-${image.phase}`,
                      )
                    }
                  >
                    {image.phase === "entry"
                      ? "Entry"
                      : image.phase === "exit"
                        ? "Exit"
                        : "Unclassified"}{" "}
                    · Original
                  </Button>
                </Subcard>
              ))}
            </Row>
          </Subcard>
        ))
      )}
    </Subcard>
  );
}
function LaborFinalize({
  ticket,
  onSaved,
}: {
  ticket: RecordData;
  onSaved: () => Promise<void>;
}) {
  const { api, identity, contextKey, recoveryKey } = useAdmin();
  const storageKey = `${recoveryKey}:finalize-labor:${ticket.id}`;
  const [attempt, setAttempt] = useState<TicketLaborFinalizationInput | null>(
      null,
    ),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [conflict, setConflict] = useState<string | null>(null);
  const lock = useRef(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    void secureStore.get(storageKey).then((raw) => {
      if (raw && alive.current) {
        const value = TicketLaborFinalizationInputSchema.safeParse(
          JSON.parse(raw),
        );
        if (value.success) setAttempt(value.data);
        else
          setMessage(
            "The saved finalization request could not be verified. No write was sent.",
          );
      }
    });
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (conflict && String(ticket.updatedAt) !== conflict) {
      setConflict(null);
      setReview(false);
    }
  }, [ticket.updatedAt]);
  useTicketReadSync([], busy || review || !!attempt);
  if (!ticket.viewerCanFinalizeLabor && !attempt && !message) return null;
  async function finalize() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    let posted = false,
      journaled = false;
    try {
      const command =
        attempt ??
        TicketLaborFinalizationInputSchema.parse({
          operationId: await createOperationId(),
          expectedUpdatedAt: String(ticket.updatedAt),
        });
      await secureStore.set(storageKey, JSON.stringify(command));
      journaled = true;
      setAttempt(command);
      await finalizeTicketLaborAttempt(
        ticket.id,
        identity.userId,
        command,
        async (path, body) => {
          if (body) posted = true;
          return body ? api.post("/api" + path, body) : api.get("/api" + path);
        },
        () => alive.current,
      );
      if (!alive.current) return;
      await secureStore.remove(storageKey);
      setAttempt(null);
      setReview(false);
      setMessage("Recorded labor totals saved and frozen.");
      await onSaved();
    } catch (e) {
      if (!alive.current) return;
      if (journaled && posted && [400, 409].includes((e as any).status)) {
        await secureStore.remove(storageKey);
        setAttempt(null);
        setReview(false);
        setConflict(String(ticket.updatedAt));
        setMessage(
          "The ticket changed. Refresh and review before trying again.",
        );
        await onSaved();
      } else
        setMessage(
          journaled
            ? "Result unresolved. Check the same request before retrying."
            : "Could not save the request. No change was sent.",
        );
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return (
    <Subcard title="Finalize Recorded Labor">
      <Text style={styles.body}>
        Freeze recorded labor totals for accounting review. This does not submit
        the ticket or verify physical work.
      </Text>
      {!!message && <Notice kind="info">{message}</Notice>}
      {attempt ? (
        <Button busy={busy} onPress={() => void finalize()}>
          Check Saved Request
        </Button>
      ) : (
        ticket.viewerCanFinalizeLabor &&
        !conflict && (
          <Button
            busy={busy}
            onPress={() => (review ? void finalize() : setReview(true))}
          >
            {review ? "Confirm Freeze" : "Finalize Recorded Labor"}
          </Button>
        )
      )}
    </Subcard>
  );
}
export function TicketVisits({ ticketId }: { ticketId: number }) {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData>(
    `site-visits:${contextKey}:${ticketId}`,
    () => api.get(`/api/tickets/${ticketId}/site-visit-summary`),
  );
  const [selected, setSelected] = useState<string | null>(null),
    [routeOpen, setRouteOpen] = useState(false);
  const data = query.data;
  useTicketReadSync([query]);
  return (
    <Card
      title="Site Visit Summary"
      icon="map-pin"
      subtitle="Work location, combined worker time, and recorded people and equipment positions."
      testID="ticket-visit-summary"
      actions={
        <Button
          disabled={!list(data, "route").length}
          onPress={() =>
            void saveFile(
              `ticket-${ticketId}-gps-timeline.csv`,
              utf8Base64(
                buildGpsTimelineCsv(
                  list(data, "route")
                    .filter(
                      (point) =>
                        typeof point.latitude === "number" &&
                        Number.isFinite(point.latitude) &&
                        Math.abs(point.latitude) <= 90 &&
                        typeof point.longitude === "number" &&
                        Number.isFinite(point.longitude) &&
                        Math.abs(point.longitude) <= 180,
                    )
                    .map((point) => ({
                      latitude: Number(point.latitude),
                      longitude: Number(point.longitude),
                      recordedAt:
                        typeof point.recordedAt === "string"
                          ? point.recordedAt
                          : null,
                    })),
                ),
              ),
              "text/csv",
            )
          }
        >
          Export GPS Timeline
        </Button>
      }
    >
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <Notice kind="error">Unable to load site visit evidence.</Notice>
      ) : (
        data && (
          <>
            <Grid columns={3}>
              <Metric
                label={data.finished ? "People on ticket" : "On site now"}
                value={String(
                  data.finished
                    ? data.totals?.peopleCount
                    : (data.totals?.onSiteCount ?? 0),
                )}
              />
              <Metric
                label="Combined time on site"
                value={`${((data.totals?.totalOnSiteMinutes ?? 0) / 60).toFixed(2)} hrs`}
              />
              <Metric
                label="Road miles to ticket site"
                value={
                  data.roadDistance?.miles == null
                    ? "—"
                    : `${data.roadDistance.miles} mi`
                }
                hint={
                  data.roadDistance?.originName ||
                  "Company/yard location not configured"
                }
              />
            </Grid>
            <RecordedMap
              ticketId={ticketId}
              data={data}
              selected={selected}
              onSelect={setSelected}
            />
            <Row>
              {list(data, "people").map((person) => (
                <Button
                  key={person.key}
                  onPress={() => setSelected(person.key)}
                >
                  {person.employeeName} ·{" "}
                  {person.onSiteMinutes == null
                    ? "—"
                    : `${(person.onSiteMinutes / 60).toFixed(2)} hrs`}
                </Button>
              ))}
            </Row>
            {list(data, "people")
              .filter((person) => !selected || selected === person.key)
              .map((person) => (
                <Subcard key={person.key} title={person.employeeName}>
                  <TextLine label="Role" value={person.role} />
                  <TextLine
                    label="Check in"
                    value={formatDate(person.checkInAt)}
                  />
                  <TextLine
                    label="Check out"
                    value={formatDate(person.checkOutAt)}
                  />
                  <TextLine
                    label="Travel"
                    value={
                      person.travelMinutes == null
                        ? "—"
                        : `${(person.travelMinutes / 60).toFixed(2)} hrs`
                    }
                  />
                  <TextLine
                    label="Geofence"
                    value={
                      person.insideGeofence == null
                        ? "Not recorded"
                        : person.insideGeofence
                          ? "Inside"
                          : "Outside"
                    }
                  />
                  <TextLine
                    label="Recorded source"
                    value={person.source || "—"}
                  />
                </Subcard>
              ))}
            <Button onPress={() => setRouteOpen(!routeOpen)}>
              {routeOpen ? "Hide GPS timeline" : "View GPS timeline"}
            </Button>
            {routeOpen &&
              list(data, "route").map((point) => (
                <TextLine
                  key={point.id}
                  label={`${formatDate(point.recordedAt)} · ${point.eventType}`}
                  value={`${point.latitude}, ${point.longitude}`}
                />
              ))}
          </>
        )
      )}
    </Card>
  );
}
function RecordedMap({
  ticketId,
  data,
  selected,
  onSelect,
}: {
  ticketId: number;
  data: RecordData;
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const websiteMap = React.useContext(WebsiteTicketMap);
  const { api, contextKey } = useAdmin(),
    config = useRemote<RecordData>(`ticket-map-config:${contextKey}`, () =>
      api.get("/api/public-config"),
    );
  const [width, setWidth] = useState(700),
    [zoom, setZoom] = useState(14),
    [satellite, setSatellite] = useState(false);
  if (websiteMap) return <>{websiteMap(ticketId)}</>;
  const site = data.site,
    center = site ?? list(data, "route")[0];
  if (
    !center ||
    !Number.isFinite(center.latitude) ||
    !Number.isFinite(center.longitude) ||
    Math.abs(center.latitude) > 90 ||
    Math.abs(center.longitude) > 180
  )
    return <Notice kind="info">No recorded map location is available.</Notice>;
  const token = config.data?.mapboxAccessToken,
    mapWidth = Math.min(1280, Math.round(width)),
    height = 340;
  const uri = token
    ? `https://api.mapbox.com/styles/v1/mapbox/${satellite ? "satellite-streets-v12" : "dark-v11"}/static/${center.longitude},${center.latitude},${zoom},0/${mapWidth}x${height}?access_token=${encodeURIComponent(token)}`
    : null;
  const project = (latitude: number, longitude: number) => {
    const p = mercator(latitude, longitude, zoom),
      c = mercator(center.latitude, center.longitude, zoom);
    return {
      x: ((mapWidth / 2 + p.x - c.x) * width) / mapWidth,
      y: height / 2 + p.y - c.y,
    };
  };
  const points = [
    ...(site
      ? [
          {
            key: "site",
            name: site.name,
            latitude: site.latitude,
            longitude: site.longitude,
          },
        ]
      : []),
    ...list(data, "personLocations"),
    ...list(data, "equipment"),
  ];
  const route = list(data, "route").filter(
    (point) =>
      Number.isFinite(point.latitude) &&
      Math.abs(point.latitude) <= 90 &&
      Number.isFinite(point.longitude) &&
      Math.abs(point.longitude) <= 180,
  );
  return (
    <>
      <View
        style={styles.map}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {uri ? (
          <Image
            source={{ uri }}
            resizeMode="stretch"
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <Notice kind="info">
            Map background is unavailable. Recorded coordinates remain available
            below.
          </Notice>
        )}
        {route.slice(1).map((point, index) => {
          const from = project(route[index].latitude, route[index].longitude),
            to = project(point.latitude, point.longitude),
            length = Math.hypot(to.x - from.x, to.y - from.y);
          return (
            <View
              key={point.id ?? index}
              style={{
                position: "absolute",
                height: 3,
                width: length,
                left: (from.x + to.x) / 2 - length / 2,
                top: (from.y + to.y) / 2,
                backgroundColor: "#f59e0b",
                transform: [
                  { rotate: `${Math.atan2(to.y - from.y, to.x - from.x)}rad` },
                ],
              }}
            />
          );
        })}
        {points.map((point, index) => {
          if (
            !Number.isFinite(point.latitude) ||
            !Number.isFinite(point.longitude) ||
            Math.abs(point.latitude) > 90 ||
            Math.abs(point.longitude) > 180
          )
            return null;
          const p = project(point.latitude, point.longitude);
          return (
            <Pressable
              key={point.key ?? point.id ?? index}
              accessibilityRole="button"
              accessibilityLabel={
                point.name || point.label || "Recorded location"
              }
              onPress={() => onSelect(point.key ?? String(point.id))}
              style={[
                styles.marker,
                {
                  left: p.x - 11,
                  top: p.y - 11,
                  backgroundColor:
                    selected === (point.key ?? String(point.id))
                      ? "#f59e0b"
                      : "#3273aa",
                },
              ]}
            >
              <Text style={styles.markerText}>
                {point.key === "site" ? "S" : "●"}
              </Text>
            </Pressable>
          );
        })}
        <View style={styles.mapActions}>
          <Button onPress={() => setZoom(Math.min(19, zoom + 1))}>
            Zoom in
          </Button>
          <Button onPress={() => setZoom(Math.max(1, zoom - 1))}>
            Zoom out
          </Button>
          <Button onPress={() => setSatellite(!satellite)}>
            {satellite ? "Street" : "Satellite"}
          </Button>
        </View>
        <View style={styles.attribution}>
          <Button
            onPress={() =>
              void openExternal("https://www.mapbox.com/about/maps/")
            }
          >
            © Mapbox
          </Button>
          <Button
            onPress={() =>
              void openExternal("https://www.openstreetmap.org/copyright")
            }
          >
            © OpenStreetMap
          </Button>
        </View>
      </View>
    </>
  );
}
function mercator(latitude: number, longitude: number, zoom: number) {
  const sin = Math.sin(
      (Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI) / 180,
    ),
    size = 512 * 2 ** zoom;
  return {
    x: ((longitude + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}
export function TicketAudit({ ticketId }: { ticketId: number }) {
  const { api, contextKey, downloadFile } = useAdmin();
  const transitions = useRemote<RecordData[]>(
      `ticket-audit:${contextKey}:${ticketId}`,
      () => api.get(`/api/tickets/${ticketId}/transitions`),
    ),
    unlocks = useRemote<RecordData[]>(
      `ticket-unlocks:${contextKey}:${ticketId}`,
      () => api.get(`/api/tickets/${ticketId}/unlocks`),
    );
  const [kind, setKind] = useState(""),
    [role, setRole] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  useTicketReadSync([transitions, unlocks]);
  const rows = list(transitions.data).filter(
    (row) =>
      (!kind || transitionKind(row) === kind) &&
      (!role || (row.actorRole ?? "system") === role) &&
      (!from || Date.parse(row.createdAt) >= Date.parse(from)) &&
      (!to || Date.parse(row.createdAt) <= Date.parse(`${to}T23:59:59.999Z`)),
  );
  const validFrom =
      /^\d{4}-\d{2}-\d{2}$/.test(from) && Number.isFinite(Date.parse(from)),
    validTo = /^\d{4}-\d{2}-\d{2}$/.test(to) && Number.isFinite(Date.parse(to));
  const params = `format=csv${kind ? `&kind=${kind}` : ""}${role ? `&actorRole=${role}` : ""}${validFrom ? `&from=${encodeURIComponent(new Date(from).toISOString())}` : ""}${validTo ? `&to=${encodeURIComponent(new Date(`${to}T23:59:59.999Z`).toISOString())}` : ""}`;
  return (
    <>
      <Card
        title="Audit Trail"
        icon="history"
        actions={
          <Button
            onPress={() =>
              void downloadFile(
                `/api/tickets/${ticketId}/transitions?${params}`,
                `ticket-${ticketId}-audit.csv`,
              )
            }
          >
            Export CSV
          </Button>
        }
      >
        <Grid columns={4}>
          <Select
            label="Transition kind"
            value={kind}
            onChangeValue={setKind}
            options={[
              { value: "", label: "All kinds" },
              ...options([
                "created",
                "invite_sent",
                "accepted",
                "denied",
                "reinvited",
                "cancelled",
                "reactivated",
                "reopened",
                "payment_reversed",
                "other",
              ]),
            ]}
          />
          <Select
            label="Actor role"
            value={role}
            onChangeValue={setRole}
            options={[
              { value: "", label: "All roles" },
              ...options([
                "admin",
                "partner",
                "vendor",
                "field_employee",
                "system",
              ]),
            ]}
          />
          <Field
            label="From date (YYYY-MM-DD)"
            value={from}
            onChangeText={setFrom}
          />
          <Field label="To date (YYYY-MM-DD)" value={to} onChangeText={setTo} />
        </Grid>
        {transitions.error && (
          <Notice kind="error">Unable to load audit trail.</Notice>
        )}
        <TextLine
          label="Transitions"
          value={`${rows.length} of ${list(transitions.data).length}`}
        />
        {rows.map((row) => (
          <Subcard
            key={row.id}
            title={transitionKind(row).replaceAll("_", " ")}
          >
            <TextLine
              label={row.actorName || row.actorRole || "System"}
              value={formatDate(row.createdAt)}
            />
            <TextLine
              label={row.fromStatus?.replaceAll("_", " ") || "Created"}
              value={row.toStatus?.replaceAll("_", " ")}
            />
            {!!(row.displayReason || row.reason) && (
              <Text style={styles.body}>{row.displayReason || row.reason}</Text>
            )}
          </Subcard>
        ))}
      </Card>
      {!!list(unlocks.data).length && (
        <Card title="Unlock History" icon="rotate-ccw">
          {list(unlocks.data).map((row) => (
            <Subcard key={row.id} title={row.unlockedByName || "Administrator"}>
              <TextLine label="Reopened" value={formatDate(row.unlockedAt)} />
              <TextLine
                label="Previous status"
                value={row.previousStatus?.replaceAll("_", " ")}
              />
              <Text style={styles.body}>{row.reason}</Text>
            </Subcard>
          ))}
        </Card>
      )}
    </>
  );
}
function transitionKind(row: RecordData) {
  if (row.fromStatus == null)
    return row.toStatus === "awaiting_acceptance" ? "invite_sent" : "created";
  if (row.toStatus === "awaiting_acceptance") return "reinvited";
  if (row.fromStatus === "awaiting_acceptance")
    return row.toStatus === "initiated"
      ? "accepted"
      : row.toStatus === "denied"
        ? "denied"
        : "other";
  if (row.toStatus === "cancelled") return "cancelled";
  if (row.fromStatus === "cancelled") return "reactivated";
  if (row.fromStatus === "funds_dispersed" && row.toStatus === "approved")
    return "payment_reversed";
  if (
    ["approved", "submitted"].includes(row.fromStatus) &&
    ["draft", "in_progress"].includes(row.toStatus)
  )
    return "reopened";
  return "other";
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21, flexShrink: 1 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
  map: {
    height: 340,
    position: "relative",
    backgroundColor: "#202024",
    overflow: "hidden",
    borderRadius: 10,
  },
  mapActions: { position: "absolute", top: 8, right: 8, gap: 5 },
  marker: {
    position: "absolute",
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  markerText: { color: "#fff", fontSize: 12 },
  attribution: {
    position: "absolute",
    left: 5,
    bottom: 4,
    flexDirection: "row",
    gap: 4,
  },
});
