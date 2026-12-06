import { useRef, useState, type ReactNode } from "react";
import { Vote } from "lucide-react";
import { CardHeading } from "@/components/ui/card-heading";
import { Dialog } from "@/components/ui/dialog";
import MiniCardDialogContent from "@/components/mini-card-dialog-content";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod/v4";
import {
  FormCampaignConfigSchema,
  FormCampaignStateSchema,
  type FormCampaignConfig,
} from "@workspace/api-zod";
import { isWorkHubAdmin, isWorkHubReadTimeout } from "@/lib/work-hub-client";
import { CampaignEditor, EmployeeForm, OwnerProgress, PollActionButton } from "./form-campaigns";
import { useCampaign } from "./form-campaigns/use-campaign";
import type { PollSummary } from "./use-poll-campaigns";
const PollOptionsSchema = z.object({
  people: z.array(
    z.object({
      userId: z.number(),
      name: z.string().nullable(),
      role: z.string(),
    }),
  ),
});

type StartPhase = "review" | "publish" | null;

export function NewPoll({ onCreated, onCancel }: { onCreated: (id: string) => void; onCancel?: () => void }) {
  const api = useCampaign("/form-campaigns/options", (value) =>
    PollOptionsSchema.parse(value), true, true,
  );
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"poll" | "acknowledgement">("poll");
  const [policyText, setPolicyText] = useState("");
  const [policyVersion, setPolicyVersion] = useState("1");
  const [description, setDescription] = useState("");
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState("Yes\nNo");
  const [durationHours, setDurationHours] = useState("24");
  const [audienceMode, setAudienceMode] = useState<"all_active" | "selected">(
    "all_active",
  );
  const [userIds, setUserIds] = useState<number[]>([]);
  const [validationError, setValidationError] = useState("");
  const [review, setReview] = useState<z.infer<typeof FormCampaignConfigSchema> | null>(null);
  const [savedVersion, setSavedVersion] = useState<number | null>(null);
  const phase = useRef<StartPhase>(null);
  const pendingCampaignId = useRef<string | null>(null);

  const reset = () => {
    setTitle("");
    setKind("poll");
    setPolicyText("");
    setPolicyVersion("1");
    setDescription("");
    setQuestion("");
    setAnswers("Yes\nNo");
    setDurationHours("24");
    setAudienceMode("all_active");
    setUserIds([]);
    setValidationError("");
    setReview(null);
    setSavedVersion(null);
    phase.current = null;
    pendingCampaignId.current = null;
  };
  const finished = (campaignId: string) => {
    reset();
    onCreated(campaignId);
    void queryClient.invalidateQueries({ queryKey: ["form-campaign"] });
  };
  const publish = async (campaignId: string, version: number) => {
    phase.current = "publish";
    pendingCampaignId.current = campaignId;
    await api.sendAsync({
      path: `/form-campaigns/${campaignId}/publish`,
      payload: {},
      version,
    });
    finished(campaignId);
  };
  const start = async () => {
    try {
      const choices = answers
        .split("\n")
        .map((answer) => answer.trim())
        .filter(Boolean)
        .map((label, index) => ({ id: `choice-${index + 1}`, label }));
      const timezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago";
      const config = FormCampaignConfigSchema.parse({
        kind,
        title,
        description,
        question: kind === "poll" ? question : "",
        policyText: kind === "acknowledgement" ? policyText : "",
        policyVersion,
        choices: kind === "poll" ? choices : [],
        maxSelections: 1,
        audience: { mode: audienceMode, userIds, rolling: false },
        durationHours: Number(durationHours),
        timezone,
      });
      if (kind === "poll" && !question.trim()) throw Error("Enter the poll question");
      if (kind === "acknowledgement" && !policyText.trim()) throw Error("Enter the policy wording");
      if (kind === "poll") {
        setValidationError("");
        setReview(config);
      }
      phase.current = "review";
      const created = await api.sendAsync({
        path: pendingCampaignId.current ? `/form-campaigns/${pendingCampaignId.current}` : "/form-campaigns",
        payload: config,
        version: savedVersion ?? undefined,
        method: pendingCampaignId.current ? "PATCH" : "POST",
      });
      const campaignId = z.uuid().parse(created.resource.campaignId);
      const state = FormCampaignStateSchema.parse(created.resource.state);
      setValidationError("");
      pendingCampaignId.current = campaignId;
      setSavedVersion(state.version);
      setReview(config);
    } catch (error) {
      if (error instanceof z.ZodError) {
        setValidationError(error.issues.map((issue) => issue.message).join("; "));
      } else if (!api.uncertain) {
        setValidationError(error instanceof Error ? error.message : "Poll could not be started");
      }
    }
  };
  const optionsError = isWorkHubReadTimeout(api.query.error) ? null : api.query.error;
  const retry = async () => {
    try {
      const result = await api.retryAsync();
      if (phase.current === "review") {
        const campaignId = z.uuid().parse(result.resource.campaignId);
        const state = FormCampaignStateSchema.parse(result.resource.state);
        pendingCampaignId.current = campaignId;
        setSavedVersion(state.version);
        setReview(FormCampaignConfigSchema.parse(result.resource.config));
      } else if (pendingCampaignId.current) {
        finished(pendingCampaignId.current);
      }
    } catch {}
  };
  const admin = isWorkHubAdmin(api.user);
  if (!admin) {
    return (
      <p className="hub-poll-form-note">
        A company administrator can create a poll or policy and choose who is notified.
      </p>
    );
  }
  return (
    <div className="hub-poll-form" aria-label="New poll or policy controls">
      {review ? <Dialog open onOpenChange={open => { if (!open && !api.mutation.isPending && !api.uncertain) setReview(null); }}><MiniCardDialogContent className="hub-form-dialog" icon={Vote} label="Review poll or policy" definition="Save for reuse or publish to Communications." iconColor="var(--brand-primary)"><section className="hub-poll-form hub-poll-create-review" aria-label="Poll or policy review">
        <h3 className="hub-poll-detail-title">{review.title}</h3>
        {review.description && <p>{review.description}</p>}
        {review.kind === "poll" ? <><p className="hub-poll-question">{review.question}</p>{review.choices.map((choice) => <p key={choice.id}>○ {choice.label}</p>)}</> : <><p>Version {review.policyVersion}</p><p className="hub-poll-policy-text">{review.policyText}</p></>}
        <p>{review.audience.mode === "all_active" ? "All active company members" : `${review.audience.userIds.length} selected people`} · {review.durationHours} hours</p>
        <div className="hub-poll-detail-actions">
          <PollActionButton disabled={savedVersion === null || !!validationError || api.mutation.isPending || api.uncertain} onClick={() => { if (pendingCampaignId.current) finished(pendingCampaignId.current); }}>Save</PollActionButton>
          <PollActionButton color="brand" disabled={savedVersion === null || api.mutation.isPending || api.uncertain || (phase.current === "review" && !!validationError)} onClick={() => { if (pendingCampaignId.current && savedVersion !== null) void publish(pendingCampaignId.current, savedVersion).catch(error => setValidationError(error instanceof Error ? error.message : "Could not publish")); }}>Publish</PollActionButton>
          <PollActionButton disabled={api.mutation.isPending || api.uncertain} onClick={() => setReview(null)}>Edit</PollActionButton>
          {onCancel && <PollActionButton onClick={onCancel}>Cancel</PollActionButton>}
        </div>
        {api.uncertain && <PollActionButton onClick={() => void retry()}>Retry pending action</PollActionButton>}
        {(validationError || api.mutation.error) && <p role="alert">{validationError || api.mutation.error?.message}</p>}
      </section></MiniCardDialogContent></Dialog> : <>
      <div className="hub-poll-detail-actions">
        <PollActionButton color={kind === "poll" ? "brand" : undefined} onClick={() => setKind("poll")}>Poll</PollActionButton>
        <PollActionButton color={kind === "acknowledgement" ? "brand" : undefined} onClick={() => setKind("acknowledgement")}>Policy</PollActionButton>
      </div>
      <input
        aria-label={`${kind === "poll" ? "Poll" : "Policy"} title`}
        placeholder={`${kind === "poll" ? "Poll" : "Policy"} title`}
        maxLength={200}
        value={title}
        disabled={api.mutation.isPending || api.uncertain}
        onChange={(event) => setTitle(event.target.value)}
      />
      <textarea
        aria-label="Description"
        placeholder="Description (optional)"
        className="hub-poll-textarea"
        value={description}
        disabled={api.mutation.isPending || api.uncertain}
        onChange={(event) => setDescription(event.target.value)}
      />
      {kind === "poll" ? <><textarea
        aria-label="Poll question"
        placeholder="Question"
        className="hub-poll-textarea"
        value={question}
        disabled={api.mutation.isPending || api.uncertain}
        onChange={(event) => setQuestion(event.target.value)}
      />
      <textarea
        aria-label="Poll possible answers"
        placeholder="Possible answers — one per line"
        className="hub-poll-textarea hub-poll-textarea-choices"
        value={answers}
        disabled={api.mutation.isPending || api.uncertain}
        onChange={(event) => setAnswers(event.target.value)}
      />
      </> : <><input aria-label="Policy version" placeholder="Version" value={policyVersion} onChange={event => setPolicyVersion(event.target.value)} /><textarea aria-label="Policy wording" placeholder="Policy wording" className="hub-poll-textarea hub-poll-textarea-policy" value={policyText} onChange={event => setPolicyText(event.target.value)} /></>}
      <label className="hub-poll-editor-field">
        <span>Expires in</span>
        <select
          aria-label="Expiration"
          value={durationHours}
          disabled={api.mutation.isPending || api.uncertain}
          onChange={(event) => setDurationHours(event.target.value)}
        >
          <option value="1">1 hour</option>
          <option value="8">8 hours</option>
          <option value="24">24 hours</option>
          <option value="72">3 days</option>
          <option value="168">1 week</option>
        </select>
      </label>
      <label className="hub-poll-editor-field">
        <span>Notify</span>
        <select
          aria-label="Who should be notified"
          value={audienceMode}
          disabled={api.mutation.isPending || api.uncertain}
          onChange={(event) => {
            const mode = event.target.value as "all_active" | "selected";
            setAudienceMode(mode);
            if (mode === "all_active") setUserIds([]);
          }}
        >
          <option value="all_active">All active company members</option>
          <option value="selected">Selected people</option>
        </select>
      </label>
      {(
        <div
          className="hub-poll-audience-list"
          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, max(250px, 40%)), 1fr))" }}
          aria-label="Select people to notify"
        >
          {api.data?.people.map((person) => (
            <label key={person.userId} className="hub-poll-choice">
              <input
                type="checkbox"
                checked={audienceMode === "all_active" || userIds.includes(person.userId)}
                disabled={api.mutation.isPending || api.uncertain}
                onChange={() => {
                  const selected = audienceMode === "all_active" ? (api.data?.people.map(person => person.userId) ?? []) : userIds;
                  setAudienceMode("selected");
                  setUserIds(((current) =>
                    current.includes(person.userId)
                      ? current.filter((id) => id !== person.userId)
                      : [...current, person.userId]
                  )(selected));
                }}
              />
              {person.name ?? `User ${person.userId}`}
            </label>
          ))}
        </div>
      )}
      {kind !== "poll" && api.query.isPending && <p data-communications-notice role="status">Loading notification choices…</p>}
      <div className="hub-poll-detail-actions hub-poll-form-footer">
      {api.uncertain ? (
        <PollActionButton
          color="brand"
          disabled={api.mutation.isPending}
          onClick={() => void retry()}
        >
          Retry pending poll start
        </PollActionButton>
      ) : (
        <PollActionButton
          color="brand"
          className="hub-poll-form-review"
          disabled={((kind !== "poll" || audienceMode === "selected") && (api.query.isPending || api.query.isError)) || api.mutation.isPending}
          onClick={() => void start()}
        >
          {api.mutation.isPending ? "Saving…" : "Review"}
        </PollActionButton>
      )}
      {onCancel && <PollActionButton onClick={onCancel}>Cancel</PollActionButton>}
      </div>
      {(validationError || api.mutation.error || optionsError) && (
        <p role="alert" className="hub-poll-form-error">
          {validationError || api.mutation.error?.message || optionsError?.message}
        </p>
      )}
      </>}
    </div>
  );
}

