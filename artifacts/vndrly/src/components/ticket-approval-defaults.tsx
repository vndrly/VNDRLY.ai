import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TicketApprovalRoutes, TicketApprovalRouteDefinition } from "@workspace/gate-booth/ticket-routing";
import { useAuth } from "@/hooks/use-auth";
import { ownerForUser, createWorkHubOperationId, workHubRequest } from "@/lib/work-hub-client";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { TicketMiniCardButton as Button } from "./ticket-mini-card-button";
import { TICKET_APPROVAL_EXAMPLES } from "@/lib/ticket-approval-examples";
import "./sitecom-surface.css";
import "./ticket-approval-route.css";
export default function TicketApprovalDefaults({ ticketId, partnerId, routes, disabled, onChange }: {
  ticketId: number; partnerId: number; routes?: TicketApprovalRoutes; disabled: boolean; onChange: (value: TicketApprovalRoutes) => void;
}) {
  const { user } = useAuth(), { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const owner = ownerForUser(user) ?? (user?.role === "admin" ? { type: "partner" as const, id: partnerId } : null);
  const options = useQuery<{ people: { userId: number; name: string }[] }>({ queryKey: ["ticket-approval-options", ticketId, user?.userId, user?.activeMembershipId, owner?.type, owner?.id],
    enabled: !!owner && !disabled && open, retry: false, queryFn: () => workHubRequest(`/tickets/${ticketId}/approval-route?ownerType=${owner!.type}&ownerId=${owner!.id}`) });
  if (!owner) return null;
  const route = routes?.[owner.type];
  const set = (value?: TicketApprovalRouteDefinition) => onChange({ ...routes, [owner.type]: value });
  const update = (index: number, patch: Partial<TicketApprovalRouteDefinition["stages"][number]>) => route && set({ ...route, stages: route.stages.map((stage, i) => i === index ? { ...stage, ...patch } : stage) });
  return <details className="ticket-approval-defaults" onToggle={event => setOpen(event.currentTarget.open)}><summary>{t("ticketApproval.defaults")}</summary>
    <p>{t("ticketApproval.defaultsHelp")}</p>
    <label><input type="checkbox" disabled={disabled} checked={!!route} onChange={event => set(event.target.checked ? { mode: "ordered", stages: [{ key: createWorkHubOperationId(), label: t("ticketApproval.review"), approverUserId: 0 }] } : undefined)} /> {t("ticketApproval.required")}</label>
    {options.isError && <p role="alert">{t("ticketApproval.error")}</p>}
    {route && <fieldset disabled={disabled}>
      <p>{t("ticketApproval.examplesHelp")}</p>
      <Select value="" onValueChange={value => { const roles = TICKET_APPROVAL_EXAMPLES[value as keyof typeof TICKET_APPROVAL_EXAMPLES]; if (roles) set({ mode: "ordered", stages: roles.map(role => ({ key: createWorkHubOperationId(), label: t(`ticketApproval.${role}`), stampText: t("ticketApproval.exampleStamp", { role: t(`ticketApproval.${role}`) }), approverUserId: 0 })) }); }}><SelectTrigger aria-label={t("ticketApproval.examples")}><SelectValue placeholder={t("ticketApproval.examples")} /></SelectTrigger><SelectContent className="sitecom-exact-width-menu">{Object.keys(TICKET_APPROVAL_EXAMPLES).map(value => <SelectItem key={value} value={value}>{t(`ticketApproval.${value}`)}</SelectItem>)}</SelectContent></Select>
      <Select value={route.mode} onValueChange={mode => set({ ...route, mode: mode as "ordered" | "parallel" })}><SelectTrigger aria-label={t("ticketApproval.mode")}><SelectValue /></SelectTrigger><SelectContent className="sitecom-exact-width-menu"><SelectItem value="ordered">{t("ticketApproval.ordered")}</SelectItem><SelectItem value="parallel">{t("ticketApproval.parallel")}</SelectItem></SelectContent></Select>
      {route.stages.map((stage, index) => <div className="ticket-approval-stage" key={stage.key}>
        <Input aria-label={t("ticketApproval.role")} value={stage.label} onChange={event => update(index, { label: event.target.value })} />
        <Select value={stage.approverUserId ? String(stage.approverUserId) : ""} onValueChange={value => update(index, { approverUserId: Number(value) })}><SelectTrigger aria-label={t("ticketApproval.approver")}><SelectValue placeholder={t("ticketApproval.approver")} /></SelectTrigger><SelectContent className="sitecom-exact-width-menu">{options.data?.people.map(person => <SelectItem key={person.userId} value={String(person.userId)}>{person.name}</SelectItem>)}</SelectContent></Select>
        <Input aria-label={t("ticketApproval.stamp")} placeholder={t("ticketApproval.stamp")} value={stage.stampText ?? ""} onChange={event => update(index, { stampText: event.target.value })} />
        <Button disabled={route.stages.length === 1} onClick={() => set({ ...route, stages: route.stages.filter((_, i) => i !== index) })}>{t("ticketApproval.remove")}</Button>
      </div>)}
      <Button disabled={route.stages.length >= 50} onClick={() => set({ ...route, stages: [...route.stages, { key: createWorkHubOperationId(), label: "", approverUserId: 0 }] })}>{t("ticketApproval.add")}</Button>
      {route.stages.some(stage => !stage.label.trim() || !stage.approverUserId) && <p role="status">{t("ticketApproval.assignReviewers")}</p>}
    </fieldset>}
  </details>;
}
