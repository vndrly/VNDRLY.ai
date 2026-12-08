import {Text, typography} from '../../shared/appearance';
import { useFileSelections } from "./fileSelections";
import { ticketPrintDocument } from "./ticketPrint";
import React, { useEffect, useRef, useState } from "react";
import {StyleSheet} from "react-native";
import {
  useAdmin,
  getCurrentLocation,
  pickFile,
  createOperationId,
  secureStore,
  printDocument,
} from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Page,
  Card,
  Subcard,
  Row,
  Grid,
  TextLine,
  Field,
  Select,
  Button,
  Notice,
  Modal,
  Empty,
  Loading,
  Logo,
  Metric,
  formatDate,
  formatMoney,
} from "../../shared/ui";
import { RecordData, list, options, friendlyError } from "./model";
import { computeTicketTaxPreview } from "../../../../../lib/db/src/ticket-tax-preview";
import { TicketProof, TicketVisits, TicketAudit } from "./ticketProof";
import { TicketCrew, TicketSchedule } from "./ticketCrew";
import { TicketComments, TicketAttention } from "./ticketSocial";
import { TicketPollingProvider, useTicketPolling } from "./ticketPolling";
export default function TicketDetail({ id: provided }: { id?: number } = {}) {
  const { route, contextKey } = useAdmin();
  const id = provided ?? Number(route.match(/\/tickets\/(\d+)/)?.[1]);
  return <Detail key={`${contextKey}:${id}`} id={id} />;
}
function Detail({ id }: { id: number }) {
  const {
    api,
    identity,
    contextKey,
    recoveryKey,
    navigate,
    uploadFile,
    downloadFile,
  } = useAdmin();
  const query = useRemote<RecordData>(`ticket:${contextKey}:${id}`, () =>
    api.get(`/api/tickets/${id}`),
  );
  const ticket = query.data;
  const lines = useRemote<RecordData[]>(
    `ticket-lines:${contextKey}:${id}`,
    () => api.get(`/api/tickets/${id}/line-items`),
  );
  const notes = useRemote<RecordData[]>(
    `ticket-notes:${contextKey}:${id}`,
    () => api.get(`/api/tickets/${id}/note-logs`),
  );
  const site = useRemote<RecordData>(
    `ticket-site:${contextKey}:${ticket?.siteLocationId}`,
    () =>
      ticket?.siteLocationId
        ? api.get(`/api/site-locations/${ticket.siteLocationId}`)
        : Promise.resolve({}),
  );
  const eligible = useRemote<RecordData[]>(
    `ticket-eligible:${contextKey}:${ticket?.vendorId}:${id}`,
    () =>
      ticket?.vendorId
        ? api.get(
            `/api/field-employees?vendorId=${ticket.vendorId}&ticketId=${id}`,
          )
        : Promise.resolve([]),
  );
  const proof = useRemote<RecordData>(
    `ticket-submissions:${contextKey}:${id}`,
    () => api.get(`/api/tickets/${id}/proof-submissions`),
  );
  const [revision, setRevision] = useState<number | null>(null),
    [edit, setEdit] = useState<RecordData | null>(null),
    [note, setNote] = useState(""),
    [action, setAction] = useState(""),
    [form, setForm] = useState<RecordData>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [assignmentRemoved, setAssignmentRemoved] = useState(false),
    [schedule, setSchedule] = useState(false),
    [newLine, setNewLine] = useState<RecordData | null>(null),
    [removeLine, setRemoveLine] = useState<RecordData | null>(null),
    [discard, setDiscard] = useState(false);
  const lock = useRef(false),
    pending = useRef<RecordData | null>(null),
    alive = useRef(true);
  const pendingKey = `${recoveryKey}:ticket-action:${id}`;
  const files = useFileSelections(action === "disperse-funds");
  const polling = useTicketPolling(
    [query, lines, notes, site, eligible, proof],
    busy ||
      !!edit ||
      !!action ||
      schedule ||
      !!newLine ||
      !!removeLine ||
      !!note.trim() ||
      !!pending.current,
  );
  useEffect(() => {
    alive.current = true;
    void secureStore.get(pendingKey).then((raw) => {
      if (!alive.current || !raw) return;
      const original = JSON.parse(raw);
      pending.current = original;
      setAction(original.action);
      setForm(original.form);
      setNotice(
        "An earlier approval is retained. Refresh its outcome or retry the same reviewed action.",
      );
    });
    return () => {
      alive.current = false;
    };
  }, []);
  async function refresh() {
    await polling.reloadAll();
  }
  async function run(work: () => Promise<unknown>, success = "Saved.") {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
      if (alive.current) setNotice(success);
      return true;
    } catch (e) {
      const code = (e as any)?.details?.code || (e as any)?.details?.error;
      if (["site_vendor_mismatch", "work_type_not_allowed"].includes(code))
        setAssignmentRemoved(true);
      if (alive.current) setError(friendlyError(e));
      return false;
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function begin(name: string, initial: RecordData = {}) {
    if (pending.current) return;
    setAction(name);
    setForm({
      reason: "",
      note: "",
      paymentMethod: "etf",
      paymentReference: "",
      paymentReceiptUrl: null,
      rating: "0",
      review: "",
      startingMileage: "",
      ...initial,
    });
    setError("");
  }
  const canEdit =
      !!ticket && !["approved", "cancelled"].includes(ticket.status),
    canWriteDetails = canEdit && !["admin", "partner"].includes(identity.role),
    canRoster = canEdit && identity.role !== "partner",
    approvalAdmin =
      identity.role === "admin" ||
      (identity.role === "partner" && identity.membershipRole === "admin");
  const canApprove =
      approvalAdmin ||
      (identity.role === "partner" && identity.membershipRole === "member"),
    financeName = (identity.displayName ?? "")
      .toLowerCase()
      .includes("finance"),
    canApproval2 =
      approvalAdmin ||
      (identity.role === "partner" &&
        identity.membershipRole === "ap" &&
        !financeName),
    canApproval3 =
      approvalAdmin ||
      (identity.role === "partner" &&
        identity.membershipRole === "ap" &&
        financeName);
  const tax = computeTicketTaxPreview({
    lineItems: list(lines.data) as any,
    combinedTaxRate: Number(
      site.data?.combinedTaxRate ?? site.data?.merchandiseTaxRate ?? 0,
    ),
    state: site.data?.state ?? null,
    jurisdictionLabel: site.data?.taxJurisdictionLabel ?? null,
    workTypeCategory: ticket?.workTypeCategory ?? null,
    effectiveTaxTreatment: ticket?.effectiveTaxTreatment ?? null,
  });
  const reviewing = ["approve", "kickback", "reject-submission"].includes(
      action,
    ),
    reasonRequired = [
      "deny",
      "kickback",
      "reject-submission",
      "unlock",
      "reverse-funds-dispersal",
      "reverse-dispersal",
    ].includes(action),
    financial = [
      "disperse-funds",
      "reverse-funds-dispersal",
      "reverse-dispersal",
    ].includes(action);
  async function perform() {
    if (!ticket || busy) return;
    if (reasonRequired && !form.reason?.trim()) {
      setError("Enter a reason before confirming.");
      return;
    }
    if (
      action === "disperse-funds" &&
      form.paymentMethod === "check" &&
      !form.paymentReference?.trim()
    ) {
      setError("A check reference is required.");
      return;
    }
    if (
      reviewing &&
      (!proof.data ||
        proof.error ||
        (revision ?? proof.data.revision) !== proof.data.revision)
    ) {
      setError(
        "Select and review the latest submitted proof revision before confirming.",
      );
      return;
    }
    if (
      action === "approve" &&
      identity.role === "partner" &&
      Number(form.rating) < 1
    ) {
      setError("Choose a rating before approving.");
      return;
    }
    const ok = await run(async () => {
      let retained = pending.current;
      let body: RecordData | undefined;
      if (retained) {
        if (retained.action !== action || retained.recoveryKey !== recoveryKey)
          throw Error(
            "The retained approval belongs to another action or context. No new write was submitted.",
          );
        const current = await api.get<RecordData>(`/api/tickets/${id}`);
        if (
          retained.targetStatus &&
          current.status === retained.targetStatus &&
          (!retained.body?.paymentReference ||
            current.paymentReference === retained.body.paymentReference)
        ) {
          await secureStore.remove(pendingKey);
          pending.current = null;
          return;
        }
        if (String(current.updatedAt) !== retained.updatedAt)
          throw Error(
            "This ticket changed while an earlier approval was unresolved. Refresh and inspect its payment and audit records before retrying.",
          );
        body = retained.body;
      } else {
        body = reasonRequired
          ? { reason: form.reason.trim() }
          : action === "awaiting-payment"
            ? form.note.trim()
              ? { note: form.note.trim().slice(0, 500) }
              : {}
            : action === "disperse-funds"
              ? {
                  paymentMethod: form.paymentMethod,
                  paymentReference: form.paymentReference.trim() || null,
                  note: form.note.trim() || null,
                  paymentReceiptUrl: form.paymentReceiptUrl || null,
                }
              : action === "reinvite"
                ? { vendorId: Number(form.vendorId) }
                : undefined;
        if (
          ["en-route", "on-location", "check-in", "check-out"].includes(action)
        ) {
          const location = await getCurrentLocation();
          body = {
            latitude: location.latitude,
            longitude: location.longitude,
            ...(action === "check-out" ? { workCompleted: false } : {}),
            ...(action === "en-route" && form.startingMileage?.trim()
              ? { startingMileage: Number(form.startingMileage) }
              : {}),
          };
        }
        if (financial) {
          const current = await api.get<RecordData>(`/api/tickets/${id}`);
          if (String(current.updatedAt) !== String(ticket.updatedAt))
            throw Error(
              "The ticket changed. Refresh and review its current total before approving payment.",
            );
          retained = {
            action,
            form,
            recoveryKey,
            updatedAt: String(ticket.updatedAt),
            targetStatus:
              action === "disperse-funds" ? "funds_dispersed" : "approved",
            body,
          };
          await secureStore.set(pendingKey, JSON.stringify(retained));
          pending.current = retained;
        }
      }
      if (action === "approve" && identity.role === "partner")
        await api.post(`/api/vendors/${ticket.vendorId}/ratings`, {
          rating: Number(form.rating),
          review: form.review.trim() || null,
          ticketId: id,
        });
      await api.post(
        `/api/tickets/${id}/${action}`,
        body,
        reviewing
          ? {
              headers: {
                "X-Submission-Revision": String(
                  revision ?? proof.data?.revision,
                ),
              },
            }
          : undefined,
      );
      if (financial) {
        const current = await api.get<RecordData>(`/api/tickets/${id}`);
        if (
          current.status !== retained?.targetStatus ||
          (body?.paymentReference &&
            current.paymentReference !== body.paymentReference)
        )
          throw Error(
            "The payment outcome is unverified. Refresh and retry this same approval.",
          );
        await secureStore.remove(pendingKey);
        pending.current = null;
      }
    }, actionLabel[action] + " completed.");
    if (ok) {
      setAction("");
      setForm({});
      await refresh();
    }
  }
  if (!Number.isSafeInteger(id) || id <= 0)
    return (
      <Page title="Ticket" icon="receipt">
        <Empty>Select a valid ticket.</Empty>
      </Page>
    );
  if (query.loading && !ticket)
    return (
      <Page title={`Tracking #${id}`} icon="receipt">
        <Loading />
      </Page>
    );
  if (!ticket)
    return (
      <Page title={`Tracking #${id}`} icon="receipt">
        <Notice kind="error">Unable to load this ticket.</Notice>
        <Button onPress={() => void query.reload()}>Retry</Button>
      </Page>
    );
  const change = (key: string, value: unknown) =>
    setForm((current) => ({ ...current, [key]: value }));
  return (
    <TicketPollingProvider value={polling.value}>
      <Page
        title={`VNDRLY Tracking #${id}`}
        subtitle={`${ticket.siteName} — ${ticket.workTypeName}`}
        icon="receipt"
        actions={
          <>
            <Button
              disabled={
                busy ||
                !!edit ||
                !!action ||
                schedule ||
                !!newLine ||
                !!removeLine
              }
              onPress={() =>
                void (async () => {
                  if (!(await polling.manualRefresh()))
                    setNotice(
                      "Refresh is paused while a form or request is active. Finish that action and refresh again.",
                    );
                })()
              }
            >
              Refresh
            </Button>
            <Button
              onPress={() =>
                void printDocument(
                  `Tracking #${id}`,
                  ticketPrintDocument(
                    ticket,
                    list(lines.data),
                    list(notes.data),
                    tax,
                    proof.data,
                    revision,
                  ),
                )
              }
            >
              Print
            </Button>
            {canEdit &&
              ["admin", "vendor", "field_employee"].includes(identity.role) && (
                <Button onPress={() => setSchedule(true)}>
                  {ticket.scheduledStartAt ? "Scheduled" : "Schedule"}
                </Button>
              )}
          </>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        {polling.paused && (
          <Notice kind="info">
            Automatic refresh is paused after an access or rate-limit response.
            Use Refresh to read the current ticket again.
          </Notice>
        )}
        {!!notice && <Notice kind="success">{notice}</Notice>}
        {assignmentRemoved && (
          <Notice kind="warning">
            The partner removed this vendor or service assignment. Contact the
            partner or cancel the ticket. Submission is paused until the
            assignment is restored.
          </Notice>
        )}
        <Card title="Ticket status" icon="route" testID="ticket-status">
          <Row>
            {[
              "awaiting_acceptance",
              "initiated",
              "in_progress",
              "pending_review",
              "submitted",
              "approved",
              "awaiting_payment",
              "funds_dispersed",
            ].map((status) => (
              <Subcard key={status}>
                <Text
                  style={[
                    styles.status,
                    ticket.status === status && styles.currentStatus,
                  ]}
                >
                  {status.replaceAll("_", " ")}
                </Text>
              </Subcard>
            ))}
          </Row>
          <TextLine
            label="Office status"
            value={ticket.status.replaceAll("_", " ")}
          />
          <TextLine
            label="Field lifecycle"
            value={ticket.lifecycleState?.replaceAll("_", " ") || "—"}
          />
          {ticket.unlockedAt && (
            <Notice>
              Reopened by {ticket.unlockedByName || "Administrator"} ·{" "}
              {formatDate(ticket.unlockedAt)} · {ticket.unlockCount || 1}{" "}
              reopen(s)
            </Notice>
          )}
        </Card>
        {ticket.status === "awaiting_acceptance" &&
          identity.role === "vendor" && (
            <Card title="Work Invitation" icon="mail">
              <Text style={styles.body}>
                Review this partner’s ticket scope before accepting.
              </Text>
              <Row>
                <Button onPress={() => begin("accept")}>
                  Accept Invitation
                </Button>
                <Button tone="danger" onPress={() => begin("deny")}>
                  Deny Invitation
                </Button>
              </Row>
            </Card>
          )}
        {["denied", "awaiting_acceptance"].includes(ticket.status) &&
          ["admin", "partner"].includes(identity.role) && (
            <NearbyVendors
              ticketId={id}
              onSelect={(vendorId) => begin("reinvite", { vendorId })}
            />
          )}
        <Card
          title="Tracking Details"
          icon="clipboard-list"
          testID="ticket-details"
          actions={
            canWriteDetails ? (
              <Button
                disabled={busy}
                onPress={() => {
                  setEdit({
                    description: ticket.description ?? "",
                    notes: ticket.notes ?? "",
                    employee: ticket.gateEmployeeUserId
                      ? `managed:${ticket.gateEmployeeUserId}`
                      : String(ticket.fieldEmployeeId ?? "none"),
                  });
                  setError("");
                }}
              >
                Edit Details
              </Button>
            ) : undefined
          }
        >
          <Grid columns={2}>
            <TextLine label="Site" value={ticket.siteName} />
            <Subcard title="Partner">
              <Logo uri={ticket.partnerLogoUrl} width={200} height={56} />
              <Text style={styles.body}>{ticket.partnerName}</Text>
            </Subcard>
            <Subcard title="Vendor">
              <Logo uri={ticket.vendorLogoUrl} width={140} height={40} />
              <Text style={styles.body}>{ticket.vendorName}</Text>
            </Subcard>
            <TextLine label="Service" value={ticket.workTypeName} />
            <TextLine label="AFE" value={ticket.afe || "—"} />
            <TextLine
              label="Initiated by"
              value={ticket.createdByName || "—"}
            />
            <TextLine label="Closed by" value={ticket.closedByName || "—"} />
            <TextLine
              label="Assigned employee"
              value={ticket.fieldEmployeeName || "Unassigned"}
            />
          </Grid>
          <Subcard title="Description">
            <Text style={styles.body}>{ticket.description || "—"}</Text>
          </Subcard>
          {ticket.kickbackReason && (
            <Notice kind="warning">
              Correction reason: {ticket.kickbackReason}
            </Notice>
          )}
        </Card>
        <TicketVisits ticketId={id} />
        <TicketProof
          ticket={ticket}
          lines={list(lines.data)}
          notes={list(notes.data)}
          history={proof.data}
          historyError={proof.error}
          revision={revision}
          onRevision={setRevision}
          onSaved={refresh}
        />
        {ticket.paymentDispersedAt && (
          <Card title="Payment Details" icon="dollar-sign">
            <Grid columns={2}>
              <TextLine label="Payment method" value={ticket.paymentMethod} />
              <TextLine
                label="Reference"
                value={ticket.paymentReference || "—"}
              />
              <TextLine
                label="Dispersed"
                value={formatDate(ticket.paymentDispersedAt)}
              />
              <TextLine
                label="Dispersed by"
                value={ticket.paymentDispersedByName || "—"}
              />
            </Grid>
            {ticket.paymentReceiptUrl && (
              <>
                <Logo
                  uri={storageUrl(ticket.paymentReceiptUrl)}
                  width={200}
                  height={140}
                />
                <Button
                  onPress={() =>
                    void downloadFile(
                      storageUrl(ticket.paymentReceiptUrl),
                      `ticket-${id}-payment-receipt`,
                    )
                  }
                >
                  Open Payment Receipt
                </Button>
              </>
            )}
            {identity.role === "admin" && (
              <Button
                tone="danger"
                onPress={() => begin("reverse-funds-dispersal")}
              >
                Reverse / Void Payment
              </Button>
            )}
            {ticket.viewerCanReverseDispersal && identity.role !== "admin" && (
              <Button tone="danger" onPress={() => begin("reverse-dispersal")}>
                Reverse Dispersal
              </Button>
            )}
          </Card>
        )}
        <TicketComments ticketId={id} />
        <TicketAudit ticketId={id} />
        <TicketCrew
          ticket={ticket}
          canEdit={canWriteDetails}
          canEditRoster={canRoster}
          employees={list(eligible.data).filter(
            (row) => row.vendorId === ticket.vendorId && row.isActive !== false,
          )}
          onSaved={refresh}
        />
        <Card
          title="Parts & Labor"
          icon="wrench"
          testID="ticket-parts-labor"
          actions={
            canWriteDetails ? (
              <Button
                disabled={busy}
                onPress={() =>
                  setNewLine({
                    type: "labor",
                    description: "",
                    quantity: "",
                    unitPrice: "",
                  })
                }
              >
                Add line item
              </Button>
            ) : undefined
          }
        >
          {lines.error && (
            <Notice kind="error">Unable to load line items.</Notice>
          )}
          {list(lines.data).map((row) => (
            <Subcard key={row.id} title={row.description}>
              <Row>
                <TextLine label="Type" value={row.type} />
                <TextLine label="Quantity" value={row.quantity} />
                <TextLine
                  label="Unit price"
                  value={formatMoney(row.unitPrice)}
                />
                <TextLine
                  label="Total"
                  value={formatMoney(
                    Number(row.quantity) * Number(row.unitPrice),
                  )}
                />
                {canWriteDetails && (
                  <Button
                    tone="danger"
                    disabled={busy}
                    onPress={() => setRemoveLine(row)}
                  >
                    Remove
                  </Button>
                )}
              </Row>
            </Subcard>
          ))}
          {!list(lines.data).length && <Empty>No line items yet.</Empty>}
          <TextLine
            label="Tax classification"
            value={ticket.effectiveTaxTreatment?.replaceAll("_", " ") || "—"}
          />
          <TextLine label="Subtotal" value={formatMoney(tax.subtotal)} />
          <TextLine
            label="Merchandise tax"
            value={formatMoney(tax.merchandiseTax)}
          />
          <TextLine label="Labor tax" value={formatMoney(tax.laborTax)} />
          <TextLine label="Total tax" value={formatMoney(tax.taxAmount)} />
          <Metric label="Total" value={formatMoney(tax.grandTotal)} />
        </Card>
        <Card title="Field Notes" icon="book-open">
          {list(notes.data).map((row) => (
            <Subcard key={row.id} title={row.createdByName || "Field note"}>
              <Text style={styles.body}>{row.content}</Text>
              <Text style={styles.muted}>{formatDate(row.createdAt)}</Text>
            </Subcard>
          ))}
          {canWriteDetails && (
            <>
              <Field
                label="Log a field note"
                value={note}
                onChangeText={setNote}
                multiline
                editable={!busy}
              />
              <Button
                busy={busy}
                disabled={!note.trim()}
                onPress={() =>
                  void (async () => {
                    if (
                      await run(() =>
                        api.post(`/api/tickets/${id}/note-logs`, {
                          content: note.trim(),
                        }),
                      )
                    ) {
                      setNote("");
                      await notes.reload();
                    }
                  })()
                }
              >
                Log Note
              </Button>
            </>
          )}
        </Card>
        <TicketAttention ticket={ticket} />
        <Card title="Actions" icon="check-square">
          <Row>
            {identity.role === "vendor" &&
              [
                "draft",
                "in_progress",
                "pending_review",
                "completed",
                "kicked_back",
              ].includes(ticket.status) && (
                <>
                  <Button
                    disabled={busy || tax.grandTotal <= 0 || assignmentRemoved}
                    onPress={() => begin("submit")}
                  >
                    Submit Ticket
                  </Button>
                  <Button tone="danger" onPress={() => begin("cancel")}>
                    Cancel Job
                  </Button>
                </>
              )}
            {identity.role === "field_employee" &&
              ["initiated", "draft", "in_progress"].includes(ticket.status) &&
              !["on_site", "off_site"].includes(ticket.lifecycleState) && (
                <Button
                  disabled={assignmentRemoved}
                  onPress={() =>
                    begin(
                      ticket.lifecycleState === "on_location"
                        ? "check-in"
                        : ticket.lifecycleState === "en_route"
                          ? "on-location"
                          : "en-route",
                    )
                  }
                >
                  {ticket.lifecycleState === "on_location"
                    ? "Check In"
                    : ticket.lifecycleState === "en_route"
                      ? "Record Arrival"
                      : "Start Travel"}
                </Button>
              )}
            {identity.role === "field_employee" &&
              ["in_progress", "kicked_back"].includes(ticket.status) && (
                <Button
                  disabled={assignmentRemoved}
                  onPress={() => begin("check-out")}
                >
                  Send for Review
                </Button>
              )}
            {ticket.status === "submitted" && canApprove && (
              <Button
                disabled={
                  proof.loading ||
                  !!proof.error ||
                  (revision ?? proof.data?.revision) !== proof.data?.revision
                }
                onPress={() => begin("approve")}
              >
                Approve Ticket
              </Button>
            )}
            {ticket.status === "submitted" && approvalAdmin && (
              <>
                <Button tone="danger" onPress={() => begin("kickback")}>
                  Return for Correction
                </Button>
                <Button
                  tone="danger"
                  onPress={() => begin("reject-submission")}
                >
                  Reject Submitted Work
                </Button>
              </>
            )}
            {identity.role === "admin" &&
              ["submitted", "approved"].includes(ticket.status) && (
                <Button onPress={() => begin("unlock")}>
                  Unlock for Editing
                </Button>
              )}
            {approvalAdmin &&
              !["approved", "cancelled"].includes(ticket.status) && (
                <Button tone="danger" onPress={() => begin("cancel")}>
                  Cancel Job
                </Button>
              )}
            {["vendor", "admin"].includes(identity.role) &&
              ticket.status === "cancelled" && (
                <Button onPress={() => begin("reactivate")}>
                  Restore / Undo Cancel
                </Button>
              )}
            {(ticket.status === "in_progress" &&
              ["vendor", "admin"].includes(identity.role)) ||
            (ticket.status === "approved" &&
              canApproval2 &&
              ticket.viewerCanDisperseFunds) ? (
              <Button onPress={() => begin("awaiting-payment")}>
                Mark Awaiting Payment
              </Button>
            ) : null}
            {ticket.viewerCanDisperseFunds &&
              ((approvalAdmin &&
                ["approved", "awaiting_payment"].includes(ticket.status)) ||
                (canApproval3 && ticket.status === "awaiting_payment")) && (
                <Button onPress={() => begin("disperse-funds")}>
                  Disperse Funds
                </Button>
              )}
            {ticket.siteLocationId && (
              <Button
                onPress={() =>
                  navigate(
                    `/safety-report?siteLocationId=${ticket.siteLocationId}&ticketId=${id}`,
                  )
                }
              >
                Safety Report
              </Button>
            )}
          </Row>
        </Card>
        <Modal
          visible={!!action}
          title={actionLabel[action] || "Review ticket action"}
          busy={busy}
          onClose={() => !busy && !pending.current && setAction("")}
          actions={
            <>
              <Button
                disabled={busy || !!pending.current}
                onPress={() => setAction("")}
              >
                Cancel
              </Button>
              <Button busy={busy} onPress={() => void perform()}>
                {pending.current
                  ? "Retry Original Approval"
                  : "Confirm " + (actionLabel[action] || "Action")}
              </Button>
            </>
          }
        >
          {!!error && <Notice kind="error">{error}</Notice>}
          <TextLine
            label={`Ticket #${id}`}
            value={`${ticket.siteName} · ${ticket.workTypeName}`}
          />
          <TextLine
            label="Current status"
            value={ticket.status.replaceAll("_", " ")}
          />
          {reviewing && (
            <TextLine
              label="Reviewed proof revision"
              value={String(revision ?? proof.data?.revision ?? "Unavailable")}
            />
          )}
          {reasonRequired && (
            <Field
              label="Reason"
              value={form.reason || ""}
              multiline
              editable={!busy && !pending.current}
              onChangeText={(value) => change("reason", value.slice(0, 500))}
            />
          )}
          <Text style={styles.body}>
            {actionHelp[action] ||
              "Confirm this change to the reviewed ticket."}
          </Text>
          {action === "approve" && identity.role === "partner" && (
            <>
              <Select
                label="Vendor rating"
                value={form.rating}
                disabled={busy}
                onChangeValue={(value) => change("rating", value)}
                options={[
                  { value: "0", label: "Pick a rating" },
                  ...[1, 2, 3, 4, 5].map((value) => ({
                    value: String(value),
                    label: `${value} of 5`,
                  })),
                ]}
              />
              <Field
                label="Review (optional)"
                value={form.review || ""}
                onChangeText={(value) => change("review", value)}
                multiline
                editable={!busy}
              />
            </>
          )}
          {action === "en-route" && (
            <Field
              label="Starting mileage (optional)"
              value={form.startingMileage || ""}
              keyboardType="decimal-pad"
              editable={!busy}
              onChangeText={(value) => change("startingMileage", value)}
            />
          )}
          {["awaiting-payment", "disperse-funds"].includes(action) && (
            <Field
              label="Note (optional)"
              value={form.note || ""}
              editable={!busy && !pending.current}
              multiline
              onChangeText={(value) => change("note", value.slice(0, 500))}
            />
          )}
          {action === "disperse-funds" && (
            <>
              <Select
                label="Payment method"
                value={form.paymentMethod}
                disabled={busy || !!pending.current}
                options={[
                  { value: "etf", label: "Electronic transfer" },
                  { value: "check", label: "Check" },
                  { value: "other", label: "Other" },
                ]}
                onChangeValue={(value) => change("paymentMethod", value)}
              />
              <Field
                label="Payment reference"
                value={form.paymentReference || ""}
                editable={!busy && !pending.current}
                required={form.paymentMethod === "check"}
                onChangeText={(value) => change("paymentReference", value)}
              />
              <TextLine
                label="Reviewed ticket total"
                value={formatMoney(tax.grandTotal)}
              />
              <Logo
                uri={
                  form.paymentReceiptUrl
                    ? storageUrl(form.paymentReceiptUrl)
                    : undefined
                }
                width={180}
                height={120}
              />
              <Button
                disabled={busy || !!pending.current}
                onPress={() =>
                  void run(async () => {
                    const file = await files.pick("payment-receipt", "image", {
                      accept: "image/*",
                    });
                    if (!file) return;
                    const upload = await api.post<RecordData>(
                      "/api/storage/uploads/request-url",
                      {
                        name: file.name,
                        size: file.size,
                        contentType: file.mimeType,
                      },
                    );
                    files.assertCurrent(file.selectionId);
                    await uploadFile(upload.uploadURL, {}, file.selectionId);
                    files.assertCurrent(file.selectionId);
                    await api.post("/api/storage/uploads/finalize", {
                      objectURL: upload.uploadURL,
                      visibility: "public",
                    });
                    files.assertCurrent(file.selectionId);
                    change("paymentReceiptUrl", upload.objectPath);
                  }, "Payment receipt attached.")
                }
              >
                Attach Payment Receipt
              </Button>
              {!!form.paymentReceiptUrl && (
                <Button
                  disabled={busy || !!pending.current}
                  onPress={() => {
                    change("paymentReceiptUrl", null);
                    void files.clear();
                  }}
                >
                  Remove Receipt Attachment
                </Button>
              )}
            </>
          )}
          {pending.current && (
            <Notice kind="warning">
              The original payment approval is retained and its fields are
              locked until the outcome is verified.
            </Notice>
          )}
        </Modal>
        <Modal
          visible={!!edit}
          title="Edit Tracking Details"
          busy={busy}
          onClose={() => !busy && setDiscard(true)}
          actions={
            <>
              <Button disabled={busy} onPress={() => setDiscard(true)}>
                Cancel
              </Button>
              <Button
                busy={busy}
                onPress={() =>
                  void (async () => {
                    if (!edit) return;
                    const current = list(eligible.data).filter(
                      (row) =>
                        row.vendorId === ticket.vendorId &&
                        row.isActive !== false,
                    );
                    if (
                      edit.employee !== "none" &&
                      !current.some(
                        (row) =>
                          String(
                            row.managedUserId
                              ? `managed:${row.managedUserId}`
                              : row.id,
                          ) === edit.employee,
                      )
                    ) {
                      setError(
                        "The selected employee is no longer eligible. Select an active employee.",
                      );
                      return;
                    }
                    if (
                      await run(() =>
                        api.patch(`/api/tickets/${id}`, {
                          description: edit.description.trim() || null,
                          notes: edit.notes.trim() || null,
                          fieldEmployeeId:
                            edit.employee !== "none" &&
                            !edit.employee.startsWith("managed:")
                              ? Number(edit.employee)
                              : null,
                          gateEmployeeUserId: edit.employee.startsWith(
                            "managed:",
                          )
                            ? Number(edit.employee.slice(8))
                            : null,
                        }),
                      )
                    ) {
                      setEdit(null);
                      await query.reload();
                    }
                  })()
                }
              >
                Save Changes
              </Button>
            </>
          }
        >
          {!!error && <Notice kind="error">{error}</Notice>}
          {edit && (
            <>
              <Select
                label="Assigned employee"
                value={edit.employee}
                disabled={busy}
                onChangeValue={(employee) => setEdit({ ...edit, employee })}
                options={[
                  { value: "none", label: "Unassigned" },
                  ...list(eligible.data)
                    .filter(
                      (row) =>
                        row.vendorId === ticket.vendorId &&
                        row.isActive !== false,
                    )
                    .map((row) => ({
                      value: row.managedUserId
                        ? `managed:${row.managedUserId}`
                        : String(row.id),
                      label: `${row.firstName} ${row.lastName}${row.credentialMatch?.status === "recorded_match" ? " · Recorded credentials match" : ""}`,
                    })),
                ]}
              />
              <Field
                label="Description"
                value={edit.description}
                multiline
                editable={!busy}
                onChangeText={(description) =>
                  setEdit({ ...edit, description })
                }
              />
              <Field
                label="Notes"
                value={edit.notes}
                multiline
                editable={!busy}
                onChangeText={(notes) => setEdit({ ...edit, notes })}
              />
            </>
          )}
        </Modal>
        <Modal
          visible={discard}
          title="Discard tracking changes?"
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
            Unsaved description, notes and assignment changes will be discarded.
          </Text>
        </Modal>
        <Modal
          visible={!!newLine}
          title="Add Parts / Labor"
          busy={busy}
          onClose={() => !busy && setNewLine(null)}
          actions={
            <Button
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (
                    !newLine?.description.trim() ||
                    !/^\d+(\.\d+)?$/.test(newLine.quantity) ||
                    Number(newLine.quantity) <= 0 ||
                    !/^\d+(\.\d+)?$/.test(newLine.unitPrice)
                  ) {
                    setError(
                      "Enter a description, positive quantity, and valid unit price.",
                    );
                    return;
                  }
                  if (
                    await run(() =>
                      api.post(`/api/tickets/${id}/line-items`, {
                        type: newLine.type,
                        description: newLine.description.trim(),
                        quantity: newLine.quantity,
                        unitPrice: newLine.unitPrice,
                      }),
                    )
                  ) {
                    setNewLine(null);
                    await lines.reload();
                  }
                })()
              }
            >
              Add Line Item
            </Button>
          }
        >
          {!!error && <Notice kind="error">{error}</Notice>}
          {newLine && (
            <>
              <Select
                label="Type"
                value={newLine.type}
                onChangeValue={(type) => setNewLine({ ...newLine, type })}
                disabled={busy}
                options={options(["labor", "part", "equipment", "other"])}
              />
              {[
                ["description", "Description"],
                ["quantity", "Quantity"],
                ["unitPrice", "Unit price"],
              ].map(([key, label]) => (
                <Field
                  key={key}
                  label={label}
                  value={newLine[key]}
                  editable={!busy}
                  onChangeText={(value) =>
                    setNewLine({ ...newLine, [key]: value })
                  }
                />
              ))}
            </>
          )}
        </Modal>
        <Modal
          visible={!!removeLine}
          title="Remove line item?"
          busy={busy}
          onClose={() => !busy && setRemoveLine(null)}
          actions={
            <Button
              tone="danger"
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (
                    await run(() =>
                      api.delete(
                        `/api/tickets/${id}/line-items/${removeLine?.id}`,
                      ),
                    )
                  ) {
                    setRemoveLine(null);
                    await lines.reload();
                  }
                })()
              }
            >
              Confirm Remove
            </Button>
          }
        >
          <Text style={styles.body}>{removeLine?.description}</Text>
        </Modal>
        <TicketSchedule
          visible={schedule}
          ticket={ticket}
          employees={list(eligible.data).filter(
            (row) => row.vendorId === ticket.vendorId && row.isActive !== false,
          )}
          onClose={() => setSchedule(false)}
          onSaved={refresh}
        />
      </Page>
    </TicketPollingProvider>
  );
}
function NearbyVendors({
  ticketId,
  onSelect,
}: {
  ticketId: number;
  onSelect: (vendorId: number) => void;
}) {
  const { api, contextKey } = useAdmin();
  const [open, setOpen] = useState(false);
  const query = useRemote<RecordData>(
    `nearby:${contextKey}:${ticketId}:${open}`,
    () =>
      open
        ? api.get(`/api/tickets/${ticketId}/nearby-vendors`)
        : Promise.resolve({}),
  );
  return (
    <Card title="Find Another Vendor" icon="users">
      <Button onPress={() => setOpen(!open)}>
        {open ? "Hide nearby vendors" : "Find Another Vendor"}
      </Button>
      {open &&
        ["approved", "unapproved"].map((group) => (
          <Subcard
            key={group}
            title={group === "approved" ? "Approved Vendors" : "Other Vendors"}
          >
            {list(query.data, group).map((row) => (
              <Subcard key={row.id} title={row.name}>
                <Row>
                  <Logo uri={row.logoUrl} size={40} />
                  <TextLine
                    label="Distance"
                    value={`${row.distanceMiles} miles`}
                  />
                  <TextLine
                    label="Service"
                    value={row.coversWorkType ? "Covered" : "Not covered"}
                  />
                  <TextLine
                    label="Insurance"
                    value={row.insuranceStatus?.replaceAll("_", " ")}
                  />
                  <TextLine
                    label="Estimated price"
                    value={
                      row.estimatedPrice ? formatMoney(row.estimatedPrice) : "—"
                    }
                  />
                  <Button
                    disabled={row.isCurrentlyInvited}
                    onPress={() => onSelect(row.id)}
                  >
                    Invite Vendor
                  </Button>
                </Row>
              </Subcard>
            ))}
          </Subcard>
        ))}
      {query.error && (
        <Notice kind="error">Unable to load nearby vendors.</Notice>
      )}
    </Card>
  );
}
export function storageUrl(raw: string) {
  return /^https:\/\//.test(raw) || raw.startsWith("/api/storage/")
    ? raw
    : `/api/storage${raw.startsWith("/") ? "" : "/"}${raw}`;
}
const actionLabel: Record<string, string> = {
  accept: "Accept Invitation",
  deny: "Deny Invitation",
  reinvite: "Invite Vendor",
  submit: "Submit Ticket",
  approve: "Approve Ticket",
  kickback: "Return for Correction",
  "reject-submission": "Reject Submitted Work",
  unlock: "Unlock for Editing",
  cancel: "Cancel Job",
  reactivate: "Restore Job",
  "awaiting-payment": "Mark Awaiting Payment",
  "disperse-funds": "Disperse Funds",
  "reverse-funds-dispersal": "Reverse / Void Payment",
  "reverse-dispersal": "Reverse Dispersal",
  "en-route": "Start Travel",
  "on-location": "Record Arrival",
  "check-in": "Check In",
  "check-out": "Send for Review",
};
const actionHelp: Record<string, string> = {
  submit: "Submit this ticket and its current evidence for partner review.",
  cancel: "Cancel this job? Existing records remain in the audit trail.",
  unlock:
    "A reason is required. Reopening permits the vendor to edit the ticket.",
  "disperse-funds":
    "Record the reviewed payment and proof of payment. Provider transfers are not executed by this record action.",
  "en-route": "Start travel using your current device location?",
  "on-location":
    "Record arrival using your current device location? Arrival does not start paid work.",
  "check-in": "Check in and start work using your current device location?",
  "check-out": "Send this work for review using your current device location?",
};
const styles = StyleSheet.create({
  body: {...typography.body, flexShrink: 1},
  muted: {...typography.muted},
  status: { fontSize: 12, color: "#b7b7bb" },
  currentStatus: { fontWeight: "700", color:typography.body.color },
});