export function PollWorkspace(props: ({ campaignId: string; poll?: PollSummary } | { campaignId?: never; poll: PollSummary }) & {
  onSelect?: (id: string) => void;
  onDeleted?: () => void;
  backAction?: ReactNode;
}) {
  const { poll, onSelect, onDeleted, backAction } = props;
  const campaignId = props.campaignId ?? props.poll.campaignId;
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<{config: FormCampaignConfig; id?: string; version?: number} | null>(null);
  const canManage = poll?.canManage ?? true;
  return (
    <section aria-label="Selected poll workspace" className="hub-poll-workspace hub-poll-detail-workspace">
      {!canManage && backAction && <div className="hub-poll-detail-actions">{backAction}</div>}
      {canManage && <OwnerProgress id={campaignId} hideLoadingText
        pollDetail={!poll || poll.kind === "poll"}
        fallbackTitle={poll?.title ?? "Poll"}
        fallbackState={poll?.state}
        fallbackPoll={poll?.kind === "poll"}
        cachedPoll={poll?.editorConfig && { config: poll.editorConfig, state: poll.state }}
        backAction={backAction}
        onEdit={(config, version) => setEditor({ config, id: campaignId, version })}
        onReuse={config => setEditor({ config })}
        onDeleted={() => { void queryClient.invalidateQueries({ queryKey: ["form-campaign"] }); onDeleted?.(); }} />}
      {poll?.instanceId && <EmployeeForm id={poll.instanceId} hideLoadingText fallbackTitle={canManage ? undefined : poll.title}
        pollSummary={poll.kind === "poll" ? { ...poll, title: canManage ? "Vote" : poll.title } : undefined} />}
      {poll && !canManage && !poll.instanceId && (
        <CardHeading as="h3" icon={<Vote aria-hidden="true" />}>{poll.title}</CardHeading>
      )}
      {editor && <CampaignEditor key={`${campaignId}:${editor.id ?? "reuse"}`} backgroundReads={editor.config.kind === "poll"} initial={editor.config} id={editor.id} version={editor.version} onClose={() => setEditor(null)} onSaved={id => { setEditor(null); onSelect?.(id); void queryClient.invalidateQueries({ queryKey: ["form-campaign"] }); }} />}
    </section>
  );
}
