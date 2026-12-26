import { GateVisitDetails } from "@/components/gate-visit-details";
import { GateArrivalDetails } from "@/components/gate-arrival-details";
import GateHistoryCard from "@/components/gate-history-card";
import GateShiftNotesList from "@/components/gate-shift-notes-list";
import GateChangeOverPage from "./gate-change-over";
import SiteComDemoCameras from "@/components/sitecom-demo-cameras";
import { GateSiteActivity } from "@/components/gate-site-activity";
import { siteComWorkflows } from "@workspace/gate-booth";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import "@/components/sitecom-surface.css";
import GateConnectionIndicator from "@/components/gate-connection-indicator";
import { siteComDemoCameras } from "@/lib/sitecom-demo-camera-sources";
import { useGateCachedRead } from "@/hooks/use-gate-cached-read";
import { checkInNotes } from "@workspace/gate-booth";
import {cloneElement} from "react";
import {ClipboardCheck} from "lucide-react";
import { SiteSecurityCardHeader } from "@/components/site-security-card-header";
import { GateSurfaceNotices } from "@/components/gate-surface-notice";
import { Eye } from "lucide-react";
import { GateIncidentReport } from "@/components/gate-incident-report";
import AskVStatusIndicator from "@/components/askv-status-indicator";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { isPendingInnerArrival } from "@workspace/gate-booth";
import { useGateOperatingContext } from "@/hooks/use-gate-operating-context";
import { gateActivityEventKey, gateActivityVisits, gateVisitMatchesSearch } from "@/lib/gate-activity-visits";
import { useGateActivityAttention } from "@/hooks/use-gate-activity-attention";
import type { GateCapture } from "@/lib/visits-api";
import { saveGateSelection, useGateSelection } from "@/lib/gate-selection";
import { GateRecognitionPhoto } from "@/components/gate-recognition-photo";
import { recognitionMatchesVisit, vehicleAppearanceSummary, type GateRecognition } from "@workspace/plate-state";
import { normalizeGatePhoto } from "@/lib/gate-recognition-photo";
import { GateAreaTraffic, useGateAreaTraffic } from '@/components/gate-area-traffic';
import { GateFastPassTraffic } from '@/components/gate-fast-pass-traffic';
import { useLinkedGates } from "@/hooks/use-linked-gates";
import WorkdayControls from "@/components/workday-controls";
import "@/components/gate-dashboard.css";
import { gateHistoryFromIso } from "@/lib/gate-history";
import "@/components/gate-presence-tabs.css";
import { Maximize2, Minimize2, Search, X } from "lucide-react";
import { MapViewport } from "@/components/map-viewport";
import GateSiteGateSelect from "@/components/gate-site-gate-select";
import { gateDashboardSelectorLabel } from "@/lib/warwick-gate-label";
import { gateRecordFlags, gateRecordLocation, gateDurationHHMM } from "@/lib/gate-record-flags";
import { GateTrafficRecord } from "@/components/gate-traffic-record";
import { GateVisitActions } from "@/components/gate-visit-actions";
import { Link } from "wouter";
import SphereBackButton from "@/components/sphere-back-button";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { changeOverRequest } from "@/lib/change-over-api";
import { gateReadWithOfflineFallback, isGateOffline, readGatePreviousRead, saveGateOfflineEntry, saveGatePreviousRead, type GateOfflineEntry } from "@/lib/gate-offline-store";
import { gateCheckInAttemptKey, readGateCheckInAttempt, startGateCheckInAttempt, saveGateCheckInAttempt, clearGateCheckInAttempt } from "@/lib/gate-check-in-attempt";
import { GateOfflineSaved, useGateOfflineEntries } from "@/components/gate-offline-saved";
import { Camera, Copy, History, LogIn, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  NATIONAL_PLATE_STATE_FALLBACK,
  PLATE_OCR_STATE_CONFIDENCE_THRESHOLD,
  normalizePlateState,
  orderPlateStates,
  parseSpokenPlateState,
  plateMatchKey,
  reconcileAutomatedPlateUpdate,
  type PlateStateCode,
} from "@workspace/plate-state";


import ContentPaneBackLink from "@/components/content-pane-back-link";
import BlueButton from "@/components/blue-button";
import { GateMemoryInput } from "@/components/gate-memory-input";
import { MAX_VISIT_NOTES_LENGTH, createSilentGateCheckIn, gateCheckInReview, gateCheckInDestinations, matchGateCheckInDestination, interpretGateSpeech, readGateVoiceDraft, registerGateVoiceForm, gateDraftMatches, notifyGateVoiceDraftChanged, waitForGateCapture, gateReviewReasons, plainGateError, type GateAreaTrafficResponse } from "@workspace/gate-booth";
import { PlateStatePicker } from "@/components/plate-state-picker";
import { BrandedSelect, WORK_HUB_BRANDED_FIELD_CLASS } from "@/components/work-hub/chrome";
import { Card, CardContent, CARD_INNER_TILE_CLASS } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { useNextSteps, usePageWorkflows } from "@/components/next-steps";
import { useGuidedTarget } from "@/components/guided-target";
import { gateCheckInTarget, gateGuideMatches, gateGuideScope } from "@/lib/gate-operational-helpers";
import { useGateLiveMonitor } from "@/hooks/use-gate-live-monitor";
import { FIELD_OPS_PAGE_CLASS } from "@/lib/field-ops-content-pane";
import {
  latestVisitForPlate,
} from "@/lib/gatekeeper-log-export";
import {
  pickDefaultGateHostKey,
  resolveAssignedGateSites,
  shouldApplyDefaultGateSite,
} from "@/lib/gate-default-site";
import {
  applyGateMemorySuggestion,
  draftsEqual,
  evaluateGateMemory,
  fillFromVisit,
  mergeGateFill,
  type GateEntryDraft,
  type GateMemoryField,
  type GateMemorySuggestion,
} from "@/lib/gate-entry-memory";
import { type GateAudioRecorder } from "@/lib/gate-audio-session";
import {
  matchGateCheckoutVisits,
  parseGateVoiceCommand,
} from "@/lib/gate-voice-entry";

const GATE_SELECT_CONTENT_CLASS = "border-2 border-[color:var(--brand-primary)] bg-[#303236] text-[#ececec]";
const GATE_LOG_RESUME_SUBJECT = "gate.log.resume";
const GATE_LOG_RESUME_AGE_MS = 30_000;
type GateLogResume = { siteId: number; stationId: string; traffic: GateAreaTrafficResponse };
const GATE_SELECT_ITEM_CLASS = "focus:bg-[var(--brand-primary)] focus:text-white data-[highlighted]:bg-[var(--brand-primary)] data-[highlighted]:text-white data-[state=checked]:bg-[var(--brand-primary)] data-[state=checked]:text-white";
const GATE_TALL_FIELD_CLASS = "min-h-20 w-full rounded-xl border-2 border-[color:var(--brand-primary)] bg-[#303236] px-3 py-2 text-sm text-[#ececec] outline-none focus:ring-0 focus:shadow-none";
import {
  applyGateAskVTurn,
  evaluateGateAskVTurn,
  type GateAskVDraftContext,
} from "@/lib/gate-askv-context";
import { type GateSpeechRecognition } from "@/lib/gate-speech-session";
import {
  consumePendingGateVoiceEntry,
  setGateVoiceListening,
  subscribeGateVoiceEntry,
} from "@/lib/gate-voice-launch";

import { formatPlateForDisplay } from "@/lib/plate-display";
import {
  listAllVisits,
  visitsApi,
  type SiteContext,
  type VisitorRow,
} from "@/lib/visits-api";
import {
  evaluateGpsFence,
  onSiteDwell,
  siteDisplayName,
  type GpsLockState,
} from "@workspace/gate-booth";

import { GateCoverageMap as GateSiteMap } from "@/components/gate-coverage-map";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
/** A check-in or check-out the server has not answered in this long is saved on this computer instead of being held. */
const GATE_SAVE_TIMEOUT_MS = 30_000;
const watchConnection = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => { window.removeEventListener("online", changed); window.removeEventListener("offline", changed); };
};

function evidenceUrl(path: string): string {
  return path.startsWith("/objects/") ? `${BASE}/api/storage${path}` : path;
}

type Coordinates = { latitude: number; longitude: number };
type Translate = (key: string) => string;
type PlateAutoFillField =
  | "firstName"
  | "lastName"
  | "company"
  | "purpose"
  | "expectedDuration";
type PlateAutoFillSnapshot = {
  matchKey: string;
  values: Partial<Record<PlateAutoFillField, string>>;
};
const PLATE_AUTO_FILL_FIELDS: PlateAutoFillField[] = [
  "firstName",
  "lastName",
  "company",
  "purpose",
  "expectedDuration",
];

function currentPosition(
  required: boolean,
  t: Translate,
): Promise<Coordinates | undefined> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      if (required) reject(new Error(t("gatekeeper.locationUnavailable")));
      else resolve(undefined);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      () =>
        required
          ? reject(new Error(t("gatekeeper.locationDenied")))
          : resolve(undefined),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}

async function uploadEvidence(file: File, t: Translate): Promise<string> {
  if (!file.type.startsWith("image/"))
    throw new Error(t("gatekeeper.selectImage"));
  if (file.size > 8 * 1024 * 1024)
    throw new Error(t("gatekeeper.photoTooLarge"));
  const request = await fetch(`${BASE}/api/storage/uploads/request-url`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: file.name || `gate-photo-${Date.now()}.jpg`,
      size: file.size,
      contentType: file.type || "image/jpeg",
    }),
  });
  if (!request.ok) throw new Error(t("gatekeeper.photoPrepareFailed"));
  const descriptor = (await request.json()) as {
    uploadURL: string;
    objectPath: string;
  };
  const uploadUrl = /^https?:\/\//i.test(descriptor.uploadURL)
    ? descriptor.uploadURL
    : `${BASE}${descriptor.uploadURL}`;
  const upload = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type || "image/jpeg" },
    body: file,
  });
  if (!upload.ok)
    throw new Error(
      upload.status === 413
        ? t("gatekeeper.photoTooLarge")
        : t("gatekeeper.photoUploadFailed"),
    );
  const finalize = await fetch(`${BASE}/api/storage/uploads/finalize`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      objectURL: descriptor.uploadURL,
      visibility: "private",
      purpose: "gate-evidence",
    }),
  });
  if (!finalize.ok) throw new Error(t("gatekeeper.photoFinalizeFailed"));
  return descriptor.objectPath;
}

async function deleteUnattachedEvidence(
  objectPath: string | null,
): Promise<void> {
  if (!objectPath) return;
  await fetch(`${BASE}/api/storage/uploads`, {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ objectPath }),
  }).catch(() => undefined);
}

