export { interpretGateSpeech, normalizeSpokenPlate, recoverGateSpeechFields, type GateSpeechFields } from "./voice-command";
export * from "./ticket-routing";
export * from "./ticket-routing-controller";
export { waitForGateCapture, registerGateVoiceForm, readGateVoiceDraft, notifyGateVoiceSaved, fillGateVoiceDraft, cancelGateVoiceDraft, gateDraftMatches, notifyGateVoiceDraftChanged, subscribeGateVoiceDraft, openGateCheckIn, fillGateCheckIn, confirmGateCheckIn } from "./voice-draft";
export { createGateCheckInFocus, gateCheckInFocusAvailable } from "./check-in-focus";
export { askVAudioInput, createSilentGateCheckIn, gateCheckInBinding, gateCheckInReview, gateVoiceAudioInput, gateVoiceTrigger, gateCheckOutQuery, checkInQuestion, missingCheckInField, isGateVoicePage, isWatchGateDraft, gateVoiceFormOpen, isGateVoiceConfirm, isGateSaveNow, gateEntryStarted, type GateCheckInField } from "./silent-check-in";
export { createWatchGateForm } from "./watch-form";
export type GateActivityStation = { id: string; name: string; siteId: number; active?: boolean; version?: number };
export type GateClosureOptions = {
  gates: { id: string; name: string }[];
  defaultGateId: string | null;
  watch: { id: string; operatorName: string } | null;
};
export type GateActivityStatusCommand = { active: boolean; expectedVersion: number; operationId: string; receivingGateId?: string; expectedReceivingGateId?: string | null; expectedWatchId?: string | null };
export type GateActivityStatusResult = { stationId: string; active: boolean; version: number; endedWatchId: string | null; receivingGate: { id: string; name: string } | null };
export type GateActivityStatusRequest = { stationId: string; body: GateActivityStatusCommand };

export function reuseGateActivityOperation(previous: GateActivityStatusRequest | undefined, next: GateActivityStatusRequest) {
  if (previous?.stationId !== next.stationId) return next;
  return JSON.stringify({ ...previous.body, operationId: undefined }) === JSON.stringify({ ...next.body, operationId: undefined }) ? previous : next;
}

export async function saveGateActivityStatus(
  request: <T>(path: string, body?: unknown) => Promise<T>,
  { stationId, body }: GateActivityStatusRequest,
): Promise<GateActivityStatusResult> {
  const path = `/${stationId}/activity/status`;
  try {
    return await request<GateActivityStatusResult>(path, body);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status && status >= 400 && status < 500) throw error;
    const { receipt } = await request<{ receipt: GateActivityStatusResult | null }>(`${path}/${body.operationId}`);
    if (receipt) return receipt;
    throw error;
  }
}

export function scopedGateActivityStations<T extends GateActivityStation>(gates: T[], siteId: string, stationId: string) {
  return gates.filter(gate => stationId ? gate.id === stationId : !siteId || String(gate.siteId) === siteId);
}
export { createGateVoicePrompter } from "./voice-prompter";
export { parseVoicePageContext, registerVoicePageContext, readVoicePageContext, notifyVoicePageContextChanged, subscribeVoicePageContext, type VoicePageContext, type VoicePageControl } from "./voice-page-context";
export { gateLogViewPath, waitForGateLogView } from "./gate-log-view";
export { registerGateVoiceGuidance, readGateVoiceGuidance, notifyGateVoiceGuidanceChanged, subscribeGateVoiceGuidance, publishGateVoiceWorkflowResult, subscribeGateVoiceWorkflowResult, type GateVoiceWorkflowResult } from "./voice-guidance";
export { GATE_GUIDED_WORKFLOW_KEYS, isGateGuidedWorkflowKey, parseAskVGateGuidance, parseGateSetupProgressHint, parseGateWorkflowOffer, gateWorkflowToolArguments, type GateWorkflowOffer, type GateSetupProgressHint, type GateGuidedWorkflowKey, type AskVGateWorkflow, type AskVGateGuidance } from "./guided-workflows";
import {
  formatMetersAsMiles,
  haversineMeters,
  METERS_PER_MILE,
} from "@workspace/map-utils";

