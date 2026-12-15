/** A capability refusal is not evidence that the permitted toolbox was exhausted. */
export function needsCapabilityReview(text: string, calls: {name:string;output:string}[]) {
  if(calls.some(call=>/forbidden|not authorized|permission denied|access denied|requiresConfirmation|requires_confirmation/i.test(call.output)))return false;
  return /\b(?:can(?:not|'t|’t)|unable to|don't have|don’t have|do not have|no (?:available )?tool|only have|not available)\b/i.test(text)
    && /\b(?:tool|access|data|history|capabilit\w*|graph|chart|retrieve|fetch|look up|available)\b/i.test(text);
}
