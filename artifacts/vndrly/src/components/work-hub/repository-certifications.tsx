import CourseVideoReport from "./course-video-report";
import AugmentationForm from "./augmentation-form";
import AugmentationCompletion from "./augmentation-completion";
import CompanyTrainingAssessments from "./company-training-assessments";
import StatusShield from '../status-shield';
import { expirationShield } from '@workspace/api-zod/profile-status';
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { workHubRequest, isWorkHubAdmin } from "@/lib/work-hub-client";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { GraduationCap, Layers, CheckCircle, ChevronRight } from "lucide-react";
import { useRepository } from "./repository-client";
import "./repository-theme.css";
import { formatTrainingTitle } from "@/lib/training-title";
import TeamTrainingProgress from "./team-training-progress";
import { trainingProgressOptions } from "@/lib/training-progress-query";
import { trainingProgressExperimentsEnabled } from "@/lib/training-progress-experiment";
export { formatTrainingTitle as certificateDisplayTitle } from "@/lib/training-title";
function ProgressScroll({enabled,children}:{enabled:boolean;children:import("react").ReactNode}){return enabled?<div className="library-progress-scroll">{children}</div>:<>{children}</>;}
function useTrainingProgress() {
  const repo = useRepository({ enabled: false });
  const progress = useQuery(trainingProgressOptions(repo.user, repo.owner));
  return { repo, progress };
}
export function TrainingCompletionTotal() {
  const { progress, repo } = useTrainingProgress();
  const safety = useQuery({
    queryKey: ["training-progress", "safety-summary", repo.user?.userId, repo.user?.activeMembershipId, repo.owner?.type, repo.owner?.id],
    queryFn: () => workHubRequest<{ score: number; maximum: number; bonus: number; incomplete: boolean }>("/repository/safety-summary"),
    enabled: !!repo.owner, staleTime: 15_000, refetchInterval: 30_000, retry: false,
  });
  const landing = /^\/work-hub\/?$/.test(window.location.pathname);
  if (!progress.data && !landing) return trainingProgressExperimentsEnabled ? <span hidden data-progress-overall-state={progress.isError || safety.isError ? "error" : "loading"} /> : null;
  return <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-semibold"
    data-progress-overall-state={progress.isError || safety.isError ? "error" : safety.data && !progress.isFetching && !safety.isFetching ? "ready" : "loading"}
    data-progress-personal-updated-at={progress.dataUpdatedAt}
    data-progress-safety-updated-at={safety.dataUpdatedAt}>
    <span aria-label="Overall training completion">{progress.data ? `${progress.data.overallPercent}%` : ""}</span>
    {safety.data && <><span aria-label="Company safety score" title={safety.data.incomplete ? "Safety assessment is incomplete" : "Combined company safety score"}>{safety.data.score}/{safety.data.maximum}</span><span aria-label="Safety bonus points">+{safety.data.bonus}</span></>}
  </span>;
}
export function CertificationProgress({
  profile = false,
  embedded = false,
  catalog = false,
}: {
  profile?: boolean;
  embedded?: boolean;
  catalog?: boolean;
}) {
  const { repo, progress } = useTrainingProgress();
  const d = progress.data;
  const landing = /^\/work-hub\/?$/.test(window.location.pathname);
  if (!d && !landing) return progress.isError ? <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="alert" data-progress-personal-state="error">Training progress is unavailable. Refresh to try again.</p>}</> : embedded ? <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="status" data-progress-personal-state="loading">Consulting your Advisor…</p>}</> : null;
  const groups = (profile ? d?.profileGroups : d?.displayGroups) ?? [];
  if (!Array.isArray(groups)) return <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="status">Saved training progress is unavailable. Refresh to try again.</p>}</>;
  if (!landing && !groups.length && !(embedded && d?.canViewTeamTraining)) return trainingProgressExperimentsEnabled ? <span hidden data-progress-personal-state={progress.isError ? "error" : progress.isFetching ? "loading" : "ready"} data-progress-team-required="false" /> : null;
  return (
    <section className={embedded ? "vendor-repository" : `vendor-repository space-y-3${catalog ? " library-progress-catalog" : ""}`}
      data-progress-personal-state={progress.isError ? "error" : progress.isFetching ? "loading" : "ready"}
      data-progress-personal-updated-at={progress.dataUpdatedAt}
      data-progress-team-required={embedded && (d?.canViewTeamTraining || landing && isWorkHubAdmin(repo.user)) ? "true" : "false"}>
      {!embedded && <h2 className="flex gap-2 font-bold">
        <GraduationCap size={19} />
        {profile ? "My certifications" : "My training and certifications"}
      </h2>}
      <ProgressScroll enabled={catalog}>
      {groups.map((group) => (
        <section key={group.title} aria-label={embedded&&group.title==="Certifications"?"Report Card":group.title} className={embedded ? "hub-training-group" : "space-y-3"}>
          {!profile && group.title !== "Standalone Courses" && <h3 className="font-bold">{embedded&&group.title==="Certifications"?"Report Card":group.title}</h3>}
      {group.items.map((c) => (
        <details className={embedded ? "hub-training-certificate" : "repository-card space-y-2"} key={c.id}>
          <summary className={embedded ? "hub-home-row hub-training-summary" : "cursor-pointer font-bold"}>
            {embedded && <GraduationCap aria-hidden="true" className="hub-row-icon" />}
            <span title={formatTrainingTitle(c.title)} className={embedded ? "hub-row-label" : "inline-flex w-[calc(100%-1.5rem)] items-center gap-2"}>
            {c.complete && <CheckCircle size={17} />} {formatTrainingTitle(c.title)}{" "}
            {c.augmented && <Layers size={16} aria-label="Vendor Augmented" />}
            {!embedded && <span className="ml-auto whitespace-nowrap text-sm">{c.percent}% complete</span>}
            </span>
            {embedded && <><span className="hub-row-value">{c.percent}%</span><ChevronRight aria-hidden="true" className="hub-chevron" /></>}
          </summary>
          <p>
            {c.completedCount} / {c.totalCount}{" "}
            complete
          </p>
          {c.augmented && !c.complete && (
            <button
              className="repo-action"
              disabled={repo.pending}
              onClick={() =>
                void repo.save({
                  action: "renew",
                  payload: { augmentationId: c.id },
                })
              }
            >
              Prepare current course assignments
            </button>
          )}
          <ol aria-label={`${c.title} progress`} className="space-y-2">
            {c.steps.map((step) => (
              <li key={step.id} className="flex flex-wrap items-center gap-3 border-t border-[var(--brand-primary)] py-3">
                <span className="flex items-center gap-2" aria-current={step.progressState === "next" ? "step" : undefined}>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-[var(--brand-primary)] font-bold">
                    {step.complete ? "✓" : step.ordinal}
                  </span>
                  <span>{step.progressState === "completed" ? "Completed" : step.progressState === "next" ? "Next step" : "Upcoming"}</span>
                </span>
                <a className="repo-action" href={step.href}>
                  {step.type === "course" ? formatTrainingTitle(step.title) : step.title}
                </a>
                {step.expiresAt && (
                  <span>
                    Valid until {new Date(step.expiresAt).toLocaleDateString()}<StatusShield status={expirationShield(step.expiresAt)} label="Certification expiration status"/>
                  </span>
                )}
                {c.augmented && step.type === "material" && !step.complete && (
                  <button
                    className="repo-action"
                    disabled={repo.pending}
                    onClick={() =>
                      void repo.save({
                        action: "ack",
                        payload: {
                          augmentationId: step.augmentationId??c.id,
                          documentId: step.id,
                          confirmed: true,
                        },
                      })
                    }
                  >
                    Confirm completed
                  </button>
                )}
              </li>
            ))}
          </ol>
        </details>
      ))}
        </section>
      ))}
      {embedded && (d?.canViewTeamTraining || landing && isWorkHubAdmin(repo.user)) && <TeamTrainingProgress />}
      {repo.error && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="alert">{repo.error}</p>}</>}
      </ProgressScroll>
      {catalog && <footer className="library-catalog-footer">{groups.reduce((total,group)=>total+group.items.length,0)} certifications</footer>}
    </section>
  );
}
export function VendorAugmented() {
  const repo = useRepository(),
    d = repo.data,
    [editing, setEditing] = useState<Record<"course"|"certification",string|null>>({course:"new",certification:"new"}),
    [view,setView]=useState<"course"|"certification"|"assess">("course"),
    [assessmentTarget,setAssessmentTarget]=useState("");
  if (!d) return <p>{repo.error ?? "Loading…"}</p>;
  return (
    <section className="vendor-repository space-y-3">
      <h2 className="font-bold flex gap-2">
        <Layers size={18} />
        Vendor Augmented
      </h2>
      <p>
        VNDRLY/U requirements remain intact. Add courses and company materials
        for your people.
      </p>
      <div role="tablist" aria-label="Company training" className="augmentation-actions">
        {d.canManageTraining&&(["course","certification"] as const).map(kind=><button key={kind} type="button" role="tab" aria-selected={view===kind} aria-controls={`company-${kind}-panel`} id={`company-${kind}-tab`} className="repo-action" onClick={()=>{setView(kind);if(!editing[kind])setEditing(current=>({...current,[kind]:"new"}));}}>{kind==="course"?"Augment course":"Augment cert"}</button>)}
        {d.canAssessTraining&&<button type="button" role="tab" aria-selected={view==="assess"} aria-controls="company-assess-panel" id="company-assess-tab" className="repo-action" onClick={()=>setView("assess")}>Assessments/Practicals</button>}
      </div>
      {(["course","certification"] as const).map(kind=><div key={kind} role="tabpanel" id={`company-${kind}-panel`} aria-labelledby={`company-${kind}-tab`} hidden={view!==kind}>
      {editing[kind] && d.canManageTraining && <AugmentationForm key={editing[kind]} targetKind={kind} onCreateAssessment={(baseId)=>{setAssessmentTarget(baseId);setView("assess");}} initial={d.augmentations.find(a=>a.id===editing[kind])} onClose={()=>setEditing(current=>({...current,[kind]:null}))}/>}
      </div>)}
      <section hidden={view==="assess"} className="library-progress-catalog" aria-label={view==="certification"?"Augmented certifications":"Augmented courses"}>
      <h2 className="font-bold flex gap-2"><Layers size={20}/>{view==="certification"?"Augmented certifications":"Augmented courses"}</h2>
      <div className="library-progress-scroll space-y-3">
      {!d.augmentations.some(a=>(a.data.targetKind??(d.courses.find(c=>c.id===a.data.baseItemId)?.kind==="bundle"?"certification":"course"))===view)&&<p>No augmented {view==="certification"?"certifications":"courses"} yet.</p>}

      {d.augmentations.filter(a=>(a.data.targetKind??(d.courses.find(c=>c.id===a.data.baseItemId)?.kind==="bundle"?"certification":"course"))===view).map((a) => (
        <article className="repository-card" key={a.id}>
          <h3 className="font-bold flex gap-2">
            <Layers size={16} />
            {a.data.title}
          </h3>
          <p>
            Added {new Date(a.createdAt).toLocaleString()} by{" "}
            {d.creators.find((c) => c.id === a.createdBy)?.name ?? a.createdBy}
          </p>
          <details>
            <summary>View augmentation</summary>
            <ul>
              {(a.data.requirements??[]).map((part:any)=><li key={part.id}>{part.title} · {part.kind==="practical"?"Practical":part.kind==="supervisor"?"Assessor-recorded assessment":part.kind==="quiz"?"Automatic assessment":"Required material"}</li>)}
              {((a.data.courseIds as string[]) ?? []).map((id) => (
                <li key={id}>
                  {[...d.courses,...(d.certificationCourses??[])].find((c) => c.id === id)?.title ?? id}
                </li>
              ))}
              {((a.data.documentIds as string[]) ?? []).map((id) => (
                <li key={id}>
                  <a
                    className="repo-action"
                    href={`/api/work-hub/file-library/${id}/download`}
                  >
                    Supplemental material
                  </a>
                </li>
              ))}
            </ul>
            <p>
              Renewal: inherited from the original {a.data.targetKind==="certification"?"certification":"course"}.
            </p>
            {(a.data.augmentationPolicy||a.data.renewalSource)&&<p>Company augmentation policy: {a.data.augmentationPolicy??a.data.renewalSource}</p>}
          </details>
          {d.canManageTraining && (
            <button
              className="repo-action"
              onClick={() => {
                const kind=a.data.targetKind??(d.courses.find(c=>c.id===a.data.baseItemId)?.kind==="bundle"?"certification":"course");
                setEditing(current=>({...current,[kind]:a.id}));
                setView(kind);
              }}
            >
              Edit augmentation
            </button>
          )}
          <AugmentationCompletion augmentation={a}/>
          {(a.data.requirements??[]).some((part:any)=>part.kind==="video")&&<CourseVideoReport augmentationId={a.id}/>}
        </article>
      ))}
      </div>
      <footer className="library-catalog-footer">{d.augmentations.filter(a=>(a.data.targetKind??(d.courses.find(c=>c.id===a.data.baseItemId)?.kind==="bundle"?"certification":"course"))===view).length} augmented {view==="certification"?"certifications":"courses"}</footer>
      </section>
      <div role="tabpanel" id="company-assess-panel" aria-labelledby="company-assess-tab" hidden={view!=="assess"}><CompanyTrainingAssessments initialTarget={assessmentTarget}/></div>
      {repo.error && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="alert">{repo.error}</p>}</>}
    </section>
  );
}
export function VendorBonusScore() {
  const repo = useRepository(),
    d = repo.data;
  return (
    d && (
      <Card className="safety-program-card">
        <CardHeader><CardTitle><Layers aria-hidden="true" />Vendor Augmented bonus</CardTitle></CardHeader>
        <CardContent className="safety-score-body">
        <p>
          {d.bonusScore.toFixed(2)} / 10 bonus points · {d.bonusCompleted} /{" "}
          {d.bonusRequired} required augmented requirements complete.
        </p>
        <p>
          The VNDRLY base score remains out of 100. Maximum combined score: 110.
        </p>
        </CardContent>
      </Card>
    )
  );
}