export type GpsLockState = "locked" | "searching" | "denied" | "unavailable";

export type GpsFenceSite = {
  latitude: number;
  longitude: number;
  siteRadiusMeters: number;
};

export type GpsFenceInput = {
  gps: GpsLockState;
  origin: { latitude: number; longitude: number } | null;
  site: GpsFenceSite | null;
};

export type GpsFenceStatus = {
  gps: GpsLockState;
  milesToSite: number | null;
  radiusMiles: number | null;
  insideFence: boolean;
  canSubmit: boolean;
};

export type FenceSentence = {
  kind: "searching" | "denied" | "unavailable" | "noSite" | "tooFar" | "inside";
  miles: string | null;
  radius: string | null;
};

export const MAX_VISIT_NOTES_LENGTH = 2000;

export const GATE_DURATION_CHIPS = [
  { id: "30m", minutes: 30 },
  { id: "2h", minutes: 120 },
  { id: "allDay", minutes: 600 },
  { id: "overnight", minutes: 720 },
] as const;

export type GateDurationChipId = (typeof GATE_DURATION_CHIPS)[number]["id"];

export function minutesForDurationChip(id: string): number | null {
  return GATE_DURATION_CHIPS.find((chip) => chip.id === id)?.minutes ?? null;
}

function milesNumber(meters: number): number {
  return Math.round((meters / METERS_PER_MILE) * 10) / 10;
}

export function evaluateGpsFence(input: GpsFenceInput): GpsFenceStatus {
  const radiusMiles =
    input.site && Number.isFinite(input.site.siteRadiusMeters)
      ? milesNumber(input.site.siteRadiusMeters)
      : null;
  if (input.gps !== "locked" || !input.origin || !input.site) {
    return {
      gps: input.gps,
      milesToSite: null,
      radiusMiles,
      insideFence: false,
      canSubmit: false,
    };
  }
  const meters = haversineMeters(
    input.origin.latitude,
    input.origin.longitude,
    input.site.latitude,
    input.site.longitude,
  );
  const insideFence = meters <= input.site.siteRadiusMeters;
  return {
    gps: "locked",
    milesToSite: milesNumber(meters),
    radiusMiles,
    insideFence,
    canSubmit: insideFence,
  };
}

export function formatFenceMilesSentence(status: GpsFenceStatus): FenceSentence {
  const radius = status.radiusMiles == null ? null : formatMetersAsMiles(status.radiusMiles * METERS_PER_MILE);
  if (status.gps === "searching") return { kind: "searching", miles: null, radius };
  if (status.gps === "denied") return { kind: "denied", miles: null, radius };
  if (status.gps === "unavailable") return { kind: "unavailable", miles: null, radius };
  if (status.milesToSite == null) return { kind: "noSite", miles: null, radius };
  const miles = formatMetersAsMiles(status.milesToSite * METERS_PER_MILE);
  return {
    kind: status.insideFence ? "inside" : "tooFar",
    miles,
    radius,
  };
}

export type NamedSite = {
  name: string;
  latitude: number;
  longitude: number;
};

export function siteDisplayName(site: { name: string }): string {
  return site.name.trim();
}

export function siteLabelExposesCode(label: string): boolean {
  return /\bSITE-[A-Z0-9]+\b/i.test(label);
}

