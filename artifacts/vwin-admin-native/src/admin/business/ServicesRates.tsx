import {Text, typography} from '../../shared/appearance';
import React, { useEffect, useState } from "react";
import {StyleSheet} from "react-native";
import { useAdmin } from "../../shared/context";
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
} from "../../shared/ui";
import {
  catalogPayload,
  friendlyError,
  list,
  options,
  RecordData,
} from "./model";
import { MarketplaceCards } from "./marketplace";
export default function ServicesRates() {
  const { contextKey } = useAdmin();
  return <Catalog key={contextKey} />;
}
function Catalog() {
  const { api, identity, contextKey, features } = useAdmin();
  const id = identity.vendorId;
  const query = useRemote<RecordData>(`catalog:${contextKey}`, () =>
    api.get(`/api/vendors/${id}/work-types`),
  );
  const partners = useRemote<RecordData>(`catalog-partners:${contextKey}`, () =>
    api.get(`/api/vendors/${id}/work-type-partners`),
  );
  const [drafts, setDrafts] = useState<Record<number, RecordData>>({}),
    [search, setSearch] = useState(""),
    [partner, setPartner] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [afe, setAfe] = useState<RecordData | null>(null);
  useEffect(() => {
    if (query.data)
      setDrafts(
        Object.fromEntries(
          list(query.data).map((row) => [
            row.id,
            {
              selected: row.selected,
              unitPrice: row.unitPrice ?? "",
              unit: row.unit ?? "",
              currency: row.currency ?? "USD",
              notes: row.notes ?? "",
            },
          ]),
        ),
      );
  }, [query.data]);
  const rows = list(query.data),
    selected = Object.values(drafts).filter((row) => row.selected),
    missing = selected.filter((row) => !String(row.unitPrice).trim()).length;
  const visible = rows.filter(
    (row) =>
      (!search ||
        `${row.name} ${row.category ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!partner ||
        list(partners.data, "workTypePartners").some(
          (pair) =>
            pair.workTypeId === row.id && pair.partnerId === Number(partner),
        )),
  );
  const recommended = partner
    ? rows.filter(
        (row) =>
          !drafts[row.id]?.selected &&
          list(partners.data, "partnerWorkTypes").some(
            (pair) =>
              pair.workTypeId === row.id && pair.partnerId === Number(partner),
          ) &&
          (!search ||
            `${row.name} ${row.category ?? ""}`
              .toLowerCase()
              .includes(search.toLowerCase())),
      )
    : [];
  const change = (row: RecordData, key: string, value: unknown) =>
    setDrafts((current) => ({
      ...current,
      [row.id]: { ...current[row.id], [key]: value },
    }));
  async function save() {
    if (busy) return;
    const payload = catalogPayload(drafts, rows, partner);
    if (
      payload.items.some(
        (row) =>
          (row.unitPrice !== null &&
            (!/^\d+(\.\d+)?$/.test(row.unitPrice) ||
              Number(row.unitPrice) < 0)) ||
          !row.currency ||
          row.currency.length !== 3,
      )
    ) {
      setError("Check unit prices and three-letter currency codes.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.put(`/api/vendors/${id}/work-types`, payload);
      setNotice("Services and rates saved.");
      await query.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  if (!id)
    return (
      <Page title="Services & Rates Catalog" icon="shopping-cart">
        <Empty>Select a company to manage its catalog.</Empty>
      </Page>
    );
  function service(row: RecordData) {
    const draft = drafts[row.id];
    if (!draft) return null;
    return (
      <Subcard key={row.id} title={row.name}>
        <Row>
          <Check
            label="Offered service"
            value={draft.selected}
            onChangeValue={(value) => !busy && change(row, "selected", value)}
          />
          <Button onPress={() => setAfe(row)}>AFE by site</Button>
        </Row>
        {draft.selected && (
          <>
            <Grid columns={3}>
              <Field
                label="Unit price"
                value={draft.unitPrice}
                editable={!busy}
                keyboardType="decimal-pad"
                onChangeText={(value) => change(row, "unitPrice", value)}
              />
              <Select
                label="Unit"
                disabled={busy}
                value={draft.unit}
                options={[
                  { value: "", label: "Not set" },
                  ...options(["per_hour", "per_day", "per_job", "lump_sum"]),
                ]}
                onChangeValue={(value) => change(row, "unit", value)}
              />
              <Field
                label="Currency"
                value={draft.currency}
                editable={!busy}
                onChangeText={(value) =>
                  change(row, "currency", value.toUpperCase())
                }
              />
            </Grid>
            <Field
              label="Notes"
              value={draft.notes}
              multiline
              editable={!busy}
              onChangeText={(value) => change(row, "notes", value)}
            />
          </>
        )}
        {!!row.partnerName && (
          <TextLine label="Partner" value={row.partnerName} />
        )}
      </Subcard>
    );
  }
  return (
    <Page title="Services & Rates Catalog" icon="shopping-cart">
      {features.semanticServiceMarketplaceEnabled &&
        (identity.role === "admin" || identity.membershipRole === "admin") && (
          <MarketplaceCards vendorId={id} />
        )}
      {!!missing && (
        <Notice kind="warning">
          Set rates for your selected services. {missing} selected services do
          not have a price yet.
        </Notice>
      )}
      <Card
        title="Services & Rates"
        icon="receipt"
        actions={
          <Button
            busy={busy}
            disabled={query.loading || !query.data}
            onPress={() => void save()}
          >
            Save changes
          </Button>
        }
      >
        <Text style={styles.muted}>
          Select the services your company offers and maintain its pricing.
        </Text>
        {!!error && <Notice kind="error">{error}</Notice>}
        {!!notice && <Notice>{notice}</Notice>}
        <Row>
          <Field
            label="Search services"
            value={search}
            onChangeText={setSearch}
          />
          <Select
            label="Partner"
            value={partner}
            onChangeValue={setPartner}
            options={[
              { value: "", label: "All partners" },
              ...list(partners.data, "partners").map((row) => ({
                value: String(row.id),
                label: row.name,
              })),
            ]}
          />
          <TextLine label="Selected services" value={String(selected.length)} />
        </Row>
        {query.loading ? (
          <Loading />
        ) : query.error ? (
          <>
            <Notice kind="error">Unable to load the service catalog.</Notice>
            <Button onPress={() => void query.reload()}>Retry</Button>
          </>
        ) : (
          <>
            {!!recommended.length && (
              <Subcard title="Recommended for this partner">
                {recommended.map((row) => (
                  <Row key={row.id}>
                    <Text style={styles.body}>{row.name}</Text>
                    <Button
                      disabled={busy}
                      onPress={() => change(row, "selected", true)}
                    >
                      Add
                    </Button>
                  </Row>
                ))}
              </Subcard>
            )}
            {[
              ...new Set(
                visible.map((row) => row.category?.trim() || "Uncategorized"),
              ),
            ]
              .sort()
              .map((category) => (
                <Subcard key={category} title={category}>
                  {visible
                    .filter(
                      (row) =>
                        (row.category?.trim() || "Uncategorized") === category,
                    )
                    .map(service)}
                </Subcard>
              ))}
            {!visible.length && <Empty>No services match these filters.</Empty>}
          </>
        )}
      </Card>
      <AfeModal row={afe} vendorId={id} onClose={() => setAfe(null)} />
    </Page>
  );
}
function AfeModal({
  row,
  vendorId,
  onClose,
}: {
  row: RecordData | null;
  vendorId: number;
  onClose: () => void;
}) {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData>(`afe:${contextKey}:${row?.id}`, () =>
    row
      ? api.get(`/api/vendors/${vendorId}/work-types/${row.id}/site-afes`)
      : Promise.resolve({ items: [] }),
  );
  return (
    <Modal
      visible={!!row}
      title={`AFE by site · ${row?.name ?? ""}`}
      onClose={onClose}
    >
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <Notice kind="error">Unable to load site AFEs.</Notice>
      ) : list(query.data).length ? (
        list(query.data).map((item) => (
          <Subcard
            key={item.siteId ?? item.siteLocationId}
            title={item.siteName}
          >
            <TextLine label="Partner" value={item.partnerName} />
            <TextLine label="AFE" value={item.afeNumber || item.afe || "—"} />
          </Subcard>
        ))
      ) : (
        <Empty>No site AFEs are assigned for this service.</Empty>
      )}
    </Modal>
  );
}
const styles = StyleSheet.create({
  muted: {...typography.muted},
  body: {...typography.body, flexShrink: 1},
});
