const destinations = {
  "gate dashboard": { screen: "gate-dashboard", path: "/gate/change-over" },
  "gate map": { screen: "gate-map", path: "/gate/map" },
  "gate log": { screen: "gate-log", path: "/gate/history" },
  "gate entry": { screen: "gate", path: "/gate" },
} as const;

/** Only match plain page commands. Named gates and additional requests need the assistant. */
export function gateVoiceNavigation(utterance: string) {
  const match = utterance.trim().toLowerCase().replace(/[.!?]+$/, "")
    .match(/^(?:please )?(?:open|show(?: me)?|go to|take me to) (?:the )?(gate dashboard|gate map|gate log|gate entry)(?: please)?$/);
  return match ? destinations[match[1] as keyof typeof destinations] : undefined;
}
