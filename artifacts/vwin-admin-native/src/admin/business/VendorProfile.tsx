import React, { useEffect, useRef, useState } from "react";
import { Text, View, StyleSheet } from "react-native";
import { useAdmin, createOperationId,requireHost } from "../../shared/context";
import {
  PlatformAgreement,
  LogoEditor,
  CommunicationConnections,
  readCurrentLocation,
} from "./profileExtras";
import { useRemote } from "../../shared/data";
import {
  Page,
  Card,
  Subcard,
  Row,
  Grid,
  TextLine,
  Button,
  Field,
  Select,
  Check,
  Notice,
  Empty,
  Loading,
  Modal,
  Logo,
  Divider,
  formatDate,
  formatPhone,
} from "../../shared/ui";
import {
  RecordData,
  list,
  profileFields,
  profileDraft,
  friendlyError,
} from "./model";

export default function VendorProfile() {
  const { identity, contextKey } = useAdmin();
  return <Profile key={contextKey} vendorId={identity.vendorId ?? 0} />;
}
function Profile({ vendorId }: { vendorId: number }) {
  const { api, identity, brand, navigate, contextKey } = useAdmin();
  const vendor = useRemote<RecordData>(`vendor:${contextKey}:${vendorId}`, () =>
    api.get(`/api/vendors/${vendorId}`),
  );
  const ratings = useRemote<RecordData>(
    `ratings:${contextKey}:${vendorId}`,
    () => api.get(`/api/vendors/${vendorId}/ratings`),
  );
  const services = useRemote<RecordData>(
    `prices:${contextKey}:${vendorId}`,
    () => api.get(`/api/vendors/${vendorId}/work-types`),
  );
  const relationships = useRemote<RecordData>(
    `partners:${contextKey}:${vendorId}`,
    () => api.get(`/api/vendors/${vendorId}/partner-relationships`),
  );
  const area = useRemote<RecordData>(`area:${contextKey}:${vendorId}`, () =>
    api.get(`/api/hotlist/vendors/${vendorId}/operating-area`),
  );
  const [edit, setEdit] = useState<Record<string, string> | null>(null),
    [discard, setDiscard] = useState(false),
    [logoBusy, setLogoBusy] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [matches, setMatches] = useState<RecordData[]>([]),
    [confirmed, setConfirmed] = useState(false),
    [checkedName, setCheckedName] = useState("");
  const [rating, setRating] = useState(0),
    [review, setReview] = useState(""),
    [ratingOpen, setRatingOpen] = useState(false),
    [reviewsOpen, setReviewsOpen] = useState(false),
    [remove, setRemove] = useState("");
  const [radius, setRadius] = useState<string | null>(null),
    [partnerSearch, setPartnerSearch] = useState(""),
    [former, setFormer] = useState(false),
    [price, setPrice] = useState<RecordData | null>(null),
    [agreement, setAgreement] = useState(false),
    [currentLocation, setCurrentLocation] = useState(false);
  const baseline = useRef("");
  const canEdit =
    identity.role === "admin" ||
    (identity.role === "vendor" && identity.vendorId === vendorId);
  useEffect(() => {
    if (!edit || identity.role !== "admin") return;
    setConfirmed(false);
    setCheckedName("");
    let active = true;
    const name = edit.name.trim();
    const timer = setTimeout(() => {
      void api
        .post<RecordData>("/api/vendors/match", { name })
        .then((data) => {
          if (active) {
            setMatches(
              list(data, "matches").filter((row) => row.id !== vendorId),
            );
            setCheckedName(name);
          }
        })
        .catch(() => {
          if (active)
            setError(
              "Unable to check for similar vendors. Try again before saving.",
            );
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [edit?.name]);
  async function run(action: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      setNotice(success);
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function startEdit() {
    const draft = profileDraft(vendor.data ?? {});
    baseline.current = JSON.stringify(draft);
    setEdit(draft);
    setError("");
  }
  function closeEdit() {
    if (busy || logoBusy) return;
    if (JSON.stringify(edit) !== baseline.current) setDiscard(true);
    else setEdit(null);
  }
  async function save() {
    if (logoBusy || !edit || !edit.name.trim() || !edit.contactEmail.trim())
      return;
    if (
      identity.role === "admin" &&
      (checkedName !== edit.name.trim() || (matches.length > 0 && !confirmed))
    ) {
      setError(
        "Check for similar vendors and confirm this is a different vendor before saving.",
      );
      return;
    }
    const payload = Object.fromEntries(
      Object.entries(edit).map(([key, value]) => [
        key,
        value.trim() ||
          (["name", "contactName", "contactEmail"].includes(key) ? "" : null),
      ]),
    );
    if (
      await run(
        () => api.patch(`/api/vendors/${vendorId}`, payload),
        "Vendor updated.",
      )
    ) {
      setEdit(null);
      await vendor.reload();
    }
  }
  if (!vendorId)
    return (
      <Page title="Vendor Profile" icon="building">
        <Empty>Select a company to view its profile.</Empty>
      </Page>
    );
  if (vendor.loading)
    return (
      <Page title="Vendor Profile" icon="building">
        <Loading />
      </Page>
    );
  const value = vendor.data;
  if (!value)
    return (
      <Page title="Vendor Profile" icon="building">
        <Notice kind="error">Unable to load vendor information.</Notice>
        <Button onPress={() => void vendor.reload()}>Retry</Button>
      </Page>
    );
  return (
    <Page title={value.name} icon="building">
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!notice && <Notice>{notice}</Notice>}
      <Card title="Vendor Information" icon="users" testID="vendor-information" bodyStyle={{gap:6}}>
        <View style={{gap:6,paddingBottom:6,alignItems:'flex-start'}}>
          <Logo
            uri={value.logoUrl || value.logoSquareUrl || brand.companyLogoUrl}
            width={176}
            height={56}
            fitIntrinsic
          />
          <Text style={styles.muted}>
            Vendor since {formatDate(value.createdAt)}
          </Text>
        </View>
        <TextLine
          label="Physical Address"
          value={value.physicalAddress || "—"}
        />
        <TextLine label="Billing Address" value={value.billingAddress || "—"} />
        <TextLine
          label="Business Phone"
          value={formatPhone(value.businessPhone) || "—"}
        />
        <TextLine
          label="Hours of Operation"
          value={value.hoursOfOperation || "—"}
        />
        <Grid columns={2}>
          <TextLine label="State Tax ID" value={value.stateTaxId || "—"} />
          <TextLine label="Federal Tax ID" value={value.federalTaxId || "—"} />
        </Grid>
        <Divider />
        <View style={styles.about}>
          <Text style={styles.heading}>About Us</Text>
          <Text style={styles.body}>{value.blurb || "—"}</Text>
        </View>
        <Divider />
        <Row style={{alignItems:'flex-end',gap:12}}>
          <View style={{gap:6}}>
            <Text style={styles.muted}>Operating Radius</Text>
            <Button icon="map-pin" disabled={!canEdit} style={{minHeight:44}} onPress={() => setRadius(String(area.data?.operatingRadiusMiles ?? ""))}>
              {area.data?.operatingRadiusMiles == null ? "Not set" : `${area.data.operatingRadiusMiles} miles`}
            </Button>
          </View>
          {canEdit && (
            <>
              <Button icon="file-text" style={{minHeight:44,alignSelf:'flex-end'}} onPress={() => setAgreement(true)}>
                View Platform Agreement
              </Button>
              <Button icon="pencil" style={{minHeight:44,alignSelf:'flex-end'}} onPress={startEdit}>
                Edit
              </Button>
            </>
          )}
        </Row>
        {canEdit && <CommunicationConnections />}
      </Card>
      <Card title="Ratings & Reviews" icon="star" testID="vendor-ratings">
        {ratings.error ? (
          <Notice kind="error">Unable to load ratings.</Notice>
        ) : (
          <Row>
            <Text style={styles.stars}>
              {stars(ratings.data?.average ?? 0)}
            </Text>
            <Text style={styles.body}>
              {ratings.data?.count
                ? `${Number(ratings.data.average).toFixed(1)} · ${ratings.data.count} ratings`
                : "No ratings yet"}
            </Text>
          </Row>
        )}
        {identity.role === "partner" && (
          <Subcard title="Your Rating">
            <Text style={styles.stars}>
              {stars(ratings.data?.myRating?.rating ?? 0)}
            </Text>
            <Text style={styles.body}>
              {ratings.data?.myRating?.review ?? ""}
            </Text>
            <Row>
              <Button
                onPress={() => {
                  setRating(ratings.data?.myRating?.rating ?? 0);
                  setReview(ratings.data?.myRating?.review ?? "");
                  setRatingOpen(true);
                }}
              >
                {ratings.data?.myRating ? "Edit Rating" : "Add Rating"}
              </Button>
              {ratings.data?.myRating && (
                <Button tone="danger" onPress={() => setRemove("rating")}>
                  Remove
                </Button>
              )}
            </Row>
          </Subcard>
        )}
        <Button
          onPress={() => setReviewsOpen(!reviewsOpen)}
        >{`Reviews (${list(ratings.data).length})`}</Button>
        {reviewsOpen &&
          list(ratings.data).map((row) => (
            <Subcard key={row.id} title={row.partnerName}>
              <Row>
                <Text style={styles.stars}>{stars(row.rating)}</Text>
                <Text style={styles.muted}>
                  {formatDate(row.updatedAt || row.createdAt)}
                </Text>
              </Row>
              <Text style={styles.body}>
                {row.review || "No written review"}
              </Text>
            </Subcard>
          ))}
      </Card>
      {identity.membershipRole === "admin" && <TranscriptionPolicy />}
      {canEdit && (
        <Card
          title={`Partner Approvals (${list(relationships.data).length})`}
          icon="handshake"
          testID="vendor-partners"
        >
          <Field
            label="Search partners"
            value={partnerSearch}
            onChangeText={setPartnerSearch}
          />
          {relationships.error && (
            <Notice kind="error">Unable to load partner relationships.</Notice>
          )}
          {["Current Partners", "Former Partners"].map((title, index) => (
            <Subcard key={title} title={title}>
              {index === 1 && (
                <Button onPress={() => setFormer(!former)}>
                  {former ? "Hide former partners" : "Show former partners"}
                </Button>
              )}
              {(index === 0 || former) &&
                list(relationships.data)
                  .filter(
                    (row) =>
                      (row.status === "revoked") === (index === 1) &&
                      row.partnerName
                        .toLowerCase()
                        .includes(partnerSearch.toLowerCase()),
                  )
                  .map((row) => <Partner key={row.partnerId} row={row} />)}
            </Subcard>
          ))}
        </Card>
      )}
      <Card
        title={`Services & Pricing (${list(services.data).filter((row) => row.selected).length})`}
        icon="receipt"
        actions={
          canEdit ? (
            <Button onPress={() => navigate("/vendor-catalog")}>
              Add/Update Services/Prices
            </Button>
          ) : undefined
        }
        testID="vendor-services"
      >
        {services.error && (
          <Notice kind="error">Unable to load services and prices.</Notice>
        )}
        {!list(services.data).some((row) => row.selected) && (
          <Empty>No services selected.</Empty>
        )}
        {[
          ...new Set(
            list(services.data)
              .filter((row) => row.selected)
              .map((row) => row.partnerName || "General services"),
          ),
        ].map((partner) => (
          <Subcard key={partner} title={partner}>
            {list(services.data)
              .filter(
                (row) =>
                  row.selected &&
                  (row.partnerName || "General services") === partner,
              )
              .map((row) => (
                <Row key={row.id}>
                  <Text style={styles.body}>{row.name}</Text>
                  <TextLine
                    label={row.unit?.replaceAll("_", " ") || "Rate"}
                    value={
                      row.unitPrice == null
                        ? "Not set"
                        : `${row.currency || "USD"} ${row.unitPrice}`
                    }
                  />
                  {canEdit && (
                    <Button
                      onPress={() =>
                        setPrice({
                          ...row,
                          unitPrice: row.unitPrice ?? "",
                          unit: row.unit ?? "",
                          currency: row.currency ?? "USD",
                          notes: row.notes ?? "",
                          priceChangeReason: "",
                        })
                      }
                    >
                      Edit price
                    </Button>
                  )}
                </Row>
              ))}
          </Subcard>
        ))}
      </Card>
      {identity.role === "admin" && (
        <Button tone="danger" onPress={() => setRemove("vendor")}>
          Remove Vendor
        </Button>
      )}
      <Modal
        visible={!!edit}
        title="Edit Vendor"
        icon="pencil"
        busy={busy || logoBusy}
        onClose={closeEdit}
        actions={
          <>
            <Button disabled={busy || logoBusy} onPress={closeEdit}>
              Cancel
            </Button>
            <Button busy={busy || logoBusy} onPress={() => void save()}>
              Save Changes
            </Button>
          </>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        <LogoEditor
          active={!!edit}
          onBusyChange={setLogoBusy}
          vendorId={vendorId}
          value={value}
          onSaved={vendor.reload}
        />
        {edit &&
          profileFields.map(([key, label]) => (
            <Field
              key={key}
              label={label}
              value={edit[key]}
              required={key === "name" || key === "contactEmail"}
              multiline={[
                "physicalAddress",
                "billingAddress",
                "blurb",
              ].includes(key)}
              editable={!busy}
              onChangeText={(text) => setEdit({ ...edit, [key]: text })}
            />
          ))}
        {!!matches.length && (
          <>
            <Notice>
              Similar vendors: {matches.map((row) => row.name).join(", ")}
            </Notice>
            <Check
              label="This is a different vendor"
              value={confirmed}
              onChangeValue={setConfirmed}
            />
          </>
        )}
      </Modal>
      <Modal
        visible={discard}
        title="Discard unsaved changes?"
        onClose={() => setDiscard(false)}
        actions={
          <>
            <Button onPress={() => setDiscard(false)}>Keep editing</Button>
            <Button
              tone="danger"
              onPress={() => {
                setEdit(null);
                setDiscard(false);
              }}
            >
              Discard
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Your unsaved vendor changes will be discarded.
        </Text>
      </Modal>
      <Modal
        visible={radius !== null}
        title="Operating Radius"
        busy={busy}
        onClose={() => !busy && setRadius(null)}
        actions={
          <Button
            busy={busy}
            onPress={() =>
              void (async () => {
                const miles = radius?.trim() ? Number(radius) : null;
                if (
                  miles !== null &&
                  (!Number.isFinite(miles) || miles < 0 || miles > 5000)
                ) {
                  setError("Enter a radius between 0 and 5,000 miles.");
                  return;
                }
                if (
                  await run(
                    async () =>
                      api.patch(
                        `/api/hotlist/vendors/${vendorId}/operating-area`,
                        {
                          operatingRadiusMiles: miles,
                          ...(currentLocation
                            ? { currentLocation: await readCurrentLocation() }
                            : {}),
                        },
                      ),
                    "Operating radius saved.",
                  )
                ) {
                  setRadius(null);
                  await area.reload();
                }
              })()
            }
          >
            Save radius
          </Button>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        <Field
          label="Radius (miles)"
          value={radius ?? ""}
          editable={!busy}
          keyboardType="numeric"
          onChangeText={setRadius}
        />
        <Check
          label="Use my current location as the operating center"
          value={currentLocation}
          disabled={busy}
          onChangeValue={setCurrentLocation}
        />
        <Text style={styles.muted}>
          Leave blank to remove the radius. The saved operating center is
          retained.
        </Text>
      </Modal>
      <Modal
        visible={ratingOpen}
        title="Your Rating"
        busy={busy}
        onClose={() => !busy && setRatingOpen(false)}
        actions={
          <Button
            disabled={rating < 1}
            busy={busy}
            onPress={() =>
              void (async () => {
                if (
                  await run(
                    () =>
                      api.post(`/api/vendors/${vendorId}/ratings`, {
                        rating,
                        review: review.trim() || null,
                      }),
                    "Rating saved.",
                  )
                ) {
                  setRatingOpen(false);
                  await ratings.reload();
                }
              })()
            }
          >
            Save Rating
          </Button>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        <Select
          label="Stars"
          value={String(rating)}
          options={[
            { value: "0", label: "Pick a rating" },
            ...[1, 2, 3, 4, 5].map((n) => ({
              value: String(n),
              label: `${n} of 5`,
            })),
          ]}
          onChangeValue={(text) => setRating(Number(text))}
        />
        <Field
          label="Review"
          value={review}
          multiline
          editable={!busy}
          onChangeText={setReview}
        />
      </Modal>
      <Modal
        visible={!!remove}
        title={remove === "vendor" ? "Remove Vendor?" : "Remove your rating?"}
        busy={busy}
        onClose={() => !busy && setRemove("")}
        actions={
          <>
            <Button disabled={busy} onPress={() => setRemove("")}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (
                    await run(
                      () =>
                        api.delete(
                          `/api/vendors/${vendorId}${remove === "rating" ? "/ratings" : ""}`,
                        ),
                      "Removed.",
                    )
                  ) {
                    const removed = remove;
                    setRemove("");
                    if (removed === "vendor") await requireHost().close();
                    else await ratings.reload();
                  }
                })()
              }
            >
              Confirm Remove
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          {remove === "vendor"
            ? `Remove ${value.name}? This action cannot be undone.`
            : "Your standalone partner rating will be removed."}
        </Text>
      </Modal>
      <Modal
        visible={!!price}
        title={`Edit price · ${price?.name ?? ""}`}
        busy={busy}
        onClose={() => !busy && setPrice(null)}
        actions={
          <Button
            busy={busy}
            onPress={() =>
              void (async () => {
                if (!price || !/^\d+(\.\d+)?$/.test(price.unitPrice)) {
                  setError("Enter a valid nonnegative price.");
                  return;
                }
                if (
                  await run(
                    () =>
                      api.put(
                        `/api/vendors/${vendorId}/work-types/${price.id}/price`,
                        {
                          partnerId: price.partnerId,
                          unitPrice: price.unitPrice.trim(),
                          unit: price.unit || null,
                          currency: price.currency.trim().toUpperCase(),
                          notes: price.notes.trim() || null,
                          ...(price.priceChangeReason.trim()
                            ? {
                                priceChangeReason:
                                  price.priceChangeReason.trim(),
                              }
                            : {}),
                        },
                      ),
                    "Price saved.",
                  )
                ) {
                  setPrice(null);
                  await services.reload();
                }
              })()
            }
          >
            Save Price
          </Button>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        {price && (
          <>
            <Field
              label="Unit price"
              value={price.unitPrice}
              keyboardType="decimal-pad"
              editable={!busy}
              onChangeText={(text) => setPrice({ ...price, unitPrice: text })}
            />
            <Select
              label="Unit"
              value={price.unit}
              onChangeValue={(unit) => setPrice({ ...price, unit })}
              options={["", "per_hour", "per_day", "per_job", "lump_sum"].map(
                (unit) => ({
                  value: unit,
                  label: unit.replaceAll("_", " ") || "Not set",
                }),
              )}
            />
            {["currency", "notes", "priceChangeReason"].map((key) => (
              <Field
                key={key}
                label={
                  key === "priceChangeReason"
                    ? "Price change reason"
                    : key === "notes"
                      ? "Notes"
                      : "Currency"
                }
                value={price[key]}
                editable={!busy}
                multiline={key !== "currency"}
                onChangeText={(text) => setPrice({ ...price, [key]: text })}
              />
            ))}
          </>
        )}
      </Modal>
      <PlatformAgreement
        visible={agreement}
        onClose={() => setAgreement(false)}
      />
    </Page>
  );
}
function Partner({ row }: { row: RecordData }) {
  const { api, navigate, contextKey } = useAdmin();
  const [open, setOpen] = useState(false);
  const detail = useRemote<RecordData>(
    `partner-detail:${contextKey}:${row.partnerId}:${open}`,
    () =>
      open ? api.get(`/api/partners/${row.partnerId}`) : Promise.resolve({}),
  );
  return (
    <Subcard title={row.partnerName}>
      <Row>
        <Logo uri={row.partnerLogoSquareUrl || row.partnerLogoUrl} size={40} />
        <Text style={styles.body}>
          {String(row.status).replaceAll("_", " ")}
        </Text>
        <Button onPress={() => setOpen(!open)}>Partner details</Button>
        <Button
          onPress={() => navigate(`/invoices?partnerId=${row.partnerId}`)}
        >
          Billing
        </Button>
      </Row>
      {!!row.notes && <Text style={styles.muted}>{row.notes}</Text>}
      {open && (
        <>
          <TextLine label="Contact" value={detail.data?.contactName || "—"} />
          <TextLine label="Email" value={detail.data?.contactEmail || "—"} />
          <TextLine
            label="Phone"
            value={formatPhone(detail.data?.contactPhone)}
          />
          <TextLine label="Approved" value={formatDate(row.approvedAt)} />
        </>
      )}
    </Subcard>
  );
}
function TranscriptionPolicy() {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData>(`transcription:${contextKey}`, () =>
    api.get("/api/work-hub/calls/transcription-policy"),
  );
  const [review, setReview] = useState<boolean | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const operation = useRef<RecordData | null>(null);
  return (
    <Card title="Company transcription policy" icon="mic">
      <Text style={styles.body}>
        Authorize transcription for all company employees in internal calls,
        meetings and voicemail without individual prompts. Guests and external
        participants require separate authorization. A persistent transcription
        notice is shown to participants. Microphone permissions and audio
        controls still apply.
      </Text>
      {query.error && (
        <Notice kind="error">
          Unable to load company transcription policy.
        </Notice>
      )}
      <TextLine
        label="Company transcription"
        value={query.data?.policy?.enabled ? "Enabled" : "Disabled"}
      />
      {query.data?.policy && (
        <TextLine
          label={`Policy v${query.data.policy.version}`}
          value={`Administrator #${query.data.policy.verifiedByUserId} · ${formatDate(query.data.policy.effectiveAt)}`}
        />
      )}{" "}
      {query.data && !query.data.available && (
        <Notice>Transcription is unavailable in this environment.</Notice>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      {review === null ? (
        <Button
          disabled={busy || !query.data}
          onPress={() => setReview(!query.data?.policy?.enabled)}
        >
          {query.data?.policy?.enabled
            ? "Disable transcription"
            : "Enable transcription"}
        </Button>
      ) : (
        <Subcard title="Review company policy">
          <Text style={styles.body}>
            {review ? "Enable" : "Disable"} company transcription?
          </Text>
          <Row>
            <Button
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (busy) return;
                  setBusy(true);
                  setError("");
                  operation.current ??= {
                    enabled: review,
                    expectedVersion: query.data?.policy?.version ?? 0,
                    operationId: await createOperationId(),
                  };
                  try {
                    const saved = await api.put<RecordData>(
                      "/api/work-hub/calls/transcription-policy",
                      operation.current,
                    );
                    const verified = await api.get<RecordData>(
                      "/api/work-hub/calls/transcription-policy",
                    );
                    if (
                      !verified.policy ||
                      verified.policy.enabled !== operation.current.enabled ||
                      verified.policy.version !== saved.policy?.version
                    )
                      throw Error(
                        "Could not verify the saved company policy. Refresh before retrying.",
                      );
                    operation.current = null;
                    setReview(null);
                    await query.reload();
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              Confirm
            </Button>
            <Button
              disabled={busy || !!operation.current}
              onPress={() => setReview(null)}
            >
              Cancel
            </Button>
          </Row>
        </Subcard>
      )}
      <Button disabled={busy} onPress={() => void query.reload()}>
        Refresh
      </Button>
    </Card>
  );
}
function stars(value: number) {
  return (
    "★".repeat(Math.max(0, Math.min(5, Math.round(value)))) +
    "☆".repeat(5 - Math.max(0, Math.min(5, Math.round(value))))
  );
}
const styles = StyleSheet.create({
  about: { gap: 6, paddingVertical: 12 },
  heading: { fontSize: 14, fontWeight: "600", color: "#ececec" },
  body: { fontSize: 14, color: "#ececec", lineHeight: 21, flexShrink: 1 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
  stars: { fontSize: 23, color: "#f59e0b" },
});
