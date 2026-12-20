import React, { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useVendorTranslation as useTranslation } from "./VendorTranslation";
import { apiFetchRaw } from "@/lib/api";
import {
  journeyCategories,
  journeyCategory,
  partitionTicketJourneys,
  staleActiveJourneys,
  type JourneyTicket,
} from "../../../vndrly/src/lib/ticket-journey";
import { ticketStatusMeta } from "@workspace/ticket-status-meta";
import {
  Box,
  Copy,
  Strong,
  Details,
  Summary,
  Input,
  Form,
  Select,
  Option,
  Button,
  Link,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  PngPillButton,
  Check,
  CheckSquare2,
  ChevronRight,
  Circle,
  Clock,
  Route,
} from "./TicketJourneyUI";
import { readJourney } from "./TicketJourneyRead";
import {
  JourneyReadError,
  journeyAccessDenied as accessDenied,
} from "./TicketJourneyRead";
const read = readJourney;
type Event = {
  id: number;
  status: string;
  reason: string | null;
  at: string;
  actor: string | null;
};
type Invoice = {
  id: number;
  number: string;
  status: string;
  total: string;
  balanceDue: string;
  paidAmount: string;
  ticketCount: number;
  payments: {
    id: number;
    amount: string;
    date: string;
    method: string;
    reference: string | null;
    notes: string | null;
  }[];
};
type Detail = {
  assignedTo?: string | null;
  history: Event[];
  invoices: Invoice[];
  canRecordPayment: boolean;
  approvals: {
    order: number;
    approver: string;
    decision: string | null;
    comment: string | null;
    at: string | null;
  }[];
};

