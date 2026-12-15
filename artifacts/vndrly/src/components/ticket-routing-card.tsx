import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ClipboardList } from "lucide-react";
import TicketApprovalDefaults from "./ticket-approval-defaults";
import { createTicketRoutingController } from "@workspace/gate-booth/ticket-routing-controller";
import {
  TICKET_ROUTING_FIELDS,
  TICKET_ROUTING_STAGES,
  ticketRoutingLabel,
  canTransitionTicketRouting,
  type TicketRoutingField,
} from "@workspace/gate-booth/ticket-routing";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent } from "./ui/card";
import { SiteSecurityCardHeader } from "./site-security-card-header";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { TicketMiniCardButton as TogglePillButton } from "./ticket-mini-card-button";
import "./ticket-routing-card.css";
const base = import.meta.env.BASE_URL.replace(/\/$/, "");
async function request<T>(
  path: string,
  init?: { method: string; body: string },
): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const value = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(value.message ?? "Ticket routing could not be loaded."),
      { status: response.status, code: value.code },
    );
  return value;
}
export default function TicketRoutingCard({ ticketId }: { ticketId: number }) {
  const { user } = useAuth();
  const controller = useMemo(
    () =>
      createTicketRoutingController(ticketId, request, () =>
        crypto.randomUUID(),
      ),
    [ticketId, user?.userId, user?.activeMembershipId],
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const [reference, setReference] = useState(""),
    [note, setNote] = useState(""),
    [amount, setAmount] = useState("");
  useEffect(() => {
    void controller.load();
    return () => controller.dispose();
  }, [controller]);
  const d = state.draft,
    locked = state.busy || !!state.pending || !state.view,
    editable = [
      "preparation",
      "field_review",
      "coding_review",
      "disputed",
    ].includes(d.stage) && state.view?.codingEditable !== false;
  const field = (key: TicketRoutingField, value: string) =>
    controller.change((v) => ({ ...v, fields: { ...v.fields, [key]: value } }));
  const partnerReviewer = user?.role === "partner" || user?.role === "admin";
  const approvalRolesIncomplete = Object.values(d.profile.approvalRoutes ?? {}).some(route => route && route.stages.some(stage => !stage.label.trim() || !stage.approverUserId));
  return (
    <Card className="ticket-routing-card" data-testid="ticket-routing-card">
      <SiteSecurityCardHeader
        leading={
          <div className="app-card-heading">
            <ClipboardList aria-hidden="true" />
            <h2>Partner ticket routing</h2>
          </div>
        }
        actions={<span>{ticketRoutingLabel(d.stage)}</span>}
      />
      <CardContent>
        <div className="ticket-routing-fields">
          <div>
            <Label htmlFor={`routing-partner-${ticketId}`}>Partner</Label>
            <select
              id={`routing-partner-${ticketId}`}
              disabled
              value={state.view?.partnerId ?? ""}
            >
              <option value={state.view?.partnerId ?? ""}>
                {state.view?.partnerName ?? "Partner"}
              </option>
            </select>
          </div>
          <div>
            <Label htmlFor={`routing-reference-${ticketId}`}>
              Partner Tracking Number
            </Label>
            <Input
              id={`routing-reference-${ticketId}`}
              value={d.fields.partnerTrackingNumber}
              disabled={locked}
              onChange={(e) => field("partnerTrackingNumber", e.target.value)}
            />
          </div>
        </div>
        <details>
          <summary>Submission coding and requirements</summary>
          <div className="ticket-routing-fields">
            {TICKET_ROUTING_FIELDS.filter(
              (f) => f.key !== "partnerTrackingNumber",
            ).map((f) => (
              <div key={f.key}>
                <Label htmlFor={`routing-${ticketId}-${f.key}`}>
                  {f.label}
                </Label>
                {f.key === "serviceCode" ? (
                  <select
                    id={`routing-${ticketId}-${f.key}`}
                    disabled={locked || !editable}
                    value={d.serviceBinding?.partnerWorkTypeId ?? ""}
                    onChange={(e) => {
                      const item = state.view?.catalog.find(
                        (c) => c.partnerWorkTypeId === Number(e.target.value),
                      );
                      controller.change((v) => ({
                        ...v,
                        serviceBinding: item ?? null,
                        fields: { ...v.fields, serviceCode: item?.code ?? "" },
                      }));
                    }}
                  >
                    <option value="">Catalog match needs review</option>
                    {state.view?.catalog
                      .filter((c) => c.code)
                      .map((c) => (
                        <option
                          key={c.partnerWorkTypeId}
                          value={c.partnerWorkTypeId}
                        >
                          {c.name} · {c.code}
                        </option>
                      ))}
                  </select>
                ) : (
                  <Input
                    id={`routing-${ticketId}-${f.key}`}
                    value={d.fields[f.key]}
                    disabled={locked || !editable}
                    onChange={(e) => field(f.key, e.target.value)}
                  />
                )}
              </div>
            ))}
            <div>
              <Label>Submission route</Label>
              <select
                aria-label="Submission route"
                disabled={locked || !editable}
                value={d.profile.route}
                onChange={(e) =>
                  controller.change((v) => ({
                    ...v,
                    profile: {
                      ...v.profile,
                      route: e.target.value as typeof v.profile.route,
                    },
                  }))
                }
              >
                <option value="invoice_with_backup">
                  Invoice with signed backup
                </option>
                <option value="ticket_first">
                  Field ticket approval first
                </option>
                <option value="self_billing">Partner self-billing</option>
              </select>
            </div>
            <div>
              <Label>Delivery channel</Label>
              <select
                aria-label="Delivery channel"
                disabled={locked || !editable}
                value={d.profile.channel}
                onChange={(e) =>
                  controller.change((v) => ({
                    ...v,
                    profile: {
                      ...v.profile,
                      channel: e.target.value as typeof v.profile.channel,
                    },
                  }))
                }
              >
                {["print", "email", "portal", "integration"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor={`routing-destination-${ticketId}`}>
                Submission destination
              </Label>
              <Input
                id={`routing-destination-${ticketId}`}
                disabled={locked || !editable}
                value={d.profile.destination}
                onChange={(e) =>
                  controller.change((v) => ({
                    ...v,
                    profile: { ...v.profile, destination: e.target.value },
                  }))
                }
              />
            </div>
            <div>
              <Label htmlFor={`routing-terms-${ticketId}`}>
                Payment terms (days)
              </Label>
              <Input
                id={`routing-terms-${ticketId}`}
                type="number"
                min={0}
                max={365}
                disabled={locked || !editable}
                value={d.profile.paymentTermsDays ?? ""}
                onChange={(e) =>
                  controller.change((v) => ({
                    ...v,
                    profile: {
                      ...v.profile,
                      paymentTermsDays:
                        e.target.value === "" ? null : Number(e.target.value),
                    },
                  }))
                }
              />
            </div>
            <div>
              <Label>Payment clock starts</Label>
              <select
                aria-label="Payment clock starts"
                disabled={locked || !editable}
                value={d.profile.paymentClock}
                onChange={(e) =>
                  controller.change((v) => ({
                    ...v,
                    profile: {
                      ...v.profile,
                      paymentClock: e.target
                        .value as typeof v.profile.paymentClock,
                    },
                  }))
                }
              >
                <option value="received">Partner receipt</option>
                <option value="invoice_date">Invoice date</option>
                <option value="approved">Partner approval</option>
              </select>
            </div>
          </div>
          <fieldset disabled={locked || !editable}>
            <legend>Required by this partner</legend>
            <div className="ticket-routing-required">
              {TICKET_ROUTING_FIELDS.map((f) => (
                <label key={f.key}>
                  <input
                    type="checkbox"
                    checked={d.profile.requiredFields.includes(f.key)}
                    onChange={(e) =>
                      controller.change((v) => ({
                        ...v,
                        profile: {
                          ...v.profile,
                          requiredFields: e.target.checked
                            ? [...v.profile.requiredFields, f.key]
                            : v.profile.requiredFields.filter(
                                (k) => k !== f.key,
                              ),
                        },
                      }))
                    }
                  />
                  {f.label}
                </label>
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={d.profile.signatureRequired}
                  onChange={(e) =>
                    controller.change((v) => ({
                      ...v,
                      profile: {
                        ...v.profile,
                        signatureRequired: e.target.checked,
                      },
                    }))
                  }
                />
                Field verification required
              </label>
              <label><input type="checkbox" checked={!!d.profile.taxJurisdictionRequired} onChange={e=>controller.change(v=>({...v,profile:{...v.profile,taxJurisdictionRequired:e.target.checked}}))}/>Tax jurisdiction required</label>
            </div>
          </fieldset>
        </details>
        <p>Tax jurisdiction: {state.view?.taxJurisdiction ?? "Not resolved"}</p>
        <details>
          <summary>Well / AFE allocations</summary>
          {d.allocations.map((a, index) => (
            <div className="ticket-routing-allocation" key={index}>
              {(["well", "afe", "costCenter", "glCode"] as const).map((key) => (
                <Input
                  key={key}
                  aria-label={`Allocation ${index + 1} ${key}`}
                  placeholder={key}
                  value={a[key]}
                  disabled={locked || !editable}
                  onChange={(e) =>
                    controller.change((v) => ({
                      ...v,
                      allocations: v.allocations.map((item, i) =>
                        i === index ? { ...item, [key]: e.target.value } : item,
                      ),
                    }))
                  }
                />
              ))}
              <Input
                aria-label={`Allocation ${index + 1} amount`}
                type="number"
                step="0.01"
                value={(a.amountCents / 100).toFixed(2)}
                disabled={locked || !editable}
                onChange={(e) =>
                  controller.change((v) => ({
                    ...v,
                    allocations: v.allocations.map((item, i) =>
                      i === index
                        ? {
                            ...item,
                            amountCents: Math.round(
                              Number(e.target.value) * 100,
                            ),
                          }
                        : item,
                    ),
                  }))
                }
              />
              <TogglePillButton
                color="red"
                disabled={locked || !editable}
                onClick={() =>
                  controller.change((v) => ({
                    ...v,
                    allocations: v.allocations.filter((_, i) => i !== index),
                  }))
                }
              >
                Remove
              </TogglePillButton>
            </div>
          ))}
          <TogglePillButton
            color="brand"
            disabled={locked || !editable}
            onClick={() =>
              controller.change((v) => ({
                ...v,
                allocations: [
                  ...v.allocations,
                  {
                    lineItemId: null,
                    well: "",
                    afe: "",
                    costCenter: "",
                    glCode: "",
                    serviceCode: v.fields.serviceCode,
                    amountCents: 0,
                  },
                ],
              }))
            }
          >
            Add allocation
          </TogglePillButton>
          <p>
            Pre-tax charges: {((state.view?.totalCents ?? 0) / 100).toFixed(2)}
          </p>
        </details>
        {state.error && <p role="alert">{state.error}</p>}
        {state.view?.canSavePartnerDefaults && <TicketApprovalDefaults ticketId={ticketId} partnerId={state.view.partnerId} routes={d.profile.approvalRoutes} disabled={locked || !editable}
          onChange={approvalRoutes => controller.change(value => ({ ...value, profile: { ...value.profile, approvalRoutes } }))} />}
        {state.message && <p role="status">{state.message}</p>}
        <footer>
          <TogglePillButton
            color="blue"
            disabled={locked || approvalRolesIncomplete}
            onClick={() => void controller.save()}
          >
            Save routing
          </TogglePillButton>
          {state.view?.canSavePartnerDefaults && <TogglePillButton color="blue" disabled={locked || !editable || approvalRolesIncomplete} onClick={()=>void controller.save(true)}>Save as partner defaults</TogglePillButton>}
          {state.pending && (
            <TogglePillButton
              color="amber"
              disabled={state.busy}
              onClick={() => void controller.retry()}
            >
              Retry same request
            </TogglePillButton>
          )}
          <TogglePillButton
            color="brand"
            disabled={state.busy || !!state.pending}
            onClick={() => void controller.load()}
          >
            Refresh
          </TogglePillButton>
          <a
            href={`${base}/api/tickets/${ticketId}/routing/summary`}
            target="_blank"
            rel="noreferrer"
          >
            Print / export summary
          </a>
          {d.profile.channel === "email" && <TogglePillButton color="brand" disabled={locked} onClick={()=>void controller.emailSummary()}>Email summary</TogglePillButton>}
        </footer>
        <details>
          <summary>Submission and payment history</summary>
          <Label htmlFor={`routing-receipt-${ticketId}`}>
            Receipt / document / remittance reference
          </Label>
          <Input
            id={`routing-receipt-${ticketId}`}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
          <Label htmlFor={`routing-note-${ticketId}`}>
            Review or correction note
          </Label>
          <Input
            id={`routing-note-${ticketId}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Label htmlFor={`routing-amount-${ticketId}`}>Payment amount</Label>
          <Input
            id={`routing-amount-${ticketId}`}
            type="number"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <div className="ticket-routing-actions">
            {TICKET_ROUTING_STAGES.filter(
              (stage) =>
                canTransitionTicketRouting(d, stage) &&
                (partnerReviewer ||
                  ![
                    "field_review",
                    "ticket_approved",
                    "invoice_approved",
                  ].includes(stage)),
            ).map((stage) => (
              <TogglePillButton
                key={stage}
                color="brand"
                disabled={locked}
                onClick={() =>
                  void controller.event(
                    stage,
                    reference,
                    note,
                    amount ? Math.round(Number(amount) * 100) : null,
                  )
                }
              >
                Record {ticketRoutingLabel(stage)}
              </TogglePillButton>
            ))}
          </div>
          {d.events.map((e) => (
            <p key={e.operationId}>
              {new Date(e.at).toLocaleString()} · {ticketRoutingLabel(e.stage)}{" "}
              · {e.reference} {e.note}
            </p>
          ))}
        </details>
      </CardContent>
    </Card>
  );
}