export function PartnerAugmentationSummary({ vendorId }: { vendorId: number }) {
  const { user } = useAuth(),
    [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: [
      "partner-vendor-augmentations",
      user?.userId,
      user?.activeMembershipId,
      vendorId,
    ],
    enabled: open,
    queryFn: () =>
      workHubRequest<any>(`/repository/vendor/${vendorId}/augmentations`),
  });
  return (
    <section className="vendor-repository repository-card">
      <button
        className="repo-action"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Layers size={17} />
        Vendor Augmented details
      </button>
      {open && (
        <>
          {query.isPending && <p>Loading augmentation details…</p>}
          {query.error && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="alert">{query.error.message}</p>}</>}
          {query.data && (
            <>
              <p>{query.data.bonusScore.toFixed(2)} / 10 bonus</p>
              {query.data.certifications.map((c: any, index: number) => (
                <article className="repository-card" key={`${c.id}:${index}`}>
                  <h3>{c.title}</h3>
                  <p>{c.complete ? "Complete" : c.assessmentRequired ? "Certification assessment required" : "Incomplete"}</p>
                  <ul>
                    {c.steps.map((s: any) => (
                      <li key={s.id}>
                        {s.title} · {s.complete ? "Complete" : "Incomplete"}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </>
          )}
        </>
      )}
    </section>
  );
}
