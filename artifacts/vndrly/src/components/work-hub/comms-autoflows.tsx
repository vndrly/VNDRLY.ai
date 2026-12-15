import { ListTodo, ChevronRight, RefreshCw } from "lucide-react";
import { useNextSteps } from "@/components/next-steps";
import { selectGuidance } from "@/components/guidance-surface";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { WorkHubMiniCardButton } from "./chrome";
import type { NextStepWorkflow } from "@/lib/next-steps-model";
import "./comms-autoflows.css";

/** The same saved workflow queue used by Next Steps, without a second completion store. */
export function CommsAutoflows() {
  const next = useNextSteps();
  const workflows = next?.workflows ?? [];
  function enter(workflow: NextStepWorkflow) {
    if (!next || !workflow.action) return;
    next.select(workflow);
    next.continueWorkflow(workflow);
    selectGuidance("askv");
    window.dispatchEvent(new CustomEvent("vndrly-guidance-askv", { detail: {
      modal: true,
      workflowPrompt: `Guide me through the existing workflow "${workflow.title}". Workflow ID: ${workflow.id}. Open action: ${workflow.action.title}. ${workflow.message ?? workflow.description ?? ""} Saved record context: ${JSON.stringify(workflow.context ?? {})}. Use the active saved workflow context and tools to check its current state, explain why it needs attention, and guide the next required step. Preserve existing values and ask before submitting changes. Do not mark it complete without verifying the saved result.`,
    } }));
  }
  return <section className="hub-autoflows" aria-label="Autoflows">
    <header className="hub-autoflows-heading">
      <div className="hub-autoflows-copy"><h2 className="hub-comms-section-title"><ListTodo size={20} aria-hidden="true" />Workspace</h2>
        <p className="hub-autoflows-intro">Autoflows · Work that needs your attention. Open a workflow to continue with V.</p></div>
      <SiteComMiniButton aria-label="Refresh workflows" title="Refresh" icon={<RefreshCw aria-hidden="true" />} disabled={next?.isPending || !next} onClick={() => void next?.refresh()} />
    </header>
    {next?.isPending ? <div role="status">Checking your workflows…</div> : next?.isError ? <div role="alert">Workflows could not be loaded. Refresh to try again.</div> : <>
      {!workflows.length && <div role="status">No pending workflows were returned for your account.</div>}
      <div className="hub-autoflows-list">
        {workflows.map(workflow => {
          const active = next?.selected?.id === workflow.id;
          const busy = Boolean(next?.selected && !active && next.selected.kind !== "card-guide");
          return <article className="hub-autoflow" key={workflow.id}>
            <div><h3>{workflow.title}</h3>
              <p>{workflow.message || workflow.description || workflow.action?.title}</p>
              {workflow.deadline && <small>Due: {workflow.deadline}</small>}
            </div>
            <WorkHubMiniCardButton className="hub-autoflows-action" disabled={busy} onClick={() => enter(workflow)} aria-label={`${active ? "Resume" : "Start"} ${workflow.title}`}>
              {active ? "Resume" : "Start"}<ChevronRight size={14} aria-hidden="true" />
            </WorkHubMiniCardButton>
          </article>;
        })}
      </div>
      {next?.selected && <p className="hub-autoflows-intro">Active: {next.selected.title}. Resume it before starting another workflow.</p>}
    </>}
  </section>;
}
