import { registerAskVFormControl, executeAskVFormControl } from "@/lib/askv-form-controls";
import { workHubRequest } from "@/lib/work-hub-client";
import { CardHeading } from "@/components/ui/card-heading";
import { Check, FileText, Vote } from "lucide-react";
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
import { GateDropdown } from "@/components/gate-dropdown";
import { Textarea } from "@/components/ui/textarea";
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
  revision = false,
  policyOnly = false,
  pollOnly = false,
}: {
  policyOnly?: boolean;
  pollOnly?: boolean;
  allowPolls?: boolean;
  backgroundReads?: boolean;
  revision?: boolean;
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
          policyVersion: "",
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
  const voiceReview = useRef<{token:string; identity:string; snapshot:string; expires:number} | null>(null);
  const voiceBusy = useRef(false);
  const voiceUnverified = useRef(false);
  const voiceMounted = useRef(true);
  useEffect(()=>{voiceMounted.current=true;return ()=>{voiceMounted.current=false;voiceReview.current=null;};},[]);
  const pendingConfig = useRef<FormCampaignConfig | null>(null);
  const pendingAction = useRef<"review" | "publish" | null>(null);
  const edit = (change: Partial<FormCampaignConfig>) => {
    voiceReview.current = null;
    setReview(null);
    setConfig((c) => ({ ...c, ...change }));
  };
  const inspect = async () => {
    try {
      if (policyOnly && (!config.policyText.trim() && !config.policyAttachmentId)) throw Error("Enter policy wording or choose an attachment.");
      const choices =
        config.kind === "poll"
          ? choiceText
              .split("\n")
              .map((x) => x.trim())
              .filter(Boolean)
              .map((label, i) => ({ id: String.fromCharCode(97 + i), label }))
          : [];
      const next = FormCampaignConfigSchema.parse({ ...config, choices, ...(policyOnly ? { kind: "acknowledgement", policyVersion: config.policyVersion.trim() || "1", durationHours: 720, anonymous: false, allowVoteChanges: false, choices: [] } : {}) });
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
        id={`poll-toggle-${label.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`}
        data-askv-draft="true"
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
  ].filter(option => policyOnly ? option.value === "acknowledgement" : pollOnly ? option.value === "poll" : true);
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
  const timezoneOptions = Array.from(new Set([config.timezone, "UTC", ...((Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"])])).sort().map(zone => ({ value: zone, label: zone.replaceAll("_", " ") }));
  const kindSelector = (
    <GateDropdown data-testid="poll-kind" aria-label={t("formCampaignLabels.c006")} className="hub-poll-kind-trigger" value={config.kind} onValueChange={selectKind} options={kindOptions} />
  );
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    const attach = () => {
    cleanups.splice(0).forEach(cleanup=>cleanup());
    const bind = (id: string, control: Parameters<typeof registerAskVFormControl>[1]) => {
      const element = document.getElementById(id) ?? document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (element) cleanups.push(registerAskVFormControl(element, control));
    };
    const text = (id: string, change: (value:string)=>void) => bind(id, {kind:"text", run(value) {
      if (voiceBusy.current || api.uncertain) return {ok:false,message:"Resolve the pending save first."};
      voiceReview.current = null; change(value); return {ok:true,message:"Poll draft updated; nothing saved."};
    }});
    text("poll-title", value=>edit({title:value}));
    text("poll-description", value=>edit({description:value}));
    text("poll-question", value=>edit({question:value}));
    text("poll-choices", value=>{setChoiceText(value);setReview(null);});
    text("poll-max-selections", value=>edit({maxSelections:Number(value)}));
    text("poll-duration", value=>edit({durationHours:Number(value)}));
    text("poll-reminder-hours", value=>edit({reminderHours:Number(value)}));
    bind("poll-kind", {kind:"choice",options:()=>kindOptions.map(o=>o.value),run(value){
      if (!kindOptions.some(o=>o.value===value)) return {ok:false,message:"Choose a listed campaign kind."};
      selectKind(value);return {ok:true,message:"Draft kind updated."};
    }});
    bind("poll-timezone", {kind:"text",run(value){
      if(voiceBusy.current || voiceUnverified.current || api.mutation.isPending || api.uncertain) return {ok:false,message:"Resolve the pending poll operation before editing its timezone."};
      if(!timezoneOptions.some(option=>option.value===value)) return {ok:false,message:"Use an exact timezone value from the visible timezone dropdown."};
      edit({timezone:value});return {ok:true,message:"Draft timezone updated."};
    }});
    // Native draft inputs use React's existing controlled handlers, including audience toggles.
    document.querySelectorAll<HTMLInputElement>('[id^="poll-toggle-"]').forEach(element=>{
      cleanups.push(registerAskVFormControl(element,{kind:"toggle",options:()=>["true","false"],run(value){
        if (!["true","false"].includes(value) || voiceBusy.current || api.uncertain) return {ok:false,message:"Toggle unavailable."};
        voiceReview.current=null;if(element.checked!==(value==="true")) element.click();
        return {ok:true,message:"Poll draft option updated."};
      }}));
    });
    (api.data?.people ?? []).forEach(person=>bind(`poll-audience-${person.userId}`,{kind:"toggle",options:()=>["true","false"],run(value){
      if(!["true","false"].includes(value) || voiceBusy.current || api.uncertain) return {ok:false,message:"Audience unavailable."};
      const userIds=config.audience.userIds.filter(id=>id!==person.userId);if(value==="true")userIds.push(person.userId);
      edit({audience:{...config.audience,userIds}});return {ok:true,message:"Draft audience updated."};
    }}));
    const command = {kind:"button" as const,saves:true,options:()=>["review","cancel",...(api.pendingRequest?.durable?["recover"]:[]),...(voiceReview.current ? [`confirm:${voiceReview.current.token}`] : [])],async run(value:string){
      if(value==="recover" && api.pendingRequest?.durable && !voiceBusy.current){
        const pending=api.pendingRequest;const actor=api.identity;
        if(!["/form-campaigns",...(savedId?[`/form-campaigns/${savedId}`]:[])].includes(pending.path) || pending.payload.kind!=="poll")return {ok:false,message:"This checkpoint belongs to another campaign action."};
        voiceBusy.current=true;
        try{
          const result=await api.retryAsync();const campaignId=String(result.resource.campaignId);
          const read=z.object({config:FormCampaignConfigSchema,state:FormCampaignStateSchema}).parse(await workHubRequest(`/form-campaigns/${campaignId}`));
          if(!voiceMounted.current || !api.isCurrent(actor) || JSON.stringify(read.config)!==JSON.stringify(FormCampaignConfigSchema.parse(pending.payload)) || read.state.version!==FormCampaignStateSchema.parse(result.resource.state).version)throw Error("Recovered draft readback unverified; keep its original operation.");
          api.acknowledge();voiceUnverified.current=false;onSaved(campaignId);onClose();return {ok:true,verified:true,message:`Poll draft recovered and read back: ${campaignId}. It is not published.`};
        }catch(e){return {ok:false,message:e instanceof Error?e.message:"Recovery unverified"};}finally{voiceBusy.current=false;}
      }
      if (voiceBusy.current || voiceUnverified.current || api.uncertain) return {ok:false,message:"A save is pending or uncertain; do not create another poll."};
      if(value==="cancel"){voiceReview.current=null;setReview(null);return {ok:true,message:"Poll review cancelled."};}
      if(value==="review") {
        try {
          const choices=choiceText.split("\n").map(x=>x.trim()).filter(Boolean).map((label,i)=>({id:String.fromCharCode(97+i),label}));
          const next=FormCampaignConfigSchema.parse({...config,choices});
          const token=crypto.randomUUID();voiceReview.current={token,identity:api.identity,snapshot:JSON.stringify(next),expires:Date.now()+300000};
          setReview(next);return {ok:true,message:`Review poll draft ${next.title}: ${next.question}; choices ${choices.map(c=>c.label).join(", ")}; audience ${JSON.stringify(next.audience)}. Confirm:${token} saves this draft only; publication needs its own review.`};
        }catch(e){return {ok:false,message:e instanceof Error?e.message:"Invalid poll"};}
      }
      const bound=voiceReview.current;
      if(!bound || value!==`confirm:${bound.token}` || bound.expires<Date.now() || !api.isCurrent(bound.identity) || !review || JSON.stringify(review)!==bound.snapshot) return {ok:false,message:"Review this current poll and explicitly confirm its token first."};
      voiceReview.current=null;voiceBusy.current=true;voiceUnverified.current=true;
      try {
        const result=await api.sendAsync({path:savedId?`/form-campaigns/${savedId}`:"/form-campaigns",method:savedId?"PATCH":"POST",version:savedVersion,payload:JSON.parse(bound.snapshot),durable:true});
        const campaignId=String(result.resource.campaignId);
        const receiptState=FormCampaignStateSchema.parse(result.resource.state);
        const read=z.object({config:FormCampaignConfigSchema,state:FormCampaignStateSchema}).parse(await workHubRequest(`/form-campaigns/${campaignId}`));
        if(!voiceMounted.current || !api.isCurrent(bound.identity) || read.state.status!=="draft" || read.state.version!==receiptState.version || JSON.stringify(read.config)!==bound.snapshot) throw Error("Saved draft readback could not be verified. Do not repeat creation.");
        api.acknowledge();voiceUnverified.current=false;
        setSavedId(campaignId);setSavedVersion(read.state.version);onSaved(campaignId);onClose();
        return {ok:true,verified:true,message:`Poll draft saved and read back: ${campaignId}. It is not published.`};
      }catch(e){return {ok:false,message:e instanceof Error?e.message:"Save unverified; do not repeat creation."};}
      finally{voiceBusy.current=false;}
    }};
    bind("poll-review",command);bind("poll-save",command);
    };
    attach();
    const observer=new MutationObserver(()=>{attach();if(document.getElementById("poll-review") || document.getElementById("poll-save"))observer.disconnect();});
    if(!document.getElementById("poll-review") && !document.getElementById("poll-save")) observer.observe(document.body,{childList:true,subtree:true});
    return ()=>{observer.disconnect();cleanups.forEach(cleanup=>cleanup());};
  });
  const reviewButton = (
    <ActionButton
      id="poll-review"
      color="brand"
      disabled={(!(backgroundReads && config.kind === "poll") && (api.query.isError || api.query.isLoading)) || api.mutation.isPending || (api.uncertain && !api.pendingRequest?.durable)}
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
        id="poll-save"
        disabled={(!savedId && !voiceReview.current) || (backgroundReads && Boolean(error)) || api.mutation.isPending || api.uncertain}
        onClick={event => { const bound=voiceReview.current; if(bound) {void executeAskVFormControl(event.currentTarget,`confirm:${bound.token}`);return;} if (savedId) { onSaved(savedId); onClose(); } }}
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
        hideClose={allowPolls || policyOnly}
        dismissLabel={policyOnly ? "Close" : undefined}
        footerAction={allowPolls || policyOnly ? (review ? previewActions : reviewButton) : undefined}
        className={policyOnly ? "hub-policy-editor-dialog hub-form-dialog max-w-2xl max-h-[90vh] overflow-y-auto" : allowPolls ? "hub-poll-editor-dialog hub-form-dialog" : "hub-form-dialog max-w-2xl max-h-[90vh] overflow-y-auto"}
      >
        <DialogHeader className={allowPolls && !review ? "hub-poll-editor-header" : undefined}>
          <DialogTitle className={policyOnly ? "hub-policy-editor-title" : config.kind === "poll" ? "hub-poll-modal-title" : undefined}>
            {policyOnly && <FileText aria-hidden/>}
            {config.kind === "acknowledgement" ? (id ? "Edit policy" : "Create policy") : revision ? "Edit poll" : config.kind === "poll"
              ? t("formCampaignLabels.createNewPoll")
              : allowPolls
                ? t("formCampaignLabels.c001")
                : i18n.language.startsWith("es") ? "Crear política" : "Create policy"}
          </DialogTitle>
          {allowPolls && !review && !policyOnly && !pollOnly && kindSelector}
        </DialogHeader>
        {revision && <p className="hub-poll-revision-note">Published responses are preserved. Save your changes as a revised draft, then publish the revision when ready.</p>}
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
            {review.kind === "acknowledgement" && <><p className="whitespace-pre-wrap">{review.policyText}</p>{review.policyAttachmentId && <p>Attached policy file</p>}</>}
            <p>
              {review.audience.mode === "all_active"
                ? t("formCampaignLabels.e003")
                : `${review.audience.userIds.length} selected employees`}{" "}
              · {review.durationHours ?? (review.kind === "poll" ? 24 : 720)}{" "}
              {t("formCampaignLabels.c002")}
            </p>
            {!allowPolls && !policyOnly && review.kind !== "poll" && previewActions}
          </section>
        ) : (
          <section className={allowPolls ? "hub-poll-editor" : "space-y-3"}>
            {!allowPolls && !policyOnly && !pollOnly && kindSelector}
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
              id="poll-title" data-askv-draft="true" aria-label={t("formCampaignLabels.c012")}
              value={config.title}
              onChange={(e) => edit({ title: e.target.value })}
            />
            <EditorTextarea
              id="poll-description" data-askv-draft="true" aria-label={t("formCampaignLabels.c013")}
              placeholder={t("formCampaignLabels.c014")}
              value={config.description}
              onChange={(e) => edit({ description: e.target.value })}
            />
            {config.kind === "poll" && (
              <EditorTextarea
                id="poll-question" data-askv-draft="true" aria-label="Poll question"
                placeholder="Question"
                value={config.question}
                onChange={(e) => edit({ question: e.target.value })}
              />
            )}
            {config.kind === "acknowledgement" ? (
              <>
                <EditorTextarea
                  className={policyOnly ? "hub-policy-text-input" : undefined}
                  aria-label={t("formCampaignLabels.c016")}
                  placeholder={t("formCampaignLabels.c017")}
                  value={config.policyText}
                  onChange={(e) => edit({ policyText: e.target.value })}
                />
                <label>
                  {t("formCampaignLabels.c018")}
                  <GateDropdown aria-label={t("formCampaignLabels.c019")} value={config.policyAttachmentId ?? ""}
                    onValueChange={value => edit({ policyAttachmentId: value || null })}
                    options={[{ value: "", label: t("formCampaignLabels.c020") }, ...(api.data?.files ?? []).map(file => ({ value: file.id, label: file.fileName }))]} />
                </label>
              </>
            ) : config.kind === "poll" ? (
              <>
                <EditorTextarea
                  id="poll-choices" data-askv-draft="true" aria-label={t("formCampaignLabels.c021")}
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
                    id="poll-max-selections" data-askv-draft="true" type="number"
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
              </>
            ) : null}
            {policyOnly ? <p>Employees have 30 days to sign. Overdue policies remain available to sign.</p> : <label className="hub-poll-editor-field">
              {t("formCampaignLabels.c023")}
              <EditorInput
                id="poll-duration" data-askv-draft="true" aria-label={t("formCampaignLabels.c024")}
                type="number"
                value={
                  config.durationHours ?? (config.kind === "poll" ? 24 : 720)
                }
                onChange={(e) =>
                  edit({ durationHours: Number(e.target.value) })
                }
              />
            </label>}
            {!policyOnly && <GateDropdown
              data-testid="poll-timezone" aria-label={t("formCampaignLabels.c025")}
              value={config.timezone}
              onValueChange={value => edit({ timezone: value })}
              options={timezoneOptions}
            />}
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
                    id={`poll-audience-${p.userId}`}
                    data-askv-draft="true"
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
                id="poll-reminder-hours" data-askv-draft="true" aria-label={t("formCampaignLabels.c026")}
                type="number"
                value={config.reminderHours}
                onChange={(e) =>
                  edit({ reminderHours: Number(e.target.value) })
                }
              />
            )}
            {checkbox(
              policyOnly ? "Notify me daily about policy acknowledgments" : t("formCampaignLabels.e010"),
              config.briefing.enabled,
              (value) =>
                edit({ briefing: { ...config.briefing, enabled: value, ...(policyOnly ? { push: false } : {}) } }),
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
                {!policyOnly && checkbox(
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
                  <GateDropdown
                    aria-label={t("formCampaignLabels.c029")}
                    value={String(config.escalation?.userId ?? "")}
                    onValueChange={value =>
                      edit({
                        escalation: value
                          ? {
                              userId: Number(value),
                              delayHours: config.escalation?.delayHours ?? 24,
                            }
                          : null,
                      })
                    }
                    options={[{ value: "", label: t("formCampaignLabels.c030") }, ...(api.data?.people ?? []).filter(p => p.role === "admin").map(p => ({ value: String(p.userId), label: p.name }))]}
                  />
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
            {!allowPolls && !policyOnly && config.kind !== "poll" && reviewButton}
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
export function EmployeeForm({ id, hideLoadingText = false, fallbackTitle, pollSummary, onSubmitted, hideResults = false, plainClosedChoices = false, policySigning = false }: {
  policySigning?: boolean;
  id: string;
  hideLoadingText?: boolean;
  fallbackTitle?: string;
  onSubmitted?: () => void;
  hideResults?: boolean;
  plainClosedChoices?: boolean;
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
        {fallbackTitle && <CardHeading as="h3" icon={policySigning ? <FileText aria-hidden="true" /> : <Vote aria-hidden="true" />}>{fallbackTitle}</CardHeading>}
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
    canSubmit = Boolean(d?.canSubmit) && !(poll && remaining === 0),
    closedChoices = plainClosedChoices && (d?.state.status === "closed" || remaining === 0);
  return (
    <section className={pollSummary ? "hub-home-card hub-poll-detail-card" : card}>
      <CardHeading as="h3" className={pollSummary ? "hub-poll-detail-title" : "font-bold text-lg"} icon={policySigning ? <FileText aria-hidden="true" /> : poll ? <Vote aria-hidden="true" /> : undefined}>{pollSummary?.title ?? c?.title}</CardHeading>
      <div className={policySigning ? "hub-policy-reading-body" : "contents"}>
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
              aria-label={policySigning ? "I have read and agree to this company policy" : t("formCampaignLabels.c035")}
              checked={ack}
              onChange={(e) => setAck(e.target.checked)}
              disabled={!canSubmit || api.mutation.isPending || api.uncertain}
            />{" "}
            {policySigning ? "I have read and agree to this company policy" : t("formCampaignLabels.c036")}
          </label>
        </>
      ) : (
        <>
          {!closedChoices && <p>
            {c && (c.anonymous
              ? t("formCampaignLabels.e004")
              : t("formCampaignLabels.e017"))}
            {t("formCampaignLabels.c037")} {c?.maxSelections ?? "—"}
          </p>}
          {!c && <p>—</p>}
          {c?.choices.map((choice) => (
            <label key={choice.id} className={pollSummary ? "hub-poll-choice" : "flex gap-2"}>
              {!closedChoices && <input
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
              />}
              {choice.label}
            </label>
          ))}
        </>
      )}
      {d?.response && (
        <p>
          {policySigning ? "Signed: " : t("formCampaignLabels.c038")}
          {new Date(d.response.submittedAt).toLocaleString()}
          {!policySigning && <>{t("formCampaignLabels.c039")} {d.response.version}</>}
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
            }, { onSuccess: onSubmitted })
          }
        >
          {policySigning ? "Sign policy" : d?.response
            ? t("formCampaignLabels.e018")
            : poll
              ? t("formCampaignLabels.e019")
              : c?.kind === "form"
                ? t("formCampaignLabels.e020")
                : t("formCampaignLabels.e021")}
        </ActionButton>
      )}
      </div>
      <ErrorNotice api={api} hideReadError={hideLoadingText} />
      {!hideResults && (d?.totals || (poll && !d)) && (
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
  fallbackPoll = false,
  pollDetail = false,
  policyView = false,
}: {
  id: string;
  hideLoadingText?: boolean;
  onEdit?: (c: FormCampaignConfig, version: number) => void;
  onReuse?: (c: FormCampaignConfig) => void;
  onDeleted?: () => void;
  backAction?: React.ReactNode;
  fallbackTitle?: string;
  fallbackState?: { status: string; version: number; archived?: boolean; publishedAt?: string | null; deadline?: string | null };
  cachedPoll?: { config: FormCampaignConfig; state: { status: string; version: number; archived?: boolean; publishedAt?: string | null; deadline?: string | null } };
  fallbackPoll?: boolean;
  pollDetail?: boolean;
  policyView?: boolean;
}) {
  const { t } = useTranslation();
  const ActionButton = pollDetail ? PollActionButton : ProfileActionButton;

  const api = useCampaign(`/form-campaigns/${id}`, (v) =>
      FormCampaignProgressSchema.parse(v), true, pollDetail,
    ),
    [review, setReview] = useState(false);
  const publicationBinding = useRef<{token:string;identity:string;snapshot:string;expires:number}|null>(null);
  const publicationView = `${api.identity}:${id}`;
  const activePublicationView = useRef<string|null>(publicationView);
  activePublicationView.current=publicationView;
  useEffect(()=>{activePublicationView.current=publicationView;return ()=>{activePublicationView.current=null;publicationBinding.current=null;};},[publicationView]);
  const publicationBusy = useRef(false);
  const publicationUnverified = useRef(false);
  useEffect(()=>{
    const buttons = [document.getElementById(`poll-publication-review-${id}`),document.getElementById(`poll-publication-confirm-${id}`),document.getElementById(`poll-publication-recovery-${id}`)].filter((e):e is HTMLElement=>!!e);
    const cleanup=buttons.map(element=>registerAskVFormControl(element,{kind:"button",saves:true,options:()=>["review","cancel",...(api.pendingRequest?.durable?["recover"]:[]),...(publicationBinding.current?[`confirm:${publicationBinding.current.token}`]:[])],async run(value){
      if(value==="recover" && api.pendingRequest?.durable && !publicationBusy.current){
        const expected=publicationView;const actor=api.identity;
        if(api.pendingRequest.path!==`/form-campaigns/${id}/publish`)return {ok:false,message:"This checkpoint belongs to another campaign action."};
        publicationBusy.current=true;
        try{const result=await api.retryAsync();const read=FormCampaignProgressSchema.parse(await workHubRequest(`/form-campaigns/${id}`));
          if(activePublicationView.current!==expected || !api.isCurrent(actor) || read.state.status!=="published" || read.state.version!==FormCampaignStateSchema.parse(result.resource.state).version)throw Error("Publication recovery readback unverified.");
          api.acknowledge();publicationUnverified.current=false;setReview(false);return {ok:true,verified:true,message:`Poll publication recovered and read back: ${id}.`};
        }catch(e){return {ok:false,message:e instanceof Error?e.message:"Recovery unverified"};}finally{publicationBusy.current=false;}
      }
      if(publicationBusy.current || publicationUnverified.current || api.uncertain)return {ok:false,message:"Publication pending or uncertain; resolve its original operation first."};
      if(value==="cancel"){publicationBinding.current=null;setReview(false);return {ok:true,message:"Publication cancelled."};}
      const data=api.data;
      if(!data || data.state.status!=="draft")return {ok:false,message:"A current saved draft is required."};
      const snapshot=JSON.stringify({id,config:data.config,state:data.state});
      if(value==="review"){
        const token=crypto.randomUUID();publicationBinding.current={token,identity:api.identity,snapshot,expires:Date.now()+300000};setReview(true);
        return {ok:true,message:`Review publication of ${data.config.title} to ${JSON.stringify(data.config.audience)}. Confirm:${token} publishes this saved draft.`};
      }
      const expectedView=publicationView;
      const bound=publicationBinding.current;
      if(!bound || value!==`confirm:${bound.token}` || !review || bound.expires<Date.now() || !api.isCurrent(bound.identity) || snapshot!==bound.snapshot)return {ok:false,message:"Review the current draft and explicitly confirm its publication token."};
      publicationBinding.current=null;publicationBusy.current=true;publicationUnverified.current=true;
      try{
        const receipt=await api.sendAsync({path:`/form-campaigns/${id}/publish`,payload:{},version:data.state.version,durable:true});
        const read=FormCampaignProgressSchema.parse(await workHubRequest(`/form-campaigns/${id}`));
        if(activePublicationView.current!==expectedView || !api.isCurrent(bound.identity) || read.campaignId!==id || read.state.status!=="published" || read.state.version!==FormCampaignStateSchema.parse(receipt.resource.state).version)throw Error("Publication readback unverified. Do not repeat publication.");
        api.acknowledge();publicationUnverified.current=false;
        setReview(false);return {ok:true,verified:true,message:`Poll published and read back: ${id}.`};
      }catch(e){return {ok:false,message:e instanceof Error?e.message:"Publication unverified."};}
      finally{publicationBusy.current=false;}
    }}));return ()=>cleanup.forEach(fn=>fn());
  });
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
        {fallbackTitle && <CardHeading as="h3" className="font-bold text-lg" icon={policyView ? <FileText aria-hidden="true" /> : <Vote aria-hidden="true" />}>{fallbackTitle}</CardHeading>}
        {!hideLoadingText && !policyView && (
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
    <section className={pollDetail ? "hub-home-card hub-poll-detail-card hub-campaign-owner-card" : `${card} hub-campaign-owner-card`}>
      <div className={config?.kind === "acknowledgement" ? "hub-policy-owner-heading" : undefined}>
      <CardHeading as="h3" className={pollDetail ? "hub-poll-detail-title" : "font-bold text-lg"} icon={config?.kind === "acknowledgement" ? <FileText aria-hidden="true" /> : config?.kind === "poll" || fallbackTitle ? <Vote aria-hidden="true" /> : undefined}>{config?.title ?? fallbackTitle}</CardHeading>

      </div>
      {config?.kind === "acknowledgement" && <p className="hub-policy-status-line">{state?.archived ? "Archived" : state?.status === "draft" ? "Unpublished Draft" : "Published"}{state?.publishedAt && ` · ${new Date(state.publishedAt).toLocaleDateString()}`}</p>}
      {!policyView && config?.description && <p>{config.description}</p>}
      {config?.kind === "poll" && <p className={pollDetail ? "hub-poll-question" : "font-semibold"}>{config.question ?? "—"}</p>}
      {config?.kind !== "acknowledgement" && <p>
        {state?.status ?? "—"} ·{" "}
        {state?.deadline
          ? new Date(state.deadline).toLocaleString()
          : state ? t("formCampaignLabels.e022") : "—"}
      </p>}
      {(onReuse || onDeleted || backAction) && (
        <div className="hub-poll-detail-actions">
          {onReuse && <ActionButton disabled={!config} onClick={() => config && onReuse(config)}>Reuse</ActionButton>}
          {onReuse && state?.status !== "draft" && <ActionButton disabled={!config} onClick={() => config && onReuse(config)}>Customize</ActionButton>}
          {onDeleted && config?.kind !== "acknowledgement" && <ActionButton disabled={!state || api.mutation.isPending || api.uncertain} onClick={() => state && api.send({ path: `/form-campaigns/${id}/archive`, payload: {}, version: state.version }, { onSuccess: onDeleted })}>Delete</ActionButton>}
          {config?.kind === "poll" && state?.status === "published" && <ActionButton disabled={api.mutation.isPending || api.uncertain} onClick={() => api.send({ path: `/form-campaigns/${id}/end`, payload: {}, version: state.version })}>End poll</ActionButton>}
          {backAction}
        </div>
      )}
      {config?.kind === "acknowledgement" && <div className="hub-policy-receipts-heading"><h4>Acknowledgment receipts</h4>{config?.kind === "acknowledgement" && onDeleted && <ActionButton disabled={!state || api.mutation.isPending || api.uncertain} onClick={() => state && api.send({ path: `/form-campaigns/${id}/archive`, payload: {}, version: state.version }, { onSuccess: onDeleted })}>Archive</ActionButton>}</div>}
      <p>
        <span>{d?.counts.responded ?? "—"} / {d?.counts.eligible ?? "—"} {config?.kind === "acknowledgement" ? "acknowledged" : t("formCampaignLabels.c043")}</span>{" "}
        <span>{d?.counts.pending ?? "—"} {t("formCampaignLabels.c044")}</span>{" "}
        <span>{d?.counts.overdue ?? "—"} {t("formCampaignLabels.c045")}</span>{" "}
        <span>{d?.counts.excluded ?? "—"} {t("formCampaignLabels.c046")}</span>
      </p>
      {config?.kind !== "acknowledgement" && (state?.status === "draft" || (pollDetail && !state)) && (
        <div className="hub-poll-detail-actions">
          {onEdit && (
            <ActionButton disabled={!config || !state} onClick={() => config && state && onEdit(config, state.version)}>
              {t("formCampaignLabels.c047")}
            </ActionButton>
          )}
          {<ActionButton
            color="brand"
            id={`poll-publication-review-${id}`}
            aria-expanded={review}
            aria-controls={review ? publicationReviewId : undefined}
            onClick={() => setReview(open => !open)}
          >
            {t("formCampaignLabels.c048")}
          </ActionButton>}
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
              id={`poll-publication-confirm-${id}`}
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
      {api.pendingRequest?.durable && api.pendingRequest.path===`/form-campaigns/${id}/publish` && <ActionButton id={`poll-publication-recovery-${id}`} disabled={api.mutation.isPending} onClick={event=>void executeAskVFormControl(event.currentTarget,"recover")}>Recover original publication</ActionButton>}
      <ErrorNotice api={api} hideReadError={hideLoadingText} />
      {(config?.kind === "poll" || (!config && fallbackPoll)) && (d?.totals || pollDetail || fallbackTitle) && (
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
          {config?.kind !== "acknowledgement" && <h4>{t("formCampaignLabels.c054")}</h4>}
          {pollDetail && !d && <p>—</p>}
          {config?.kind === "acknowledgement" && <div className="hub-policy-receipts-scroll"><table className="hub-policy-receipts-table"><thead><tr><th scope="col" className="hub-policy-complied-column"><span className="sr-only">Complied</span></th><th scope="col">Employee</th><th scope="col">Status</th><th scope="col">Due date</th><th scope="col">Signed date</th></tr></thead><tbody>{d?.receipts?.map(r=><tr key={r.instanceId}><td className="hub-policy-complied-column">{r.submittedAt && !r.excluded ? <Check className="hub-policy-complied-check" role="img" aria-label="Complied"/> : <span className="sr-only">{r.excluded ? "Excluded" : "Not yet complied"}</span>}</td><td>{r.name}</td><td>{r.excluded ? "Excluded" : r.submittedAt ? r.late ? "Signed late" : "Signed" : r.overdue ? "Overdue · Unsigned" : "Within grace period · Unsigned"}</td><td>{r.acceptanceDueAt ? new Date(r.acceptanceDueAt).toLocaleDateString() : "—"}</td><td>{r.submittedAt ? new Date(r.submittedAt).toLocaleString() : "—"}</td></tr>)}</tbody></table>{!d?.receipts?.length&&<p>No acknowledgment receipts yet.</p>}</div>}
          {config?.kind !== "acknowledgement" && d?.receipts?.map((r) => (
            <p key={r.instanceId}>
              {r.name} ·{" "}
              {r.excluded
                ? "Excluded"
                : r.submittedAt
                  ? `${r.late ? t("formCampaignLabels.e023") : ""}${new Date(r.submittedAt).toLocaleString()}`
                  : config?.kind === "acknowledgement" ? r.overdue ? "Overdue · Unsigned" : "Within grace period · Unsigned" : "Outstanding"}
              {config?.kind === "acknowledgement" && r.acceptanceDueAt && !r.submittedAt && ` · Sign by ${new Date(r.acceptanceDueAt).toLocaleDateString()}`}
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
      {config?.kind !== "acknowledgement" && <div>
        <h4>{t("formCampaignLabels.c056")}</h4>
        {pollDetail && !d && <p>—</p>}
        {d?.briefings.map((b) => (
          <p key={b.id}>
            {new Date(b.createdAt).toLocaleString()} · {b.body} ·{" "}
            {b.deliveryStatus}
          </p>
        ))}
      </div>}
      {config?.kind === "acknowledgement" && (state?.status === "draft" || (pollDetail && !state)) && (
        <div className={config?.kind === "acknowledgement" ? "hub-poll-detail-actions hub-policy-footer" : "hub-poll-detail-actions"}>
          {onEdit && (
            <ActionButton disabled={!config || !state} onClick={() => config && state && onEdit(config, state.version)}>
              {t("formCampaignLabels.c047")}
            </ActionButton>
          )}
          {config?.kind === "acknowledgement" ? <ActionButton
            color="brand"
            disabled={!state || api.mutation.isPending || api.uncertain}
            onClick={() => state && api.send({ path: `/form-campaigns/${id}/publish`, payload: {}, version: state.version })}
          >Save &amp; Publish</ActionButton> : <ActionButton
            color="brand"
            id={`poll-publication-review-${id}`}
            aria-expanded={review}
            aria-controls={review ? publicationReviewId : undefined}
            onClick={() => setReview(open => !open)}
          >
            {t("formCampaignLabels.c048")}
          </ActionButton>}
        </div>
      )}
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