export function DashboardTicketJourneys({
  scope,
  enabled,
  headerAction,
  titleTrailing,
  openTicketsAction,
  onOpenHistory,
  showStale = false,
  replacement,
  replacementTitle,
  replacementIcon,
}: {
  scope: string;
  enabled: boolean;
  headerAction?: ReactNode;
  titleTrailing?: ReactNode;
  openTicketsAction?: ReactNode;
  onOpenHistory?: () => void;
  showStale?: boolean;
  replacement?: ReactNode;
  replacementTitle?: string;
  replacementIcon?: ReactNode;
}) {
  const { t } = useTranslation();
  const query = useQuery<{ tickets: JourneyTicket[] }>({
    queryKey: ["ticket-journeys", scope],
    enabled,
    staleTime: 30_000,
    retry: (count, error) => !accessDenied(error) && count < 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
    refetchInterval: (current) =>
      current.state.status === "error" && !accessDenied(current.state.error)
        ? 30_000
        : false,
    queryFn: ({ signal }) =>
      read<{ tickets: JourneyTicket[] }>("/dashboard/ticket-journeys", signal),
  });
  const { open, history } = partitionTicketJourneys(query.data?.tickets ?? []);
  const staleTickets = staleActiveJourneys(open);
  const [selected, setSelected] = useState<number | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    () => new Set(),
  );
  const toggleCategory = (category: string, open: boolean) =>
    setExpandedCategories((previous) => {
      const next = new Set(previous);
      if (open) next.add(category);
      else next.delete(category);
      return next;
    });
  const rows = (tickets: JourneyTicket[]) =>
    tickets.map((ticket) => (
      <TicketRow
        key={ticket.id}
        ticket={ticket}
        scope={scope}
        selected={selected === ticket.id}
        select={() => setSelected(selected === ticket.id ? null : ticket.id)}
      />
    ));
  return (
    <Card className="ticket-journeys" data-testid="card-ticket-stats">
      <CardHeader>
        <CardTitle className="w-full">
          {replacement ? (
            (replacementIcon ?? <CheckSquare2 aria-hidden="true" />)
          ) : (
            <Route aria-hidden="true" />
          )}
          {replacement
            ? (replacementTitle ?? "Ticket Assignment Builder")
            : t("dashboard.trackingStatus")}
          {titleTrailing}
          {headerAction && (
            <Box className="ticket-status-swap">{headerAction}</Box>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {replacement ?? (
          <>
            {enabled && query.isPending && (
              <Copy role="status">{t("ticketJourney.loading")}</Copy>
            )}
            {!enabled ? (
              <Copy role="status">{t("ticketJourney.paused")}</Copy>
            ) : accessDenied(query.error) ? (
              <Copy role="alert">{t("ticketJourney.accessRequired")}</Copy>
            ) : query.isError && !query.data ? (
              <Box role="status">
                {t("ticketJourney.reconnecting")}{" "}
                <Button
                  type="button"
                  className="journey-link"
                  onClick={() => void query.refetch()}
                >
                  {t("ticketJourney.retry")}
                </Button>{" "}
                <Link href="/tickets" className="journey-link">
                  {t("nav.tracking")}
                </Link>
              </Box>
            ) : (
              <>
                {query.isError && (
                  <Copy role="status" className="journey-muted">
                    {t("ticketJourney.stale")}
                  </Copy>
                )}
                <Box className="journey-section-heading">
                  <Box>
                    {t("ticketJourney.open")} ({query.data ? open.length : "—"})
                  </Box>
                  {openTicketsAction && (
                    <Box className="journey-open-action">
                      {openTicketsAction}
                    </Box>
                  )}
                </Box>
                {journeyCategories.map((category) => {
                  const tickets = open.filter(
                    (ticket) => journeyCategory(ticket) === category,
                  );
                  if (category === "other" && !tickets.length) return null;
                  return (
                    <Details
                      key={category}
                      className="journey-category"
                      onToggle={(e: {
                        target: unknown;
                        currentTarget: { open: boolean };
                      }) => {
                        if (e.target === e.currentTarget)
                          toggleCategory(category, e.currentTarget.open);
                      }}
                    >
                      <Summary>
                        <ChevronRight aria-hidden="true" />
                        <Box>{t(`ticketJourney.categories.${category}`)}</Box>
                        <Strong>{query.data ? tickets.length : "—"}</Strong>
                      </Summary>
                      {!query.isPending &&
                        expandedCategories.has(category) &&
                        (tickets.length ? (
                          rows(tickets)
                        ) : (
                          <Copy className="journey-muted">
                            {t("ticketJourney.empty")}
                          </Copy>
                        ))}
                    </Details>
                  );
                })}
                {showStale && (
                  <Details
                    className="journey-category"
                    data-testid="journey-stale-active"
                    onToggle={(e: {
                      target: unknown;
                      currentTarget: { open: boolean };
                    }) => {
                      if (e.target === e.currentTarget)
                        toggleCategory("staleActive", e.currentTarget.open);
                    }}
                  >
                    <Summary>
                      <ChevronRight aria-hidden="true" />
                      <Box>{t("ticketJourney.staleActive")}</Box>
                      <Strong>{query.data ? staleTickets.length : "—"}</Strong>
                    </Summary>
                    {expandedCategories.has("staleActive") &&
                      (staleTickets.length ? (
                        rows(staleTickets)
                      ) : (
                        <Copy className="journey-muted">
                          {t("ticketJourney.empty")}
                        </Copy>
                      ))}
                  </Details>
                )}
                <Details
                  className="journey-category journey-history"
                  onToggle={(e: {
                    target: unknown;
                    currentTarget: { open: boolean };
                  }) => {
                    if (e.target === e.currentTarget)
                      toggleCategory("history", e.currentTarget.open);
                  }}
                >
                  <Summary>
                    <ChevronRight aria-hidden="true" />
                    <Box>{t("ticketJourney.history")}</Box>
                    <Button
                      type="button"
                      className="journey-history-more"
                      onClick={(event: {
                        preventDefault: () => void;
                        stopPropagation: () => void;
                      }) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onOpenHistory?.();
                      }}
                    >
                      {t("ticketJourney.more")}
                    </Button>
                    <Strong>{query.data ? history.length : "—"}</Strong>
                  </Summary>
                  {expandedCategories.has("history") &&
                    (history.length ? (
                      rows(history)
                    ) : (
                      <Copy className="journey-muted">
                        {t("ticketJourney.noHistory")}
                      </Copy>
                    ))}
                </Details>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function TicketRow({
  ticket,
  scope,
  selected,
  select,
}: {
  ticket: JourneyTicket;
  scope: string;
  selected: boolean;
  select: () => void;
}) {
  const { t, i18n } = useTranslation();
  const detail = useQuery({
    queryKey: ["ticket-journey", scope, ticket.id],
    enabled: selected,
    staleTime: 15_000,
    queryFn: ({ signal }) =>
      read<Detail>(`/dashboard/ticket-journeys/${ticket.id}`, signal),
  });
  const date = (at: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(at)
      ? new Date(`${at}T12:00:00`).toLocaleDateString(i18n.language)
      : new Date(at).toLocaleString(i18n.language);
  const paymentDate =
    detail.data?.invoices
      .flatMap((invoice) => invoice.payments)
      .map((payment) => payment.date)
      .sort()
      .at(-1) ?? (ticket.paid ? ticket.finishedAt : null);
  const money = new Intl.NumberFormat(i18n.language, {
    style: "currency",
    currency: "USD",
  }).format(Number(ticket.paidAmount || 0));
  const events = detail.data?.history ?? [];
  const event = (statuses: string[]) =>
    [...events].reverse().find((row) => statuses.includes(row.status));
  const currentStep =
    ticket.status === "awaiting_acceptance"
      ? "offered"
      : ["initiated", "draft"].includes(ticket.status)
        ? "accepted"
        : ticket.status === "in_progress"
          ? "working"
          : ["completed", "pending_review"].includes(ticket.status)
            ? "vendorReview"
            : "submitted";
  const steps = [
    { key: "offered", event: event(["awaiting_acceptance"]) },
    { key: "accepted", event: event(["initiated"]) },
    { key: "working", event: event(["in_progress"]) },
    { key: "vendorReview", event: event(["completed", "pending_review"]) },
    { key: "submitted", event: event(["submitted"]) },
  ];
  return (
    <Box className="journey-ticket" onClick={select}>
      <Box className="journey-ticket-header">
        <Button
          type="button"
          className="journey-ticket-toggle"
          aria-expanded={selected}
          aria-controls={`journey-${ticket.id}`}
          onClick={select}
        >
          <ChevronRight aria-hidden="true" />
          <Box>
            <Strong>
              #{ticket.id} · {ticket.siteName}
            </Strong>
            <Box className="journey-partner">
              {ticket.partnerName}
              <Box className="journey-status-label">
                {ticketStatusMeta[
                  ticket.paid ? "funds_dispersed" : ticket.status
                ]
                  ? t(
                      ticketStatusMeta[
                        ticket.paid ? "funds_dispersed" : ticket.status
                      ].badgeLabelKey,
                    )
                  : ticket.status.replaceAll("_", " ")}
              </Box>
            </Box>
          </Box>
        </Button>
        <Link
          href={`/tickets/${ticket.id}`}
          className="vendor-mini-card-button journey-open-ticket"
        >
          {t("ticketJourney.openTicket")}
        </Link>
      </Box>
      {selected && (
        <Box id={`journey-${ticket.id}`} className="journey-expanded">
          {detail.isPending && (
            <Copy role="status" className="journey-read-status">
              {t("ticketJourney.loading")}
            </Copy>
          )}
          {detail.isError && (
            <Copy role="alert" className="journey-read-status">
              {t("ticketJourney.error")}{" "}
              <Button onClick={() => void detail.refetch()}>
                {t("ticketJourney.retry")}
              </Button>
            </Copy>
          )}
          <Box className="journey-steps">
            {steps.map((step) => (
              <Box
                className="journey-step"
                key={step.key}
                data-complete={!!step.event}
                data-current={
                  !ticket.paid && !ticket.approvedAt && step.key === currentStep
                }
              >
                {step.event ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Circle aria-hidden="true" />
                )}
                <Box>
                  <Strong>{t(`ticketJourney.steps.${step.key}`)}</Strong>
                  <Copy className="journey-step-small">
                    {step.event
                      ? `${date(step.event.at)} · ${step.event.actor ?? t("ticketJourney.system")}`
                      : t(
                          detail.data
                            ? "ticketJourney.notRecorded"
                            : "ticketJourney.pending",
                        )}
                  </Copy>
                </Box>
              </Box>
            ))}
            {detail.data?.approvals.length ? (
              detail.data.approvals.map((step, index) => (
                <Box
                  className="journey-step"
                  key={`${step.order}-${index}`}
                  data-complete={step.decision === "approved"}
                >
                  {step.decision === "approved" ? (
                    <Check aria-hidden="true" />
                  ) : (
                    <Clock aria-hidden="true" />
                  )}
                  <Box>
                    <Strong>{t("ticketJourney.steps.landman")}</Strong>
                    <Copy className="journey-step-small">{step.approver}</Copy>
                    <Copy className="journey-step-small">
                      {step.decision ?? t("ticketJourney.pending")}
                      {step.at ? ` · ${date(step.at)}` : ""}
                    </Copy>
                    {step.comment && (
                      <Copy className="journey-step-small">{step.comment}</Copy>
                    )}
                  </Box>
                </Box>
              ))
            ) : (
              <Box className="journey-step">
                <Circle aria-hidden="true" />
                <Box>
                  <Strong>{t("ticketJourney.steps.landman")}</Strong>
                  <Copy className="journey-step-small">
                    {t(
                      detail.data
                        ? "ticketJourney.noSeparateReview"
                        : "ticketJourney.pending",
                    )}
                  </Copy>
                </Box>
              </Box>
            )}
            <Box className="journey-step" data-complete={!!ticket.approvedAt}>
              <>
                {ticket.approvedAt ? (
                  <Check aria-hidden="true" />
                ) : (
                  <Clock aria-hidden="true" />
                )}
              </>
              <Box>
                <Strong>{t("ticketJourney.steps.finance")}</Strong>
                <Copy className="journey-step-small">
                  {ticket.approvedAt
                    ? date(ticket.approvedAt)
                    : t("ticketJourney.pending")}
                </Copy>
              </Box>
            </Box>
            <Box
              className="journey-step journey-last"
              data-complete={ticket.paid}
            >
              {ticket.paid ? (
                <Check aria-hidden="true" />
              ) : (
                <Circle aria-hidden="true" />
              )}
              <Box>
                <Strong>{t("ticketJourney.paid")}</Strong>
                <Copy className="journey-step-small">
                  {ticket.paid || Number(ticket.paidAmount) > 0
                    ? `${money} · ${t(ticket.paid ? "ticketJourney.paid" : "ticketJourney.partial")}`
                    : t("ticketJourney.pending")}
                </Copy>
                {paymentDate && (
                  <Copy className="journey-step-small">
                    {date(paymentDate)}
                  </Copy>
                )}
              </Box>
            </Box>
          </Box>
          {ticket.kickbackReason && (
            <Copy className="journey-exception">
              {t("ticketJourney.kickback")}: {ticket.kickbackReason}
            </Copy>
          )}
          <Copy className="journey-assignee">
            {t("ticketJourney.assignedTo")}:{" "}
            {detail.data
              ? detail.data.assignedTo || t("ticketJourney.unassigned")
              : t("ticketJourney.loading")}
          </Copy>
          <Details className="journey-events">
            <Summary>{t("ticketJourney.events")}</Summary>
            {events.map((row) => (
              <Copy key={row.id}>
                {date(row.at)} · {row.actor ?? t("ticketJourney.system")} ·{" "}
                {row.status.replaceAll("_", " ")}
                {row.status === "initiated" &&
                  ` ${t("ticketJourney.initiatedDefinition")}`}
              </Copy>
            ))}
          </Details>
          {detail.data?.invoices.map((invoice) => (
            <InvoicePayment
              key={invoice.id}
              invoice={invoice}
              ticket={ticket}
              canPay={detail.data?.canRecordPayment ?? false}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}

function InvoicePayment({
  invoice,
  ticket,
  canPay,
}: {
  invoice: Invoice;
  ticket: JourneyTicket;
  canPay: boolean;
}) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState("");
  const [method, setMethod] = useState("ach");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const mutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetchRaw(
        `/api/invoices/${invoice.id}/payments`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount,
            paidAt,
            method,
            referenceNumber: reference,
            notes,
          }),
        },
      );
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error ?? t("ticketJourney.paymentFailed"));
      return body;
    },
    onSuccess: async () => {
      setAmount("");
      setReference("");
      setNotes("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["ticket-journeys"] }),
        qc.invalidateQueries({ queryKey: ["ticket-journey"] }),
        qc.invalidateQueries({ queryKey: ["invoices"] }),
        qc.invalidateQueries({ queryKey: ["dashboard-ticket-panels"] }),
      ]);
    },
  });
  const money = (value: string) =>
    new Intl.NumberFormat(i18n.language, {
      style: "currency",
      currency: "USD",
    }).format(Number(value));
  const eligible =
    canPay &&
    ["approved", "awaiting_payment", "funds_dispersed"].includes(
      ticket.status,
    ) &&
    !["draft", "cancelled", "paid"].includes(invoice.status) &&
    Number(invoice.balanceDue) > 0;
  return (
    <Box className="journey-payment">
      <Strong>{t("ticketJourney.recordPayment")}</Strong>
      <Link href={`/invoices/${invoice.id}`} className="journey-link">
        {t("ticketJourney.invoice")} {invoice.number}
      </Link>
      <Copy>
        {t("ticketJourney.received")}: {money(invoice.paidAmount)} ·{" "}
        {t("ticketJourney.balance")}: {money(invoice.balanceDue)}
      </Copy>
      {invoice.ticketCount > 1 && (
        <Copy className="journey-muted">
          {t("ticketJourney.sharedInvoice", { count: invoice.ticketCount })}
        </Copy>
      )}
      {invoice.payments.map((payment) => (
        <Copy key={payment.id}>
          {money(payment.amount)} ·{" "}
          {new Date(payment.date).toLocaleDateString(i18n.language)} ·{" "}
          {payment.method} {payment.reference}
          {payment.notes && ` · ${payment.notes}`}
        </Copy>
      ))}
      {eligible ? (
        <Form
          onSubmit={(event: { preventDefault: () => void }) => {
            event.preventDefault();
            if (!mutation.isPending) mutation.mutate();
          }}
        >
          <Box className="journey-field">
            {t("ticketJourney.amount")}
            <Input
              accessibilityLabel={t("ticketJourney.amount")}
              required
              inputMode="decimal"
              type="number"
              min="0.01"
              max={invoice.balanceDue}
              step="0.01"
              value={amount}
              onChange={(e: { target: { value: string } }) =>
                setAmount(e.target.value)
              }
            />
          </Box>
          <Box className="journey-field">
            {t("ticketJourney.date")}
            <Input
              accessibilityLabel={t("ticketJourney.date")}
              required
              type="date"
              value={paidAt}
              onChange={(e: { target: { value: string } }) =>
                setPaidAt(e.target.value)
              }
            />
          </Box>
          <Box className="journey-field">
            {t("ticketJourney.method")}
            <Select
              accessibilityLabel={t("ticketJourney.method")}
              value={method}
              onChange={(e: { target: { value: string } }) =>
                setMethod(e.target.value)
              }
            >
              {["ach", "check", "wire", "cash", "credit_card", "other"].map(
                (value) => (
                  <Option key={value} value={value}>
                    {t(`ticketJourney.methods.${value}`)}
                  </Option>
                ),
              )}
            </Select>
          </Box>
          <Box className="journey-field">
            {t("ticketJourney.reference")}
            <Input
              accessibilityLabel={t("ticketJourney.reference")}
              maxLength={120}
              value={reference}
              onChange={(e: { target: { value: string } }) =>
                setReference(e.target.value)
              }
            />
          </Box>
          <Box className="journey-field">
            {t("ticketJourney.notes")}
            <Input
              accessibilityLabel={t("ticketJourney.notes")}
              multiline
              maxLength={2000}
              value={notes}
              onChange={(e: { target: { value: string } }) =>
                setNotes(e.target.value)
              }
            />
          </Box>
          <Copy className="journey-muted">{t("ticketJourney.noTransfer")}</Copy>
          <PngPillButton
            type="submit"
            color="green"
            disabled={mutation.isPending}
          >
            {mutation.isPending
              ? t("ticketJourney.saving")
              : t("ticketJourney.recordPayment")}
          </PngPillButton>
          {mutation.isError && (
            <Copy role="alert">{mutation.error.message}</Copy>
          )}
          {mutation.isSuccess && (
            <Copy role="status">{t("ticketJourney.saved")}</Copy>
          )}
        </Form>
      ) : (
        <Copy className="journey-muted">
          {invoice.status === "draft"
            ? t("ticketJourney.draftInvoice")
            : !canPay
              ? t("ticketJourney.vendorOnly")
              : ticket.paid
                ? t("ticketJourney.paid")
                : t("ticketJourney.paymentAfterApproval")}
        </Copy>
      )}
    </Box>
  );
}
