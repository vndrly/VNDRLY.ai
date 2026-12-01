import { CardHeading } from "@/components/ui/card-heading";
import { Check, ChevronDown, Vote } from "lucide-react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { useTranslation } from "react-i18next";
import { isWorkHubAdmin } from "@/lib/work-hub-client";
import React, { useEffect, useId, useRef, useState } from "react";
import { z } from "zod/v4";
import {
  GeneralCampaignFieldSchema,
  FormCampaignConfigSchema,
  FormCampaignStateSchema,
  FormCampaignSummarySchema,
  FormCampaignInstanceSchema,
  FormCampaignProgressSchema,
  type FormCampaignConfig,
} from "@workspace/api-zod";
import { useCampaign } from "./use-campaign";
import {ProfileActionButton} from "@/components/gate-profile-chrome";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import "./campaign-editor.css";
const card =
  "rounded-xl border-2 border-[color:var(--brand-primary)] bg-card p-4 space-y-3";

export function PollActionButton({ color: _color, className = "", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { color?: string }) {
  return <button type="button" {...props} className={`vendor-mini-card-button hub-poll-action ${className}`.trim()} />;
}
function ErrorNotice({ api, onRetry, hideReadError = false }: {
  api: ReturnType<typeof useCampaign<any>>;
  onRetry?: () => void;
  hideReadError?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <>
      {((!hideReadError && api.query.isError) || api.mutation.isError) && (
        <p role="alert">
          {api.mutation.error?.message ?? t("formCampaignLabels.e000")}
        </p>
      )}
      {api.uncertain && (
        <ProfileActionButton
          color="brand"
          disabled={api.mutation.isPending}
          onClick={onRetry ?? api.retry}
        >
          {t("formCampaignLabels.c000")}
        </ProfileActionButton>
      )}
    </>
  );
}
export function CampaignEditor({
  initial,
  id,
  version,
  onClose,
  onSaved,
  allowPolls = true,
  backgroundReads = false,
}: {
  allowPolls?: boolean;
  backgroundReads?: boolean;
  initial?: FormCampaignConfig;
  id?: string;
  version?: number;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const ActionButton = backgroundReads ? PollActionButton : ProfileActionButton;
  const EditorInput = backgroundReads ? "input" : Input;
  const EditorTextarea = backgroundReads ? "textarea" : Textarea;

  const api = useCampaign("/form-campaigns/options", (v) =>
    z
      .object({
        forms: z
          .array(z.object({ id: z.string(), name: z.string() }))
          .default([]),
        files: z
          .array(z.object({ id: z.string(), fileName: z.string() }))
          .default([]),
        people: z.array(
          z.object({
            userId: z.number(),
            name: z.string().nullable(),
            role: z.string(),
          }),
        ),
      })
      .parse(v), true, backgroundReads,
  );
  const [config, setConfig] = useState<FormCampaignConfig>(
      () =>
        initial ??
        FormCampaignConfigSchema.parse({
          kind: "acknowledgement",
          title: t("formCampaignLabels.e001"),
          briefing: { enabled: true, hour: 8, minute: 0, push: false },
        }),
    ),
    [choiceText, setChoiceText] = useState(
      initial?.choices.map((c) => c.label).join("\n") ?? "A\nB\nC\nD",
    ),
    [review, setReview] = useState<FormCampaignConfig | null>(null),
    [savedId, setSavedId] = useState<string | undefined>(id),
    [savedVersion, setSavedVersion] = useState<number | undefined>(version),
    [error, setError] = useState("");
  const pendingConfig = useRef<FormCampaignConfig | null>(null);
  const pendingAction = useRef<"review" | "publish" | null>(null);
  const edit = (change: Partial<FormCampaignConfig>) => {
    setReview(null);
    setConfig((c) => ({ ...c, ...change }));
  };
  const inspect = async () => {
    try {
      const choices =
        config.kind === "poll"
          ? choiceText
              .split("\n")
              .map((x) => x.trim())
              .filter(Boolean)
              .map((label, i) => ({ id: String.fromCharCode(97 + i), label }))
          : [];
      const next = FormCampaignConfigSchema.parse({ ...config, choices });
      if (backgroundReads && next.kind === "poll") {
        setError("");
        setReview(next);
      }
      pendingConfig.current = next;
      pendingAction.current = "review";
      const result = await api.sendAsync({
        path: savedId ? `/form-campaigns/${savedId}` : "/form-campaigns",
        payload: next,
        version: savedVersion,
        method: savedId ? "PATCH" : "POST",
      });
      setSavedId(String(result.resource.campaignId));
      setSavedVersion(FormCampaignStateSchema.parse(result.resource.state).version);
      setReview(next);
      pendingAction.current = null;
      setError("");
    } catch (e) {
      setError(
        e instanceof z.ZodError
          ? e.issues.map((i) => i.message).join("; ")
          : e instanceof Error ? e.message : t("formCampaignLabels.e002"),
      );
    }
  };
  const checkbox = (
    label: string,
    checked: boolean,
    onChange: (value: boolean) => void,
  ) => (
    <label className={backgroundReads ? "hub-poll-choice" : "flex items-center gap-2"}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={api.mutation.isPending || api.uncertain}
      />
      {label}
    </label>
  );
  const kindOptions = [
    { value: "acknowledgement", label: t("formCampaignLabels.c007") },
    ...(allowPolls ? [{ value: "poll", label: t("formCampaignLabels.c008") }] : []),
    { value: "form", label: t("formCampaignLabels.c009") },
  ];
  const selectKind = (value: string) => {
    const kind = value as FormCampaignConfig["kind"];
    edit({
      kind,
      durationHours: kind === "poll" ? 24 : 720,
      choices: kind === "poll"
        ? ["A", "B", "C", "D"].map(label => ({ id: label.toLowerCase(), label }))
        : [],
      maxSelections: 1,
      anonymous: false,
      policyText: "",
      policyAttachmentId: null,
    });
  };
  const kindSelector = backgroundReads ? (
    <Select value={config.kind} onValueChange={selectKind}>
      <SelectPrimitive.Trigger className="app-select-trigger hub-poll-kind-trigger" aria-label={t("formCampaignLabels.c006")}>
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon asChild><ChevronDown aria-hidden="true" size={16} /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content data-overlay-menu="" position="popper" align="end" sideOffset={4} collisionPadding={12} className="app-select-menu hub-poll-kind-menu">
          <SelectPrimitive.Viewport>
            {kindOptions.map(option => <SelectPrimitive.Item key={option.value} value={option.value}>
              <SelectPrimitive.ItemIndicator><Check aria-hidden="true" size={16} /></SelectPrimitive.ItemIndicator>
              <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
            </SelectPrimitive.Item>)}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </Select>
  ) : allowPolls ? (
    <Select value={config.kind} onValueChange={selectKind}>
      <SelectTrigger className="hub-poll-kind-trigger" aria-label={t("formCampaignLabels.c006")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" collisionPadding={12} className="hub-poll-kind-menu">
        {kindOptions.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  ) : (
    <select
      aria-label={t("formCampaignLabels.c006")}
      className="border-2 rounded p-2 bg-card"
      value={config.kind}
      onChange={event => selectKind(event.target.value)}
    >
      {kindOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
  const reviewButton = (
    <ActionButton
      color="brand"
      disabled={(!(backgroundReads && config.kind === "poll") && (api.query.isError || api.query.isLoading)) || api.mutation.isPending || api.uncertain}
      onClick={() => void inspect()}
    >
      Review
    </ActionButton>
  );
  const previewActions = (
    <>
      <ActionButton
        disabled={api.mutation.isPending || api.uncertain}
        onClick={() => setReview(null)}
      >
        {t("formCampaignLabels.c004")}
      </ActionButton>
      <ActionButton
        disabled={!savedId || (backgroundReads && Boolean(error)) || api.mutation.isPending || api.uncertain}
        onClick={() => { if (savedId) { onSaved(savedId); onClose(); } }}
      >
        Save
      </ActionButton>
      {review?.kind !== "poll" && <ActionButton
        color="brand"
        disabled={api.mutation.isPending || api.uncertain}
        onClick={async () => {
          if (!savedId) return;
          try {
            pendingAction.current = "publish";
            await api.sendAsync({ path: `/form-campaigns/${savedId}/publish`, payload: {}, version: savedVersion });
            pendingAction.current = null;
            onSaved(savedId);
            onClose();
          } catch (e) { setError(e instanceof Error ? e.message : "Could not publish"); }
        }}
      >
        Publish
      </ActionButton>}
    </>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !api.mutation.isPending) onClose();
      }}
    >
      <DialogContent
        hideClose={allowPolls}
        footerAction={config.kind === "poll" ? (review ? previewActions : reviewButton) : undefined}
        className={backgroundReads ? "hub-poll-editor-dialog" : "max-w-2xl max-h-[90vh] overflow-y-auto"}
      >
        <DialogHeader className={allowPolls && !review ? "hub-poll-editor-header" : undefined}>
          <DialogTitle className={config.kind === "poll" ? "hub-poll-modal-title" : undefined}>
            {config.kind === "poll"
              ? t("formCampaignLabels.createNewPoll")
              : allowPolls
                ? t("formCampaignLabels.c001")
                : i18n.language.startsWith("es") ? "Crear política" : "Create policy"}
          </DialogTitle>
          {allowPolls && !review && kindSelector}
        </DialogHeader>
        {review ? (
          <section className={review.kind === "poll" ? "hub-poll-review" : "space-y-3"}>
            <h3>
              {review.kind === "poll" && <Vote aria-hidden="true" size={20} />}
              <span>{review.title}</span>
            </h3>
            {review.description && <p>{review.description}</p>}
            {review.kind === "poll" && (
              <div className="hub-poll-review-ballot">
                <h4>{review.question}</h4>
                <ul className="hub-poll-review-choices">
                  {review.choices.map(choice => (
                    <li key={choice.id}>
                      <span
                        aria-hidden="true"
                        className="hub-poll-review-marker"
                        data-multiple={review.maxSelections > 1}
                      />
                      <span>{choice.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {review.kind === "acknowledgement" && <><p>Version {review.policyVersion}</p><p className="whitespace-pre-wrap">{review.policyText}</p>{review.policyAttachmentId && <p>Attached policy file</p>}</>}
            <p>
              {review.audience.mode === "all_active"
                ? t("formCampaignLabels.e003")
                : `${review.audience.userIds.length} selected employees`}{" "}
              · {review.durationHours ?? (review.kind === "poll" ? 24 : 720)}{" "}
              {t("formCampaignLabels.c002")}
            </p>
            {review.kind !== "poll" && previewActions}
          </section>
        ) : (
          <section className={config.kind === "poll" ? "hub-poll-editor" : "space-y-3"}>
            {!allowPolls && kindSelector}
            {config.kind === "form" && (
              <select
                aria-label={t("formCampaignLabels.c010")}
                value={config.sourceTemplateId ?? ""}
                onChange={(e) =>
                  edit({ sourceTemplateId: e.target.value || null })
                }
              >
                <option value="">{t("formCampaignLabels.c011")}</option>
                {api.data?.forms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
            <EditorInput
              aria-label={t("formCampaignLabels.c012")}
              value={config.title}
              onChange={(e) => edit({ title: e.target.value })}
            />
            <EditorTextarea
              aria-label={t("formCampaignLabels.c013")}
              placeholder={t("formCampaignLabels.c014")}
              value={config.description}
              onChange={(e) => edit({ description: e.target.value })}
            />
            {config.kind === "poll" && (
              <EditorTextarea
                aria-label="Poll question"
                placeholder="Question"
                value={config.question}
                onChange={(e) => edit({ question: e.target.value })}
              />
            )}
            {config.kind === "acknowledgement" ? (
              <>
                <EditorInput
                  aria-label={t("formCampaignLabels.c015")}
                  value={config.policyVersion}
                  onChange={(e) => edit({ policyVersion: e.target.value })}
                />
                <EditorTextarea
                  aria-label={t("formCampaignLabels.c016")}
                  placeholder={t("formCampaignLabels.c017")}
                  value={config.policyText}
                  onChange={(e) => edit({ policyText: e.target.value })}
                />
                <label>
                  {t("formCampaignLabels.c018")}
                  <select
                    aria-label={t("formCampaignLabels.c019")}
                    value={config.policyAttachmentId ?? ""}
                    onChange={(e) =>
                      edit({ policyAttachmentId: e.target.value || null })
                    }
                  >
                    <option value="">{t("formCampaignLabels.c020")}</option>
                    {api.data?.files.map((file) => (
                      <option key={file.id} value={file.id}>
                        {file.fileName}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : config.kind === "poll" ? (
              <>
                <EditorTextarea
                  aria-label={t("formCampaignLabels.c021")}
                  rows={Math.min(12, Math.max(7, choiceText.split("\n").length + 2))}
                  value={choiceText}
                  onChange={(e) => {
                    setChoiceText(e.target.value);
                    setReview(null);
                  }}
                />
                <label className="hub-poll-editor-field">
                  {t("formCampaignLabels.c022")}
                  <EditorInput
                    type="number"
                    min={1}
                    max={20}
                    value={config.maxSelections}
                    onChange={(e) =>
                      edit({ maxSelections: Number(e.target.value) })
                    }
                  />
                </label>
                {checkbox(
                  t("formCampaignLabels.e004"),
                  config.anonymous,
                  (value) => edit({ anonymous: value }),
                )}
                {checkbox(
                  t("formCampaignLabels.e005"),
                  config.allowVoteChanges,
                  (value) => edit({ allowVoteChanges: value }),
                )}
                {checkbox(
                  t("formCampaignLabels.e006"),
                  config.resultsTiming === "live",
                  (value) =>
                    edit({ resultsTiming: value ? "live" : "at_close" }),
                )}
              </>
            ) : null}
            <label className="hub-poll-editor-field">
              {t("formCampaignLabels.c023")}
              <EditorInput
                aria-label={t("formCampaignLabels.c024")}
                type="number"
                value={
                  config.durationHours ?? (config.kind === "poll" ? 24 : 720)
                }
                onChange={(e) =>
                  edit({ durationHours: Number(e.target.value) })
                }
              />
            </label>
            <EditorInput
              aria-label={t("formCampaignLabels.c025")}
              value={config.timezone}
              onChange={(e) => edit({ timezone: e.target.value })}
            />
            {checkbox(
              t("formCampaignLabels.e007"),
              config.audience.mode === "all_active",
              (value) =>
                edit({
                  audience: {
                    ...config.audience,
                    mode: value ? "all_active" : "selected",
                    userIds: [],
                  },
                }),
            )}
            {checkbox(
              t("formCampaignLabels.e008"),
              config.audience.rolling,
              (value) =>
                edit({ audience: { ...config.audience, rolling: value } }),
            )}
            {config.audience.mode === "selected" && (
              <div className="flex gap-2 flex-wrap">
                {api.data?.people.map((p) => (
                  <ActionButton
                    key={p.userId}
                    aria-pressed={config.audience.userIds.includes(p.userId)}
                    onClick={() =>
                      edit({
                        audience: {
                          ...config.audience,
                          userIds: config.audience.userIds.includes(p.userId)
                            ? config.audience.userIds.filter(
                                (id) => id !== p.userId,
                              )
                            : [...config.audience.userIds, p.userId],
                        },
                      })
                    }
                  >
                    {p.name ?? "Employee"}
                  </ActionButton>
                ))}
              </div>
            )}
            {checkbox(
              t("formCampaignLabels.e009"),
              config.reminderHours !== null,
              (value) => edit({ reminderHours: value ? 24 : null }),
            )}
            {config.reminderHours !== null && (
              <EditorInput
                aria-label={t("formCampaignLabels.c026")}
                type="number"
                value={config.reminderHours}
                onChange={(e) =>
                  edit({ reminderHours: Number(e.target.value) })
                }
              />
            )}
            {checkbox(
              t("formCampaignLabels.e010"),
              config.briefing.enabled,
              (value) =>
                edit({ briefing: { ...config.briefing, enabled: value } }),
            )}
            {config.briefing.enabled && (
              <>
                <EditorInput
                  aria-label={t("formCampaignLabels.c027")}
                  type="time"
                  value={`${String(config.briefing.hour).padStart(2, "0")}:${String(config.briefing.minute).padStart(2, "0")}`}
                  onChange={(e) => {
                    const [hour, minute] = e.target.value
                      .split(":")
                      .map(Number);
                    edit({ briefing: { ...config.briefing, hour, minute } });
                  }}
                />
                {checkbox(
                  t("formCampaignLabels.e011"),
                  config.briefing.push,
                  (value) =>
                    edit({ briefing: { ...config.briefing, push: value } }),
                )}
              </>
            )}
            {config.kind === "acknowledgement" && (
              <>
                <label>
                  {t("formCampaignLabels.c028")}
                  <select
                    aria-label={t("formCampaignLabels.c029")}
                    value={config.escalation?.userId ?? ""}
                    onChange={(e) =>
                      edit({
                        escalation: e.target.value
                          ? {
                              userId: Number(e.target.value),
                              delayHours: config.escalation?.delayHours ?? 24,
                            }
                          : null,
                      })
                    }
                  >
                    <option value="">{t("formCampaignLabels.c030")}</option>
                    {api.data?.people
                      .filter((p) => p.role === "admin")
                      .map((p) => (
                        <option key={p.userId} value={p.userId}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                {config.escalation && (
                  <EditorInput
                    aria-label={t("formCampaignLabels.c031")}
                    type="number"
                    value={config.escalation.delayHours}
                    onChange={(e) =>
                      edit({
                        escalation: {
                          ...config.escalation!,
                          delayHours: Number(e.target.value),
                        },
                      })
                    }
                  />
                )}
              </>
            )}
            {config.kind !== "poll" && reviewButton}
          </section>
        )}
        {error && <p role="alert">{error}</p>}
        <ErrorNotice api={api} onRetry={() => void api.retryAsync().then(result => {
          if (pendingAction.current === "review" && pendingConfig.current) {
            setSavedId(String(result.resource.campaignId));
            setSavedVersion(FormCampaignStateSchema.parse(result.resource.state).version);
            setReview(pendingConfig.current);
          } else if (pendingAction.current === "publish" && savedId) {
            onSaved(savedId);
            onClose();
          }
          pendingAction.current = null;
        }).catch(error => setError(error instanceof Error ? error.message : "Could not retry"))} />
      </DialogContent>
    </Dialog>
  );
}
export function EmployeeForm({ id, hideLoadingText = false, fallbackTitle, pollSummary }: {
  id: string;
  hideLoadingText?: boolean;
  fallbackTitle?: string;
  pollSummary?: { title: string; state: { deadline?: string | null }; editorConfig?: FormCampaignConfig };
}) {
  const { t } = useTranslation();
  const ActionButton = pollSummary ? PollActionButton : ProfileActionButton;

  const api = useCampaign(`/form-campaigns/instances/${id}`, (v) =>
      FormCampaignInstanceSchema.parse(v), true, Boolean(pollSummary),
    ),
    [values, setValues] = useState<Record<string, unknown>>({}),
    [ack, setAck] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [tick, setTick] = useState(Date.now());
  const deadlineValue = (api.data?.state ?? pollSummary?.state)?.deadline;
  const poll = api.data ? api.data.config.kind === "poll" : Boolean(pollSummary);
  useEffect(() => {
    if (!poll || !deadlineValue) return;
    setTick(Date.now());
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [poll, deadlineValue]);
  useEffect(() => {
    const r = api.data?.response;
    setValues(r?.values ?? {});
    setAck(r?.values.acknowledged === true);
    setSelected(
      Array.isArray(r?.values.choices)
        ? r.values.choices.filter((x): x is string => typeof x === "string")
        : [],
    );
  }, [api.data?.response?.version, api.identity]);
  if (!api.data && !pollSummary)
    return (
      <section className={card}>
        {fallbackTitle && <CardHeading as="h3" icon={<Vote aria-hidden="true" />}>{fallbackTitle}</CardHeading>}
        <ErrorNotice api={api} hideReadError={hideLoadingText} />
        {!hideLoadingText && <p>{t("formCampaignLabels.c033")}</p>}
      </section>
    );
  const d = api.data,
    c = d?.config ?? pollSummary?.editorConfig,
    deadline = deadlineValue ? Date.parse(deadlineValue) : null,
    remaining =
      deadline === null
        ? null
        : Math.max(0, Math.ceil((deadline - tick) / 1000)),
    canSubmit = Boolean(d?.canSubmit) && !(poll && remaining === 0);
  return (
    <section className={pollSummary ? "hub-home-card hub-poll-detail-card" : card}>
      <CardHeading as="h3" className={pollSummary ? "hub-poll-detail-title" : "font-bold text-lg"} icon={poll ? <Vote aria-hidden="true" /> : undefined}>{pollSummary?.title ?? c?.title}</CardHeading>
      <p>{c?.description ?? "—"}</p>
      {poll && (
        <p className={pollSummary ? "hub-poll-question" : "text-base font-semibold"}>{c?.question ?? "—"}</p>
      )}
      <p>
        {poll ? "Closes" : "Due"}:{" "}
        {deadline
          ? new Date(deadline).toLocaleString()
          : t("formCampaignLabels.e012")}{" "}
        · {c?.timezone ?? "—"}
      </p>
      {poll && remaining !== null && (
        <p>
          {remaining
            ? `${Math.floor(remaining / 3600)}h ${Math.floor((remaining % 3600) / 60)}m remaining`
            : t("formCampaignLabels.e013")}
        </p>
      )}
      {c?.kind === "form" ? (
        <>
          {d?.definition.map((raw) => {
            const f = GeneralCampaignFieldSchema.parse(raw);
            return (
              <label key={f.id} className="block">
                {f.label}
                {f.required ? " *" : ""}
                {f.type === "checkbox" ? (
                  <input
                    type="checkbox"
                    checked={values[f.id] === true}
                    disabled={
                      !canSubmit || api.uncertain || api.mutation.isPending
                    }
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [f.id]: e.target.checked }))
                    }
                  />
                ) : (
                  <Input
                    type={f.type === "number" ? "number" : "text"}
                    value={String(values[f.id] ?? "")}
                    disabled={
                      !canSubmit || api.uncertain || api.mutation.isPending
                    }
                    onChange={(e) =>
                      setValues((v) => ({
                        ...v,
                        [f.id]:
                          f.type === "number" && e.target.value !== ""
                            ? Number(e.target.value)
                            : e.target.value,
                      }))
                    }
                  />
                )}
              </label>
            );
          })}
        </>
      ) : c?.kind === "acknowledgement" ? (
        <>
          <p>
            {t("formCampaignLabels.c015")}
            {c.policyVersion}
          </p>
          <p className="whitespace-pre-wrap">{c.policyText}</p>
          {d?.attachment && (
            <ActionButton
              color="brand"
              onClick={() => {
                const identity = api.identity;
                void fetch(
                  `/api/work-hub/form-campaigns/instances/${id}/attachment`,
                  { credentials: "include" },
                )
                  .then(async (response) => {
                    if (!response.ok) throw Error(t("formCampaignLabels.e014"));
                    const blob = await response.blob();
                    if (!api.isCurrent(identity))
                      throw Error(t("formCampaignLabels.e015"));
                    const url = URL.createObjectURL(blob),
                      anchor = document.createElement("a");
                    anchor.href = url;
                    anchor.download = d.attachment!.fileName;
                    anchor.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  })
                  .catch(() => window.alert(t("formCampaignLabels.e016")));
              }}
            >
              {t("formCampaignLabels.c034")}
            </ActionButton>
          )}
          <label>
            <input
              type="checkbox"
              aria-label={t("formCampaignLabels.c035")}
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
              disabled={!canSubmit || api.mutation.isPending || api.uncertain}
            />{" "}
            {t("formCampaignLabels.c036")}
          </label>
        </>
      ) : (
        <>
          <p>
            {c && (c.anonymous
              ? t("formCampaignLabels.e004")
              : t("formCampaignLabels.e017"))}
            {t("formCampaignLabels.c037")} {c?.maxSelections ?? "—"}
          </p>
          {!c && <p>—</p>}
          {c?.choices.map((choice) => (
            <label key={choice.id} className={pollSummary ? "hub-poll-choice" : "flex gap-2"}>
              <input
                type={c.maxSelections === 1 ? "radio" : "checkbox"}
                name="poll-choice"
                checked={selected.includes(choice.id)}
                disabled={!canSubmit || api.mutation.isPending || api.uncertain}
                onChange={() =>
                  setSelected((ids) =>
                    c.maxSelections === 1
                      ? [choice.id]
                      : ids.includes(choice.id)
                        ? ids.filter((id) => id !== choice.id)
                        : ids.length < c.maxSelections
                          ? [...ids, choice.id]
                          : ids,
                  )
                }
              />
              {choice.label}
            </label>
          ))}
        </>
      )}
      {d?.response && (
        <p>
          {t("formCampaignLabels.c038")}
          {new Date(d.response.submittedAt).toLocaleString()}
          {t("formCampaignLabels.c039")} {d.response.version}
        </p>
      )}
      {(canSubmit || (poll && !d)) && (
        <ActionButton
          color="brand"
          disabled={
            !d || !c || api.mutation.isPending ||
            api.uncertain ||
            (c.kind === "acknowledgement"
              ? !ack
              : c.kind === "poll"
                ? !selected.length
                : false)
          }
          onClick={() =>
            d && c && api.send({
              path: `/form-campaigns/instances/${id}/respond`,
              payload:
                c.kind === "form"
                  ? { values }
                  : c.kind === "acknowledgement"
                    ? { acknowledged: ack }
                    : { choices: selected },
              version: d.version,
            })
          }
        >
          {d?.response
            ? t("formCampaignLabels.e018")
            : poll
              ? t("formCampaignLabels.e019")
              : c?.kind === "form"
                ? t("formCampaignLabels.e020")
                : t("formCampaignLabels.e021")}
        </ActionButton>
      )}
      <ErrorNotice api={api} hideReadError={hideLoadingText} />
      {(d?.totals || (poll && !d)) && (
        <div>
          <h4>{t("formCampaignLabels.c040")}</h4>
          {!d && <p>—</p>}
          {d?.totals?.map((t) => (
            <p key={t.id}>
              {t.label}: {t.votes}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
export function OwnerProgress({
  id,
  hideLoadingText = false,
  onEdit,
  onReuse,
  onDeleted,
  backAction,
  fallbackTitle,
  fallbackState,
  cachedPoll,
  pollDetail = false,
}: {
  id: string;
  hideLoadingText?: boolean;
  onEdit?: (c: FormCampaignConfig, version: number) => void;
  onReuse?: (c: FormCampaignConfig) => void;
  onDeleted?: () => void;
  backAction?: React.ReactNode;
  fallbackTitle?: string;
  fallbackState?: { status: string; version: number; deadline?: string | null };
  cachedPoll?: { config: FormCampaignConfig; state: { status: string; version: number; deadline?: string | null } };
  pollDetail?: boolean;
}) {
  const { t } = useTranslation();
  const ActionButton = pollDetail ? PollActionButton : ProfileActionButton;

  const api = useCampaign(`/form-campaigns/${id}`, (v) =>
      FormCampaignProgressSchema.parse(v), true, pollDetail,
    ),
    [review, setReview] = useState(false);
  const publicationReviewId = useId();
  const publicationReviewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (review) publicationReviewRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [review]);
  const d = api.data;
  const campaign = d ?? cachedPoll;
  const state = campaign?.state ?? fallbackState;
  if (!state && !pollDetail)
    return (
      <section className={card}>
        {fallbackTitle && <CardHeading as="h3" className="font-bold text-lg" icon={<Vote aria-hidden="true" />}>{fallbackTitle}</CardHeading>}
        {!hideLoadingText && (
          <a className="underline" href={`/api/work-hub/form-campaigns/${id}/export`} download>
            {t("formCampaignLabels.c041")}
          </a>
        )}
        <ErrorNotice api={api} hideReadError={hideLoadingText} />
        {backAction && <div className="hub-poll-detail-actions">{backAction}</div>}
        {!hideLoadingText && <p>{t("formCampaignLabels.c042")}</p>}
      </section>
    );
  const config = campaign?.config;
  const results = d?.totals ?? config?.choices ?? [];
  const highestVotes = Math.max(0, ...(d?.totals?.map(result => result.votes) ?? []));
  const leaders = highestVotes > 0 ? d?.totals?.filter(result => result.votes === highestVotes) : [];
  const leadingResultId = leaders?.length === 1 ? leaders[0].id : undefined;
  return (
    <section className={pollDetail ? "hub-home-card hub-poll-detail-card" : card}>
      <CardHeading as="h3" className={pollDetail ? "hub-poll-detail-title" : "font-bold text-lg"} icon={config?.kind === "poll" || fallbackTitle ? <Vote aria-hidden="true" /> : undefined}>{config?.title ?? fallbackTitle}</CardHeading>
      <p>{config?.description ?? (pollDetail ? "—" : undefined)}</p>
      {(config?.kind === "poll" || pollDetail) && <p className={pollDetail ? "hub-poll-question" : "font-semibold"}>{config?.question ?? "—"}</p>}
      <p>
        {state?.status ?? "—"} ·{" "}
        {state?.deadline
          ? new Date(state.deadline).toLocaleString()
          : state ? t("formCampaignLabels.e022") : "—"}
      </p>
      {(onReuse || onDeleted || backAction) && (
        <div className="hub-poll-detail-actions">
          {onReuse && <ActionButton disabled={!config} onClick={() => config && onReuse(config)}>Reuse</ActionButton>}
          {onReuse && state?.status !== "draft" && <ActionButton disabled={!config} onClick={() => config && onReuse(config)}>Customize</ActionButton>}
          {onDeleted && <ActionButton disabled={!state || api.mutation.isPending || api.uncertain} onClick={() => state && api.send({ path: `/form-campaigns/${id}/archive`, payload: {}, version: state.version }, { onSuccess: onDeleted })}>Delete</ActionButton>}
          {backAction}
        </div>
      )}
      <p>
        <span>{d?.counts.responded ?? "—"} / {d?.counts.eligible ?? "—"} {t("formCampaignLabels.c043")}</span>{" "}
        <span>{d?.counts.pending ?? "—"} {t("formCampaignLabels.c044")}</span>{" "}
        <span>{d?.counts.overdue ?? "—"} {t("formCampaignLabels.c045")}</span>{" "}
        <span>{d?.counts.excluded ?? "—"} {t("formCampaignLabels.c046")}</span>
      </p>
      {(state?.status === "draft" || (pollDetail && !state)) && (
        <div className="hub-poll-detail-actions">
          {onEdit && (
            <ActionButton disabled={!config || !state} onClick={() => config && state && onEdit(config, state.version)}>
              {t("formCampaignLabels.c047")}
            </ActionButton>
          )}
          <ActionButton
            color="brand"
            aria-expanded={review}
            aria-controls={review ? publicationReviewId : undefined}
            onClick={() => setReview(open => !open)}
          >
            {t("formCampaignLabels.c048")}
          </ActionButton>
        </div>
      )}
      {review && (
        <div id={publicationReviewId} ref={publicationReviewRef}>
          {(d?.publicationPreview || (pollDetail && !d)) && (
            <p>
              {t("formCampaignLabels.preview", {
                count: d?.publicationPreview?.audienceCount ?? "—",
                date: d?.publicationPreview ? new Date(d.publicationPreview.estimatedDeadline).toLocaleString() : "—",
                timezone: d?.publicationPreview?.timezone ?? "—",
              })}
            </p>
          )}
          <p>
            {t("formCampaignLabels.c049")}{" "}
            {config?.audience.mode === "all_active"
              ? "all currently active company employees"
              : config ? `${config.audience.userIds.length} selected employees` : "—"}
            {t("formCampaignLabels.c050")}
          </p>
          <div className="hub-poll-detail-actions hub-poll-publication-actions">
            <ActionButton
              color="brand"
              disabled={!state || !config || api.mutation.isPending || api.uncertain}
              onClick={() =>
                state && api.send(
                  {
                    path: `/form-campaigns/${id}/publish`,
                    payload: {},
                    version: state.version,
                  },
                  { onSuccess: () => setReview(false) },
                )
              }
            >
              {t("formCampaignLabels.c051")}
            </ActionButton>
            <ActionButton onClick={() => setReview(false)}>
              {t("formCampaignLabels.c052")}
            </ActionButton>
          </div>
        </div>
      )}
      {state?.status === "published" && (
        <ActionButton
          disabled={api.mutation.isPending || api.uncertain}
          onClick={() =>
            api.send({
              path: `/form-campaigns/${id}/pause`,
              payload: {},
              version: state.version,
            })
          }
        >
          {t("formCampaignLabels.c053")}
        </ActionButton>
      )}
      <ErrorNotice api={api} hideReadError={hideLoadingText} />
      {(d?.totals || pollDetail || fallbackTitle) && (
        <div>
          <h4>{t("formCampaignLabels.c040")}</h4>
          {pollDetail && !d && results.length === 0 && <p>—</p>}
          {results.map((result) => (
            <p key={result.id} className={result.id === leadingResultId ? "hub-poll-leading-result" : undefined}>
              {result.label}: {"votes" in result && typeof result.votes === "number" ? result.votes : "—"}
            </p>
          ))}
        </div>
      )}
      {!config?.anonymous && (d?.receipts || pollDetail || fallbackTitle) && (
        <div>
          <h4>{t("formCampaignLabels.c054")}</h4>
          {pollDetail && !d && <p>—</p>}
          {d?.receipts?.map((r) => (
            <p key={r.instanceId}>
              {r.name} ·{" "}
              {r.excluded
                ? "Excluded"
                : r.submittedAt
                  ? `${r.late ? t("formCampaignLabels.e023") : ""}${new Date(r.submittedAt).toLocaleString()}`
                  : "Outstanding"}
              {config?.kind === "form" &&
                r.values &&
                Object.entries(r.values).map(([field, value]) => (
                  <span key={field} className="block">
                    {d?.definition
                      .map((raw) => GeneralCampaignFieldSchema.parse(raw))
                      .find((f) => f.id === field)?.label ?? field}
                    : {String(value)}
                  </span>
                ))}
            </p>
          ))}
        </div>
      )}
      {config?.anonymous && <p>{t("formCampaignLabels.c055")}</p>}
      <div>
        <h4>{t("formCampaignLabels.c056")}</h4>
        {pollDetail && !d && <p>—</p>}
        {d?.briefings.map((b) => (
          <p key={b.id}>
            {new Date(b.createdAt).toLocaleString()} · {b.body} ·{" "}
            {b.deliveryStatus}
          </p>
        ))}
      </div>
    </section>
  );
}
export default function FormCampaignsArea({completed, management = true, allowPolls = true}:{completed?:boolean; management?:boolean; allowPolls?:boolean}) {
  const { t, i18n } = useTranslation();

  const api = useCampaign("/form-campaigns", (v) =>
      z.object({ campaigns: z.array(FormCampaignSummarySchema) }).parse(v),
    ),
    [editor, setEditor] = useState<{
      id?: string;
      config?: FormCampaignConfig;
      version?: number;
    } | null>(null),
    [selection, setSelection] = useState<{
      kind: "form" | "campaign";
      id: string;
    } | null>(() => {
      const q = new URLSearchParams(window.location.search);
      const kind = q.has("form") ? "form" : "campaign",
        id = q.get(kind);
      return id && z.uuid().safeParse(id).success && (kind === "form" || management) ? { kind, id } : null;
    });
  useEffect(() => {
    setEditor(null);
  }, [api.identity]);
  const admin = isWorkHubAdmin(api.user);
  return (
    <section className="space-y-4 mb-4">
      <header className="flex items-center justify-between gap-2">
        {completed === undefined && <h2 className="font-bold text-xl">{allowPolls?t("formCampaignLabels.c057"):i18n.language.startsWith("es")?"Políticas":"Policies"}</h2>}
        {management && admin && completed === undefined && (
          <ProfileActionButton color="brand" onClick={() => setEditor({})}>
            {allowPolls?t("formCampaignLabels.c058"):i18n.language.startsWith("es")?"Crear política":"Create policy"}
          </ProfileActionButton>
        )}
      </header>
      <ErrorNotice api={api} />
      {api.data?.campaigns.filter(c=>allowPolls||c.kind!=="poll").filter(c=>management ? c.canManage : !!c.instanceId && (completed === undefined || c.completed === completed)).map((c) => (
        <article className={card} key={c.campaignId}>
          <CardHeading as="h3">{c.title}</CardHeading>
          <p>
            {c.kind} · {c.state.status} ·{" "}
            {c.state.deadline
              ? new Date(c.state.deadline).toLocaleString()
              : "Draft"}
          </p>
          {c.instanceId && (
            <ProfileActionButton
              color="brand"
              onClick={() => setSelection({ kind: "form", id: c.instanceId! })}
            >
              {t("formCampaignLabels.c059")}
            </ProfileActionButton>
          )}
          {management && c.canManage && (
            <ProfileActionButton
              onClick={() =>
                setSelection({ kind: "campaign", id: c.campaignId })
              }
            >
              {t("formCampaignLabels.c060")}
            </ProfileActionButton>
          )}
        </article>
      ))}
      {selection?.kind === "form" && (
        <EmployeeForm
          key={`${api.identity}:${selection.id}`}
          id={selection.id}
        />
      )}{" "}
      {selection?.kind === "campaign" && (allowPolls||api.data?.campaigns.some(c=>c.campaignId===selection.id&&c.kind!=="poll")) && (
        <OwnerProgress
          key={`${api.identity}:${selection.id}`}
          id={selection.id}
          onEdit={(config, version) =>
            setEditor({ id: selection.id, config, version })
          }
        />
      )}
      {editor && (
        <CampaignEditor
          allowPolls={allowPolls}
          key={`${api.identity}:${editor.id ?? "new"}`}
          initial={editor.config}
          id={editor.id}
          version={editor.version}
          onClose={() => setEditor(null)}
          onSaved={(id) => {
            void api.query.refetch();
            setSelection({ kind: "campaign", id });
          }}
        />
      )}
    </section>
  );
}