export function sortSitesByNameAndDistance<T extends NamedSite>(
  sites: T[],
  origin: { latitude: number; longitude: number } | null,
): Array<T & { distanceMeters: number | null }> {
  const ranked = sites.map((site) => ({
    ...site,
    distanceMeters: origin
      ? haversineMeters(origin.latitude, origin.longitude, site.latitude, site.longitude)
      : null,
  }));
  ranked.sort((a, b) => {
    if (a.distanceMeters != null && b.distanceMeters != null) {
      const delta = a.distanceMeters - b.distanceMeters;
      if (delta !== 0) return delta;
    }
    return siteDisplayName(a).localeCompare(siteDisplayName(b));
  });
  return ranked;
}

export function trimVisitNotes(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, MAX_VISIT_NOTES_LENGTH);
  return trimmed || null;
}

export function onSiteDwell(input: {
  checkInTime: string;
  expectedDurationMinutes: number | null | undefined;
  nowMs?: number;
}): { minutesOnSite: number; overdue: boolean; overdueMinutes: number } {
  const start = Date.parse(input.checkInTime);
  const now = input.nowMs ?? Date.now();
  const minutesOnSite = Number.isFinite(start)
    ? Math.max(0, Math.round((now - start) / 60000))
    : 0;
  const expected =
    typeof input.expectedDurationMinutes === "number" && input.expectedDurationMinutes > 0
      ? input.expectedDurationMinutes
      : null;
  const overdueMinutes =
    expected != null && minutesOnSite > expected ? minutesOnSite - expected : 0;
  return {
    minutesOnSite,
    overdue: overdueMinutes > 0,
    overdueMinutes,
  };
}
export * from "./change-over";
export { waitForGateMapView } from "./map-view";
export type { GateWatchTimeline } from "./watch-timeline";
export type { GateStaffingAlert, GateStaffingAlertKind, GateStaffingAlertsResponse } from './staffing-alerts';

export { isPendingInnerArrival, isPendingOuterCheckout, parallelGateGroup, gateCheckInDestinationDefaults, gateRoutingDestinations, gateCheckInDestinations, matchGateCheckInDestination, type PhysicalGate, type Movement, type AreaVisit, type GateAreaTrafficResponse } from "./gate-traffic";

export {suggestGateFromGps,type GateLocationObservation,type GateLocationCandidate} from "./gate-context";

export type {TicketGateProof} from "./gate-proof";
export { checkoutSpeech } from "./checkout-speech";
export { classifyGateIntent, isGateMutationTool, type GatePromptKind, type GateAuthorization, type GateIntentInput, type GateIntentDecision } from "./gate-intent";
export { CHECK_OUT_PROMPT, GATE_VOICE_DECLINED, checkInPrompt, checkInReceipt, checkInFlagged, gateReviewReasons, plainGateFailure, plainGateError, gateChoices, matchGateChoice, gateChoiceQuestion, decideGateVoiceReply, spellPlate, spokenGateReply, type GateChoice, type GateVoiceAction, type GateVoiceReply } from "./voice-reply";
export { dismissGateCheckIn, chooseGateVoiceGate } from "./voice-draft";
export { askVWake, checkInProgress, isAskVPause } from "./voice-pause";
export { voiceErrorCode, voiceErrorEndsSession } from "./voice-error";
export {
  VOICE_PULSE_MS, VOICE_REFRESH_AFTER_MS, VOICE_REFRESH_BY_MS, VOICE_RETRY_WAITS_MS, VOICE_STEADY_MS,
  createVoiceLinkPulse, createVoiceRetryLadder, voiceLinkReceived, voiceRefreshDue,
} from "./voice-link";

export { gateVoiceNavigation } from "./voice-navigation";

export { expandDeviceStaff, deviceStaffPointId, type StaffDeviceLocation } from './device-staff';

export { checkInNotes } from "./check-in-notes";

export { createConfirmationCapture, CONFIRMATION_TURN_DETECTION } from "./confirmation-capture";

export { selectMapStaffTarget, mapControlOption, mapCameraAt } from "./map-staff-target";

export { isSiteComWorkflowCommand } from "./sitecom-voice-command";

export { SITE_COM_WORKFLOWS, siteComWorkflows } from "./sitecom-workflows";
