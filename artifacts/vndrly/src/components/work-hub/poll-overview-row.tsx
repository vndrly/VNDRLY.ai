import { useState } from "react";
import { Vote } from "lucide-react";
import { CardHeading } from "../ui/card-heading";
import { useQueryClient } from "@tanstack/react-query";
import { isWorkHubReadTimeout } from "@/lib/work-hub-client";
import { FormCampaignInstanceSchema, FormCampaignProgressSchema } from "@workspace/api-zod";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../ui/dialog";
import { CampaignEditor, EmployeeForm } from "./form-campaigns";
import { useCampaign } from "./form-campaigns/use-campaign";
import { formatCallTime } from "./calls";
import type { PollSummary } from "./use-poll-campaigns";

type Mode = "take" | "results" | "edit" | "end" | null;
export default function PollOverviewRow({ poll }: { poll: PollSummary }) {
  const [mode, setMode] = useState<Mode>(null);
  return <div className="hub-overview-poll-entry">
    <div className="hub-overview-poll-row">
      <Vote aria-hidden="true" className="hub-poll-overview-icon" />
      <span className="hub-overview-poll-name">{poll.title}</span>
      {poll.createdAt && Number.isFinite(Date.parse(poll.createdAt)) && <time className="hub-overview-poll-time" dateTime={poll.createdAt}>{formatCallTime(poll.createdAt)}</time>}
    </div>
    <div className="hub-overview-poll-links" role="group" aria-label={`Actions for ${poll.title}`}>
      <button type="button" onClick={() => setMode("take")}>Take poll</button>
      <button type="button" onClick={() => setMode("results")}>See poll results</button>
      {poll.canManage && <button type="button" onClick={() => setMode("edit")}>Edit poll</button>}
      {poll.canManage && poll.state.status === "published" && <button type="button" onClick={() => setMode("end")}>End poll</button>}
    </div>
    {mode === "edit" && poll.canManage ? <PollEdit poll={poll} onClose={() => setMode(null)} /> : <Dialog open={mode !== null} onOpenChange={open => { if (!open) setMode(null); }}>
      <DialogContent hideClose className="hub-inline-poll-dialog hub-form-dialog"><DialogHeader><DialogTitle>{mode === "end" ? "End poll" : mode === "results" ? "See poll results" : "Take poll"}</DialogTitle><DialogDescription>{poll.title}</DialogDescription></DialogHeader>
        {mode === "take" && (poll.instanceId ? <EmployeeForm id={poll.instanceId} pollSummary={poll.kind === "poll" ? poll : undefined} fallbackTitle={poll.title} hideResults plainClosedChoices onSubmitted={() => setMode(null)} /> : <p>This poll has not been assigned to your account. Only assigned participants can submit a response.</p>)}
        {mode === "results" && <PollResults poll={poll} />}
        {mode === "end" && poll.canManage && <EndPoll poll={poll} onEnded={() => setMode("results")} />}
      </DialogContent>
    </Dialog>}
  </div>;
}

function PollResults({ poll }: { poll: PollSummary }) {
  const path = poll.canManage ? `/form-campaigns/${poll.campaignId}` : `/form-campaigns/instances/${poll.instanceId}`;
  const api = useCampaign(path, value => poll.canManage ? FormCampaignProgressSchema.parse(value) : FormCampaignInstanceSchema.parse(value), poll.canManage || !!poll.instanceId);
  const data = api.data;
  const config = data?.config ?? poll.editorConfig;
  const deadline = data?.state.deadline ?? poll.state.deadline;
  const highest = Math.max(0, ...(data?.totals?.map(result => result.votes) ?? []));
  return <section className="hub-home-card hub-poll-detail-card hub-poll-results-card" aria-label="Poll results">
    <CardHeading as="h3" className="hub-poll-detail-title" icon={<Vote aria-hidden="true" />}>{poll.title}</CardHeading>
    <p>{config?.description ?? "—"}</p>
    <p className="hub-poll-question">{config?.question ?? "—"}</p>
    <p>Closes: {deadline ? new Date(deadline).toLocaleString() : "No expiration set"}{config?.timezone ? ` · ${config.timezone}` : ""}</p>
    {api.query.error ? <p role="alert">Could not load results.</p> : !poll.canManage && !poll.instanceId ? <p>Results require participant access.</p> : !data ? <p role="status">Loading results…</p> : !data.resultsVisible ? <p>Results are not available yet.</p> : data.totals?.length ? data.totals.map(result => <p key={result.id} className="hub-poll-result-choice" data-leading={highest > 0 && result.votes === highest}>{result.label} ({result.votes})</p>) : <p>No responses recorded.</p>}
  </section>;
}

function EndPoll({ poll, onEnded }: { poll: PollSummary; onEnded: () => void }) {
  const api = useCampaign(`/form-campaigns/${poll.campaignId}`, value => FormCampaignProgressSchema.parse(value));
  const error = api.mutation.error ?? (isWorkHubReadTimeout(api.query.error) ? null : api.query.error);
  return <div className="hub-inline-poll-results"><p>End voting now? Responses are preserved, and this poll remains available for results for seven days.</p>
    <button type="button" className="vendor-mini-card-button" disabled={!api.data || api.mutation.isPending || api.uncertain} onClick={() => api.data && api.send({ path: `/form-campaigns/${poll.campaignId}/end`, payload: {}, version: api.data.state.version }, { onSuccess: onEnded })}>End poll</button>
    {error && <p role="alert">{error.message}</p>}
  </div>;
}

function PollEdit({ poll, onClose }: { poll: PollSummary; onClose: () => void }) {
  const cache = useQueryClient();
  const api = useCampaign(`/form-campaigns/${poll.campaignId}`, value => FormCampaignProgressSchema.parse(value));
  if (!api.data) return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent hideClose className="hub-inline-poll-dialog hub-form-dialog"><DialogHeader><DialogTitle>Edit poll</DialogTitle><DialogDescription>{poll.title}</DialogDescription></DialogHeader><p role={api.query.error ? "alert" : "status"}>{api.query.error ? "Could not load this poll for editing." : "Loading poll…"}</p></DialogContent></Dialog>;
  return <CampaignEditor id={api.data.state.status === "draft" ? poll.campaignId : undefined} initial={api.data.config} version={api.data.state.status === "draft" ? api.data.state.version : undefined} revision={api.data.state.status !== "draft"} backgroundReads onClose={onClose} onSaved={() => { void cache.invalidateQueries({ queryKey: ["form-campaign"] }); onClose(); }} />;
}
