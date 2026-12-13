/** Explicit page commands bypass visitor dictation; bare field answers still belong to the draft. */
export function isSiteComWorkflowCommand(transcript: string): boolean {
  const text = transcript.trim().replace(/^(?:(?:hey|okay|ok)\s+)?(?:v|vee)[,:]?\s+/i, "")
    .replace(/^(?:(?:can|could|would) you\s+)?(?:please\s+)?/i, "");
  if (/^(?:where(?:['’]s)?|who(?:['’]s)?|how\s+far)\b/i.test(text)) return true;
  return /^(?:zoom\s+(?:in|out)|(?:pan|move)(?:\s+the)?\s+map|(?:fit|center|centre|recenter|recentre)(?:\s+(?:the\s+)?(?:map|view)|\s+on\b)|(?:switch|change|set)(?:\s+the)?\s+(?:map|map style)\b|(?:show|hide|reveal|find|locate|track)\b|(?:open|close|expand|collapse)(?:\s+the)?\s+(?:map|settings|admin(?:istration)?|check[ -]?ins?|check[ -]?outs?|incident|shift notes?|ask ?v|drawer|panel)\b|(?:make|exit|enter)(?:\s+the)?\s+(?:map\s+)?full\s*screen\b|(?:assume|release|start|end)\s+(?:the\s+)?watch\b|(?:prepare|read)\s+(?:a\s+|the\s+)?(?:handoff|shift notes?)\b|(?:report|record)\s+(?:an?\s+)?incident\b)/i.test(text);
}
