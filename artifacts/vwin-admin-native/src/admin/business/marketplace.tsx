import React, { useEffect, useRef, useState } from "react";
import { Text, StyleSheet } from "react-native";
import {
  useAdmin,
  createOperationId,
  openExternal,
  secureStore,
} from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Card,
  Subcard,
  Row,
  Grid,
  Field,
  Select,
  Check,
  Button,
  Notice,
  Modal,
  TextLine,
  Empty,
  formatDate,
} from "../../shared/ui";
import { RecordData, list, options, friendlyError } from "./model";
const root = "/api/service-marketplace";
const unitOptions = options(["per_hour", "per_day", "per_job", "lump_sum"]);
export function MarketplaceCards({ vendorId }: { vendorId: number }) {
  return (
    <>
      <JobOffers vendorId={vendorId} />
      <Capabilities vendorId={vendorId} />
    </>
  );
}
function Capabilities({ vendorId }: { vendorId: number }) {
  const { api, contextKey } = useAdmin(),
    path = `${root}/vendors/${vendorId}`;
  const query = useRemote<RecordData>(`capabilities:${contextKey}`, () =>
    api.get(`${path}/capabilities`),
  );
  const [draft, setDraft] = useState<RecordData | null>(null),
    [preview, setPreview] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const saved = list(query.data).find((row) => row.id === draft?.id);
  function edit(row?: RecordData) {
    setDraft({
      id: row?.id,
      name: row?.name ?? "",
      description: row?.description ?? "",
      capacity: String(row?.capacity ?? 1),
      qualifications: row?.qualifications?.description ?? "",
      price: String(row?.defaultRateCard?.unitPrice ?? ""),
      unit: row?.defaultRateCard?.unit ?? row?.defaultUnit ?? "per_hour",
      currency: row?.defaultRateCard?.currency ?? "USD",
    });
    setPreview(null);
    setError("");
  }
  async function run(action: () => Promise<unknown>) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await action();
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function change(key: string, value: string) {
    if (!draft) return;
    setDraft({ ...draft, [key]: value });
    if (key === "name" || key === "description") setPreview(null);
  }
  async function save() {
    if (!draft || busy) return;
    const capacity = Number(draft.capacity);
    if (
      !draft.name.trim() ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 100000 ||
      (draft.price && !/^\d+(\.\d{1,2})?$/.test(draft.price)) ||
      !/^[A-Z]{3}$/.test(draft.currency)
    ) {
      setError("Check the service name, capacity, rate, and currency.");
      return;
    }
    const body = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      capacity,
      defaultUnit: draft.unit,
      defaultRateCard: draft.price.trim()
        ? {
            unitPrice: Number(draft.price),
            unit: draft.unit,
            currency: draft.currency,
          }
        : null,
      qualifications: {
        ...saved?.qualifications,
        description: draft.qualifications.trim(),
      },
      ...(!draft.id ? { active: true } : {}),
    };
    if (
      await run(async () => {
        const next = await api.request<RecordData>(
          draft.id ? "PATCH" : "POST",
          `${path}/capabilities${draft.id ? `/${draft.id}` : ""}`,
          body,
        );
        await query.reload();
        setDraft({ ...draft, id: next.id });
        setNotice("Service capability saved.");
      })
    )
      setPreview(null);
  }
  return (
    <Card
      title="Service Marketplace"
      icon="store"
      actions={<Button onPress={() => edit()}>Add service</Button>}
      testID="marketplace-capabilities"
    >
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!notice && <Notice>{notice}</Notice>}
      {query.error && (
        <Notice kind="error">Unable to load service capabilities.</Notice>
      )}
      {list(query.data).map((row) => (
        <Subcard key={row.id} title={row.name}>
          <Text style={styles.body}>{row.description}</Text>
          <Row>
            <TextLine label="Capacity" value={String(row.capacity)} />
            <TextLine
              label="Service match"
              value={row.mapping?.status ?? "Pending"}
            />
            <TextLine
              label="Status"
              value={row.active ? "Active" : "Inactive"}
            />
            <Button onPress={() => edit(row)}>Edit service</Button>
            <Button
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await api.patch(`${path}/capabilities/${row.id}`, {
                    active: !row.active,
                  });
                  await query.reload();
                })
              }
            >
              {row.active ? "Deactivate" : "Activate"}
            </Button>
          </Row>
        </Subcard>
      ))}
      {!list(query.data).length && <Empty>No service capabilities yet.</Empty>}
      <Modal
        visible={!!draft}
        title={draft?.id ? "Edit Service" : "Add Service"}
        busy={busy}
        onClose={() => !busy && setDraft(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setDraft(null)}>
              Close
            </Button>
            {!draft?.id && (
              <Button
                busy={busy}
                onPress={() =>
                  void run(async () => {
                    const result = await api.post<RecordData>(
                      `${path}/capabilities/preview`,
                      {
                        name: draft?.name.trim(),
                        description: draft?.description.trim() || null,
                      },
                    );
                    setPreview(result);
                  })
                }
              >
                Preview service match
              </Button>
            )}
            <Button
              disabled={!draft?.id && !preview}
              busy={busy}
              onPress={() => void save()}
            >
              Save Service
            </Button>
          </>
        }
      >
        {draft && (
          <>
            <Field
              label="Service name"
              value={draft.name}
              editable={!busy}
              onChangeText={(value) => change("name", value)}
            />
            <Field
              label="Description"
              value={draft.description}
              multiline
              editable={!busy}
              onChangeText={(value) => change("description", value)}
            />
            <Grid columns={2}>
              <Field
                label="Crew capacity"
                value={draft.capacity}
                keyboardType="numeric"
                editable={!busy}
                onChangeText={(value) => change("capacity", value)}
              />
              <Field
                label="Default rate"
                value={draft.price}
                keyboardType="decimal-pad"
                editable={!busy}
                onChangeText={(value) => change("price", value)}
              />
              <Select
                label="Unit"
                value={draft.unit}
                disabled={busy}
                options={unitOptions}
                onChangeValue={(value) => change("unit", value)}
              />
              <Field
                label="Currency"
                value={draft.currency}
                editable={!busy}
                onChangeText={(value) =>
                  change("currency", value.toUpperCase())
                }
              />
            </Grid>
            <Field
              label="Qualifications"
              value={draft.qualifications}
              multiline
              editable={!busy}
              onChangeText={(value) => change("qualifications", value)}
            />
            {preview && (
              <Subcard title="Service match preview">
                <TextLine
                  label="Status"
                  value={
                    preview.mapping?.status ??
                    preview.status ??
                    "Preview available"
                  }
                />
                <TextLine
                  label="Matched service"
                  value={preview.canonicalServiceName ?? "Review after save"}
                />
                {!!preview.explanation && (
                  <Text style={styles.body}>{preview.explanation}</Text>
                )}
                <TextLine
                  label="Matching partners"
                  value={
                    preview.matchingPartnerCount == null
                      ? "Pending"
                      : String(preview.matchingPartnerCount)
                  }
                />
              </Subcard>
            )}
            {draft.id && (
              <>
                <Coverage
                  key={draft.id}
                  vendorId={vendorId}
                  capabilityId={draft.id}
                />
                {saved?.active &&
                saved.mapping?.status === "active" &&
                saved.name === draft.name.trim() &&
                (saved.description ?? "") === draft.description.trim() ? (
                  <MatchingDemand vendorId={vendorId} capability={saved} />
                ) : (
                  <Notice>
                    Save service wording and wait for an active service match
                    before reviewing partner demand.
                  </Notice>
                )}
              </>
            )}
          </>
        )}
      </Modal>
      <Coverage vendorId={vendorId} />
    </Card>
  );
}
function Coverage({
  vendorId,
  capabilityId,
}: {
  vendorId: number;
  capabilityId?: number;
}) {
  const { api, contextKey } = useAdmin(),
    path = `${root}/vendors/${vendorId}/service-areas`;
  const query = useRemote<RecordData>(
    `coverage:${contextKey}:${capabilityId ?? "company"}`,
    () => api.get(path),
  );
  const base = useRemote<RecordData>(`service-base:${contextKey}`, () =>
    api.get(`/api/hotlist/vendors/${vendorId}/operating-area`),
  );
  const saved = list(query.data).find(
    (row) =>
      row.active &&
      !row.effectiveUntil &&
      row.vendorCapabilityId === (capabilityId ?? null),
  );
  const [radius, setRadius] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const verified =
    !!base.data?.physicalAddress?.trim() &&
    !!base.data?.geocodedAt &&
    Number.isFinite(Date.parse(base.data.geocodedAt)) &&
    Date.parse(base.data.geocodedAt) <= Date.now() &&
    typeof base.data.latitude === "number" &&
    typeof base.data.longitude === "number" &&
    Math.abs(base.data.latitude) <= 90 &&
    Math.abs(base.data.longitude) <= 180 &&
    !(base.data.latitude === 0 && base.data.longitude === 0);
  async function save(inherit = false) {
    if (busy) return;
    const number = Number(radius ?? saved?.radiusMiles ?? "");
    if (
      !inherit &&
      (!verified ||
        !Number.isFinite(number) ||
        number <= 0 ||
        number > 20000 ||
        Math.abs(number * 1000 - Math.round(number * 1000)) > 0.000001)
    ) {
      setError(
        "A verified company service base and radius between 0 and 20,000 miles are required.",
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (inherit) await api.delete(`${path}/capabilities/${capabilityId}`);
      else
        await api.put(path, {
          vendorCapabilityId: capabilityId ?? null,
          radiusMiles: number,
        });
      await query.reload();
      setRadius(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Subcard
      title={
        capabilityId ? "Service coverage override" : "Company Service Area"
      }
    >
      <TextLine
        label="Saved service base"
        value={base.data?.physicalAddress || "Not verified"}
      />
      {!verified && (
        <Notice kind="warning">
          Verify the company physical address before saving service coverage.
        </Notice>
      )}
      <Field
        label="Radius (miles)"
        value={radius ?? String(saved?.radiusMiles ?? "")}
        editable={!busy}
        keyboardType="decimal-pad"
        onChangeText={setRadius}
      />
      {!!error && <Notice kind="error">{error}</Notice>}
      <Row>
        <Button busy={busy} onPress={() => void save()}>
          Save coverage
        </Button>
        {capabilityId && (
          <Button disabled={busy} onPress={() => void save(true)}>
            Use company coverage
          </Button>
        )}
      </Row>
    </Subcard>
  );
}
function MatchingDemand({
  vendorId,
  capability,
}: {
  vendorId: number;
  capability: RecordData;
}) {
  const { api, contextKey } = useAdmin();
  const [offset, setOffset] = useState(0);
  const query = useRemote<RecordData>(`demand:${contextKey}:${offset}`, () =>
    api.get(
      `${root}/vendors/${vendorId}/matching-demand?limit=50&offset=${offset}`,
    ),
  );
  return (
    <Subcard title="Matching Partner Demand">
      {query.error && (
        <Notice kind="error">Unable to load matching demand.</Notice>
      )}
      {list(query.data)
        .filter((row) => row.capabilityId === capability.id)
        .map((row) => (
          <PartnerRate
            key={`${row.partnerId}:${row.workTypeId}`}
            vendorId={vendorId}
            capability={capability}
            demand={row}
          />
        ))}
      {!list(query.data).some((row) => row.capabilityId === capability.id) && (
        <Empty>No matching partner demand.</Empty>
      )}
      <Row>
        <Button
          disabled={offset === 0}
          onPress={() => setOffset(Math.max(0, offset - 50))}
        >
          Previous
        </Button>
        <Button
          disabled={list(query.data).length < 50}
          onPress={() => setOffset(offset + 50)}
        >
          Next
        </Button>
      </Row>
    </Subcard>
  );
}
function PartnerRate({
  vendorId,
  capability,
  demand,
}: {
  vendorId: number;
  capability: RecordData;
  demand: RecordData;
}) {
  const { api } = useAdmin();
  const initial = demand.ownOffer;
  const [draft, setDraft] = useState({
    price: String(
      initial?.unitPrice ?? capability.defaultRateCard?.unitPrice ?? "",
    ),
    unit: initial?.unit ?? capability.defaultRateCard?.unit ?? "per_hour",
    currency:
      initial?.currency ?? capability.defaultRateCard?.currency ?? "USD",
    notes: initial?.notes ?? "",
    conditions: initial?.commercialConditions ?? "",
    capacity: String(initial?.capacity ?? capability.capacity),
    available: initial?.availability?.available !== false,
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const set = (key: string, value: unknown) =>
    setDraft((current) => ({ ...current, [key]: value }));
  async function save() {
    if (busy) return;
    const capacity = Number(draft.capacity);
    if (
      !/^\d+(\.\d{1,2})?$/.test(draft.price) ||
      Number(draft.price) > 9999999999.99 ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 100000 ||
      !/^[A-Z]{3}$/.test(draft.currency)
    ) {
      setError("Check the rate, capacity and currency.");
      return;
    }
    setBusy(true);
    try {
      await api.put(`${root}/vendors/${vendorId}/partner-rates`, {
        vendorCapabilityId: capability.id,
        workTypeId: demand.workTypeId,
        unitPrice: Number(draft.price),
        unit: draft.unit,
        currency: draft.currency,
        notes: draft.notes.trim() || null,
        commercialConditions: draft.conditions.trim() || null,
        capacity,
        availability: { available: draft.available },
        active: true,
        ...(initial?.rateComponents
          ? { rateComponents: initial.rateComponents }
          : {}),
      });
      setError("");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Subcard title={`${demand.partnerName} — ${demand.name}`}>
      <Text style={styles.body}>{demand.description}</Text>
      <TextLine
        label="Required certifications"
        value={
          (demand.requiredCertifications ?? []).join(", ") || "None listed"
        }
      />
      <TextLine
        label="Approximate demand"
        value={String(demand.approximateDemand ?? 0)}
      />
      <Notice kind={demand.eligibility?.eligible ? "success" : "warning"}>
        {demand.eligibility?.eligible
          ? "Eligible for matching demand"
          : (demand.eligibility?.reasonCodes ?? [])
              .map(
                (code: string) =>
                  eligibilityReason[code] || "Eligibility needs review",
              )
              .join(" · ") || "Eligibility needs review"}
      </Notice>
      {(demand.locations ?? []).map((row: RecordData) => (
        <TextLine
          key={row.siteLocationId ?? row.id}
          label={row.siteName ?? row.name ?? "Location"}
          value={row.state ?? "Location unavailable"}
        />
      ))}
      <Grid columns={2}>
        <Field
          label="Unit price"
          value={draft.price}
          editable={!busy}
          onChangeText={(value) => set("price", value)}
        />
        <Select
          label="Unit"
          value={draft.unit}
          disabled={busy}
          options={unitOptions}
          onChangeValue={(value) => set("unit", value)}
        />
        <Field
          label="Currency"
          value={draft.currency}
          editable={!busy}
          onChangeText={(value) => set("currency", value.toUpperCase())}
        />
        <Field
          label="Capacity"
          value={draft.capacity}
          editable={!busy}
          onChangeText={(value) => set("capacity", value)}
        />
      </Grid>
      <Field
        label="Commercial conditions"
        value={draft.conditions}
        multiline
        editable={!busy}
        onChangeText={(value) => set("conditions", value)}
      />
      <Field
        label="Notes"
        value={draft.notes}
        multiline
        editable={!busy}
        onChangeText={(value) => set("notes", value)}
      />
      <Check
        label="Available"
        value={draft.available}
        onChangeValue={(value) => !busy && set("available", value)}
      />
      {!!error && <Notice kind="error">{error}</Notice>}
      <Button busy={busy} onPress={() => void save()}>
        Save Partner Rate
      </Button>
    </Subcard>
  );
}
function JobOffers({ vendorId }: { vendorId: number }) {
  const { api, contextKey, recoveryKey, navigate } = useAdmin();
  const journalKey = `${recoveryKey}:marketplace-accept:${vendorId}`;
  const query = useRemote<RecordData>(`offers:${contextKey}`, () =>
    api.get(`${root}/vendors/${vendorId}/job-offers`),
  );
  const [selected, setSelected] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [recovering, setRecovering] = useState(true);
  const operation = useRef<{
      id: number;
      version: number;
      key: string;
      selected: RecordData;
    } | null>(null),
    lock = useRef(false);
  useEffect(() => {
    let active = true;
    void secureStore
      .get(journalKey)
      .then((raw) => {
        if (!active || !raw) return;
        const retained = JSON.parse(raw);
        if (
          !Number.isSafeInteger(retained.id) ||
          !Number.isSafeInteger(retained.version) ||
          typeof retained.key !== "string" ||
          retained.selected?.id !== retained.id
        )
          throw Error(
            "The retained marketplace approval could not be verified. No write was sent.",
          );
        operation.current = retained;
        setSelected(retained.selected);
      })
      .catch((e) => {
        if (active) setError(friendlyError(e));
      })
      .finally(() => {
        if (active) setRecovering(false);
      });
    return () => {
      active = false;
    };
  }, [journalKey]);
  const open = (row: RecordData) =>
    ["offered", "vendor_reviewing"].includes(row.status) &&
    Date.parse(row.expiresAt) > Date.now();
  async function run(action: () => Promise<void>) {
    if (lock.current || recovering) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(
        friendlyError(
          e,
          "This offer changed. Refresh and review its current terms.",
        ),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Card
      title="Job Offers"
      icon="inbox"
      actions={
        <Button disabled={busy} onPress={() => void query.reload()}>
          Refresh
        </Button>
      }
      testID="marketplace-job-offers"
    >
      {!!error && <Notice kind="error">{error}</Notice>}
      {query.error && <Notice kind="error">Unable to load job offers.</Notice>}
      {!list(query.data).length && <Empty>No job offers.</Empty>}
      {list(query.data).map((row) => (
        <Subcard
          key={row.id}
          title={`Offer #${row.id} · ${row.status.replaceAll("_", " ")}`}
        >
          <Text style={styles.body}>{row.scope}</Text>
          {open(row) && (
            <Button
              disabled={busy || recovering || !!operation.current}
              onPress={() =>
                void run(async () => {
                  const current = await api.get<RecordData>(
                    `${root}/job-offers/${row.id}`,
                  );
                  if (!open(current)) throw Error("Offer is no longer open.");
                  setSelected(
                    current.status === "offered"
                      ? await api.post(`${root}/job-offers/${row.id}/review`, {
                          version: current.version,
                        })
                      : current,
                  );
                })
              }
            >
              Review offer
            </Button>
          )}
          {row.createdTicketId && (
            <Button onPress={() => navigate(`/tickets/${row.createdTicketId}`)}>
              Open ticket
            </Button>
          )}
          {row.status === "accepted" && <JobTickets offer={row} />}
        </Subcard>
      ))}
      <Modal
        visible={!!selected}
        title="Review & Accept Job"
        busy={busy}
        onClose={() => !busy && !operation.current && setSelected(null)}
        actions={
          <>
            <Button
              disabled={busy || !!operation.current}
              onPress={() => setSelected(null)}
            >
              Cancel
            </Button>
            <Button
              disabled={!selected || !open(selected) || !!operation.current}
              busy={busy}
              tone="danger"
              onPress={() =>
                void run(async () => {
                  await api.post(`${root}/job-offers/${selected?.id}/decline`, {
                    version: selected?.version,
                  });
                  setSelected(null);
                  await query.reload();
                })
              }
            >
              Decline
            </Button>
            <Button
              disabled={
                recovering ||
                !selected ||
                (!operation.current && !open(selected))
              }
              busy={busy}
              onPress={() =>
                void run(async () => {
                  if (!selected) return;
                  if (!operation.current) {
                    if (await secureStore.get(journalKey))
                      throw Error(
                        "An earlier marketplace approval is unresolved. Reopen it before starting another acceptance.",
                      );
                    operation.current = {
                      id: selected.id,
                      version: selected.version,
                      key: await createOperationId(),
                      selected,
                    };
                    await secureStore.set(
                      journalKey,
                      JSON.stringify(operation.current),
                    );
                  }
                  const original = operation.current;
                  if (
                    original.id !== selected.id ||
                    original.version !== selected.version
                  )
                    throw Error(
                      "Resolve the original acceptance before approving another offer.",
                    );
                  const receipt = await api.request<RecordData>(
                    "POST",
                    `${root}/job-offers/${original.id}/accept`,
                    { version: original.version },
                    { headers: { "Idempotency-Key": original.key } },
                  );
                  if (
                    !Number.isSafeInteger(receipt.ticketId) ||
                    receipt.ticketId <= 0
                  )
                    throw Error(
                      "The accepted job receipt is unverified. Retry the original approval.",
                    );
                  await secureStore.remove(journalKey);
                  operation.current = null;
                  setSelected(null);
                  await query.reload();
                  navigate(`/tickets/${receipt.ticketId}`);
                })
              }
            >
              {operation.current
                ? "Retry original acceptance"
                : "Confirm Accept"}
            </Button>
          </>
        }
      >
        {selected && <OfferSummary offer={selected} />}
        {!!operation.current && (
          <Notice>
            Acceptance is retained until verified. Retry the original approval.
          </Notice>
        )}
      </Modal>
    </Card>
  );
}
function OfferSummary({ offer }: { offer: RecordData }) {
  const terms = offer.commercialSnapshot ?? {};
  return (
    <>
      <TextLine
        label={`Offer #${offer.id}`}
        value={`Partner #${offer.partnerId} · Site #${offer.siteLocationId} · Service #${offer.workTypeId}`}
      />
      <Text style={styles.body}>{offer.scope}</Text>
      <TextLine
        label="Agreed rate"
        value={`${terms.currency ?? "—"} ${terms.unitPrice ?? "—"} / ${terms.unit ?? "—"}`}
      />
      {terms.gateContractor === true && (
        <Notice>Designated Gate contractor</Notice>
      )}
      {terms.automaticBilling === "hourly_usd" && terms.billingRules && (
        <Text style={styles.body}>
          Overtime after {terms.billingRules.dailyOtHours} hours/day or{" "}
          {terms.billingRules.weeklyOtHours} hours/week at{" "}
          {terms.billingRules.overtimeMultiplier}× the hourly rate.
        </Text>
      )}
      {terms.rateComponents && Object.keys(terms.rateComponents).length > 0 && (
        <Subcard title="Rate Components">
          {Object.entries(terms.rateComponents).map(([key, value]) => (
            <TextLine
              key={key}
              label={key}
              value={
                typeof value === "string" || typeof value === "number"
                  ? String(value)
                  : JSON.stringify(value)
              }
            />
          ))}
        </Subcard>
      )}
      {terms.automaticBilling === "manual_billing_required" && (
        <Notice>Manual billing is required for these terms.</Notice>
      )}
      <TextLine label="Crews" value={String(offer.crewCount)} />
      <TextLine
        label="Scheduled start"
        value={formatDate(offer.scheduledStartAt)}
      />
      <TextLine
        label="Scheduled end"
        value={formatDate(offer.scheduledEndAt)}
      />
      <TextLine label="Expires" value={formatDate(offer.expiresAt)} />
      <TextLine label="AFE" value={offer.afeReference || "—"} />
      <TextLine label="PO" value={offer.poReference || "—"} />
      {!!terms.commercialConditions && (
        <Text style={styles.body}>{terms.commercialConditions}</Text>
      )}
      {!!terms.notes && <Text style={styles.body}>{terms.notes}</Text>}
      {(offer.attachments ?? [])
        .filter((url: string) => url.startsWith("https://"))
        .map((url: string, index: number) => (
          <Button key={url} onPress={() => void openExternal(url)}>
            Attachment {index + 1}
          </Button>
        ))}
    </>
  );
}
function JobTickets({ offer }: { offer: RecordData }) {
  const { api, contextKey, recoveryKey, navigate } = useAdmin();
  const journalKey = `${recoveryKey}:marketplace-ticket:${offer.id}`;
  const query = useRemote<RecordData>(
    `job-tickets:${contextKey}:${offer.id}`,
    () => api.get(`${root}/job-offers/${offer.id}/tickets`),
  );
  const [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [recovering, setRecovering] = useState(true);
  const pending = useRef<RecordData | null>(null),
    lock = useRef(false);
  useEffect(() => {
    let active = true;
    void secureStore
      .get(journalKey)
      .then((raw) => {
        if (!active || !raw) return;
        const original = JSON.parse(raw);
        if (
          typeof original.key !== "string" ||
          !original.body?.requestedStartAt ||
          !original.body?.requestedEndAt
        )
          throw Error(
            "The retained shift ticket could not be verified. No write was sent.",
          );
        pending.current = original;
        setStart(original.body.requestedStartAt);
        setEnd(original.body.requestedEndAt);
      })
      .catch((e) => {
        if (active) setError(friendlyError(e));
      })
      .finally(() => {
        if (active) setRecovering(false);
      });
    return () => {
      active = false;
    };
  }, [journalKey]);
  async function save() {
    if (lock.current || recovering) return;
    const from = Date.parse(start),
      to = Date.parse(end);
    if (
      !pending.current &&
      (!offer.afeReference?.trim() ||
        !Number.isFinite(from) ||
        !Number.isFinite(to) ||
        to <= from ||
        from < Date.parse(offer.scheduledStartAt) ||
        to > Date.parse(offer.scheduledEndAt))
    ) {
      setError(
        "Choose a shift within the accepted job schedule. A saved AFE is required.",
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (!pending.current) {
        if (await secureStore.get(journalKey))
          throw Error(
            "Another original shift ticket is unresolved. Reopen it before starting another.",
          );
        pending.current = {
          body: {
            requestedStartAt: new Date(from).toISOString(),
            requestedEndAt: new Date(to).toISOString(),
          },
          key: await createOperationId(),
        };
        await secureStore.set(journalKey, JSON.stringify(pending.current));
      }
      const result = await api.request<RecordData>(
        "POST",
        `${root}/job-offers/${offer.id}/tickets`,
        pending.current.body,
        { headers: { "Idempotency-Key": pending.current.key } },
      );
      if (!Number.isSafeInteger(result.ticketId) || result.ticketId <= 0)
        throw Error(
          "The shift ticket receipt is unverified. Retry the original request.",
        );
      await secureStore.remove(journalKey);
      pending.current = null;
      await query.reload();
      navigate(`/tickets/${result.ticketId}`);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Subcard title="Job Tickets">
      <Text style={styles.muted}>
        Shift tickets inherit the accepted job scope, service, terms and AFE.
      </Text>
      {list(query.data).map((row) => (
        <Button key={row.id} onPress={() => navigate(`/tickets/${row.id}`)}>
          #{row.id} · {row.status.replaceAll("_", " ")}
        </Button>
      ))}
      <Field
        label="Shift start (local date and time)"
        value={start}
        editable={!busy && !recovering && !pending.current}
        placeholder="YYYY-MM-DDTHH:mm"
        onChangeText={setStart}
      />
      <Field
        label="Shift end (local date and time)"
        value={end}
        editable={!busy && !recovering && !pending.current}
        placeholder="YYYY-MM-DDTHH:mm"
        onChangeText={setEnd}
      />
      {!!error && <Notice kind="error">{error}</Notice>}
      <Button
        busy={busy}
        disabled={recovering || !offer.afeReference?.trim()}
        onPress={() => void save()}
      >
        {pending.current ? "Retry original ticket" : "Create shift ticket"}
      </Button>
    </Subcard>
  );
}
const eligibilityReason: Record<string, string> = {
  UNAUTHORIZED: "Access is unavailable",
  COMPANY_INACTIVE: "Company is inactive",
  CAPABILITY_INACTIVE: "Capability is inactive",
  SERVICE_MATCH_INACTIVE: "Service match is pending or inactive",
  OFFER_INACTIVE: "Set an active partner rate",
  SERVICE_AREA_MISSING: "Service coverage is missing",
  SERVICE_AREA_AMBIGUOUS: "Service coverage needs review",
  SERVICE_AREA_INVALID: "Verify the saved service base",
  SITE_COORDINATES_INVALID: "Partner site coordinates need verification",
  OUT_OF_SERVICE_AREA: "Out of Service Area",
  COMPLIANCE_STALE: "Compliance documents need review",
  CREDENTIAL_MISSING: "Required credentials are missing",
  INSUFFICIENT_CAPACITY: "Insufficient crew capacity",
  UNAVAILABLE: "Unavailable for new work",
  RELATIONSHIP_REQUIRED: "An approved operating relationship is required",
  RELATIONSHIP_RESTRICTED:
    "The partner must deliberately reopen this restricted relationship before new work can be accepted",
};
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
});