export default function GatekeeperPage(){const {user}=useAuth();return <GateSurfaceNotices.Provider value={false}><GatekeeperWorkspace key={[user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId].join(":")}/></GateSurfaceNotices.Provider>;}
function GatekeeperWorkspace() {
  const iosGate = new URLSearchParams(window.location.search).get("gateDevice") === "ios";
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const sharedVoice = useAskVVoiceSession();
  const operatingContext=useGateOperatingContext();
  const brand = useBrand();
  const activityCardRef = useRef<HTMLDivElement>(null);
  const [sharedCardHeight, setSharedCardHeight] = useState<number>();
  const entryCardRef = useRef<HTMLDivElement>(null);
  const iconStyle = { color: brand.isOrgBranded ? brand.primary : "#f59e0b" };
  const queryClient = useQueryClient();
  const offlineEntries = useGateOfflineEntries(user);
  const [offlineStorageWarning, setOfflineStorageWarning] = useState(false);
  const plateInput = useRef<HTMLInputElement>(null);
  const vehicleInput = useRef<HTMLInputElement>(null);
  const appliedDefault = useRef(false);
  const plateAutoFillRef = useRef<PlateAutoFillSnapshot | null>(null);
  const [siteCode, setSiteCode] = useState("");
  const [confirmedCode, setConfirmedCode] = useState<string | null>(null);
  const [resolvedPrefillSiteId, setResolvedPrefillSiteId] = useState<number | null>(null);
  const [hostKey, setHostKey] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [company, setCompany] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [plateState, setPlateState] = useState<PlateStateCode | null>(null);
  const [plateStateError, setPlateStateError] = useState<string | null>(null);
  const [ocrStateNotice, setOcrStateNotice] = useState<{
    suggestedState: PlateStateCode;
    selectedState: PlateStateCode;
  } | null>(null);
  const [purpose, setPurpose] = useState("");
  const [entryCategory, setEntryCategory] = useState<"" | "visitor" | "routine_vendor_work" | "partner_admin" | "vendor_admin">("");
  const [notes, setNotes] = useState("");
  const [presenceView, setPresenceView] = useState<"active" | "departures">("active");
  const [onSiteSearch, setOnSiteSearch] = useState("");
  const [logSearchOpen, setLogSearchOpen] = useState(false);
  const [visibleCard, setVisibleCard] = useState<"entry" | "activity">("entry");
  const [panelFullscreen, setPanelFullscreen] = useState(false);
  const [siteLogOpen, setSiteLogOpen] = useState(false);
  const [shiftHistoryOpen, setShiftHistoryOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [siteActivityOpen, setSiteActivityOpen] = useState(false);
  const [handoffRequest, setHandoffRequest] = useState(0);
  const [watchControlsTarget, setWatchControlsTarget] = useState<HTMLDivElement | null>(null);
  const handoffChanged = useCallback((open: boolean) => { setHandoffOpen(open); if (open) { setSiteActivityOpen(false); setSiteLogOpen(false); setShiftHistoryOpen(false); } }, []);
  const [watchOnDuty, setWatchOnDuty] = useState(false);
  const logHeader = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!logSearchOpen) return;
    const outside = (event: PointerEvent) => {
      if (!logHeader.current?.contains(event.target as Node)) setLogSearchOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLogSearchOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [logSearchOpen]);
  const entryRevision = useRef(0);
  const silentEntry = useRef(false);
  const [detailVisitId, setDetailVisitId] = useState<number | null>(null);
  const [detailRun, setDetailRun] = useState<{ id: string; siteId: number } | null>(null);
  const [captureImages, setCaptureImages] = useState<GateCapture["images"]>([]);
  const captureOriginal = useRef<string | null>(null);
  const [duration, setDuration] = useState("");
  const [gps, setGps] = useState<GpsLockState>("searching");
  const [origin, setOrigin] = useState<Coordinates | null>(null);
  const [platePhotoUrl, setPlatePhotoUrl] = useState<string | null>(null);
  const [vehiclePhotoUrl, setVehiclePhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceTranscribing, setVoiceTranscribing] = useState(false);
  const [voiceCheckInPending, setVoiceCheckInPending] = useState(false);
  const [voiceCheckoutMatches, setVoiceCheckoutMatches] = useState<VisitorRow[]>([]);
  useEffect(() => {
    const saved = (event: Event) => {
      if ((event as CustomEvent<{ name?: string }>).detail?.name === "confirm_visitor_check_out") setVoiceCheckoutMatches([]);
    };
    window.addEventListener("askv:data-changed", saved);
    return () => window.removeEventListener("askv:data-changed", saved);
  }, []);
  const [voiceResponse, setVoiceResponse] = useState<{
    messageKey: string;
    params?: Record<string, string>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeMemoryField, setActiveMemoryField] =
    useState<GateMemoryField | null>(null);
  const [memoryDeleting, setMemoryDeleting] = useState(false);
  const [plateOcrStatus, setPlateOcrStatus] = useState<
    "idle" | "reading" | "read" | "unreadable"
  >("idle");
  const [recognition, setRecognition] = useState<GateRecognition | null>(null);
  const [recognitionPreview, setRecognitionPreview] = useState<string | null>(null);
  const recognitionSequence = useRef(0);
  useEffect(() => () => { if (recognitionPreview) URL.revokeObjectURL(recognitionPreview); }, [recognitionPreview]);
  const [ocrPlate, setOcrPlate] = useState<string | null>(null);
  const displayPlate = (
    state: string | null | undefined,
    plate: string | null | undefined,
  ) =>
    formatPlateForDisplay(state, plate, t("gatekeeper.plateStateUnconfirmed"));

  useEffect(() => {
    const card = entryCardRef.current;
    if (!card) return;
    const measure = () => {
      const height = card.getBoundingClientRect().height;
      if (height > 0 && !panelFullscreen && !card.closest("[hidden], [inert]")) setSharedCardHeight(height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, [panelFullscreen]);

  const [gateLocationId, setGateLocationId] = useState("");
  const rememberedGate = useGateSelection(user);
  const [gateLogResume, setGateLogResume] = useState<GateLogResume>();
  useEffect(() => {
    if (iosGate || !user?.userId || user.offlineOnly) return;
    let current = true;
    void readGatePreviousRead<GateLogResume>(user, GATE_LOG_RESUME_SUBJECT, GATE_LOG_RESUME_AGE_MS).then(saved => {
      if (current) setGateLogResume(saved);
    });
    return () => { current = false; };
  }, [iosGate, user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.offlineOnly]);
  // No connection: these answer with what this computer last read, so the Gate opens and keeps recording.
  const offlineRead = <T,>(subject: string, read: () => Promise<T>) => user ? gateReadWithOfflineFallback(user, subject, read) : read();
  const assigned = useQuery({
    staleTime: 30_000,
    queryKey: ["gatekeeper-assigned-sites", user?.userId, user?.activeMembershipId, user?.vendorId],
    queryFn: () =>
      resolveAssignedGateSites({
        vendorId: user?.vendorId ?? null,
        // The kept copy answers the server read itself: the resolver turns any failure into an empty list.
        listAssigned: () => offlineRead("gate.sites", () => visitsApi.listAssignedGateSites()),
        getSiteContext: (code) => visitsApi.getSiteContext(code),
      }),
    networkMode: "always",
    retry: false,
  });
  const site = useQuery<SiteContext>({
    staleTime: 30_000,
    queryKey: ["gatekeeper-site-context", user?.userId, user?.activeMembershipId, confirmedCode],
    queryFn: () => offlineRead(`gate.site:${confirmedCode!}`, () => visitsApi.getSiteContext(confirmedCode!)),
    networkMode: "always",
    enabled: Boolean(user) && !!confirmedCode,
    retry: false,
  });
  const assignedTrafficSiteId = confirmedCode
    ? assigned.data?.sites.find(row => row.siteCode === confirmedCode)?.id
    : Number(rememberedGate?.siteId) || undefined;
  const trafficSiteId = site.data?.site.id ?? (!iosGate && !site.isError ? resolvedPrefillSiteId ?? assignedTrafficSiteId : undefined);
  const gateLocations = useQuery({
    staleTime: 30_000,
    queryKey: ["gate-visit-locations", user?.userId, user?.activeMembershipId, user?.vendorId, trafficSiteId],
    queryFn: () => offlineRead(`gate.stations:${trafficSiteId}`, () => changeOverRequest<{ stations: { id: string; name: string; latitude?: number | null; longitude?: number | null; geofenceRadiusM?: number }[] }>(`/stations?siteId=${trafficSiteId}`)),
    networkMode: "always",
    enabled: Boolean(user) && !!trafficSiteId,
    retry: false,
  });
  const gateOpened = Boolean(site.data);
  useEffect(() => {
    if (!gateOpened) return;
    let current = true;
    // No connection: nothing can be kept now, but the warning about this browser's storage still applies.
    if (user?.offlineOnly || !navigator.onLine) void Promise.resolve(navigator.storage?.persisted?.()).then(safe => { if (current) setOfflineStorageWarning(safe === false); }).catch(() => undefined);
    return () => { current = false; };
  }, [gateOpened, user?.offlineOnly]);
  const selectedGateLocation = gateLocations.data?.stations.find(gate => gate.id === gateLocationId) ?? (gateLocations.data?.stations.length === 1 ? gateLocations.data.stations[0] : undefined);
  const visits = useQuery({
    queryKey: ["gatekeeper-visits",user?.userId,user?.activeMembershipId,selectedGateLocation?.id],
    queryFn: () => offlineRead(`gate.visits:${selectedGateLocation!.id}`, () => visitsApi.list({ activeOnly: true, limit: 1000,gateStationId:selectedGateLocation?.id })),
    networkMode: "always",
    enabled:Boolean(user) && !!selectedGateLocation?.id,
    refetchInterval: 30000,
    retry: false,
  });
  const recentVisits = useQuery({
    queryKey: ["gatekeeper-recent-visits",user?.userId,user?.activeMembershipId,selectedGateLocation?.id],
    queryFn: () => offlineRead(`gate.recent:${selectedGateLocation!.id}`,()=>listAllVisits({gateStationId:selectedGateLocation?.id})),
    enabled:Boolean(user) && !!selectedGateLocation?.id,
    retry: false,
  });
  useGateCachedRead("gate.sites",["gatekeeper-assigned-sites",user?.userId,user?.activeMembershipId,user?.vendorId]);
  useGateCachedRead(confirmedCode?`gate.site:${confirmedCode}`:null,["gatekeeper-site-context",user?.userId,user?.activeMembershipId,confirmedCode]);
  useGateCachedRead(trafficSiteId?`gate.stations:${trafficSiteId}`:null,["gate-visit-locations",user?.userId,user?.activeMembershipId,user?.vendorId,trafficSiteId]);
  useGateCachedRead(selectedGateLocation?`gate.visits:${selectedGateLocation.id}`:null,["gatekeeper-visits",user?.userId,user?.activeMembershipId,selectedGateLocation?.id]);
  useGateCachedRead(selectedGateLocation?`gate.recent:${selectedGateLocation.id}`:null,["gatekeeper-recent-visits",user?.userId,user?.activeMembershipId,selectedGateLocation?.id]);
  const [areaDestination, setAreaDestination] = useState<{ stationId?: string; id?: string; spoken?: string } | null>(null);
  const areaDestinationRef = useRef(areaDestination);
  // Start the visit list as soon as the current site and station are known, without waiting for entry-form details.
  const rememberedTrafficStation = !iosGate && !resolvedPrefillSiteId && gateLocations.isPending && String(trafficSiteId) === rememberedGate?.siteId
    ? rememberedGate?.stationId
    : undefined;
  const trafficStationId = selectedGateLocation?.id || rememberedTrafficStation || "";
  // A recent, encrypted snapshot is read-only until the server confirms this gate again.
  const preview = !iosGate && !user?.offlineOnly && gateLogResume && !resolvedPrefillSiteId && !site.isError &&
    !operatingContext.isError && (!trafficSiteId || trafficSiteId === gateLogResume.siteId) &&
    (!trafficStationId || trafficStationId === gateLogResume.stationId) &&
    (!rememberedGate || (rememberedGate.siteId === String(gateLogResume.siteId) && rememberedGate.stationId === gateLogResume.stationId)) &&
    (!operatingContext.isSuccess || (operatingContext.operating?.siteId === gateLogResume.siteId && operatingContext.operating?.stationId === gateLogResume.stationId))
    ? gateLogResume : undefined;
  const activitySiteId = trafficSiteId ?? preview?.siteId;
  const activityStationId = trafficStationId || preview?.stationId || "";
  const areaTraffic = useGateAreaTraffic(activitySiteId, activityStationId);
  const showingVisitPreview = Boolean(preview && areaTraffic.isPending &&
    preview.traffic.gates.some(gate => gate.topology?.area || gate.topology?.destinations?.length));
  useEffect(() => {
    if (!user?.userId || !gateLogResume) return;
    const status = (areaTraffic.error as { status?: number } | null)?.status;
    const operatingGateChanged = operatingContext.isSuccess &&
      (operatingContext.operating?.siteId !== gateLogResume.siteId || operatingContext.operating?.stationId !== gateLogResume.stationId);
    if (!operatingGateChanged && status !== 401 && status !== 403 && status !== 404) return;
    setGateLogResume(undefined);
    void saveGatePreviousRead(user, GATE_LOG_RESUME_SUBJECT, null, 0).catch(() => undefined);
  }, [user, gateLogResume, areaTraffic.error, operatingContext.isSuccess, operatingContext.operating?.siteId, operatingContext.operating?.stationId]);
  useEffect(() => {
    if (iosGate || !user?.userId || user.offlineOnly || !areaTraffic.isSuccess || !trafficSiteId || !trafficStationId ||
      operatingContext.operating?.siteId !== trafficSiteId || operatingContext.operating?.stationId !== trafficStationId) return;
    const { gates, visits, canManage } = areaTraffic.data;
    void saveGatePreviousRead<GateLogResume>(user, GATE_LOG_RESUME_SUBJECT, {
      siteId: trafficSiteId, stationId: trafficStationId, traffic: { gates, visits, canManage, movementGateIds: [] },
    }, areaTraffic.dataUpdatedAt).catch(() => undefined);
  }, [iosGate, user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.offlineOnly,
    trafficSiteId, trafficStationId, operatingContext.operating?.siteId, operatingContext.operating?.stationId,
    areaTraffic.data, areaTraffic.isSuccess, areaTraffic.dataUpdatedAt]);
  const hasSecureAreas = areaTraffic.data?.gates.some(g => g.topology?.area||g.topology?.destinations?.length) ?? false;
  // Area movements need the server. With no connection the plain on-site list takes over, so a site check-out is still recorded.
  const connected = useSyncExternalStore(watchConnection, () => navigator.onLine);
  // Opened with no connection, the areas were never read: the plain list stands alone then too.
  const areaOffline = (hasSecureAreas || !areaTraffic.data) && (!connected || (areaTraffic.isError && isGateOffline(areaTraffic.error)));
  const linkedGates = useLinkedGates(site.data?.site.id);
  const sharedSiteIds = linkedGates.data?.siteIds ?? (site.data?.site.id ? [site.data.site.id] : []);
  const departures = useQuery({
    queryKey: ["gatekeeper-departures", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, sharedSiteIds,selectedGateLocation?.id],
    queryFn: async () => (await Promise.all(sharedSiteIds.map(siteLocationId => listAllVisits({ siteLocationId,gateStationId:selectedGateLocation?.id, from: gateHistoryFromIso(), overlap: true })))).flat(),
    enabled: Boolean(site.data?.site.id&&selectedGateLocation) && !hasSecureAreas &&
      (iosGate || areaTraffic.isSuccess || areaTraffic.isError),
    refetchInterval: 30000,
    retry: false,
  });
  const allRecentDepartures = useMemo(() => (departures.data ?? []).filter(row => sharedSiteIds.includes(row.siteLocationId) && Boolean(row.checkOutTime)).sort((a,b) => Date.parse(b.checkOutTime!) - Date.parse(a.checkOutTime!)), [departures.data, sharedSiteIds.join(",")]);
  const recentDepartures = allRecentDepartures.slice(0, 100);
  useEffect(() => {
    setDetailVisitId(null);
    setDetailRun(null);
    areaDestinationRef.current = null;
    setAreaDestination(null);
  }, [site.data?.site.id, user?.activeMembershipId]);
  useEffect(() => {
    const bridge = (window as unknown as { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
    if ((!bridge && window.parent === window) || !site.data || !selectedGateLocation || !visits.isSuccess || visits.isError) return;
    const message = { type: "gate-offline-context", userId: user?.userId,
      snapshot: { siteId: site.data.site.id, siteName: site.data.site.name,
        stationId: selectedGateLocation.id, stationName: selectedGateLocation.name,
        capturedAt: visits.dataUpdatedAt,
        visits: visits.data.filter(row => row.siteLocationId === site.data!.site.id).map(row => ({
          id: row.id, siteLocationId: row.siteLocationId, firstName: row.firstName, lastName: row.lastName,
          company: row.company, vehiclePlate: row.vehiclePlate, plateState: row.plateState,
          checkInTime: row.checkInTime, checkOutTime: row.checkOutTime,
        })),
      } };
    if (bridge) bridge.postMessage(JSON.stringify(message));
    else if (document.referrer) {
      const parentOrigin = new URL(document.referrer).origin;
      if (parentOrigin === window.location.origin || (import.meta.env.DEV && new URL(parentOrigin).hostname === "localhost")) window.parent.postMessage(message, parentOrigin);
    }
  }, [site.data, selectedGateLocation?.id, visits.data, visits.dataUpdatedAt, visits.isSuccess, visits.isError, user?.userId]);

  const selectedPhysicalGate = areaTraffic.data?.gates.find(g=>g.id===selectedGateLocation?.id);
  const helper = useNextSteps();
  const guideContext = { siteId: site.data?.site.id, stationId: selectedGateLocation?.id, siteName: site.data?.site.name, stationName: selectedGateLocation?.name };
  const innerGate = Boolean(selectedPhysicalGate?.topology?.area);
  const canRecordMovements = Boolean(selectedGateLocation && areaTraffic.data?.movementGateIds?.includes(selectedGateLocation.id));
  usePageWorkflows([
    ...(!innerGate ? ["gate-vehicle-check-in"] as const : []),
    "gate-vehicle-check-out",
    "gate-map-and-log",
    ...(user?.role === "admin" || user?.availableMemberships?.some(membership => membership.id === user.activeMembershipId && membership.role === "admin") ? ["gate-station-management"] as const : []),
    ...(hasSecureAreas && canRecordMovements
      ? innerGate ? ["gate-inner-arrival", "gate-return-to-inner"] as const : ["gate-early-turnaround"] as const
      : []),
  ], guideContext, Boolean(user?.vendorId));
  const siteComVoiceRef = useRef(sharedVoice.assistant);
  siteComVoiceRef.current = sharedVoice.assistant;
  const registerSiteComHelp = helper?.registerPageHelp;
  useEffect(() => {
    if (!registerSiteComHelp || !user?.vendorId) return;
    const admin = user.role === "admin" || Boolean(user.availableMemberships?.some(m => m.id === user.activeMembershipId && m.role === "admin"));
    return registerSiteComHelp("sitecom-tools", siteComWorkflows(admin, false).map(workflow => ({...workflow, start: () => {
      window.dispatchEvent(new CustomEvent("askv:open-panel"));
      void siteComVoiceRef.current?.send(workflow.prompt);
    }})));
  }, [registerSiteComHelp, user?.userId, user?.activeMembershipId, user?.vendorId, user?.vendorRole, user?.role]);
  const entryScope = gateGuideScope("entry", guideContext);
  const entryTarget = gateCheckInTarget({ firstName, lastName, company, plateState, plate: vehiclePlate, gateReady: Boolean(site.data && selectedGateLocation), online: navigator.onLine, busy });
  const entryGuide = gateGuideMatches(helper?.selected, "gate-vehicle-check-in", guideContext);
  const movementHelper = (["gate-inner-arrival", "gate-vehicle-check-out", "gate-early-turnaround", "gate-return-to-inner"] as const).find(key => gateGuideMatches(helper?.selected, key, guideContext));
  useEffect(() => {
    if (entryGuide) setVisibleCard("entry");
    else if (movementHelper || gateGuideMatches(helper?.selected, "gate-map-and-log", guideContext)) setVisibleCard("activity");
  }, [entryGuide, movementHelper, helper?.selected]);
  useGuidedTarget(entryTarget && { ...entryTarget, scopeId: entryScope }, entryGuide, 25);
  const guidedDeparture = movementHelper === "gate-vehicle-check-out" &&
    gateActivityVisits(areaTraffic.data, selectedGateLocation?.id, "checked_out").some(visit =>
      !visit.checkOutTime && (helper?.selected?.context?.vehicleId == null || String(helper.selected.context.vehicleId) === String(visit.id)));
  const guidedView = guidedDeparture ? "departures" : "active";
  useGuidedTarget({ scopeId: entryScope, targetId: `tab-${guidedView}`, prompt: `Open ${guidedDeparture ? "Checked Out" : "Checked In"} at this saved gate, then choose the actual vehicle record to guide.` }, Boolean(movementHelper && presenceView !== guidedView && navigator.onLine), 20);
  useGuidedTarget({ scopeId: entryScope, targetId: "open-log", prompt: "Open the saved Gate Log to inspect the selected site's actual recorded arrivals, departures and movements." }, gateGuideMatches(helper?.selected, "gate-map-and-log", guideContext), 20);
  const checkInDestinations = gateCheckInDestinations(site.data ? areaTraffic.data?.gates ?? [] : [], selectedGateLocation?.id);
  const destinationContext = useRef({ stationId: selectedGateLocation?.id, choices: checkInDestinations });
  destinationContext.current = { stationId: selectedGateLocation?.id, choices: checkInDestinations };
  const setCheckInDestination = (value: { id?: string; spoken?: string } | null) => {
    const selection = value ? { ...value, stationId: destinationContext.current.stationId } : null;
    areaDestinationRef.current = selection;
    setAreaDestination(selection);
  };
  const readCheckInDestination = (selection = areaDestinationRef.current) => {
    const { stationId, choices } = destinationContext.current;
    if (!selection || selection.stationId !== stationId) return {};
    const match = selection.id ? choices.find(item => item.id === selection.id)
      : selection.spoken ? matchGateCheckInDestination(selection.spoken, choices) : undefined;
    return {
      destinationId: match?.id,
      destinationName: match?.name ?? selection.spoken,
      destinationNeedsReview: !match,
    };
  };
  useEffect(() => {
    const selected = areaDestinationRef.current;
    if (selected && selected.stationId !== selectedGateLocation?.id) setCheckInDestination(null);
  }, [selectedGateLocation?.id]);
  const selectedDestination = readCheckInDestination(areaDestination);
  const destinationNotice = t("gatekeeper.unmatchedSpokenDestination", { defaultValue: "No matching secure destination. The stated destination will save in Notes." });
  const expectedAreaArrivals = innerGate && selectedGateLocation ? (areaTraffic.data?.visits??[]).filter(v=>isPendingInnerArrival(v, selectedGateLocation.id)).length : 0;

  const gateLocationOptionsRef = useRef(gateLocations.data?.stations ?? []);
  gateLocationOptionsRef.current = gateLocations.data?.stations ?? [];
  const preferredPlateStates = useQuery({
    queryKey: ["preferred-plate-states", site.data?.site.id, confirmedCode],
    queryFn: () =>
      visitsApi.listPreferredPlateStates(site.data!.site.id, confirmedCode!),
    enabled: Boolean(site.data?.site.id && confirmedCode),
    retry: false,
  });
  const orderedStatePreferences = [
    "OK",
    ...(preferredPlateStates.data?.preferred ?? NATIONAL_PLATE_STATE_FALLBACK),
  ];
  const selectPlateState = (stateCode: PlateStateCode) => {
    setPlateState(stateCode);
    setPlateStateError(null);
    setOcrStateNotice((notice) =>
      notice ? { ...notice, selectedState: stateCode } : null,
    );
  };
  const activeVisits = visits.data ?? [];
  const live = useGateLiveMonitor({
    enabled: Boolean(user&&selectedGateLocation),
    gateStationId:selectedGateLocation?.id,
    siteLocationId: site.data?.site.id ?? null,
    visits: (visits.data ?? []).map((visit) => ({
      id: visit.id,
      firstName: visit.firstName,
      lastName: visit.lastName,
      company: visit.company,
      vehiclePlate: visit.vehiclePlate,
      plateState: visit.plateState,
      platePhotoUrl: visit.platePhotoUrl,
      siteName: visit.siteName,
      siteLocationId: visit.siteLocationId,
    })),
    queryKey: ["gatekeeper-visits"],
  });
  const previousPlateVisit = useMemo(
    () =>
      plateState
        ? latestVisitForPlate(recentVisits.data ?? [], plateState, vehiclePlate)
        : null,
    [plateState, vehiclePlate, recentVisits.data],
  );
  const entryDraft = useMemo<GateEntryDraft>(
    () => ({
      firstName,
      lastName,
      company,
      vehiclePlate,
      plateState,
      purpose,
      notes,
      expectedDuration: duration,
    }),
    [company, duration, firstName, lastName, notes, plateState, purpose, vehiclePlate],
  );
  const entryDraftRef = useRef(entryDraft);
  const gateDictation = useRef(createSilentGateCheckIn({ normalizePlateState, parseSpokenPlateState }));
  const checkoutVoiceRef = useRef<(id: number) => Promise<void>>(async () => {});
  const resetVoiceDraftRef = useRef<() => void>(() => {});
  const gateSaveInFlightRef = useRef(false);
  const submitGateRef = useRef<((requireReadback?: boolean) => Promise<boolean>) | null>(null);
  // Why the last check-in was not saved, so AskV can say it aloud.
  const gateSubmitFailureRef = useRef("");
  const gateSavedFlagsRef = useRef<string[]>([]);
  const gateSavedVisitRef = useRef<number | null>(null);
  const gateSavedAttemptRef = useRef<string | null>(null);
  const activeVisitsRef = useRef(activeVisits);
  const translateRef = useRef(t);
  entryDraftRef.current = entryDraft;
  activeVisitsRef.current = activeVisits;
  translateRef.current = t;
  const memory = useMemo(
    () =>
      evaluateGateMemory({
        visits: recentVisits.data ?? [],
        draft: entryDraft,
        activeField: activeMemoryField,
        isDeleting: memoryDeleting,
      }),
    [activeMemoryField, entryDraft, memoryDeleting, recentVisits.data],
  );
  const displayMemorySuggestions = memory.suggestions.map((suggestion) => {
    const rawPlate = suggestion.visit.vehiclePlate?.trim();
    const displayedPlate = displayPlate(suggestion.visit.plateState, rawPlate);
    if (!rawPlate || !displayedPlate) return suggestion;
    return {
      ...suggestion,
      label:
        activeMemoryField === "vehiclePlate"
          ? displayedPlate
          : suggestion.label,
      detail:
        activeMemoryField === "vehiclePlate"
          ? suggestion.detail
          : suggestion.detail.replace(rawPlate, displayedPlate),
    };
  });

  const applyEntryDraft = (next: GateEntryDraft) => {
    entryDraftRef.current = next;
    setFirstName(next.firstName);
    setLastName(next.lastName);
    setCompany(next.company);
    setVehiclePlate(next.vehiclePlate.toUpperCase());
    setPlateState(next.plateState);
    setPurpose(next.purpose);
    if (next.notes != null) setNotes(next.notes);
    if (next.expectedDuration) setDuration(next.expectedDuration);
  };
  const forgetPlateAutoFill = (field: PlateAutoFillField) => {
    const snapshot = plateAutoFillRef.current;
    if (!snapshot) return;
    delete snapshot.values[field];
    if (Object.keys(snapshot.values).length === 0)
      plateAutoFillRef.current = null;
  };
  const applyEntryDraftRef = useRef(applyEntryDraft);
  applyEntryDraftRef.current = applyEntryDraft;
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId?: string; mode?: string; values?: Record<string, unknown>; matches?: Array<{ id?: unknown }>; missing?: unknown[] }>).detail;
      if (!detail) return;
      const values = detail.values ?? {};
      if (typeof values.siteLocationId === "number" && Number.isSafeInteger(values.siteLocationId)) {
        setResolvedPrefillSiteId(values.siteLocationId);
      }
      if (typeof values.gateStationId === "string" && gateLocationOptionsRef.current.some((gate) => gate.id === values.gateStationId)) {
        setGateLocationId(values.gateStationId);
      }
      const requestedHostKey = values.hostType === "partner" && typeof values.hostPartnerId === "number"
        ? `partner:${values.hostPartnerId}`
        : values.hostType === "vendor" && typeof values.hostVendorId === "number"
          ? `vendor:${values.hostVendorId}`
          : null;
      if (requestedHostKey && gateHostOptionsRef.current.some((host) => host.key === requestedHostKey)) {
        setHostKey(requestedHostKey);
      }
      if (["visitor", "routine_vendor_work", "partner_admin", "vendor_admin"].includes(String(values.entryCategory ?? ""))) {
        setEntryCategory(values.entryCategory as typeof entryCategory);
      }
      const current = entryDraftRef.current;
      const next: GateEntryDraft = {
        ...current,
        ...(typeof values.firstName === "string" ? { firstName: values.firstName } : {}),
        ...(typeof values.lastName === "string" ? { lastName: values.lastName } : {}),
        ...(typeof values.company === "string" ? { company: values.company } : {}),
        ...(typeof values.vehiclePlate === "string" ? { vehiclePlate: values.vehiclePlate.toUpperCase() } : {}),
        ...(typeof values.plateState === "string" ? { plateState: normalizePlateState(values.plateState) } : {}),
        purpose: "", expectedDuration: "",
        notes: checkInNotes(current.notes,typeof values.notes === "string"?values.notes:undefined,typeof values.purpose === "string"?values.purpose:undefined,typeof values.expectedDurationMinutes === "number"?`Expected stay: ${values.expectedDurationMinutes} minutes`:undefined),
      };
      entryDraftRef.current = next;
      applyEntryDraftRef.current(next);
      if (detail.mode === "check-out") {
        setVisibleCard("activity");
        setPresenceView("active");
        const ids = new Set((detail.matches ?? []).map((match) => Number(match.id)).filter(Number.isSafeInteger));
        setVoiceCheckInPending(false);
        setVoiceCheckoutMatches(activeVisitsRef.current.filter((visit) => ids.has(visit.id)));
      } else {
        setVisibleCard("entry");
        setVoiceCheckoutMatches([]);
        setVoiceCheckInPending((detail.missing ?? []).length === 0);
      }
      setError(null);
      if (typeof detail.requestId === "string") {
        const requestId=detail.requestId;
        queueMicrotask(()=>window.dispatchEvent(new CustomEvent("askv:gate-prefill-result",{detail:{requestId}})));
      }
    };
    window.addEventListener("askv:gate-prefill", listener);
    return () => window.removeEventListener("askv:gate-prefill", listener);
  }, []);
  const gateAskVContextRef = useRef<GateAskVDraftContext>({
    selectedSite: null,
    draft: {
      firstName: "",
      lastName: "",
      company: "",
      vehiclePlate: "",
      plateState: null,
      purpose: "",
      notes: "",
      expectedDurationMinutes: null,
    },
    selectedHost: null,
    authorizedHosts: [],
  });
  const gateAskVContextEpochRef = useRef(0);
  const gateAskVCaptureContextEpochRef = useRef(0);
  const gateVoiceCaptureIdRef = useRef(0);
  const gateHostOptionsRef = useRef<
    Array<{ key: string; label: string; type: "partner" | "vendor" }>
  >([]);
  const lastVoiceTurnRef = useRef("");
  const processVoiceTranscriptRef = useRef<
    (transcript: string, contextEpoch?: number, deliveryId?: string) => void
  >(
    () => undefined,
  );
  processVoiceTranscriptRef.current = (
    transcript,
    contextEpoch = gateAskVContextEpochRef.current,
    deliveryId = `capture:${gateVoiceCaptureIdRef.current}`,
  ) => {
    const turnKey = `${deliveryId}:\0${transcript.trim().toLocaleLowerCase()}`;
    if (lastVoiceTurnRef.current === turnKey) return;
    lastVoiceTurnRef.current = turnKey;
    if (contextEpoch === gateAskVContextEpochRef.current && !gateSaveInFlightRef.current && gateDictation.current.hear({ path: "/gate", gateDraft: readGateVoiceDraft() }, transcript)) return;
    const localTurn = applyGateAskVTurn(
      evaluateGateAskVTurn(transcript, gateAskVContextRef.current, contextEpoch),
      gateAskVContextEpochRef.current,
    );
    if (localTurn.kind === "stale") {
      setVoiceResponse({ messageKey: "gatekeeper.askvContextChanged" });
      return;
    }
    if (localTurn.kind !== "unhandled") {
      if (localTurn.kind === "host-selection") {
        const matchingHost = gateHostOptionsRef.current.filter(
          (host) =>
            host.label === localTurn.host.label &&
            host.type === localTurn.host.type,
        );
        if (matchingHost.length !== 1) {
          setVoiceResponse({ messageKey: "gatekeeper.askvContextChanged" });
          return;
        }
        setHostKey(matchingHost[0].key);
      }
      setVoiceResponse({
        messageKey: localTurn.messageKey,
        params: localTurn.params,
      });
      setVoiceCheckInPending(false);
      setVoiceCheckoutMatches([]);
      setError(null);
      return;
    }
    setVoiceResponse(null);
    if (gateSaveInFlightRef.current) return;
    const speech = interpretGateSpeech(transcript);
    if (speech.reset) resetVoiceDraftRef.current();
    if (speech.action === "cancel") { setError(null); return; }
    const command = parseGateVoiceCommand(transcript);
    if (command.intent !== "check-out") {
      gateDictation.current.hear({ path: "/gate", gateDraft: readGateVoiceDraft() }, `check in ${speech.text}`);
      return;
    }
    const fill = command.fill;
    if (Object.keys(fill).length === 0 && !speech.submit) {
      setError(translateRef.current("gatekeeper.voiceNotUnderstood"));
      return;
    }
    const currentDraft = entryDraftRef.current;
    const automatedPlate = reconcileAutomatedPlateUpdate({
      currentPlate: currentDraft.vehiclePlate,
      currentState: currentDraft.plateState,
      automatedPlate: fill.vehiclePlate,
      automatedState: fill.plateState,
    });
    const nextDraft: GateEntryDraft = {
      ...currentDraft,
      ...fill,
      vehiclePlate: automatedPlate.vehiclePlate ?? "",
      plateState: automatedPlate.plateState,
    };
    entryDraftRef.current = nextDraft;
    applyEntryDraftRef.current(nextDraft);
    setPlateStateError(null);
    setOcrStateNotice(null);
    plateAutoFillRef.current = null;
    const matches = matchGateCheckoutVisits(activeVisitsRef.current, nextDraft).filter(
      (visit) => !fill.plateState || normalizePlateState(visit.plateState) === fill.plateState,
    );
    setVoiceCheckInPending(false);
    setVoiceCheckoutMatches(matches);
    setError(matches.length ? null : translateRef.current("gatekeeper.voiceNoCheckoutMatch"));
    if (speech.submit && matches.length === 1) void checkoutVoiceRef.current(matches[0].id);
  };
  const onMemoryFieldChange = (field: GateMemoryField, value: string) => {
    const nextValue = field === "vehiclePlate" ? value.toUpperCase() : value;
    if (field !== "vehiclePlate") forgetPlateAutoFill(field);
    setMemoryDeleting(nextValue.length < entryDraft[field].length);
    setActiveMemoryField(field);
    if (field === "firstName") setFirstName(nextValue);
    else if (field === "lastName") setLastName(nextValue);
    else if (field === "company") setCompany(nextValue);
    else setVehiclePlate(nextValue);
  };
  const onMemoryPick = (suggestion: GateMemorySuggestion) => {
    plateAutoFillRef.current = null;
    setMemoryDeleting(false);
    applyEntryDraft(applyGateMemorySuggestion(entryDraft, suggestion, activeMemoryField));
    if (suggestion.mode === "company") setActiveMemoryField("firstName");
  };

  useEffect(() => {
    const launch = () => { void sharedVoice.toggleRecording(); };
    const unsubscribe = subscribeGateVoiceEntry(launch);
    if (consumePendingGateVoiceEntry()) launch();
    return unsubscribe;
  }, [sharedVoice.toggleRecording]);
  useEffect(() => { setVoiceListening(sharedVoice.recording); setGateVoiceListening(sharedVoice.recording); }, [sharedVoice.recording]);

  const hosts = useMemo(() => {
    if (!site.data) return [];
    return [
      ...(site.data.partner
        ? [
            {
              key: `partner:${site.data.partner.id}`,
              id: site.data.partner.id,
              type: "partner" as const,
              label: site.data.partner.name,
            },
          ]
        : []),
      ...site.data.vendors.map((vendor) => ({
        key: `vendor:${vendor.id}`,
        id: vendor.id,
        type: "vendor" as const,
        label: vendor.name,
      })),
    ];
  }, [site.data]);
  const selectedHost = hosts.find((host) => host.key === hostKey) ?? null;
  gateHostOptionsRef.current = hosts;
  gateAskVContextRef.current = {
    selectedSite: site.data
      ? { name: siteDisplayName(site.data.site), address: site.data.site.address }
      : null,
    draft: {
      firstName,
      lastName,
      company,
      vehiclePlate,
      plateState,
      purpose,
      notes,
      expectedDurationMinutes: /^\d+$/.test(duration) ? Number(duration) : null,
    },
    selectedHost: selectedHost
      ? { label: selectedHost.label, type: selectedHost.type }
      : null,
    authorizedHosts: hosts.map((host) => ({
      label: host.label,
      type: host.type,
    })),
  };
  useEffect(() => {
    gateAskVContextEpochRef.current += 1;
    lastVoiceTurnRef.current = "";
    setVoiceResponse(null);
  }, [
    confirmedCode,
    site.data?.site.name,
    user?.partnerId,
    user?.role,
    user?.userId,
    user?.vendorId,
  ]);
  useEffect(()=>{
    const saved=(event:Event)=>{const detail=(event as CustomEvent).detail;const actor=detail?.expectedActor;
      if(!actor||actor.userId!==user?.userId||actor.vendorId!==user?.vendorId||(actor.activeMembershipId??null)!==(user?.activeMembershipId??null)||!detail.site?.siteCode||typeof detail.stationId!=="string")return;
      const nextSite=detail.site;setSiteCode(nextSite.siteCode);setConfirmedCode(nextSite.siteCode);setResolvedPrefillSiteId(nextSite.id);setGateLocationId(detail.stationId);setVisibleCard("entry");saveGateSelection(user,nextSite.id,detail.stationId);
      void Promise.all(["gatekeeper-assigned-sites","gatekeeper-site-context","gate-site-gate-options","gate-locations","gate-coverage-map","gate-operating-context"].map(key=>queryClient.invalidateQueries({queryKey:[key]})));
      queueMicrotask(()=>window.dispatchEvent(new CustomEvent("askv:sitecom-startup-selected",{detail:{requestId:detail.requestId,ok:true}})));
    };
    window.addEventListener("askv:sitecom-startup-saved",saved);return()=>window.removeEventListener("askv:sitecom-startup-saved",saved);
  },[user?.userId,user?.vendorId,user?.activeMembershipId,queryClient]);
  const assignedSites = assigned.data?.sites ?? [];
  useEffect(() => {
    if (!iosGate) return;
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ siteId?: number; gateId?: string }>).detail;
      if (!Number.isSafeInteger(detail?.siteId) || typeof detail?.gateId !== "string") return;
      const nextSite = assignedSites.find(row => row.id === detail.siteId);
      if (!nextSite) return;
      setSiteCode(nextSite.siteCode); setConfirmedCode(nextSite.siteCode);
      setGateLocationId(detail.gateId);
      saveGateSelection(user, nextSite.id, detail.gateId);
      if (nextSite.siteCode !== confirmedCode) setHostKey("");
    };
    window.addEventListener("gate-native-entry-gate-selection", receive);
    return () => window.removeEventListener("gate-native-entry-gate-selection", receive);
  }, [iosGate, assignedSites, user, confirmedCode]);
  useEffect(() => {
    if (resolvedPrefillSiteId == null || assignedSites.length === 0) return;
    const resolvedSite = assignedSites.find((row) => row.id === resolvedPrefillSiteId);
    if (resolvedSite) {
      appliedDefault.current = true;
      setSiteCode(resolvedSite.siteCode);
      setConfirmedCode(resolvedSite.siteCode);
    }
    setResolvedPrefillSiteId(null);
  }, [assignedSites, resolvedPrefillSiteId]);
  useEffect(()=>{const chosen=assignedSites.find(row=>String(row.id)===rememberedGate?.siteId);if(chosen){setSiteCode(chosen.siteCode);setConfirmedCode(chosen.siteCode);setGateLocationId(rememberedGate?.stationId??"");}},[rememberedGate,assignedSites]);
  const entryLinkApplied = useRef(false);
  useEffect(() => {
    if (entryLinkApplied.current || iosGate || !assigned.isSuccess) return;
    const params = new URLSearchParams(window.location.search);
    const linkedSite = assignedSites.find(row => String(row.id) === params.get("siteId"));
    const linkedStation = params.get("stationId");
    if (!linkedSite || !linkedStation) { entryLinkApplied.current = true; return; }
    if (confirmedCode !== linkedSite.siteCode) {
      setSiteCode(linkedSite.siteCode); setConfirmedCode(linkedSite.siteCode); return;
    }
    if (!gateLocations.isSuccess || trafficSiteId !== linkedSite.id) return;
    entryLinkApplied.current = true;
    if (!gateLocations.data.stations.some(gate => gate.id === linkedStation)) return;
    setGateLocationId(linkedStation);
    saveGateSelection(user, linkedSite.id, linkedStation);
  }, [iosGate, assigned.isSuccess, assignedSites, confirmedCode, gateLocations.isSuccess, gateLocations.data, trafficSiteId, user]);
  const rememberedSite = assignedSites.find(row => String(row.id) === rememberedGate?.siteId);
  const defaultSiteCode = rememberedSite?.siteCode ?? assigned.data?.defaultSite?.siteCode ?? assignedSites[0]?.siteCode;
  const showPreviousBanner = Boolean(
    previousPlateVisit &&
    (!firstName.trim() ||
      !lastName.trim() ||
      firstName !== previousPlateVisit.firstName ||
      lastName !== previousPlateVisit.lastName),
  );

  useEffect(() => {
    if (appliedDefault.current) return;
    if (
      !shouldApplyDefaultGateSite({
        confirmedCode,
        typedCode: siteCode,
        defaultSiteCode,
      })
    )
      return;
    appliedDefault.current = true;
    setSiteCode(defaultSiteCode!);
    setConfirmedCode(defaultSiteCode!);
    if (rememberedSite) setGateLocationId(rememberedGate?.stationId ?? "");
    else if (rememberedGate) setError(t("gatekeeper.selectionUnavailable", { defaultValue: "Your previous gate is unavailable for this assignment. Verify the selected site before recording a crossing." }));
    setHostKey("");
  }, [confirmedCode, defaultSiteCode, siteCode]);

  useEffect(() => {
    if (hostKey || hosts.length === 0) return;
    const next = pickDefaultGateHostKey(hosts);
    if (next) setHostKey(next);
  }, [hostKey, hosts]);

  useEffect(() => {
    if (!user) return;
    if (!navigator.geolocation) {
      setGps("unavailable");
      return;
    }
    setGps("searching");
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        setGps("locked");
        setOrigin({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (error) => {
        setOrigin(null);
        setGps(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [user?.userId]);

  const fence = evaluateGpsFence({
    gps,
    origin,
    site: selectedGateLocation?.latitude != null && selectedGateLocation?.longitude != null
      ? {
          latitude: selectedGateLocation.latitude,
          longitude: selectedGateLocation.longitude,
          siteRadiusMeters: selectedGateLocation.geofenceRadiusM ?? 500,
        }
      : null,
  });
  const gpsStatus = fence.milesToSite == null ? "unavailable" : fence.insideFence ? "verified" : "mismatch";
  const gpsLabel = !selectedGateLocation ? t("gatekeeper.selectGateLocation")
    : gpsStatus === "verified" ? t("gatekeeper.gpsAtSelectedLocation")
    : gpsStatus === "mismatch" ? t("gatekeeper.gpsOutsideGeofence")
    : gps === "searching" ? t("gatekeeper.gpsSearching") : t("gatekeeper.gpsUnavailable");
  const gpsDetail = gps === "locked" && selectedGateLocation && fence.milesToSite == null
    ? t("gatekeeper.gpsGateUnconfigured")
    : fence.milesToSite != null ? t("gatekeeper.gpsDistanceEvidence", { miles: fence.milesToSite.toFixed(1), radius: fence.radiusMiles?.toFixed(1) })
    : t("gatekeeper.gpsRequiredToSubmit");
  // A visitor checked out on this computer with no connection has left, though the server does not know yet.
  const offlineExits = new Set(offlineEntries.filter(entry => entry.state === "pending" && entry.payload.direction === "exit").map(entry => entry.payload.originalVisitId));
  const allOnSiteVisits = activeVisits.filter(
    (visit) => sharedSiteIds.includes(visit.siteLocationId) && !visit.checkOutTime && visit.reconciliationState !== "confirmed_off_site" && visit.admissionStatus !== "pending" && !offlineExits.has(visit.id),
  );
  const onSiteVisits = allOnSiteVisits.slice(0, 100);
  const visitSearch = !iosGate ? onSiteSearch.trim() : "";
  const matchingDepartures = visitSearch
    ? allRecentDepartures.filter(visit => gateVisitMatchesSearch(visit, visitSearch)).slice(0, 100)
    : recentDepartures;
  const matchingOnSiteVisits = visitSearch
    ? allOnSiteVisits.filter(visit => gateVisitMatchesSearch(visit, visitSearch)).slice(0, 100)
    : onSiteVisits;
  const visitSearchLabel = i18n?.language?.startsWith("es") ? "Buscar por nombre, empresa o placa" : "Search by name, company, or plate";
  const fullScreenText = i18n.language.startsWith("es")
    ? panelFullscreen ? "Salir de pantalla completa" : "Pantalla completa"
    : panelFullscreen ? "Exit full screen" : "Full screen";
  const FullScreenIcon = panelFullscreen ? Minimize2 : Maximize2;
  const fullscreenControl = <button type="button" className="gate-presence-refresh"
    aria-label={fullScreenText} title={fullScreenText} aria-pressed={panelFullscreen}
    onClick={() => setPanelFullscreen(current => !current)}>
    <SphereBackButton size={33} backStyle overlay={<FullScreenIcon size={16.5} aria-hidden="true" />} />
  </button>;
  const activityScopeReady = Boolean(site.data && !site.isError && areaTraffic.isSuccess && (!hasSecureAreas || selectedGateLocation));
  const areaOnSite = gateActivityVisits(areaTraffic.data, selectedGateLocation?.id, "on_site");
  const areaDepartures = gateActivityVisits(areaTraffic.data, selectedGateLocation?.id, "checked_out");
  const expectedAreaDepartures = areaDepartures.filter(visit => !visit.checkOutTime).length;
  useEffect(() => {
    if (voiceCheckoutMatches.length && areaDepartures.some(row => !row.checkOutTime && voiceCheckoutMatches.some(match => match.id === row.id))) {
      setPresenceView("departures");
    }
  }, [voiceCheckoutMatches, areaTraffic.data, selectedGateLocation?.id]);
  const activityCounts = {
    active: activityScopeReady && (hasSecureAreas || visits.isSuccess)
      ? (hasSecureAreas ? areaOnSite.length : allOnSiteVisits.length)
      : null,
    departures: activityScopeReady && (hasSecureAreas || departures.isSuccess)
      ? (hasSecureAreas ? areaDepartures.filter(visit => visit.checkOutTime).length : allRecentDepartures.length)
      : null,
  };
  const activityAttention = useGateActivityAttention(
    JSON.stringify([user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, site.data?.site.id, selectedGateLocation?.id, [...sharedSiteIds].sort((a, b) => a - b)]),
    {
      arrivals: null,
      active: activityCounts.active == null ? null : hasSecureAreas
        ? areaOnSite.map(visit => gateActivityEventKey(visit, "on_site", selectedGateLocation?.id))
        : allOnSiteVisits.map(visit => `visit:${visit.id}`),
      departures: activityCounts.departures == null ? null : hasSecureAreas
        ? areaDepartures.map(visit => gateActivityEventKey(visit, "departures", selectedGateLocation?.id))
        : allRecentDepartures.map(visit => `visit:${visit.id}:${visit.checkOutTime}`),
    },
    visibleCard === "activity" ? presenceView : null,
  );

  const currentPlateMatchKey = plateMatchKey(plateState, vehiclePlate);
  useEffect(() => {
    const snapshot = plateAutoFillRef.current;
    if (!snapshot || snapshot.matchKey === currentPlateMatchKey) return;
    const next = { ...entryDraft };
    const replacement = previousPlateVisit
      ? fillFromVisit(previousPlateVisit)
      : null;
    const replacementValues: Partial<Record<PlateAutoFillField, string>> = {};
    for (const field of PLATE_AUTO_FILL_FIELDS) {
      const autoFilledValue = snapshot.values[field];
      if (autoFilledValue == null || entryDraft[field] !== autoFilledValue)
        continue;
      const replacementValue =
        replacement?.[field] || (field === "expectedDuration" ? "240" : "");
      next[field] = replacementValue;
      if (replacement?.[field]) replacementValues[field] = replacementValue;
    }
    plateAutoFillRef.current =
      currentPlateMatchKey && Object.keys(replacementValues).length > 0
        ? { matchKey: currentPlateMatchKey, values: replacementValues }
        : null;
    if (!draftsEqual(next, entryDraft)) applyEntryDraft(next);
  }, [currentPlateMatchKey, entryDraft, previousPlateVisit]);

  useEffect(() => {
    if (!memory.fill || silentEntry.current) return;
    const next = mergeGateFill(entryDraft, memory.fill);
    if (draftsEqual(next, entryDraft)) return;
    if (currentPlateMatchKey) {
      const values =
        plateAutoFillRef.current?.matchKey === currentPlateMatchKey
          ? { ...plateAutoFillRef.current.values }
          : {};
      for (const field of PLATE_AUTO_FILL_FIELDS) {
        if (next[field] !== entryDraft[field]) values[field] = next[field];
      }
      if (Object.keys(values).length > 0) {
        plateAutoFillRef.current = { matchKey: currentPlateMatchKey, values };
      }
    }
    setMemoryDeleting(false);
    applyEntryDraft(next);
  }, [currentPlateMatchKey, entryDraft, memory.fill]);

  const resetEntry = () => {
    entryRevision.current++;
    silentEntry.current = false;
    setCheckInDestination(null);
    captureState.current = { pending: false, error: "", id: ++recognitionSequence.current };
    setCaptureImages([]); captureOriginal.current = null;
    entryDraftRef.current = { firstName: "", lastName: "", company: "", vehiclePlate: "", plateState: null, purpose: "", notes: "", expectedDuration: "" };
    plateAutoFillRef.current = null;
    setFirstName("");
    setLastName("");
    setCompany("");
    setVehiclePlate("");
    setPurpose("");
    setEntryCategory("");
    setNotes("");
    setDuration("");
    setHostKey("");
    setPlateState(null);
    setPlateStateError(null);
    setOcrStateNotice(null);
    setPlatePhotoUrl(null);
    setVehiclePhotoUrl(null);
    setActiveMemoryField(null);
    setMemoryDeleting(false);
    recognitionSequence.current++;
    setRecognition(null);
    setRecognitionPreview(null);
    setPlateOcrStatus("idle");
    setOcrPlate(null);
    setVoiceCheckInPending(false);
    setVoiceCheckoutMatches([]);
    notifyGateVoiceDraftChanged();
  };
  resetVoiceDraftRef.current = resetEntry;
  const captureState = useRef({ pending: false, error: "", id: 0 });
  const voiceSiteRef = useRef(site.data?.site.id);
  voiceSiteRef.current = site.data?.site.id;
  useEffect(() => registerGateVoiceForm({
    read: () => ({
      ...entryDraftRef.current,
      actorScope: JSON.stringify([user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId]),
      ...readCheckInDestination(),
      entryRevision: entryRevision.current,
      silentCheckIn: silentEntry.current,
      checkoutReview: voiceCheckoutMatches.length === 1 ? voiceCheckoutMatches[0] : undefined,
      voiceMode: visibleCard === "entry" ? "check-in" : "activity",
      capturePending: captureState.current.pending, captureError: captureState.current.error, captureId: captureState.current.id,
      siteName: site.data?.site.name,
      gateStationName: selectedGateLocation?.name,
      expectedDurationMinutes: Number(entryDraftRef.current.expectedDuration),
      siteLocationId: voiceSiteRef.current,
      ...(selectedHost ? {
        hostType: selectedHost.type,
        ...(selectedHost.type === "partner" ? { hostPartnerId: selectedHost.id } : { hostVendorId: selectedHost.id }),
      } : {}),
      gateStationId: selectedGateLocation?.id,
      // Several gates and none picked: V asks which, and the answer picks it.
      ...(!selectedGateLocation && gateLocationOptionsRef.current.length > 1 ? { gateChoices: gateLocationOptionsRef.current.map(gate => ({ id: gate.id, name: gate.name })) } : {}),
      entryCategory: entryCategory || undefined,
      platePhotoUrl: platePhotoUrl ?? undefined,
      vehiclePhotoUrl: vehiclePhotoUrl ?? undefined,
      gateCapture: { images: captureImages },
      latitude: origin?.latitude,
      longitude: origin?.longitude,
    }),
    saved: submitted => {
      if (submitted.checkoutCompleted === true) { setVoiceCheckoutMatches([]); return; }
      if (gateDraftMatches({ ...entryDraftRef.current, siteLocationId: voiceSiteRef.current }, submitted)) resetVoiceDraftRef.current();
    },
    fill: values => window.dispatchEvent(new CustomEvent("askv:gate-prefill", { detail: { mode: "check-in", values, missing: ["firstName", "lastName"].filter(key => !values[key]) } })),
    open: () => {
      if (gateSaveInFlightRef.current) return;
      silentEntry.current = true;
      setVisibleCard("entry");
      setVoiceCheckInPending(false);
      setVoiceCheckoutMatches([]);
      setVoiceResponse(null);
      setError(null);
      notifyGateVoiceDraftChanged();
      entryCardRef.current?.scrollIntoView?.({ block: "start" });
    },
    dismissCheckIn: () => { silentEntry.current = false; notifyGateVoiceDraftChanged(); },
    fillCheckIn: values => {
      if (gateSaveInFlightRef.current) return;
      const current = entryDraftRef.current;
      const plate = reconcileAutomatedPlateUpdate({
        currentPlate: current.vehiclePlate,
        currentState: current.plateState,
        automatedPlate: typeof values.vehiclePlate === "string" ? values.vehiclePlate : undefined,
        automatedState: typeof values.plateState === "string" ? normalizePlateState(values.plateState) : undefined,
      });
      const next = { ...current, vehiclePlate: plate.vehiclePlate ?? "", plateState: plate.plateState };
      for (const field of ["firstName", "lastName", "company"] as const) {
        const value = values[field];
        if (typeof value === "string" && value.trim()) next[field] = value.trim();
      }
      if (typeof values.destination === "string" && values.destination.trim()) {
        setCheckInDestination({ spoken: values.destination.trim().slice(0, 120) });
      }
      next.notes = checkInNotes(current.notes,typeof values.note === "string" ? values.note : undefined).slice(0,MAX_VISIT_NOTES_LENGTH);

      silentEntry.current = true;
      plateAutoFillRef.current = null;
      entryDraftRef.current = next;
      applyEntryDraftRef.current(next);
      setPlateStateError(null);
      setOcrStateNotice(null);
      setVoiceCheckInPending(false);
    },
    confirmCheckIn: async reviewKey => {
      const scope=JSON.stringify([user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId]);
      const sessionVersion=()=>{try{return localStorage.getItem("vndrly:v-win:session-change");}catch{return null;}};
      const version=sessionVersion();
      if (gateCheckInReview(readGateVoiceDraft())?.key !== reviewKey) throw new Error("The check-in changed. Review it before confirming.");
      if(readGateVoiceDraft()?.actorScope!==scope)throw new Error("The account changed. Review the current check-in before confirming.");
      await waitForGateCapture();
      if (gateCheckInReview(readGateVoiceDraft())?.key !== reviewKey || readGateVoiceDraft()?.actorScope!==scope || sessionVersion()!==version) throw new Error("The check-in or account changed. Review it before confirming.");
      const expected={...entryDraftRef.current,siteLocationId:voiceSiteRef.current,gateStationId:readGateVoiceDraft()?.gateStationId};
      gateSavedVisitRef.current=null;
      if (!await submitGateRef.current?.(true)) throw new Error(gateSubmitFailureRef.current || "Check-in could not be saved. Review the Gate form.");
      const id=gateSavedVisitRef.current;
      const attempt=gateSavedAttemptRef.current;
      const flags=[...gateSavedFlagsRef.current];
      if(!id)throw new Error("Check-in is queued on this device; a live saved record is not verified yet.");
      const record=await visitsApi.get(id,AbortSignal.timeout(15000));
      if(readGateVoiceDraft()?.actorScope!==scope || sessionVersion()!==version || record.id!==id || record.siteLocationId!==expected.siteLocationId || record.checkInGateStationId!==expected.gateStationId
        || ["firstName","lastName","company","vehiclePlate","plateState"].some(key=>String(record[key as keyof typeof record]??"").trim()!==String(expected[key as keyof typeof expected]??"").trim())
        || record.checkOutTime)throw new Error("The saved check-in could not be verified against the reviewed visitor. Check the original record before retrying.");
      if(attempt)clearGateCheckInAttempt(attempt);
      resetEntry();
      return flags;
    },
    chooseGate: id => {
      setGateLocationId(id);
      if (site.data) saveGateSelection(user, site.data.site.id, id);
    },
    cancel: () => resetVoiceDraftRef.current(),
  }), [user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId,entryCategory, origin?.latitude, origin?.longitude, platePhotoUrl, selectedGateLocation?.id, selectedGateLocation?.name, site.data?.site.name, selectedHost, vehiclePhotoUrl, captureImages, visibleCard, voiceCheckoutMatches]);
  useEffect(() => notifyGateVoiceDraftChanged(), [gateLocations.data?.stations, entryCategory, entryDraft, selectedDestination.destinationId, selectedDestination.destinationName, selectedDestination.destinationNeedsReview, origin?.latitude, origin?.longitude, platePhotoUrl, selectedGateLocation?.id, selectedHost, site.data?.site.id, vehiclePhotoUrl, captureImages]);

  const usePreviousPlateDetails = () => {
    if (!previousPlateVisit) return;
    plateAutoFillRef.current = null;
    setMemoryDeleting(false);
    applyEntryDraft(
      mergeGateFill(entryDraft, {
        firstName: previousPlateVisit.firstName,
        lastName: previousPlateVisit.lastName,
        company: previousPlateVisit.company ?? "",
        vehiclePlate: previousPlateVisit.vehiclePlate ?? "",
        plateState: previousPlateVisit.plateState,

      }),
    );
  };

  const previousRecognitionSite = useRef(site.data?.site.id);
  useEffect(() => {
    if (previousRecognitionSite.current != null && previousRecognitionSite.current !== site.data?.site.id) {
      recognitionSequence.current++;
      setRecognition(null);
    }
    previousRecognitionSite.current = site.data?.site.id;
  }, [site.data?.site.id]);
  useEffect(() => () => { recognitionSequence.current++; }, []);

  const capture = async (file: File | undefined, kind: "plate" | "vehicle", derived = false) => {
    if (!file || captureState.current.pending) return;
    if (captureImages.length >= 12) { setError(t("gatekeeper.captureLimit")); return; }
    const plateAtCapture = entryDraftRef.current.vehiclePlate, stateAtCapture = entryDraftRef.current.plateState;
    const sequence = ++recognitionSequence.current;
    captureState.current = { pending: true, error: "", id: sequence };
    notifyGateVoiceDraftChanged();
    setBusy(true); setError(null); setRecognition(null); setPlateOcrStatus("reading"); setOcrStateNotice(null);
    let evidence: Promise<void> | undefined;
    try {
      const photo = await normalizeGatePhoto(file);
      if (sequence !== recognitionSequence.current) return;
      setRecognitionPreview(URL.createObjectURL(photo));
      // Storage and recognition run independently; storage never delays form fill.
      evidence = Promise.all([
        derived && captureOriginal.current ? Promise.resolve(captureOriginal.current) : uploadEvidence(file, t),
        uploadEvidence(photo, t),
      ]).then(([originalPath, objectPath]) => {
        if (sequence !== recognitionSequence.current) { void deleteUnattachedEvidence(objectPath); return; }
        captureOriginal.current = originalPath;
        setCaptureImages(images => [...images, { objectPath, originalPath, kind: derived ? "crop" : kind, capturedAt: new Date().toISOString() }]);
        if (kind === "vehicle") setVehiclePhotoUrl(objectPath); else setPlatePhotoUrl(objectPath);
      }).catch(() => {
        if (sequence !== recognitionSequence.current) return;
        captureState.current.error = t("gatekeeper.recognitionCaptureFailed");
        setError(captureState.current.error);
      });
      const imageBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onerror = () => reject(new Error("Photo could not be read"));
        reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.readAsDataURL(photo);
      });
      const candidate = await visitsApi.readPlate({ imageBase64, mimeType: photo.type, mode: kind });
      if (sequence !== recognitionSequence.current) return;
      const recognized = { ...candidate, state: candidate.stateConfidence != null && candidate.stateConfidence >= PLATE_OCR_STATE_CONFIDENCE_THRESHOLD ? candidate.state : null };
      setRecognition(recognized);
      if (entryDraftRef.current.vehiclePlate === plateAtCapture && entryDraftRef.current.plateState === stateAtCapture) applyRecognition(recognized);
      setPlateOcrStatus(candidate.plate ? "read" : "unreadable");
    } catch {
      if (sequence === recognitionSequence.current) {
        setError(t("gatekeeper.recognitionUnavailable")); setPlateOcrStatus("idle");
        if (!evidence) captureState.current.error = t("gatekeeper.recognitionCaptureFailed");
      }
    } finally {
      await evidence;
      // Publish after React commits the stored image paths into the live draft.
      await new Promise(resolve => setTimeout(resolve, 0));
      if (captureState.current.id === sequence) {
        captureState.current.pending = false;
        notifyGateVoiceDraftChanged(); setBusy(false);
      }
    }
  };

  const applyRecognition = (recognition: GateRecognition) => {
    if (!recognition.plate) return;
    const automated = reconcileAutomatedPlateUpdate({
      currentPlate: entryDraftRef.current.vehiclePlate,
      currentState: entryDraftRef.current.plateState,
      automatedPlate: recognition.plate,
      automatedState: recognition.state,
    });
    entryDraftRef.current = { ...entryDraftRef.current, vehiclePlate: automated.vehiclePlate ?? "", plateState: automated.plateState };
    setVehiclePlate(automated.vehiclePlate ?? "");
    setPlateState(automated.plateState);
    setPlateStateError(null);
    setActiveMemoryField(automated.plateState && (recognition.plateConfidence ?? 0) >= 0.8 ? "vehiclePlate" : null);
    setMemoryDeleting(false);
    setOcrStateNotice(automated.plateState ? { suggestedState: automated.plateState, selectedState: automated.plateState } : null);
    setOcrPlate(automated.vehiclePlate);
    setVoiceCheckoutMatches(onSiteVisits.filter(visit => recognitionMatchesVisit(recognition, visit)));
    setRecognition(null);
  };

  // No connection never closes the gate: what cannot reach the server is saved on this computer and uploads later.
  const canRecord=operatingContext.canOperate(site.data?.site.id,selectedGateLocation?.id);
  const visitActions = (visit: VisitorRow, allowUndo = false) => site.data && selectedGateLocation && (
    <GateVisitActions siteId={site.data.site.id} gateId={selectedGateLocation.id} visit={visit} disabled={!canRecord || busy} allowUndo={allowUndo} />
  );
  const checkIn = async (requireReadback = false): Promise<boolean> => {
    const fail = (message: string) => { gateSubmitFailureRef.current = message; setError(message); return false; };
    gateSubmitFailureRef.current = "";
    if(!canRecord) return fail("Return to your operating gate and assume your watch before recording activity.");
    if (gateSaveInFlightRef.current) { gateSubmitFailureRef.current = "A check-in is already saving."; return false; }
    const { firstName, lastName, company, vehiclePlate, plateState, purpose, notes, expectedDuration: duration } = entryDraftRef.current;
    const context = site.data;
    // Only the gate has to be known. A missing name, company, tag or state is saved and flagged, never held.
    if (!context || ((gateLocations.data?.stations.length ?? 0) > 1 && !selectedGateLocation)) {
      return fail(t("gatekeeper.selectGateLocation"));
    }
    const destination = readCheckInDestination();
    const statedDestination = destination.destinationName
      ? "Destination stated: " + destination.destinationName : "";
    const savedNotes = checkInNotes(notes,purpose,statedDestination).slice(0, MAX_VISIT_NOTES_LENGTH);
    const actor=readGateVoiceDraft()?.actorScope;
    const readSessionVersion=()=>{try{return localStorage.getItem("vndrly:v-win:session-change");}catch{return null;}};
    const sessionVersion=readSessionVersion();
    const readReviewedScope=()=>{
      const draft=readGateVoiceDraft();
      return JSON.stringify([draft?.actorScope,draft?.siteLocationId,draft?.gateStationId,gateCheckInReview(draft)?.key,readCheckInDestination()]);
    };
    const reviewedScope=readReviewedScope();
    const draftKey=JSON.stringify(entryDraftRef.current);
    const stillReviewed=()=>readSessionVersion()===sessionVersion && readReviewedScope()===reviewedScope && readGateVoiceDraft()?.actorScope===actor && JSON.stringify(entryDraftRef.current)===draftKey;
    const fingerprint=JSON.stringify([actor,context.site.id,selectedGateLocation?.id,draftKey,savedNotes,destination]);
    setPlateStateError(null);
    gateSaveInFlightRef.current = true;
    setBusy(true);
    setError(null);
    let dispatched=false;
    let attempt: string | null=null;
    let recovering=false;
    try {
      attempt=await gateCheckInAttemptKey(fingerprint);
      const previous=readGateCheckInAttempt(attempt);
      if(previous?.state==="pending")return fail("The earlier check-in result is unknown. Inspect the original Gate record before retrying; no duplicate request was sent.");
      if(previous?.state==="saved"){
        recovering=true;
        const record=await visitsApi.get(previous.visitId,AbortSignal.timeout(15000));
        if(!stillReviewed() || record.id!==previous.visitId || record.siteLocationId!==context.site.id || record.checkInGateStationId!==selectedGateLocation?.id || record.checkOutTime
          || ["firstName","lastName","company","vehiclePlate","plateState"].some(key=>String(record[key as keyof typeof record]??"").trim()!==String(entryDraftRef.current[key as keyof typeof entryDraftRef.current]??"").trim()))
          return fail("The earlier saved check-in could not be verified. Inspect the original Gate record before retrying.");
        gateSavedVisitRef.current=previous.visitId;
        gateSavedAttemptRef.current=attempt;
        gateSavedFlagsRef.current=gateReviewReasons(record);
        if(!requireReadback){clearGateCheckInAttempt(attempt);resetEntry();}
        return true;
      }
      // A list refresh cannot validate this mutation. The save validates the session
      // and gate itself; retain the local scope check immediately before dispatch.
      if (!navigator.onLine || user?.offlineOnly) throw new TypeError("Failed to fetch");
      if(!stillReviewed())
        return fail("The account or check-in changed before saving. Review the current form first.");
      const minutes = Number.parseInt(duration, 10);
      startGateCheckInAttempt(attempt);
      dispatched=true;
      const savedVisit = await visitsApi.gateCheckIn({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        company: company.trim() || undefined,
        vehiclePlate: vehiclePlate.trim() || undefined,
        plateState: plateState ?? undefined,
        purpose: purpose.trim() || undefined,
        entryCategory: entryCategory || null,
        notes: savedNotes || undefined,
        expectedDurationMinutes:
          Number.isFinite(minutes) && minutes > 0 ? minutes : undefined,
        siteLocationId: context.site.id,
        platePhotoUrl: platePhotoUrl ?? undefined,
        vehiclePhotoUrl: vehiclePhotoUrl ?? undefined,
        gateCapture: { images: captureImages },
        latitude: origin?.latitude,
        longitude: origin?.longitude,
        gateStationId: selectedGateLocation?.id,
        destinationId: destination.destinationId,
      }, AbortSignal.timeout(GATE_SAVE_TIMEOUT_MS));
      if(!Number.isSafeInteger(savedVisit?.id) || savedVisit.id<=0)throw new Error("The server did not return a saved check-in record.");
      gateSavedVisitRef.current=savedVisit.id;
      gateSavedAttemptRef.current=attempt;
      saveGateCheckInAttempt(attempt,savedVisit.id);
      if(!requireReadback)clearGateCheckInAttempt(attempt);
      gateSavedFlagsRef.current = gateReviewReasons(savedVisit ?? {});
      if(!requireReadback)resetEntry();
      setVoiceResponse(null);
      // The crossing is saved. Refresh the lists without holding up the receipt.
      void Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ["gatekeeper-visits"] }),
        queryClient.invalidateQueries({ queryKey: ["gatekeeper-departures"] }),
        queryClient.invalidateQueries({ queryKey: ["gatekeeper-recent-visits"] }),
      ]);
      if (savedVisit?.id && helper?.recordCompletion) void helper.recordCompletion("gate-vehicle-check-in", { recordType: "gate-visit", recordId: savedVisit.id, siteId: context.site.id });
      return true;
    } catch (reason) {
      if(recovering)return fail("The earlier saved check-in readback is not verified. Inspect the original Gate record before retrying.");
      const status=(reason as {status?:number})?.status;
      if(dispatched && attempt && typeof status==="number" && [400,401,403,404,409,422].includes(status))clearGateCheckInAttempt(attempt);
      // Never "HTTP 500" or "Failed to fetch" on the form.
      if (!user || !isGateOffline(reason)) return fail(plainGateError(reason, t("gatekeeper.checkInFailed")));
      if(dispatched)return fail("The check-in request was interrupted and its saved result is unknown. Inspect the original Gate record before retrying; it was not queued again.");
      if(!stillReviewed())return fail("The account or check-in changed before saving. Review the current form first.");
      // No connection never stops a check-in: it is kept on this computer and uploads, flagged, when the connection returns.
      try {
        await saveGateOfflineEntry(user, {
          label: [`${firstName} ${lastName}`.trim(), displayPlate(plateState, vehiclePlate.trim())].filter(Boolean).join(" · ") || "—",
          payload: {
            siteLocationId: context.site.id,
            gateStationId: selectedGateLocation?.id,
            direction: "entry",
            plate: vehiclePlate.trim().slice(0, 32) || undefined,
            plateState: plateState ?? undefined,
            reportedVisitor: {
              firstName: firstName.trim().slice(0, 100),
              lastName: lastName.trim().slice(0, 100),
              company: company.trim().slice(0, 200) || undefined,
              purpose: purpose.trim().slice(0, 500) || undefined,
              notes: savedNotes.slice(0, 2000) || undefined,
            },
          },
        });
      } catch {
        return fail(t("gatekeeper.offlineStorageError"));
      }
      gateSavedFlagsRef.current = ["No connection, saved on this device"];
      resetEntry();
      setVoiceResponse(null);
      return true;
    } finally {
      gateSaveInFlightRef.current = false;
      setBusy(false);
    }
  };
  submitGateRef.current = checkIn;

  const [exitCaptures,setExitCaptures]=useState<Record<number,import('@/lib/visits-api').GateCapture['images']>>({});
  const captureContext=useRef({user:user?.userId,membership:user?.activeMembershipId,site:site.data?.site.id,gate:selectedGateLocation?.id});
  useEffect(()=>{const previous=captureContext.current;const next={user:user?.userId,membership:user?.activeMembershipId,site:site.data?.site.id,gate:selectedGateLocation?.id};captureContext.current=next;if(previous.user===next.user&&previous.membership===next.membership&&(!previous.site||previous.site===next.site)&&(!previous.gate||previous.gate===next.gate))return;recognitionSequence.current++;setExitCaptures({});setCaptureImages([]);setPlatePhotoUrl(null);setVehiclePhotoUrl(null);setRecognition(null);setRecognitionPreview(null);captureOriginal.current=null;},[user?.userId,user?.activeMembershipId,site.data?.site.id,selectedGateLocation?.id]);
  const captureExit=async(id:number,file:File)=>{if(!canRecord||busy)return;const sequence=recognitionSequence.current;setBusy(true);try{if((exitCaptures[id]?.length??0)>=12)throw Error(t('gatekeeper.captureLimit'));const photo=await normalizeGatePhoto(file);const originalPath=await uploadEvidence(file,t);const objectPath=await uploadEvidence(photo,t);if(sequence!==recognitionSequence.current)return;setExitCaptures(previous=>({...previous,[id]:[...(previous[id]??[]),{objectPath,originalPath,kind:'vehicle',capturedAt:new Date().toISOString()}]}));}catch(error){setError(error instanceof Error?error.message:t('gateProof.unavailable'));}finally{setBusy(false);}};
  useEffect(() => {
    if (!iosGate) return;
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ visitId?: string; base64?: string; mimeType?: string }>).detail;
      const visitId = Number(detail?.visitId);
      if (!Number.isSafeInteger(visitId) || visitId <= 0 || !onSiteVisits.some(visit => visit.id === visitId) || typeof detail?.base64 !== "string" || detail.base64.length > 15_000_000 || !["image/jpeg", "image/png"].includes(detail.mimeType ?? "")) return;
      try {
        const binary = atob(detail.base64);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
        void captureExit(visitId, new File([bytes], `gate-exit-${visitId}.jpg`, { type: detail.mimeType }));
      } catch { setError(t("gateProof.unavailable")); }
    };
    window.addEventListener("gate-native-presence-exit-photo", receive);
    return () => window.removeEventListener("gate-native-presence-exit-photo", receive);
  }, [iosGate, onSiteVisits, captureExit, t]);
  const checkOut = async (id: number) => {
    if(!canRecord){setError(t('gateOperating.readOnly'));return;}
    if (gateSaveInFlightRef.current) return;
    gateSaveInFlightRef.current = true;
    setBusy(true);
    setError(null);
    let innerGate = false;
    try {
      const coords = origin;
      const areaGate=areaTraffic.data?.gates.find(g=>g.id===selectedGateLocation?.id);
      if(areaGate?.topology?.area&&site.data?.site.id){
        innerGate = true;
        await changeOverRequest('/movements',{siteId:site.data.site.id,gateId:areaGate.id,visitId:id,operationId:crypto.randomUUID(),kind:'leave',destination:'site_exit'});
        setVoiceCheckoutMatches([]);
        void queryClient.invalidateQueries({queryKey:['gate-area-traffic']});
        return;
      }
      const savedVisit = await visitsApi.gateCheckOut(
        id,
        coords?.latitude,
        coords?.longitude,
        undefined,
        selectedGateLocation?.id,
        exitCaptures[id]?.length ? {images:exitCaptures[id]} : undefined,
        AbortSignal.timeout(GATE_SAVE_TIMEOUT_MS),
      );
      setExitCaptures(previous=>{const next={...previous};delete next[id];return next;});
        resetEntry();
      // The server receipt completes the crossing; unrelated refreshes must not
      // hold the next PTT interaction or turn a successful save into a failure.
      void Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ["gatekeeper-visits"] }),
        queryClient.invalidateQueries({ queryKey: ["gatekeeper-departures"] }),
        queryClient.invalidateQueries({ queryKey: ["gate-area-traffic"] }),
        queryClient.invalidateQueries({ queryKey: ["gatekeeper-recent-visits"] }),
      ]);
      if (savedVisit?.id && site.data?.site.id && helper?.recordCompletion) void helper.recordCompletion("gate-vehicle-check-out", { recordType: "gate-visit", recordId: savedVisit.id, siteId: site.data.site.id });
    } catch (reason) {
      // Only a site exit can wait on this computer; an area movement is not a site exit.
      const visit = activeVisits.find(row => row.id === id);
      if (innerGate || !user || !visit || !isGateOffline(reason)) { setError(plainGateError(reason, t("gatekeeper.checkOutFailed"))); return; }
      try {
        await saveGateOfflineEntry(user, {
          label: [`${visit.firstName} ${visit.lastName}`.trim(), displayPlate(visit.plateState, visit.vehiclePlate)].filter(Boolean).join(" · ") || "—",
          payload: {
            siteLocationId: visit.siteLocationId,
            // The gate is named so an office person covering it is recognised when the record uploads.
            gateStationId: visit.siteLocationId === site.data?.site.id ? selectedGateLocation?.id : undefined,
            direction: "exit",
            originalVisitId: id,
            plate: visit.vehiclePlate?.trim().slice(0, 32) || undefined,
            plateState: visit.plateState ?? undefined,
          },
        });
        setVoiceCheckoutMatches([]);
      } catch {
        setError(t("gatekeeper.offlineStorageError"));
      }
    } finally {
      gateSaveInFlightRef.current = false;
      setBusy(false);
    }
  };
  checkoutVoiceRef.current = checkOut;
  /** Checks out a visitor whose check-in is itself still on this computer. */
  const checkOutSavedEntry = async (entry: GateOfflineEntry) => {
    if (!user || gateSaveInFlightRef.current) return;
    gateSaveInFlightRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await saveGateOfflineEntry(user, {
        label: entry.label,
        payload: {
          siteLocationId: entry.payload.siteLocationId,
          gateStationId: entry.payload.gateStationId,
          direction: "exit",
          entryOperationId: entry.operationId,
          plate: entry.payload.plate,
          plateState: entry.payload.plateState,
        },
      });
    } catch {
      setError(t("gatekeeper.offlineStorageError"));
    } finally {
      gateSaveInFlightRef.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!iosGate) return;
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: string; field?: string; id?: string; state?: string; kind?: string; base64?: string; mimeType?: string }>).detail;
      if (!detail || typeof detail.action !== "string") return;
      if (detail.action === "focus" && ["vehiclePlate", "firstName", "lastName", "company"].includes(detail.field ?? "")) setActiveMemoryField(detail.field as GateMemoryField);
      if (detail.action === "pick" && typeof detail.id === "string") {
        const suggestion = displayMemorySuggestions.find(item => String(item.id) === detail.id);
        if (suggestion) onMemoryPick(suggestion);
      }
      if (detail.action === "plate-state" && typeof detail.state === "string") {
        const state = normalizePlateState(detail.state);
        if (state) { setPlateState(state); setPlateStateError(null); setOcrStateNotice(notice => notice ? { ...notice, selectedState: state } : null); }
      }
      if (detail.action === "crop" && recognitionPreview && detail.kind === "plate") {
        const crop = (detail as typeof detail & { box?: { x: number; y: number; w: number; h: number } }).box;
        const image = document.querySelector<HTMLImageElement>('#gate-new-entry-card [data-testid="gate-recognition-review"] img');
        if (crop && image?.naturalWidth && image.naturalHeight && [crop.x,crop.y,crop.w,crop.h].every(Number.isFinite) && crop.x >= 0 && crop.y >= 0 && crop.w >= .05 && crop.h >= .05 && crop.x + crop.w <= 1 && crop.y + crop.h <= 1) {
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.naturalWidth * crop.w));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * crop.h));
          const context = canvas.getContext("2d");
          if (context) {
            context.drawImage(image, image.naturalWidth * crop.x, image.naturalHeight * crop.y, image.naturalWidth * crop.w, image.naturalHeight * crop.h, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(blob => { if (blob) void capture(new File([blob], "plate-crop.jpg", { type: "image/jpeg" }), "plate", true); else setError(t("gatekeeper.recognitionCaptureFailed")); }, "image/jpeg", .95);
          }
        }
      }
      if (detail.action === "photo" && (detail.kind === "plate" || detail.kind === "vehicle") && typeof detail.base64 === "string" && detail.base64.length < 15_000_000 && ["image/jpeg", "image/png"].includes(detail.mimeType ?? "")) {
        try {
          const binary = atob(detail.base64);
          const bytes = new Uint8Array(binary.length);
          for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
          void capture(new File([bytes], `gate-${detail.kind}.jpg`, { type: detail.mimeType }), detail.kind);
        } catch { setError(t("gatekeeper.captureFailed", "Could not capture photo.")); }
      }
    };
    window.addEventListener("gate-native-entry-action", receive);
    return () => window.removeEventListener("gate-native-entry-action", receive);
  }, [iosGate, displayMemorySuggestions, capture, onMemoryPick, recognitionPreview, t]);

  const cardSwitch = (card: "entry" | "activity") => <button type="button"
    data-testid={visibleCard === card ? "gate-card-switch" : undefined}
    className={`group gate-card-swap-icon${visibleCard === card && card === "entry" && (expectedAreaDepartures > 0 || expectedAreaArrivals > 0) ? " gate-arrivals-alert" : ""}`}
    aria-label={card === "entry" ? (i18n?.language?.startsWith("es") ? "Ver actividad del acceso" : "Show gate activity") : (i18n?.language?.startsWith("es") ? "Volver a entrada / salida" : "Show check in / out")}
    aria-controls={card === "entry" ? "gate-activity-panel" : "gate-entry-panel"}
    onClick={() => {
      const height = entryCardRef.current?.getBoundingClientRect().height;
      if (visibleCard === "entry" && height && !siteLogOpen && !panelFullscreen) setSharedCardHeight(height);
      if (siteLogOpen || shiftHistoryOpen || siteActivityOpen) { setSiteLogOpen(false); setShiftHistoryOpen(false); setSiteActivityOpen(false); return; }
      if (card === "entry" && expectedAreaDepartures > 0) setPresenceView("departures");
      else if (card === "entry" && expectedAreaArrivals > 0) setPresenceView("active");
      setVisibleCard(card === "entry" ? "activity" : "entry");
    }}>
    <SphereBackButton size={40} backStyle overlay={<Copy aria-hidden="true" />} />
    <span className="sr-only" aria-live="polite">
      {expectedAreaDepartures > 0 && `${expectedAreaDepartures} ${i18n?.language?.startsWith("es") ? "salida(s) en camino" : "departure(s) approaching"}`}
      {expectedAreaArrivals > 0 && ` ${expectedAreaArrivals} ${i18n?.language?.startsWith("es") ? "llegada(s) en camino" : "arrival(s) approaching"}`}
    </span>
  </button>;
  return (
    <MapViewport expanded={panelFullscreen} onExitFullscreen={() => setPanelFullscreen(false)}><div className={`${FIELD_OPS_PAGE_CLASS}${panelFullscreen ? " gate-portal-workspace" : ""}`} style={{ "--brand-primary": brand.primary } as React.CSSProperties} data-ios-gate={iosGate || undefined} data-site-security-overlay={handoffOpen || siteLogOpen || shiftHistoryOpen || siteActivityOpen || undefined} data-gate-panel-fullscreen={panelFullscreen || undefined} data-guidance-scope={entryScope} data-testid="gatekeeper-page">
      <div id="gate-entry-header-native-slot" className="flex items-center justify-between gap-3">
        <div className="gate-page-heading flex items-center gap-3">
          <ContentPaneBackLink href="/work-hub" ariaLabel={t("common.back")} testId="button-back" vectorArrow />
          <Eye aria-hidden="true" data-testid="gate-header-icon" className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
          <div className="gate-page-heading-copy">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t("gatekeeper.title")}
          </h1>
          {voiceListening && (
            <></>
          )}
          {voiceTranscribing && (
            <></>
          )}
          {voiceResponse && ["gatekeeper.askvDurationCaptured", "gatekeeper.askvDurationMissing"].includes(voiceResponse.messageKey) && t(voiceResponse.messageKey, voiceResponse.params) !== voiceResponse.messageKey && (
            <p className="mt-1 text-sm font-medium text-[color:var(--brand-primary)]" data-testid="gate-askv-response">{t(voiceResponse.messageKey, voiceResponse.params)}</p>
          )}
          </div>
        </div>
        
      </div>

      <div id="gate-entry-workday-native-slot" data-native-sites={JSON.stringify(assignedSites.map(row => ({ id: row.id, name: siteDisplayName(row) })))} data-site-id={site.data?.site.id ?? 0} data-station-id={selectedGateLocation?.id ?? ""} data-gate-name={selectedGateLocation?.name ?? ""} data-gps-status={gpsStatus} data-gps-label={gpsLabel} data-gps-detail={gpsDetail ?? ""}>
      <WorkdayControls onShiftChange={setWatchOnDuty} showSelectors={iosGate} watchControl={
        <div className="gate-selector-connection-row"><span className="gate-selector-incident"><GateIncidentReport mini siteId={String(site.data?.site.id ?? "")} stationId={selectedGateLocation?.id}
          sites={assignedSites.map(row => ({ id: row.id, name: siteDisplayName(row) }))}
          gates={gateLocations.data?.stations.map(gate => ({ ...gate, siteId: site.data?.site.id ?? 0 }))}
          onSubmitted={() => void queryClient.invalidateQueries({ queryKey: ["gate-coverage-map"] })} /></span><GateSiteGateSelect stationOnly={iosGate} showGateStatus={!iosGate} formatOptionLabel={iosGate ? undefined : gateDashboardSelectorLabel}
          sites={assignedSites.map(row => ({ id: row.id, name: siteDisplayName(row) }))}
          siteId={site.data?.site.id ?? 0} gate={selectedGateLocation}
          testId="select-gate-current-location" gpsStatus={gpsStatus}
          onChange={(nextSiteId, nextGateId) => {
            const nextSite = assignedSites.find(row => row.id === nextSiteId);
            if (!nextSite) return;
            setSiteCode(nextSite.siteCode); setConfirmedCode(nextSite.siteCode);
            setGateLocationId(nextGateId);
            saveGateSelection(user, nextSiteId, nextGateId);
            if (nextSite.siteCode !== confirmedCode) setHostKey("");
          }} /><GateConnectionIndicator /></div>
      } />
      </div>

      {<GateChangeOverPage key={`${site.data?.site.id ?? 0}:${selectedGateLocation?.id ?? ""}`} stationPanel={{ siteId: site.data?.site.id ?? 0, stationId: selectedGateLocation?.id ?? "", onDuty: watchOnDuty, onHandoffChange: handoffChanged, controlsTarget: watchControlsTarget, cardHeight: sharedCardHeight, fullscreen:panelFullscreen, handoffRequest, renderHandoffHeader:close=><SiteSecurityCardHeader leading={<div className="app-card-heading gate-entry-title flex items-center">{cloneElement(cardSwitch(visibleCard),{onClick:close,"aria-label":"Return to check-in / check-out","data-testid":"gate-handoff-switcher"})}<ClipboardCheck aria-hidden="true"/><h2>Prepare Shift Handoff</h2></div>} actions={<div className="gate-entry-actions"><button type="button" className="gate-presence-refresh" aria-label="Close handoff" onClick={close}><SphereBackButton size={33} backStyle overlay={<X size={16.5}/>}/></button>{fullscreenControl}<AskVStatusIndicator scale={1.5}/></div>}/> }} />}


      {live.flash && (
        null
      )}

      {user && <GateOfflineSaved user={user} entries={offlineEntries} disabled={busy || !canRecord} storageWarning={offlineStorageWarning} onCheckOut={entry => void checkOutSavedEntry(entry)} />}

      <div className="gate-entry-content grid items-start gap-6" style={siteLogOpen || handoffOpen || shiftHistoryOpen || siteActivityOpen ? { display: "none" } : undefined}>
        {panelFullscreen && !handoffOpen && !siteLogOpen && !shiftHistoryOpen && !siteActivityOpen && !iosGate && !("ReactNativeWebView" in window) && !document.documentElement.hasAttribute("data-vwin-embedded") && !document.documentElement.hasAttribute("data-vwin-admin") && <SiteComDemoCameras cameras={siteComDemoCameras} />}
        <div id="gate-entry-panel" hidden={handoffOpen || siteLogOpen || shiftHistoryOpen || siteActivityOpen || iosGate && visibleCard !== "entry"} inert={handoffOpen || siteLogOpen || shiftHistoryOpen || siteActivityOpen || !iosGate && visibleCard !== "entry"} aria-hidden={handoffOpen || siteLogOpen || shiftHistoryOpen || siteActivityOpen || !iosGate && visibleCard !== "entry" ? true : undefined} data-native-plate-state={plateState ?? ""} data-native-preferred-states={JSON.stringify(orderedStatePreferences)} data-native-memory-suggestions={JSON.stringify(displayMemorySuggestions.map(item => ({ id: item.id, label: item.label, detail: item.detail ?? "" })))} data-native-memory-field={activeMemoryField ?? ""}>
        <Card
          ref={entryCardRef}
          className="!border-[color:var(--brand-primary)]"
          data-testid="gate-new-entry-card"
          data-compact-entry
          data-brand-outline="true"
          style={{ borderColor: brand.primary, height: panelFullscreen ? undefined : sharedCardHeight }}
        >
          <SiteSecurityCardHeader leading={<div className="app-card-heading gate-entry-title flex items-center">
                {cardSwitch("entry")}
                {!iosGate && <LogIn aria-hidden="true" data-testid="gate-entry-icon" />}
                <h2>{t("gatekeeper.compactEntry")}</h2>
              </div>} actions={<div className="ml-auto flex items-center gap-2 gate-entry-actions">
                <SiteComMiniButton icon={<Eye aria-hidden="true"/>} aria-label="Open Site Activity" title="Site Activity" onClick={()=>{const height=entryCardRef.current?.getBoundingClientRect().height;if(height&&!panelFullscreen)setSharedCardHeight(height);setSiteLogOpen(false);setShiftHistoryOpen(false);setSiteActivityOpen(true);}}/>
                <button type="button" className="gate-presence-refresh" aria-label={i18n.language.startsWith("es") ? "Abrir registro del sitio" : "Open site log"} onClick={() => { const height = entryCardRef.current?.getBoundingClientRect().height; if (visibleCard === "entry" && height && !panelFullscreen) setSharedCardHeight(height); setShiftHistoryOpen(false); setSiteLogOpen(true); }}><SphereBackButton size={33} backStyle overlay={<Search size={16.5} aria-hidden="true" />} /></button>
              {fullscreenControl}
                <AskVStatusIndicator scale={1.5} />
              </div>} />
          <CardContent className="space-y-4">
            {error && <p role="alert" data-native-entry-error className="text-sm text-red-400">{error}</p>}
            {voiceCheckInPending && (
              <div
                className={`${CARD_INNER_TILE_CLASS} space-y-3 border-[color:var(--brand-primary)]`}
                data-testid="gate-voice-checkin-confirmation" data-native-entry-voice
              >
                <p className="text-sm font-semibold text-foreground">
                  {t("gatekeeper.voiceConfirmCheckIn")}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="vendor-mini-card-button" onClick={() => setVoiceCheckInPending(false)}>
                    {t("common.cancel")}
                  </button>
                  <button type="button" className="vendor-mini-card-button"
                    disabled={busy || !site.data || !canRecord}
                    data-testid="button-gate-voice-confirm-checkin"
                    onClick={() => {
                      setVoiceCheckInPending(false);
                      void checkIn();
                    }}
                  >
                    {t("gatekeeper.voiceConfirm")}
                  </button>
                </div>
              </div>
            )}
            <div className="space-y-2">
              {iosGate && <Label htmlFor="gate-vehicle-plate" className="text-base font-bold">{t("gatekeeper.vehiclePlate")} *</Label>}
              <div className="gate-entry-photo-actions grid grid-cols-2 gap-3">
                <button type="button"
                  className="gate-history-filter flex w-full items-center justify-center text-sm"
                  onClick={() => plateInput.current?.click()}
                  disabled={busy}
                  data-testid="button-gate-read-plate"
                  aria-pressed={Boolean(platePhotoUrl)}
                >
                  <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
                  {platePhotoUrl
                    ? t("gatekeeper.plateAttached")
                    : t("gatekeeper.capturePlate")}
                </button>
                <button type="button"
                  className="gate-history-filter flex w-full items-center justify-center text-sm"
                  onClick={() => vehicleInput.current?.click()}
                  disabled={busy}
                  data-testid="button-gate-vehicle-photo"
                  aria-pressed={Boolean(vehiclePhotoUrl)}
                >
                  <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
                  {vehiclePhotoUrl
                    ? t("gatekeeper.vehicleAttached")
                    : t("gatekeeper.vehiclePhoto")}
                </button>
              </div>
              <div className="gate-compact-plate-row">
              {!iosGate && <>
                <Label htmlFor="gate-vehicle-plate">{t("gatekeeper.vehiclePlate")} *</Label>
                <Label htmlFor="gate-issuing-state">{t("plateStatePicker.issuingState")} *</Label>
              </>}
              <GateMemoryInput
                id="gate-vehicle-plate"
                required
                aria-required="true"
                value={vehiclePlate}
                suggestions={
                  activeMemoryField === "vehiclePlate"
                    ? displayMemorySuggestions
                    : []
                }
                suggestionsLabel={t("gatekeeper.memorySuggestions")}
                onPick={onMemoryPick}
                onChange={(event) =>
                  onMemoryFieldChange("vehiclePlate", event.target.value)
                }
                onFocus={() => setActiveMemoryField("vehiclePlate")}
                data-testid="input-gate-plate"
                data-guidance-id="plate"
                className={`${WORK_HUB_BRANDED_FIELD_CLASS} font-bold tracking-widest`}
              />
              {iosGate ? (
                <PlateStatePicker
                  gateLayout
                  value={plateState}
                  onChange={selectPlateState}
                  preferredStates={orderedStatePreferences}
                  error={undefined}
                />
              ) : (
                <div>
                  <BrandedSelect
                    id="gate-issuing-state"
                    data-guidance-id="plate-state"
                    data-testid="plate-state-picker-trigger"
                    aria-required="true"
                    aria-invalid={plateStateError ? true : undefined}
                    aria-describedby={plateStateError ? "gate-issuing-state-error" : undefined}
                    value={plateState ?? ""}
                    onChange={(event) => {
                      const state = normalizePlateState(event.target.value);
                      if (state) selectPlateState(state);
                    }}
                  >
                    <option value="" disabled>{t("plateStatePicker.statePlaceholder")}</option>
                    {orderPlateStates(orderedStatePreferences).map(({ code, name }) => (
                      <option key={code} value={code}>{name} ({code})</option>
                    ))}
                  </BrandedSelect>

                </div>
              )}
              </div>

            </div>
            <div className="gate-entry-names grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="gate-first-name">{t("gatekeeper.firstName")} * </Label>
                <GateMemoryInput
                  id="gate-first-name"
                  required
                  aria-required="true"
                  value={firstName}
                  suggestions={
                    activeMemoryField === "firstName"
                      ? displayMemorySuggestions
                      : []
                  }
                  suggestionsLabel={t("gatekeeper.memorySuggestions")}
                  onPick={onMemoryPick}
                  onChange={(event) =>
                    onMemoryFieldChange("firstName", event.target.value)
                  }
                  onFocus={() => setActiveMemoryField("firstName")}
                  data-testid="input-gate-first-name"
                  data-guidance-id="first-name"
                  className={WORK_HUB_BRANDED_FIELD_CLASS}
                />
              </div>
              <div>
                <Label htmlFor="gate-last-name">{t("gatekeeper.lastName")} *</Label>
                <GateMemoryInput
                  id="gate-last-name"
                  required
                  aria-required="true"
                  value={lastName}
                  suggestions={
                    activeMemoryField === "lastName"
                      ? displayMemorySuggestions
                      : []
                  }
                  suggestionsLabel={t("gatekeeper.memorySuggestions")}
                  onPick={onMemoryPick}
                  onChange={(event) =>
                    onMemoryFieldChange("lastName", event.target.value)
                  }
                  onFocus={() => setActiveMemoryField("lastName")}
                  data-testid="input-gate-last-name"
                  data-guidance-id="last-name"
                  className={WORK_HUB_BRANDED_FIELD_CLASS}
                />
              </div>
            </div>
            <div className="gate-compact-details">
            <div>
              <Label htmlFor="gate-company">{t("gatekeeper.company")}</Label>
              <GateMemoryInput
                id="gate-company"
                value={company}
                suggestions={
                  activeMemoryField === "company"
                    ? displayMemorySuggestions
                    : []
                }
                suggestionsLabel={t("gatekeeper.memorySuggestions")}
                onPick={onMemoryPick}
                onChange={(event) =>
                  onMemoryFieldChange("company", event.target.value)
                }
                onFocus={() => setActiveMemoryField("company")}
                data-testid="input-gate-company"
                data-guidance-id="company"
                className={WORK_HUB_BRANDED_FIELD_CLASS}
              />
            </div>

            </div>
            {showPreviousBanner && previousPlateVisit && (
              <div
                data-native-entry-previous className={`${CARD_INNER_TILE_CLASS} flex items-center justify-between gap-3 text-sm`}
              >
                <span>
                  {t("gatekeeper.previousVisit", {
                    firstName: previousPlateVisit.firstName,
                    lastName: previousPlateVisit.lastName,
                  })}
                </span>
                <BlueButton onClick={usePreviousPlateDetails}>
                  {t("gatekeeper.useDetails")}
                </BlueButton>
              </div>
            )}
            {previousPlateVisit && firstName.trim() && lastName.trim() && (
              <p
                className="text-sm text-muted-foreground"
                data-testid="gate-last-driver-hint"
              >
                {t("gatekeeper.lastDriverHint", {
                  firstName: previousPlateVisit.firstName,
                  lastName: previousPlateVisit.lastName,
                  company: previousPlateVisit.company
                    ? ` · ${previousPlateVisit.company}`
                    : "",
                })}
              </p>
            )}

            {recognition && (
              <div className="space-y-2" data-testid="gate-recognition-review">
                {recognitionPreview && <GateRecognitionPhoto key={recognitionPreview} src={recognitionPreview} disabled={busy} onCrop={file => void capture(file, "plate", true)} />}
                <p>{vehicleAppearanceSummary(recognition.appearance)}</p>
                <p>{t(recognition.quality === "multiple_vehicles" ? "gatekeeper.recognitionMultiple" : "gatekeeper.recognitionReview")}</p>
                <BlueButton onClick={() => { setRecognition(null); setPlateOcrStatus("idle"); }}>{t("common.cancel")}</BlueButton>
              </div>
            )}
            {plateOcrStatus === "reading" && (
              null
            )}
            {plateOcrStatus === "read" && ocrPlate && !recognition && (
              null
            )}
            {plateOcrStatus === "unreadable" && (
              null
            )}
            {ocrStateNotice ? (
              <></>
            ) : null}
            {(checkInDestinations.length > 0 || selectedDestination.destinationNeedsReview) && <label htmlFor="gate-destination" className="grid gap-1 text-sm">
              {i18n?.language?.startsWith('es') ? 'Destino previsto' : 'Expected destination'}
              <BrandedSelect id="gate-destination" value={selectedDestination.destinationNeedsReview ? "unmatched" : selectedDestination.destinationId ?? ""}
                onChange={event => setCheckInDestination(event.target.value ? { id: event.target.value } : null)}>
                {selectedDestination.destinationNeedsReview && <option value="unmatched" disabled>{selectedDestination.destinationName ?? destinationNotice}</option>}
                <option value="">{i18n?.language?.startsWith('es') ? 'Sin destino especificado' : 'No destination specified'}</option>
                {checkInDestinations.map(destination => <option key={destination.id} value={destination.id}>{destination.name}</option>)}
              </BrandedSelect>

            </label>}
            {iosGate && site.isLoading && (
              <></>
            )}
            {site.error && (
              null
            )}
            <div className="gate-compact-details">


            <div className="gate-entry-notes col-span-full">
              <Label htmlFor="gate-notes">{t("gatekeeper.notes")}</Label>
              <Textarea
                id="gate-notes"
                data-testid="input-gate-notes"
                rows={3}
                className={GATE_TALL_FIELD_CLASS}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onBlur={() => setNotes(value=>checkInNotes(value))}
                placeholder={t("gatekeeper.notesPlaceholder")}
              />
            </div>

            </div>
            <input
              ref={plateInput}
              data-askv-camera="plate"
              className="hidden"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void capture(e.target.files?.[0], "plate")}
            />
            <input
              ref={vehicleInput}
              data-askv-camera="vehicle"
              className="hidden"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void capture(e.target.files?.[0], "vehicle")}
            />
            <div className="gate-entry-footer">
              <div ref={setWatchControlsTarget} data-testid="gate-entry-watch-actions" />
              <div className="gate-entry-save-actions">
                <button type="button" className="vendor-mini-card-button" data-testid="button-gate-reset-entry"
                  aria-label={i18n.language.startsWith("es") ? "Restablecer formulario" : "Reset form"}
                  title={i18n.language.startsWith("es") ? "Restablecer formulario" : "Reset form"}
                  disabled={busy || voiceTranscribing}
                  onClick={() => {
                    if (gateSaveInFlightRef.current) return;
                    resetEntry();
                    setError(null);
                    setVoiceResponse(null);
                  }}>
                  {t("common.reset", { defaultValue: "Reset" })}
                </button>
                <button type="button" className="vendor-mini-card-button" onClick={() => void checkIn()} disabled={busy || !site.data || !canRecord} data-testid="button-gate-check-in" data-guidance-id="save-check-in">
                  {busy ? t("gatekeeper.working") : t("gatekeeper.checkInVisitor")}
                </button>
              </div>
            </div>
          </CardContent>
        </Card>
        </div>
        <div id="gate-activity-panel" hidden={handoffOpen || siteLogOpen || shiftHistoryOpen || siteActivityOpen || visibleCard !== "activity"} className="min-w-0 space-y-3">
        <Card
          className="flex min-h-0 flex-col overflow-hidden !border-[color:var(--brand-primary)]"
          ref={activityCardRef}
          data-testid="gate-on-site-card"
          data-brand-outline="true"
          style={{
            borderColor: brand.primary,
            height: !panelFullscreen ? sharedCardHeight : undefined,
          }}
        >
          <SiteSecurityCardHeader ref={logHeader} leading={<div className="gate-presence-title">{cardSwitch("activity")}<LogIn data-testid="gate-checkout-icon" aria-hidden="true" style={{ color: brand.primary, transform:"scaleX(-1)" }} /><h2>{i18n?.language?.startsWith("es") ? "Salidas" : "Check-outs"}</h2></div>} actions={<div className="ml-auto flex items-center gap-2 gate-entry-actions"><SiteComMiniButton icon={<Eye aria-hidden="true"/>} aria-label="Open Site Activity" title="Site Activity" onClick={()=>{setSiteLogOpen(false);setShiftHistoryOpen(false);setSiteActivityOpen(true);}}/>


              {!iosGate && <button type="button" className="gate-presence-refresh"
                aria-label={visitSearchLabel} aria-expanded={logSearchOpen}
                title={visitSearchLabel} onClick={() => { const height = entryCardRef.current?.getBoundingClientRect().height; if (visibleCard === "entry" && height && !panelFullscreen) setSharedCardHeight(height); setShiftHistoryOpen(false); setSiteLogOpen(true); }}>
                <SphereBackButton size={33} backStyle overlay={<Search size={16.5} aria-hidden="true" />} />
              </button>}
              {fullscreenControl}
              <AskVStatusIndicator scale={1.5} />
            </div>} />
          <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
            {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
<div className="gate-presence-tabs" role="group" aria-label={t("gatekeeper.activityViews")}>
              <div className="gate-presence-minicards">
                {(["active", "departures"] as const).map(view => {
                  const label = t(view === "active" ? "gatekeeper.checkedInTab" : "gatekeeper.checkedOutTab");
                  const count = activityCounts[view];
                  const alert = activityAttention[view];
                  return <button key={view} data-guidance-id={`tab-${view}`} type="button"
                    className={`vendor-mini-card-button gate-presence-minicard${alert ? " gate-arrivals-alert" : ""}`}
                    data-unread={alert || undefined}
                    aria-label={label} aria-describedby={`gate-count-${view}${alert ? ` gate-unread-${view}` : ""}`}
                    aria-pressed={presenceView === view} onClick={() => setPresenceView(view)}>
                    <span className="gate-presence-label">{label}</span>
                    {alert && <span id={`gate-unread-${view}`} className="sr-only">{i18n?.language?.startsWith("es") ? "Actividad nueva sin revisar" : "New activity not yet viewed"}</span>}
                    <span id={`gate-count-${view}`} data-testid={`gate-count-${view}`} className="gate-presence-count" aria-live="polite" aria-atomic="true"
                      title={count == null ? (i18n?.language?.startsWith("es") ? "Recuento no disponible" : "Count unavailable") : undefined}>
                      {count == null ? "—" : count}
                    </span>
                  </button>;
                })}
              </div>
            </div>

            <div
              className="gate-presence-list min-h-0 flex-1 space-y-3 overflow-y-auto pr-1"
              data-testid={presenceView === "departures" ? "gate-recent-departures" : "gate-on-site-entries"}
              role="region"
              aria-label={t(presenceView === "departures" ? "gatekeeper.checkedOutTab" : "gatekeeper.checkedInTab")}
            >
            {activitySiteId && activityStationId && <GateFastPassTraffic siteId={activitySiteId} gateId={activityStationId} view={presenceView === "active" ? "arrivals" : "departures"} writable={canRecord && watchOnDuty && navigator.onLine} />}
            {!(areaOffline && presenceView === 'active') && <GateAreaTraffic showStatusMessages={false} siteId={activitySiteId} gateId={activityStationId} view={presenceView === 'active' ? 'on_site' : 'checked_out'} showDestinationControls={iosGate} showHeading={iosGate} showFinder={iosGate} showLoadingMessage={iosGate || presenceView !== "active"} search={visitSearch} preview={presenceView === "active" ? preview?.traffic : undefined} checkoutConfirmation={{visitIds:voiceCheckoutMatches.map(visit=>visit.id),confirm:id=>{setVoiceCheckoutMatches([]);void checkOut(id);},cancel:()=>setVoiceCheckoutMatches([])}} />}
            {presenceView === "departures" ? (
              hasSecureAreas || departures.isLoading || site.isLoading ? <></>
              : departures.isError ? null
              : matchingDepartures.length === 0 ? <p className="text-sm text-muted-foreground">{t("gatekeeper.noRecentDepartures")}</p>
              : matchingDepartures.map(visit => <GateTrafficRecord key={visit.id} testId="gate-recent-departure"
                  compact actionsBelow company={visit.company ?? undefined} plate={displayPlate(visit.plateState,visit.vehiclePlate) ?? undefined}
                  name={`${visit.firstName} ${visit.lastName}`} description={[visit.company, displayPlate(visit.plateState, visit.vehiclePlate)].filter(Boolean).join(" · ")}
                  status={t("gatekeeper.checkedOutTab")} onOpen={() => setDetailVisitId(visit.id)}
                  flags={gateRecordFlags({ ...visit, expectedMinutes: visit.expectedDurationMinutes }, i18n?.language?.startsWith("es"))}
                  action={<><Link className="gate-history-filter" aria-label={`View: ${visit.firstName} ${visit.lastName}`} href={`/gate/history?siteId=${visit.siteLocationId}&recordType=check_outs&recordId=visit%3A${visit.id}`}>{i18n?.language?.startsWith("es") ? "Ver" : "View"}</Link>{visitActions(visit, true)}</>}>
                  <span className="gate-compact-time">In · {new Date(visit.checkInTime).toLocaleString(undefined,{month:"numeric",day:"numeric",year:"2-digit",hour:"numeric",minute:"2-digit"})}</span>
                  <span className="gate-compact-time">Out · {new Date(visit.checkOutTime!).toLocaleString(undefined,{month:"numeric",day:"numeric",year:"2-digit",hour:"numeric",minute:"2-digit"})}</span>
                  <span className="gate-compact-duration">{i18n?.language?.startsWith("es") ? "Tiempo en el sitio" : "Time On Site"}: {gateDurationHHMM(Date.parse(visit.checkOutTime!) - Date.parse(visit.checkInTime))}</span>
                  {gateRecordLocation(visit) && <span className="gate-compact-location">{gateRecordLocation(visit)!.text}</span>}
                  {visit.checkOutNotes && <span className="whitespace-pre-wrap text-xs text-muted-foreground">{visit.checkOutNotes}</span>}
                </GateTrafficRecord>)
            ) : <>
            {showingVisitPreview ? null : visits.isError ? null : visits.isLoading ? (iosGate ? <></> : null) : matchingOnSiteVisits.length === 0 ? (!hasSecureAreas || areaOffline || !visitSearch) && (
              <p className="text-sm text-muted-foreground">{visitSearch
                ? i18n?.language?.startsWith("es") ? "No hay visitas que coincidan." : "No matching visits."
                : t("gatekeeper.noActive")}</p>
            ) : (!hasSecureAreas || areaOffline) && matchingOnSiteVisits.map(visit => {
              const dwell = onSiteDwell({ checkInTime: visit.checkInTime, expectedDurationMinutes: visit.expectedDurationMinutes });
              const checkoutActions = voiceCheckoutMatches.some(match=>match.id===visit.id) ? <>
                <button type="button" className="vendor-mini-card-button" disabled={busy||!canRecord} onClick={()=>{setVoiceCheckoutMatches([]);void checkOut(visit.id);}}>{t("gatekeeper.voiceConfirm")}</button>
                <button type="button" className="vendor-mini-card-button" disabled={busy} onClick={()=>setVoiceCheckoutMatches([])}>{t("common.cancel")}</button>
              </> : <button type="button" className="vendor-mini-card-button" onClick={() => setVoiceCheckoutMatches([visit])} disabled={busy || !canRecord}>{t("gatekeeper.checkOut")}</button>;
              return <GateTrafficRecord key={visit.id} name={`${visit.firstName} ${visit.lastName}`}
                compact actionsBelow company={visit.company ?? undefined} plate={displayPlate(visit.plateState,visit.vehiclePlate) ?? undefined}
                description={[visit.company, displayPlate(visit.plateState, visit.vehiclePlate), visit.siteName].filter(Boolean).join(" · ")}
                status={t("gatekeeper.checkedInTab")} overdue={dwell.overdue} onOpen={() => setDetailVisitId(visit.id)}
                className={live.flash?.visitId === visit.id ? "ring-2 ring-amber-500" : ""}
                flags={gateRecordFlags({ ...visit, expectedMinutes: visit.expectedDurationMinutes }, i18n?.language?.startsWith("es"))}
                action={<>
                  <label className="gate-history-filter">{t('gateProof.exitPhoto')} ({exitCaptures[visit.id]?.length??0})<input data-native-exit-visit={visit.id} aria-label={t('gateProof.exitPhoto')} type="file" accept="image/*" capture="environment" disabled={busy||!canRecord} className="sr-only" onChange={event=>{const file=event.target.files?.[0];if(file)void captureExit(visit.id,file);event.target.value='';}}/></label>
                  {iosGate ? <>{checkoutActions}{visitActions(visit)}</> : (
                    <div className="gate-presence-row-actions">{visitActions(visit)}{checkoutActions}</div>
                  )}
                </>}>
                <span className="gate-compact-time">In · {new Date(visit.checkInTime).toLocaleString(undefined,{month:"numeric",day:"numeric",year:"2-digit",hour:"numeric",minute:"2-digit"})}</span>
                <span className="gate-compact-duration">{i18n.language.startsWith("es") ? "Tiempo en el sitio" : "Time On Site"}: {gateDurationHHMM(Date.now()-Date.parse(visit.checkInTime))}</span>
                {gateRecordLocation(visit) && <span className="gate-compact-location">{gateRecordLocation(visit)!.text}</span>}
                {(visit.reconciliationState === "observed" || visit.reconciliationState === "needs_review" || visit.reconciliationState === "needs_supervisor_review") && <span className="text-xs text-amber-400" data-testid={`gate-reconciliation-status-${visit.id}`}>{t(visit.reconciliationState === "observed" ? "gatekeeper.reconciliationObserved" : "gatekeeper.reconciliationReview")}</span>}
              </GateTrafficRecord>;
            })}
            </>}
            </div>
            <div className="gate-checkout-footer">
              <button
                type="button"
                className="vendor-mini-card-button"
                onClick={() => { void areaTraffic.refetch(); void (presenceView === "departures" ? departures.refetch() : visits.refetch()); }}
                disabled={presenceView === "departures" ? departures.isFetching : visits.isFetching}
                data-testid="button-gate-refresh"
                aria-label={t("common.refresh")}
                title={t("common.refresh")}
              >
                <RefreshCw size={16} aria-hidden="true" />{t("common.refresh")}
              </button>
              <button type="button" className="vendor-mini-card-button" onClick={() => { setSiteLogOpen(false); setShiftHistoryOpen(true); }}>Shift history</button>
            </div>
            {iosGate && site.data ? <div className="flex shrink-0 justify-end pt-1">
              <Link className="gate-log-text-link"
                data-guidance-id="open-log"
                href={`/gate/history?siteLocationId=${site.data.site.id}`}
                data-testid="button-gate-full-history"
              >
                <History className="h-4 w-4" aria-hidden="true" />
                {t("gatekeeper.fullGateHistory")}
              </Link>
            </div> : null}
          </CardContent>
        </Card>
        <GateVisitDetails showNotices={false} visitId={detailVisitId} onClose={() => setDetailVisitId(null)} onOpenRun={(id, siteId) => { setDetailVisitId(null); setDetailRun({ id, siteId }); }} />
        <GateArrivalDetails showNotices={false} siteId={detailRun?.siteId} runId={detailRun?.id ?? null} onClose={() => setDetailRun(null)} />
        </div>
      </div>
      {!handoffOpen && siteLogOpen && <GateHistoryCard cardHeight={panelFullscreen ? undefined : sharedCardHeight} header={<SiteSecurityCardHeader leading={<div className="app-card-heading gate-entry-title flex items-center">{cardSwitch(visibleCard)}<History aria-hidden="true" /><h2>Site Log</h2></div>} actions={<div className="gate-entry-actions"><button type="button" className="gate-presence-refresh" aria-label="Close site log" onClick={() => setSiteLogOpen(false)}><SphereBackButton size={33} backStyle overlay={<X size={16.5} />} /></button>{fullscreenControl}<AskVStatusIndicator scale={1.5} /></div>} />} key={`${site.data?.site.id}:${selectedGateLocation?.id}`} embeddedSelection={{ siteId: String(site.data?.site.id ?? ""), stationId: selectedGateLocation?.id ?? "" }} onClose={() => setSiteLogOpen(false)} />}
      {!handoffOpen && !siteLogOpen && shiftHistoryOpen && <section className="sitecom-workspace-card" data-gate-workspace-card="shift-history" data-testid="gate-shift-history-panel" style={{height:panelFullscreen ? undefined : sharedCardHeight}}><SiteSecurityCardHeader leading={<div className="app-card-heading gate-entry-title flex items-center">{cardSwitch(visibleCard)}<History aria-hidden="true"/><h2>Shift history</h2></div>} actions={<div className="gate-entry-actions">{fullscreenControl}<AskVStatusIndicator scale={1.5}/></div>}/><div className="sitecom-workspace-body"><GateShiftNotesList key={selectedGateLocation?.id} embedded hideHeading stationId={selectedGateLocation?.id} /></div></section>}
      {siteActivityOpen && <section className="sitecom-workspace-card" data-gate-workspace-card="site-activity" data-testid="gate-site-activity-panel" style={{height:panelFullscreen ? undefined : sharedCardHeight}}><SiteSecurityCardHeader leading={<div className="app-card-heading gate-entry-title flex items-center">{cardSwitch(visibleCard)}<Eye aria-hidden="true"/><h2>Site Activity</h2></div>} actions={<div className="gate-entry-actions"><button type="button" className="gate-presence-refresh" aria-label="Close Site Activity" onClick={()=>setSiteActivityOpen(false)}><SphereBackButton size={33} backStyle overlay={<X size={16.5}/>} /></button>{fullscreenControl}<AskVStatusIndicator scale={1.5}/></div>}/><div className="sitecom-workspace-body"><GateSiteActivity stationId={selectedGateLocation?.id ?? ""} onHandoff={()=>setHandoffRequest(value=>value+1)}/></div></section>}
      <section id="site-activity" hidden={panelFullscreen}><GateSiteMap embedded showActivityFooter={false} showActivityPanel={false} suspended={panelFullscreen || siteActivityOpen || siteLogOpen || shiftHistoryOpen || handoffOpen} onHandoff={()=>setHandoffRequest(value=>value+1)} /></section>
    </div></MapViewport>
  );
}
