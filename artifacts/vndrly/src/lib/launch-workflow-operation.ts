import type { CatalogOperation } from "@/hooks/use-workflow-catalog";
import {selectGuidance} from "@/components/guidance-surface";
import {recordWorkflowUse} from "./workflow-usage";
export function launchWorkflowOperation(operation:CatalogOperation,scope:string){
 const prompt=[`Help me with this workflow: ${operation.title}.`,`Use the existing operation ${operation.toolName}${operation.action?` with action ${operation.action}`:""}.`,operation.packs.length?`Select the appropriate existing workflow pack from: ${operation.packs.join(", ")}.`:"Discover the existing permitted operation before continuing.",operation.requiredFields.length?`Gather the required information: ${operation.requiredFields.join(", ")}.`:"Check current account and record context first.","Preserve permissions and existing values. Ask for any missing details. Do not submit a change without my explicit confirmation, and verify the saved result before reporting success."].join(" ");
 recordWorkflowUse(scope,operation.id);selectGuidance("askv");
 window.dispatchEvent(new CustomEvent("vndrly-guidance-askv",{detail:{modal:true,workflowPrompt:prompt}}));
}
