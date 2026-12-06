import { useTicketReadSync } from "./ticketPolling";
import React, { useEffect, useRef, useState } from "react";
import { Text, StyleSheet } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Card,
  Subcard,
  Row,
  Grid,
  TextLine,
  Field,
  Select,
  Check,
  Button,
  Notice,
  Modal,
  Empty,
  Loading,
  Metric,
  formatDate,
  formatMoney,
} from "../../shared/ui";
import { RecordData, list, options, friendlyError } from "./model";
export function TicketCrew({
  ticket,
  canEdit,
  canEditRoster,
  employees,
  onSaved,
}: {
  ticket: RecordData;
  canEdit: boolean;
  canEditRoster: boolean;
  employees: RecordData[];
  onSaved: () => Promise<void>;
}) {
  const { api, contextKey, downloadFile } = useAdmin(),
    id = ticket.id,
    path = `/api/tickets/${id}`;
  const sessions = useRemote<RecordData[]>(
      `crew-sessions:${contextKey}:${id}`,
      () => api.get(`${path}/crew-sessions`),
    ),
    summary = useRemote<RecordData>(`labor-summary:${contextKey}:${id}`, () =>
      api.get(`${path}/labor-summary`),
    ),
    roster = useRemote<RecordData[]>(`crew-roster:${contextKey}:${id}`, () =>
      api.get(`${path}/crew-roster`),
    ),
    tasks = useRemote<RecordData[]>(`linked-tasks:${contextKey}:${id}`, () =>
      api.get(`${path}/linked-tasks`),
    );
  const [employee, setEmployee] = useState(""),
    [rosterEmployee, setRosterEmployee] = useState(""),
    [correct, setCorrect] = useState<RecordData | null>(null),
    [confirm, setConfirm] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  useTicketReadSync(
    [sessions, summary, roster, tasks],
    busy || !!correct || !!confirm || !!employee || !!rosterEmployee,
  );
  async function action(method: string, suffix: string, body?: unknown) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await api.request(method, path + suffix, body);
      setCorrect(null);
      setConfirm(null);
      setEmployee("");
      setRosterEmployee("");
      await Promise.all([
        sessions.reload(),
        summary.reload(),
        roster.reload(),
        onSaved(),
      ]);
    } catch (e) {
      if (
        (e as any).code === "crew.not_on_roster" ||
        (e as any).details?.error === "crew.not_on_roster"
      )
        await roster.reload();
      else setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const available = employees.filter((row) => !row.managedUserId),
    crewOptions = available.map((row) => ({
      value: String(row.id),
      label: `${row.firstName} ${row.lastName}`,
    }));
  return (
    <>
      <Card title="Crew Time" icon="users" testID="ticket-crew-time">
        {!!error && <Notice kind="error">{error}</Notice>}
        {sessions.error || summary.error || roster.error ? (
          <Notice kind="error">
            Some crew records could not be loaded. Refresh before editing.
          </Notice>
        ) : null}
        <Subcard title="Assigned Crew">
          <Row>
            {list(roster.data).map((row) => (
              <Subcard key={row.employeeId}>
                <Text style={styles.body}>
                  {row.employeeName ||
                    row.name ||
                    `Employee #${row.employeeId}`}
                </Text>
                {canEditRoster && (
                  <Button
                    disabled={busy}
                    tone="danger"
                    onPress={() =>
                      setConfirm({
                        kind: "remove",
                        employeeId: row.employeeId,
                        name: row.employeeName,
                      })
                    }
                  >
                    Remove from crew
                  </Button>
                )}
              </Subcard>
            ))}
          </Row>
          {canEditRoster && (
            <Row>
              <Select
                label="Add crew member"
                value={rosterEmployee}
                disabled={busy}
                options={[
                  { value: "", label: "Select active employee" },
                  ...crewOptions.filter(
                    (row) =>
                      !list(roster.data).some(
                        (person) => String(person.employeeId) === row.value,
                      ),
                  ),
                ]}
                onChangeValue={setRosterEmployee}
              />
              <Button
                disabled={busy || !rosterEmployee}
                onPress={() =>
                  void action("POST", "/crew-roster", {
                    employeeId: Number(rosterEmployee),
                  })
                }
              >
                Add to Crew
              </Button>
            </Row>
          )}
        </Subcard>
        {!!list(summary.data, "people").length && (
          <Subcard title="Labor Summary">
            {list(summary.data, "people").map((row) => (
              <Subcard key={row.employeeId} title={row.employeeName}>
                <Grid columns={3}>
                  <TextLine
                    label="Regular hours"
                    value={Number(row.regularHours).toFixed(2)}
                  />
                  <TextLine
                    label="OT hours"
                    value={Number(row.overtimeHours).toFixed(2)}
                  />
                  <TextLine
                    label="Total hours"
                    value={Number(row.totalHours).toFixed(2)}
                  />
                  <TextLine label="Rate" value={formatMoney(row.rate)} />
                  <TextLine label="Cost" value={formatMoney(row.totalCost)} />
                </Grid>
              </Subcard>
            ))}
            <Grid columns={3}>
              <Metric
                label="Regular hours"
                value={Number(summary.data?.totals?.regularHours ?? 0).toFixed(
                  2,
                )}
              />
              <Metric
                label="OT hours"
                value={Number(summary.data?.totals?.overtimeHours ?? 0).toFixed(
                  2,
                )}
              />
              <Metric
                label="Total cost"
                value={formatMoney(summary.data?.totals?.totalCost)}
              />
            </Grid>
          </Subcard>
        )}
        <Subcard title="Crew Sessions">
          {list(sessions.data).map((row) => (
            <Subcard
              key={row.id}
              title={row.employeeName || `Employee #${row.employeeId}`}
            >
              <TextLine label="Checked in" value={formatDate(row.checkInAt)} />
              <TextLine
                label="Checked out"
                value={
                  row.checkOutAt ? formatDate(row.checkOutAt) : "On site now"
                }
              />
              {!!row.correctionReason && (
                <Notice kind="info">Correction: {row.correctionReason}</Notice>
              )}
              {canEdit && (
                <Row>
                  {!row.checkOutAt && (
                    <Button
                      disabled={busy}
                      onPress={() =>
                        setConfirm({
                          kind: "check-out",
                          employeeId: row.employeeId,
                          name: row.employeeName,
                        })
                      }
                    >
                      Check Out
                    </Button>
                  )}
                  <Button
                    disabled={busy}
                    onPress={() =>
                      setCorrect({
                        ...row,
                        checkInAt: localDateTime(row.checkInAt),
                        checkOutAt: localDateTime(row.checkOutAt),
                        reason: "",
                      })
                    }
                  >
                    Correct Session
                  </Button>
                </Row>
              )}
            </Subcard>
          ))}
          {!list(sessions.data).length && (
            <Empty>No crew sessions recorded.</Empty>
          )}
          {canEdit && (
            <>
              <Row>
                <Select
                  label="Employee check-in"
                  value={employee}
                  disabled={busy}
                  options={[
                    { value: "", label: "Select active employee" },
                    ...crewOptions.filter(
                      (row) =>
                        !list(sessions.data).some(
                          (session) =>
                            !session.checkOutAt &&
                            String(session.employeeId) === row.value,
                        ),
                    ),
                  ]}
                  onChangeValue={setEmployee}
                />
                <Button
                  disabled={busy || !employee}
                  onPress={() =>
                    setConfirm({
                      kind: "check-in",
                      employeeId: Number(employee),
                      name: crewOptions.find((row) => row.value === employee)
                        ?.label,
                    })
                  }
                >
                  Check In Crew
                </Button>
              </Row>
              <Button
                disabled={busy}
                onPress={() => setConfirm({ kind: "generate" })}
              >
                Generate Labor Line Items
              </Button>
            </>
          )}
        </Subcard>
      </Card>
      {!!list(tasks.data).length && (
        <Card title="Linked Tasks" icon="clipboard-list">
          {list(tasks.data).map((task) => (
            <Subcard key={task.id} title={task.title}>
              {!!task.description && (
                <Text style={styles.body}>{task.description}</Text>
              )}
              <TextLine
                label="Reported task hours"
                value={(task.minutesWorked / 60).toFixed(2)}
              />
            </Subcard>
          ))}
          <TextLine
            label="Total task hours"
            value={
              list(tasks.data).reduce(
                (sum, task) => sum + Number(task.minutesWorked || 0),
                0,
              ) / 60
            }
          />
        </Card>
      )}
      {ticket.scheduledStartAt && <CrewTracker ticket={ticket} />}
      <Modal
        visible={!!confirm}
        title={
          confirm?.kind === "generate"
            ? "Generate Labor Line Items?"
            : confirm?.kind === "remove"
              ? "Remove crew member?"
              : `${confirm?.kind === "check-in" ? "Check In" : "Check Out"} ${confirm?.name ?? "crew"}?`
        }
        busy={busy}
        onClose={() => !busy && setConfirm(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              busy={busy}
              onPress={() =>
                void action(
                  confirm?.kind === "remove" ? "DELETE" : "POST",
                  confirm?.kind === "generate"
                    ? "/generate-labor-line-items"
                    : confirm?.kind === "remove"
                      ? `/crew-roster/${confirm.employeeId}`
                      : `/crew/${confirm?.employeeId}/${confirm?.kind}`,
                  confirm?.kind === "remove" || confirm?.kind === "generate"
                    ? undefined
                    : {},
                )
              }
            >
              Confirm
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          {confirm?.kind === "generate"
            ? "Regenerate labor charges from the recorded crew sessions and applicable rates."
            : "Record this change to the crew roster or session."}
        </Text>
        {!!error && <Notice kind="error">{error}</Notice>}
      </Modal>
      <Modal
        visible={!!correct}
        title="Correct Crew Session"
        busy={busy}
        onClose={() => !busy && setCorrect(null)}
        actions={
          <Button
            busy={busy}
            disabled={!correct?.reason.trim()}
            onPress={() => {
              if (!correct) return;
              const start = Date.parse(correct.checkInAt),
                end = correct.checkOutAt
                  ? Date.parse(correct.checkOutAt)
                  : null;
              if (
                !Number.isFinite(start) ||
                (end !== null && (!Number.isFinite(end) || end < start))
              ) {
                setError(
                  "Enter a valid session start and an optional end after the start.",
                );
                return;
              }
              void action("PATCH", `/crew-sessions/${correct.id}`, {
                reason: correct.reason.trim(),
                checkInAt: new Date(start).toISOString(),
                checkOutAt: end === null ? null : new Date(end).toISOString(),
              });
            }}
          >
            Save Correction
          </Button>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        {correct && (
          <>
            <Field
              label="Check-in date and time"
              value={correct.checkInAt}
              placeholder="YYYY-MM-DDTHH:mm"
              editable={!busy}
              onChangeText={(checkInAt) =>
                setCorrect({ ...correct, checkInAt })
              }
            />
            <Field
              label="Check-out date and time (optional)"
              value={correct.checkOutAt}
              placeholder="YYYY-MM-DDTHH:mm"
              editable={!busy}
              onChangeText={(checkOutAt) =>
                setCorrect({ ...correct, checkOutAt })
              }
            />
            <Field
              label="Correction reason"
              value={correct.reason}
              required
              multiline
              editable={!busy}
              onChangeText={(reason) => setCorrect({ ...correct, reason })}
            />
          </>
        )}
      </Modal>
    </>
  );
}
function CrewTracker({ ticket }: { ticket: RecordData }) {
  const { api, identity, contextKey, downloadFile } = useAdmin();
  const allowed =
    identity.role === "admin" ||
    (identity.role === "vendor" &&
      identity.vendorId === ticket.vendorId &&
      identity.membershipRole === "admin") ||
    (identity.role === "field_employee" &&
      ticket.foremanUserId === identity.userId);
  const query = useRemote<RecordData>(
    `crew-tracker:${contextKey}:${ticket.id}`,
    () =>
      allowed
        ? api.get(`/api/tickets/${ticket.id}/crew-tracker`)
        : Promise.resolve({}),
  );
  useTicketReadSync([query]);
  if (!allowed) return null;
  return (
    <Card
      title="Crew Tracker"
      icon="navigation"
      actions={
        <Button
          onPress={() =>
            void downloadFile(
              `/api/tickets/${ticket.id}/schedule.ics`,
              `ticket-${ticket.id}-schedule.ics`,
            )
          }
        >
          Download Calendar
        </Button>
      }
    >
      {query.error && (
        <Notice kind="error">Crew tracking is unavailable.</Notice>
      )}
      {list(query.data, "crew").map((person) => (
        <Subcard
          key={person.employeeId}
          title={person.employeeName || person.name}
        >
          <TextLine
            label="Status"
            value={
              person.ackStatus?.replaceAll("_", " ") ||
              person.lifecycleState?.replaceAll("_", " ") ||
              "—"
            }
          />
          <TextLine
            label="Distance"
            value={
              person.distanceMeters == null
                ? "—"
                : `${(person.distanceMeters / 1609.344).toFixed(1)} miles`
            }
          />
          <TextLine
            label="ETA"
            value={
              person.etaMinutes == null
                ? "—"
                : `${Math.round(person.etaMinutes)} min`
            }
          />
          <TextLine
            label="Last location"
            value={formatDate(
              person.lastPing?.recordedAt ||
                person.lastLocationAt ||
                person.recordedAt,
            )}
          />
        </Subcard>
      ))}
    </Card>
  );
}
export function TicketSchedule({
  visible,
  ticket,
  employees,
  onClose,
  onSaved,
}: {
  visible: boolean;
  ticket: RecordData;
  employees: RecordData[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  if (!visible) return null;
  return (
    <ScheduleForm
      ticket={ticket}
      employees={employees}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
function ScheduleForm({
  ticket,
  employees,
  onClose,
  onSaved,
}: {
  ticket: RecordData;
  employees: RecordData[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { api, identity, contextKey } = useAdmin(),
    path = `/api/tickets/${ticket.id}/schedule`;
  const query = useRemote<RecordData>(
    `schedule:${contextKey}:${ticket.id}`,
    () => api.get(path),
  );
  const [start, setStart] = useState(""),
    [duration, setDuration] = useState(""),
    [foreman, setForeman] = useState(""),
    [crew, setCrew] = useState<number[]>([]),
    [warnings, setWarnings] = useState<string[]>(["1d", "12h", "1h"]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [conflicts, setConflicts] = useState<RecordData[]>([]),
    [block, setBlock] = useState<RecordData | null>(null),
    [certWarnings, setCertWarnings] = useState<RecordData[]>([]),
    [expiring, setExpiring] = useState<RecordData[]>([]);
  const lock = useRef(false);
  useTicketReadSync([], true);
  useEffect(() => {
    if (query.data) {
      setStart(localDateTime(query.data.scheduledStartAt));
      setDuration(
        query.data.scheduledDurationMinutes == null
          ? ""
          : String(query.data.scheduledDurationMinutes / 60),
      );
      setForeman(
        query.data.foremanUserId ? String(query.data.foremanUserId) : "",
      );
      setCrew(list(query.data, "crew").map((row) => row.employeeId));
      setWarnings(query.data.warningKinds ?? ["1d", "12h", "1h"]);
    }
  }, [query.data]);
  async function save(force = false, overrideBlockingCerts = false) {
    if (lock.current) return;
    const stamp = Date.parse(start),
      hours = duration.trim() ? Number(duration) : null;
    if (
      !Number.isFinite(stamp) ||
      (hours !== null && (!Number.isFinite(hours) || hours < 0)) ||
      (foreman &&
        !crew.some(
          (id) =>
            employees.find((row) => row.id === id)?.userId === Number(foreman),
        ))
    ) {
      setError(
        "Check the scheduled start, duration, and foreman. The foreman must be selected on the crew.",
      );
      return;
    }
    if (
      overrideBlockingCerts &&
      (identity.role !== "admin" || !block?.canOverride)
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await api.post<RecordData>(path, {
        scheduledStartAt: new Date(stamp).toISOString(),
        scheduledDurationMinutes:
          hours === null ? null : Math.round(hours * 60),
        foremanUserId: foreman ? Number(foreman) : null,
        crewEmployeeIds: crew,
        warningKinds: warnings,
        force,
        ...(overrideBlockingCerts ? { overrideBlockingCerts: true } : {}),
      });
      if (response.requiresConfirm) {
        setConflicts(response.conflicts ?? []);
        return;
      }
      setConflicts([]);
      setBlock(null);
      setCertWarnings(response.certWarnings ?? []);
      setExpiring(response.certExpiringSoon ?? []);
      setNotice("Schedule saved.");
      await onSaved();
    } catch (e) {
      const data = (e as any).details;
      if (data?.error === "certifications_blocked") {
        setBlock({
          blockingCertifications: data.blockingCertifications ?? [],
          blockingMissing: data.blockingMissing ?? [],
          canOverride: data.canOverride === true,
        });
        setError(
          "Required crew certifications are missing. Review the crew before scheduling.",
        );
      } else
        setError(
          friendlyError(
            e,
            "The schedule could not be saved. Refresh and review the crew and start time.",
          ),
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      visible
      title="Schedule Ticket"
      icon="calendar-clock"
      busy={busy}
      onClose={() => !busy && onClose()}
      actions={
        <>
          <Button disabled={busy} onPress={onClose}>
            Close
          </Button>
          <Button
            busy={busy}
            disabled={query.loading || !!query.error}
            onPress={() => void save()}
          >
            Save Schedule
          </Button>
        </>
      }
    >
      <TextLine
        label={`Tracking #${ticket.id}`}
        value={`${ticket.siteName} · ${ticket.workTypeName}`}
      />
      <ScheduleContext ticket={ticket} start={start} crew={crew} />
      {query.error && (
        <Notice kind="error">
          Unable to read the current schedule. Refresh before making changes.
        </Notice>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!notice && <Notice kind="success">{notice}</Notice>}
      <Grid columns={2}>
        <Field
          label="Scheduled start (local date and time)"
          placeholder="YYYY-MM-DDTHH:mm"
          value={start}
          editable={!busy}
          onChangeText={(value) => {
            setStart(value);
            setConflicts([]);
            setBlock(null);
          }}
        />
        <Field
          label="Duration (hours)"
          value={duration}
          keyboardType="decimal-pad"
          editable={!busy}
          onChangeText={setDuration}
        />
      </Grid>
      <Select
        label="Foreman"
        value={foreman}
        disabled={busy}
        onChangeValue={setForeman}
        options={[
          { value: "", label: "No foreman" },
          ...employees
            .filter((row) => row.userId && !row.managedUserId)
            .map((row) => ({
              value: String(row.userId),
              label: `${row.firstName} ${row.lastName}`,
            })),
        ]}
      />
      <Subcard title="Crew">
        {employees
          .filter((row) => !row.managedUserId)
          .map((employee) => (
            <Check
              key={employee.id}
              label={`${employee.firstName} ${employee.lastName}${employee.credentialMatch?.status === "recorded_match" ? " · Recorded credentials match" : ""}`}
              value={crew.includes(employee.id)}
              disabled={busy}
              onChangeValue={(checked) => {
                setCrew(
                  checked
                    ? [...crew, employee.id]
                    : crew.filter((id) => id !== employee.id),
                );
                setConflicts([]);
                setBlock(null);
              }}
            />
          ))}
      </Subcard>
      <Subcard title="Reminders">
        {["3d", "2d", "1d", "12h", "4h", "1h", "start"].map((kind) => (
          <Check
            key={kind}
            label={kind === "start" ? "At start" : `${kind} before start`}
            disabled={busy}
            value={warnings.includes(kind)}
            onChangeValue={(checked) =>
              setWarnings(
                checked
                  ? [...warnings, kind]
                  : warnings.filter((value) => value !== kind),
              )
            }
          />
        ))}
      </Subcard>
      {!!conflicts.length && (
        <Subcard title="Scheduling Conflicts">
          <Notice kind="warning">
            Some crew members are already scheduled elsewhere. Review these
            conflicts before overriding.
          </Notice>
          {conflicts.map((row, index) => (
            <TextLine
              key={index}
              label={row.employeeName}
              value={`Tracking #${row.otherTicketId} · ${row.otherSiteName || "—"} · ${formatDate(row.otherStartAt)}`}
            />
          ))}
          <Button busy={busy} onPress={() => void save(true, false)}>
            Confirm Double-booking Override
          </Button>
        </Subcard>
      )}
      {block && (
        <Subcard title="Blocking Certifications">
          <Text style={styles.body}>
            {block.blockingCertifications.join(", ")}
          </Text>
          {list(block, "blockingMissing").map((row) => (
            <TextLine
              key={row.employeeId}
              label={row.employeeName}
              value={(row.missing ?? []).join(", ")}
            />
          ))}
          {block.canOverride && identity.role === "admin" && (
            <Button
              busy={busy}
              tone="danger"
              onPress={() => void save(false, true)}
            >
              Confirm Admin Certification Override
            </Button>
          )}
        </Subcard>
      )}
      {!!certWarnings.length && (
        <Subcard title="Certification Warnings">
          {certWarnings.map((row) => (
            <TextLine
              key={row.employeeId}
              label={row.employeeName}
              value={(row.missing ?? []).join(", ")}
            />
          ))}
        </Subcard>
      )}
      {!!expiring.length && (
        <Subcard title="Certifications Expiring Soon">
          {expiring.map((row) => (
            <Subcard key={row.employeeId} title={row.employeeName}>
              {list(row, "expiring").map((cert) => (
                <TextLine
                  key={cert.name}
                  label={cert.name}
                  value={`${formatDate(cert.expirationDate)} · ${cert.daysUntilExpiration} days`}
                />
              ))}
            </Subcard>
          ))}
        </Subcard>
      )}
      <Button
        disabled={busy || !crew.length}
        onPress={() =>
          void (async () => {
            if (lock.current) return;
            lock.current = true;
            setBusy(true);
            try {
              await api.post(`${path}/resend-notifications`, {
                crewEmployeeIds: crew,
              });
              setNotice("Schedule notifications sent.");
            } catch (e) {
              setError(friendlyError(e));
            } finally {
              lock.current = false;
              setBusy(false);
            }
          })()
        }
      >
        Resend Schedule Notifications
      </Button>
    </Modal>
  );
}
function ScheduleContext({
  ticket,
  start,
  crew,
}: {
  ticket: RecordData;
  start: string;
  crew: number[];
}) {
  const { api, contextKey } = useAdmin();
  const required = useRemote<RecordData>(
    `required-certifications:${contextKey}:${ticket.workTypeId}`,
    () =>
      ticket.workTypeId
        ? api.get(
            `/api/work-types/${ticket.workTypeId}/required-certifications`,
          )
        : Promise.resolve({}),
  );
  const valid =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start) &&
    Number.isFinite(Date.parse(start));
  const weather = useRemote<RecordData>(
    `ticket-weather:${contextKey}:${ticket.siteLocationId}:${start}`,
    () =>
      valid && ticket.siteLocationId
        ? api.get(
            `/api/sites/${ticket.siteLocationId}/weather?at=${encodeURIComponent(new Date(start).toISOString())}`,
          )
        : Promise.resolve({}),
  );
  return (
    <>
      <Subcard title="Required Certifications">
        <Text style={styles.body}>
          {(required.data?.requiredCertifications ?? []).join(", ") ||
            "None configured for this service."}
        </Text>
        {crew.map((id) => (
          <CrewCertification
            key={id}
            employeeId={id}
            required={required.data?.requiredCertifications ?? []}
            start={start}
          />
        ))}
      </Subcard>
      {weather.data?.siteName && (
        <Subcard title="Weather at Scheduled Start">
          <TextLine
            label={weather.data.siteName}
            value={formatDate(weather.data.time)}
          />
          <Row>
            <TextLine
              label="Temperature"
              value={
                weather.data.temperatureF == null
                  ? "—"
                  : `${weather.data.temperatureF} °F`
              }
            />
            <TextLine
              label="Precipitation"
              value={
                weather.data.precipitationProbability == null
                  ? "—"
                  : `${weather.data.precipitationProbability}%`
              }
            />
            <TextLine
              label="Wind"
              value={
                weather.data.windMph == null
                  ? "—"
                  : `${weather.data.windMph} mph`
              }
            />
          </Row>
        </Subcard>
      )}
    </>
  );
}
function CrewCertification({
  employeeId,
  required,
  start,
}: {
  employeeId: number;
  required: string[];
  start: string;
}) {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData[]>(
    `crew-cert:${contextKey}:${employeeId}`,
    () => api.get(`/api/field-employees/${employeeId}/certifications`),
  );
  if (!required.length) return null;
  const at = Date.parse(start) || Date.now(),
    missing = required.filter(
      (name) =>
        !list(query.data).some(
          (cert) =>
            cert.name === name &&
            (!cert.expirationDate || Date.parse(cert.expirationDate) >= at),
        ),
    );
  return (
    <TextLine
      label={`Employee #${employeeId}`}
      value={
        query.error
          ? "Credentials unavailable"
          : missing.length
            ? `Review: ${missing.join(", ")}`
            : "Recorded required credentials match"
      }
    />
  );
}
function localDateTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21, flexShrink: 1 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
});
