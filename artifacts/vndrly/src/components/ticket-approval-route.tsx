import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getGetTicketQueryKey, getGetTicketTransitionsQueryKey } from "@workspace/api-client-react";
import { useTranslation } from "react-i18next";
import { ClipboardCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { commandEnvelope, createWorkHubOperationId, ownerForUser, workHubRequest } from "@/lib/work-hub-client";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { CardHeading } from "@/components/ui/card-heading";
import { TicketMiniCardButton as Button } from "@/components/ticket-mini-card-button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import "./sitecom-surface.css";
import "./ticket-approval-route.css";
type Stage = { key: string; label: string; approverUserId: number; stampText?: string; stepOrder?: number };
type Step = { id: string; stepOrder: number; approverUserId: number; approverName: string; decision: string | null; comment: string | null; decidedAt: string | null; stamp?: { signerName?: string } };
type Approval = { id: string; subjectVersion: number; mode: string; status: string; definition?: { stages?: Stage[]; proofDigest?: string }; steps: Step[] };
type Route = { revision: number; status: string; canConfigure: boolean; people: { userId: number; name: string }[]; requests: Approval[] };
type Attempt = { path: string; body: string };
export default function TicketApprovalRoute({ ticketId }: { ticketId: number }) {
  const { user, isLoading: sessionLoading } = useAuth(), { t } = useTranslation(), qc = useQueryClient();
  const owner = ownerForUser(user);
  const [editing, setEditing] = useState(false), [mode, setMode] = useState("ordered");
  const [stages, setStages] = useState<Stage[]>([]), [comments, setComments] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const attempt = useRef<Attempt | null>(null);
  const key = ["ticket-approval-route", ticketId, user?.userId, user?.activeMembershipId, owner?.type, owner?.id];
  const query = useQuery<Route>({ queryKey: key, enabled: !!owner, retry: false,
    queryFn: () => workHubRequest(`/tickets/${ticketId}/approval-route?ownerType=${owner!.type}&ownerId=${owner!.id}`) });
  if (!owner && !sessionLoading) return null;
  const current = query.data?.requests.filter(row => row.subjectVersion === query.data?.revision && row.status !== "superseded") ?? [];
  const send = async (next?: Attempt) => {
    if (!owner || busy) return;
    if (next) attempt.current = next;
    if (!attempt.current) return;
    setBusy(true); setError("");
    try {
      await workHubRequest(attempt.current.path, { method: "POST", body: attempt.current.body });
      attempt.current = null; setEditing(false);
      await Promise.all([query.refetch(), qc.invalidateQueries({ queryKey: ["ticket-proof-submissions", ticketId] }), qc.invalidateQueries({ queryKey: ["work-hub", "required-actions"] }), qc.invalidateQueries({ queryKey: getGetTicketQueryKey(ticketId) }), qc.invalidateQueries({ queryKey: getGetTicketTransitionsQueryKey(ticketId) })]);
    } catch (failure) {
      const status = (failure as { status?: number }).status;
      if (status && status < 500) { attempt.current = null; void query.refetch(); }
      setError(failure instanceof Error ? failure.message : t("ticketApproval.error"));
    } finally { setBusy(false); }
  };
  const update = (index: number, patch: Partial<Stage>) => setStages(rows => rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  const decide = (route: Approval, step: Step, decision: string) => owner && void send({ path: `/admin/approvals/${route.id}/decide`,
    body: JSON.stringify(commandEnvelope(owner, { stepId: step.id, decision, comment: comments[step.id] ?? "" }, createWorkHubOperationId(), undefined, { kind: "ticket", id: ticketId })) });
  return <Card className="ticket-approval-route" inert={!owner}><CardHeader><CardHeading icon={<ClipboardCheck size={20} />}>{t("ticketApproval.title")}</CardHeading></CardHeader><CardContent>
    {query.isPending ? <p role="status">{t("ticketApproval.loading")}</p> : query.isError ? <p role="alert">{t("ticketApproval.error")} <Button onClick={() => void query.refetch()}>{t("ticketApproval.refresh")}</Button></p> : <>
      <p>{t("ticketApproval.revision", { revision: query.data.revision })}</p>
      {!current.length && <p>{t("ticketApproval.noRoute")}</p>}
      {current.map(route => <section key={route.id} aria-label={t("ticketApproval.title")}>
        <p>{t(`ticketApproval.${route.mode}`)} · {t(`ticketApproval.${route.status}`)}</p>
        <ol>{route.steps.map(step => {
          const stage = route.definition?.stages?.find(row => row.stepOrder === step.stepOrder && row.approverUserId === step.approverUserId);
          const ready = route.status === "pending" && !step.decision && (route.mode === "parallel" || !route.steps.some(row => row.stepOrder < step.stepOrder && row.decision !== "approved"));
          return <li key={step.id}><div><strong>{stage?.label ?? t("ticketApproval.stage", { number: step.stepOrder })}</strong><span>{step.stamp?.signerName ?? step.approverName}</span><span>{t(`ticketApproval.${step.decision ?? (ready ? "pending" : "waiting")}`)}</span></div>
            {step.decidedAt && <p>{step.decision === "approved" ? stage?.stampText || t("ticketApproval.approved") : t("ticketApproval.rejected")} · {new Date(step.decidedAt).toLocaleString()} {step.comment}</p>}
            {ready && step.approverUserId === user?.userId && <div className="ticket-approval-actions"><Input aria-label={t("ticketApproval.comment")} placeholder={t("ticketApproval.comment")} value={comments[step.id] ?? ""} onChange={event => setComments(value => ({ ...value, [step.id]: event.target.value }))} disabled={busy || !!attempt.current} />
              <Button disabled={busy || !!attempt.current} onClick={() => decide(route, step, "approved")}>{t("ticketApproval.approve")}</Button>
              <Button disabled={busy || !!attempt.current || !comments[step.id]?.trim()} onClick={() => decide(route, step, "rejected")}>{t("ticketApproval.return")}</Button></div>}
          </li>;
        })}</ol>
      </section>)}
      {query.data.canConfigure && !current.length && ["submitted", "pending_review", "completed"].includes(query.data.status) && <>
        <Button disabled={busy || !!attempt.current} onClick={() => { setEditing(value => !value); if (!stages.length) setStages([{ key: createWorkHubOperationId(), label: t("ticketApproval.review"), approverUserId: 0 }]); }}>{t("ticketApproval.configure")}</Button>
        {editing && <fieldset disabled={busy || !!attempt.current}>
          <Select value={mode} onValueChange={setMode}><SelectTrigger aria-label={t("ticketApproval.mode")}><SelectValue /></SelectTrigger><SelectContent className="sitecom-exact-width-menu"><SelectItem value="ordered">{t("ticketApproval.ordered")}</SelectItem><SelectItem value="parallel">{t("ticketApproval.parallel")}</SelectItem></SelectContent></Select>
          {stages.map((stage, index) => <div className="ticket-approval-stage" key={stage.key}>
            <Input aria-label={t("ticketApproval.role")} value={stage.label} onChange={event => update(index, { label: event.target.value })} />
            <Select value={stage.approverUserId ? String(stage.approverUserId) : ""} onValueChange={value => update(index, { approverUserId: Number(value) })}><SelectTrigger aria-label={t("ticketApproval.approver")}><SelectValue placeholder={t("ticketApproval.approver")} /></SelectTrigger><SelectContent className="sitecom-exact-width-menu">{query.data.people.map(person => <SelectItem key={person.userId} value={String(person.userId)}>{person.name}</SelectItem>)}</SelectContent></Select>
            <Input aria-label={t("ticketApproval.stamp")} placeholder={t("ticketApproval.stamp")} value={stage.stampText ?? ""} onChange={event => update(index, { stampText: event.target.value })} />
            <Button aria-label={t("ticketApproval.remove")} disabled={stages.length === 1} onClick={() => setStages(rows => rows.filter(row => row.key !== stage.key))}>{t("ticketApproval.remove")}</Button>
          </div>)}
          <div className="ticket-approval-actions"><Button disabled={stages.length >= 50} onClick={() => setStages(rows => [...rows, { key: createWorkHubOperationId(), label: "", approverUserId: 0 }])}>{t("ticketApproval.add")}</Button>
            <Button disabled={stages.some(row => !row.label.trim() || !row.approverUserId)} onClick={() => owner && void send({ path: "/admin/approvals", body: JSON.stringify(commandEnvelope(owner, { subjectType: "ticket", subjectId: String(ticketId), subjectVersion: query.data.revision, mode, stages }, createWorkHubOperationId(), undefined, { kind: "ticket", id: ticketId })) })}>{t("ticketApproval.request")}</Button></div>
        </fieldset>}
      </>}
      {!!query.data.requests.filter(row => row.subjectVersion !== query.data.revision || row.status === "superseded").length && <details><summary>{t("ticketApproval.history")}</summary>{query.data.requests.filter(row => row.subjectVersion !== query.data.revision || row.status === "superseded").map(row => <p key={row.id}>{t("ticketApproval.revision", { revision: row.subjectVersion })} · {t(`ticketApproval.${row.status}`)}</p>)}</details>}
    </>}
    {error && <p role="alert">{error}</p>}{attempt.current && !busy && <Button onClick={() => void send()}>{t("ticketApproval.retry")}</Button>}
  </CardContent></Card>;
}
