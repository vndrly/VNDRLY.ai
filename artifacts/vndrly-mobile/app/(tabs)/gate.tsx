import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { pageBack } from "@/lib/page-back";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import SphereBackButton from "@/components/SphereBackButton";
import WorkdayControls from "@/components/WorkdayControls";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { readGateAreaTraffic, recordGateMovement } from "@/lib/gate-traffic";
import GateAreaTraffic from "@/components/GateAreaTraffic";
import GateVoiceControl from "@/components/gate/GateVoiceControl";
import { useGateHeaderActions } from "@/components/gate/GateHeaderActions";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import GatePageNextSteps, { type GatePageWorkflow } from "@/components/gate/GatePageNextSteps";
import { useGateOperatingContext } from "@/hooks/use-gate-operating-context";
import { useGateSelection } from "@/lib/gate-selection";
import {
  recognitionMatchesVisit,
  vehicleAppearanceSummary,
  type GateRecognition,
} from "@workspace/plate-state";
import { Feather } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Image,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import AskVVoiceIndicator from "@/components/AskVVoiceIndicator";
import BrandTitleRow from "@/components/BrandTitleRow";
import PlateStatePicker from "@/components/PlateStatePicker";
import ScreenSafeArea from "@/components/ScreenSafeArea";
import GateSelectField from "@/components/GateSelectField";
import GateVisitActions from "@/components/GateVisitActions";
import { gateActivityEventKey, gateActivityVisits, gateLogMatches } from "@/lib/gate-activity-visits";
import { useGateActivityAttention } from "@/hooks/use-gate-activity-attention";
import GatePulse from "@/components/GatePulse";
import GateSiteGateCard from "@/components/gate/GateSiteGateCard";
import { gateDashboardCardTitle, gateDashboardRowTitle, gateDashboardTitleIcon } from "@/components/gate/gate-dashboard-density";
import { brandFocusRing } from "@/lib/brand-focus-ring";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import NativeGateJournal from "@/components/work-hub/NativeGateJournal";
import NativeJournal from "@/components/work-hub/NativeJournal";
import GateSiteGateSelect from "@/components/GateSiteGateSelect";
import { assignedReadWithOfflineFallback } from "@/lib/native-assigned-cache";
import { enqueueNativeOperation } from "@/lib/native-operation-journal-runtime";
import { isOfflineWorkHubFailure } from "@/lib/work-hub-queue-runtime";
import { OFFLINE_SIGN_IN_MS } from "@/lib/offline-sign-in";
import { nativeUuid } from "@/lib/native-uuid";
import { translateApiError } from "@/lib/apiErrors";
import { changeOverRequest } from "@/lib/change-over-api";
import {
  pickDefaultGateHostKey,
  pickNearestAssignedGateSite,
  pickPreferredGateDefaultSite,
  resolveAssignedGateSites,
  shouldApplyDefaultGateSite,
} from "@/lib/gate-default-site";
import {
  fetchSiteContext,
  type ActiveVisit,
  type SiteContext,
} from "@/lib/guest";
import {
  fetchAssignedGateSites,
  fetchPreferredPlateStates,
  deleteGateEvidence,
  fetchGatekeeperRecentVisits,
  fetchGatekeeperVisits,
  gatekeeperCheckOut,
  readGatePlate,
  submitGatekeeperVisit,
} from "@/lib/gatekeeper";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { readPendingGateCheckIn, writePendingGateCheckIn, clearPendingGateCheckIn, type PendingGateCheckIn } from "@/lib/gate-check-in-pending";
import { captureAndUploadImage } from "@/lib/photos";
import { formatPlateForDisplay } from "@/lib/plate-display";
import { createGateEventPoller } from "@/lib/gate-events";
import {
  matchGateCheckoutVisits,
  parseGateVoiceCommand,
} from "@/lib/gate-voice-entry";
import {
  setGateVoiceListening,
  subscribeGateVoiceEntry,
} from "@/lib/gate-voice-launch";
import { isAskVNaturalVoiceEnabled } from "@/lib/askv-natural-voice";
import { registerAskVControlAliases, subscribeAskVGatePrefill, type AskVGatePrefill } from "@/lib/askv-client-tools";
import { transcribeAskVRecording } from "@/lib/askv-transcribe";
import {
  createPttRecorder,
  PttMicPermissionError,
  type PttRecorder,
} from "@/lib/ptt";
import { buildHostOptions } from "@/lib/visitorCheckin";
import {
  NATIONAL_PLATE_STATE_FALLBACK,
  PLATE_OCR_STATE_CONFIDENCE_THRESHOLD,
  normalizePlateState,
  parseSpokenPlateState,
  plateMatchKey,
  reconcileAutomatedPlateUpdate,
  type PlateStateCode,
} from "@workspace/plate-state";
import {
  evaluateGpsFence,
  formatFenceMilesSentence,
  gateReviewReasons,
  onSiteDwell,
  plainGateFailure,
  type GpsLockState,
} from "@workspace/gate-booth";

/** The same expected-time choices and default the website Gate page records. */
const DEFAULT_DURATION = "240";
const DURATION_CHOICES = [
  { id: "under4h", minutes: 240 },
  { id: "allDay", minutes: 600 },
  { id: "overnight", minutes: 720 },
] as const;
const VISIT_REASONS = [
  { value: "Field work", es: "Trabajo de campo" },
  { value: "Inspection", es: "Inspección" },
  { value: "Delivery", es: "Entrega" },
  { value: "Sales call", es: "Visita de ventas" },
  { value: "Other", es: "Otro" },
] as const;

type DriverNameField = "firstName" | "lastName";
type PlateAutoFillField =
  | "firstName"
  | "lastName"
  | "company"
  | "purpose"
  | "duration";
type PlateAutoFillSnapshot = {
  matchKey: string;
  values: Partial<Record<PlateAutoFillField, string>>;
};

function driverSuggestions(
  visits: ActiveVisit[],
  field: DriverNameField | null,
  query: string,
  company: string,
): ActiveVisit[] {
  if (!field || !query.trim()) return [];
  const needle = query.trim().toLowerCase();
  const companyNeedle = company.trim().toLowerCase();
  const seen = new Set<string>();
  return [...visits]
    .sort((a, b) => Date.parse(b.checkInTime) - Date.parse(a.checkInTime))
    .filter((visit) => {
      if (!(visit[field] ?? "").trim().toLowerCase().startsWith(needle))
        return false;
      if (
        companyNeedle &&
        (visit.company ?? "").trim().toLowerCase() !== companyNeedle
      )
        return false;
      const key = `${(visit.firstName ?? "").trim().toLowerCase()}|${(visit.lastName ?? "").trim().toLowerCase()}|${(visit.company ?? "").trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}

import {
  MAX_VISIT_NOTES_LENGTH,
  createSilentGateCheckIn,
  gateCheckInDestinations,
  gateCheckInReview,
  interpretGateSpeech,
  matchGateCheckInDestination,
  readGateVoiceDraft,
  registerGateVoiceForm,
  registerVoicePageContext,
  gateDraftMatches,
  notifyGateVoiceDraftChanged,
  notifyVoicePageContextChanged,
  waitForGateCapture,
} from "@workspace/gate-booth";

if (Platform.OS === "web" && typeof document !== "undefined" && !document.getElementById("gate-log-scrollbar")) {
  const style = document.createElement("style");
  style.id = "gate-log-scrollbar";
  style.textContent = '[data-testid="gate-log-list"]{scrollbar-width:thin;scrollbar-color:#4b4b50 transparent}';
  document.head.appendChild(style);
}

/** Check-in and check-out are native, so AskV fills and submits this form directly. */
export default function GatekeeperScreen() {
  return <NativeGatekeeperScreen />;
}

export function NativeGatekeeperScreen() {
  const { user, activeMembershipId } = useAuth();
  return (
    <GatekeeperWorkspace
      key={[user?.id, activeMembershipId, user?.vendorId, user?.partnerId].join(
        ":",
      )}
    />
  );
}
function GatekeeperWorkspace() {
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const c = (en: string, es: string) => (i18n?.language?.startsWith("es") ? es : en);
  const { user, activeMembership, activeMembershipId } = useAuth();
  /** A failure on the Gate form in the same short words the website and V use. */
  const gateFailure = (e: unknown, fallback: string) => {
    const failure = e as { status?: number; code?: string } | null;
    if (failure?.code === "network.unreachable") return plainGateFailure(null);
    if (failure?.status === 401) return plainGateFailure(401);
    return translateApiError(e, t, fallback);
  };
  /** Counts check-ins kept on this device, so the offline check-out list shows them at once. */
  const [offlineSaves, setOfflineSaves] = useState(0);
  const operatingContext = useGateOperatingContext();
  const rememberedGate = useGateSelection(user, activeMembershipId);
  const qc = useQueryClient();
  const gateEventPoller = useMemo(() => createGateEventPoller(), []);
  const appliedDefault = useRef(false);
  const voiceRecorderRef = useRef<PttRecorder | null>(null);
  const plateAutoFillRef = useRef<PlateAutoFillSnapshot | null>(null);
  const voiceOperationRef = useRef<Promise<void>>(Promise.resolve());
  const voiceMountedRef = useRef(true);
  const voiceToggleRef = useRef<() => Promise<void>>(async () => undefined);
  const [siteCode, setSiteCode] = useState("");
  const [confirmedCode, setConfirmedCode] = useState<string | null>(null);
  const [resolvedPrefillSiteId, setResolvedPrefillSiteId] = useState<
    number | null
  >(null);
  const [hostKey, setHostKey] = useState<string | null>(null);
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
  const [notes, setNotes] = useState("");
  const [offlineCaptureOpen, setOfflineCaptureOpen] = useState(false);
  const [presenceView, setPresenceView] = useState<"active" | "departures">("active");
  const [visibleCard, setVisibleCard] = useState<"entry" | "log">("entry");
  const [panelFullscreen, setPanelFullscreen] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  const setShellFullscreen = useGateHeaderActions()?.setMapFullscreen;
  const togglePanelFullscreen = () => {
    setPanelFullscreen(!panelFullscreen);
    setShellFullscreen?.(!panelFullscreen);
    gateScrollRef.current?.scrollTo?.({ y: 0, animated: false });
  };
  useEffect(() => () => setShellFullscreen?.(false), [setShellFullscreen]);
  const visibleCardRef = useRef(visibleCard);
  visibleCardRef.current = visibleCard;
  const logSearchRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [logSearch, setLogSearch] = useState("");
  const [logSearchOpen, setLogSearchOpen] = useState(false);
  useEffect(() => {
    if (visibleCard !== "log" || !logSearchOpen) return;
    const frame = requestAnimationFrame(() => logSearchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [visibleCard, logSearchOpen]);
  // The Gate log card takes the entry card's height; only its list scrolls.
  const [entryCardHeight, setEntryCardHeight] = useState(0);
  const [gps, setGps] = useState<GpsLockState>("searching");
  const [origin, setOrigin] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [duration, setDuration] = useState(DEFAULT_DURATION);
  const draftRef = useRef({
    firstName,
    lastName,
    company,
    vehiclePlate,
    plateState,
    purpose,
    notes,
    duration,
  });
  draftRef.current = {
    firstName,
    lastName,
    company,
    vehiclePlate,
    plateState,
    purpose,
    notes,
    duration,
  };
  const gateDictation = useRef(createSilentGateCheckIn({ normalizePlateState, parseSpokenPlateState }));
  const entryRevision = useRef(0);
  const silentEntry = useRef(false);
  const checkoutVoiceRef = useRef<(id: number) => Promise<void>>(
    async () => {},
  );
  const gateSaveInFlightRef = useRef(false);
  const unverifiedCheckInRef = useRef<PendingGateCheckIn | null>(null);
  const pendingCheckInKey = `vndrly.gate-check-in.${user?.id}.${activeMembershipId ?? "none"}.${user?.vendorId ?? "none"}.${user?.partnerId ?? "none"}`;
  // Why the last check-in was not saved. AskV speaks it; the operator may not be looking at the screen.
  const gateSubmitFailureRef = useRef("");
  const [entryError, setEntryError] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  // AskV waits for a photo that is still uploading instead of saving the check-in without it.
  const captureState = useRef({ pending: false, error: "", id: 0 });
  const [areaDestination, setAreaDestination] = useState<{ id?: string; spoken?: string; stationId?: string } | null>(null);
  const areaDestinationRef = useRef(areaDestination);
  const [platePhotoUrl, setPlatePhotoUrl] = useState<string | null>(null);
  const gateScrollRef = useRef<ScrollView>(null);
  const plateInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const firstNameInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const lastNameInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const companyInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  useEffect(() => {
    const paths = ["/gate", "/(tabs)/gate"];
    // The hidden card stays mounted, so V can bring it forward and focus a field in it.
    const focus = (input: React.RefObject<React.ElementRef<typeof TextInput> | null>, card: "entry" | "log") => () => {
      if (!input.current) return false;
      setVisibleCard(card);
      setTimeout(() => input.current?.focus(), 0);
      return true;
    };
    const showLog = (view?: "active" | "departures") => () => {
      setVisibleCard("log");
      if (view) setPresenceView(view);
      return true;
    };
    const unregister = [
      registerAskVControlAliases(paths, "vehiclePlate", focus(plateInputRef, "entry")),
      registerAskVControlAliases(paths, "firstName", focus(firstNameInputRef, "entry")),
      registerAskVControlAliases(paths, "lastName", focus(lastNameInputRef, "entry")),
      registerAskVControlAliases(paths, "company", focus(companyInputRef, "entry")),
      registerAskVControlAliases(paths, "gateEntry", () => { setVisibleCard("entry"); return true; }),
      registerAskVControlAliases(paths, "gateLog", showLog()),
      registerAskVControlAliases(paths, "gateLogArrivals", showLog("active")),
      registerAskVControlAliases(paths, "gateLogCheckedIn", showLog("active")),
      registerAskVControlAliases(paths, "gateLogOnSite", showLog("active")),
      registerAskVControlAliases(paths, "gateLogCheckedOut", showLog("departures")),
      registerAskVControlAliases(paths, "gateLogDepartures", showLog("departures")),
      registerAskVControlAliases(paths, "gateLogSearch", () => { setVisibleCard("log"); setLogSearchOpen(true); return true; }),
    ];
    return () => unregister.forEach(remove => remove());
  }, []);
  const [captureImages, setCaptureImages] = useState<
    {
      objectPath: string;
      originalPath: string;
      kind: "plate" | "vehicle" | "crop";
      capturedAt: string;
    }[]
  >([]);
  const [vehiclePhotoUrl, setVehiclePhotoUrl] = useState<string | null>(null);
  // Read at save time so a photo stored a moment ago is attached even before the next render.
  const evidenceRef = useRef({ platePhotoUrl, vehiclePhotoUrl, captureImages });
  evidenceRef.current = { platePhotoUrl, vehiclePhotoUrl, captureImages };
  const [recognition, setRecognition] = useState<GateRecognition | null>(null);
  const [recognitionPreview, setRecognitionPreview] = useState<string | null>(
    null,
  );
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const recognitionSequence = useRef(0);
  const [busy, setBusy] = useState(false);
  const [activeNameField, setActiveNameField] =
    useState<DriverNameField | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const voiceHeldRef = useRef(false);
  const [voiceTranscribing, setVoiceTranscribing] = useState(false);
  const [voiceCheckInPending, setVoiceCheckInPending] = useState(false);
  const [voiceCheckoutMatches, setVoiceCheckoutMatches] = useState<
    ActiveVisit[]
  >([]);
  const checkoutReviewRef = useRef<ActiveVisit | undefined>(undefined);
  checkoutReviewRef.current = voiceCheckoutMatches.length === 1 ? voiceCheckoutMatches[0] : undefined;
  useEffect(() => notifyGateVoiceDraftChanged(), [voiceCheckoutMatches]);
  const [selectedPartnerId, setSelectedPartnerId] = useState<number | null>(
    null,
  );
  const [partnerMenuOpen, setPartnerMenuOpen] = useState(false);
  const [gateLocationId, setGateLocationId] = useState("");
  const [pendingAskVGate, setPendingAskVGate] = useState<{
    siteId: number;
    gateId: string;
  } | null>(null);

  const activeVisits = useQuery({
    queryKey: ["gatekeeper-visits"],
    queryFn: () =>
      user
        ? assignedReadWithOfflineFallback(
            user,
            "gate.visits",
            fetchGatekeeperVisits,
            OFFLINE_SIGN_IN_MS,
          )
        : fetchGatekeeperVisits(),
    refetchInterval: 30000,
    retry: false,
  });
  const applyPrefill = (prefill: Pick<AskVGatePrefill, "mode" | "values" | "matches" | "missing">) => {
    const values = prefill.values;
    if (
      typeof values.siteLocationId === "number" &&
      typeof values.gateStationId === "string"
    ) {
      setPendingAskVGate({
        siteId: values.siteLocationId,
        gateId: values.gateStationId,
      });
    }
    if (
      typeof values.siteLocationId === "number" &&
      Number.isSafeInteger(values.siteLocationId)
    ) {
      setResolvedPrefillSiteId(values.siteLocationId);
    }
    if (typeof values.firstName === "string")
      setFirstName(values.firstName);
    if (typeof values.lastName === "string") setLastName(values.lastName);
    if (typeof values.company === "string") setCompany(values.company);
    if (typeof values.vehiclePlate === "string")
      setVehiclePlate(values.vehiclePlate.toUpperCase());
    if (typeof values.plateState === "string")
      setPlateState(normalizePlateState(values.plateState));
    if (typeof values.purpose === "string") setPurpose(values.purpose);
    if (typeof values.notes === "string") setNotes(values.notes);
    if (values.expectedDurationMinutes != null)
      setDuration(String(values.expectedDurationMinutes));
    setPlateStateError(null);
    setOcrStateNotice(null);
    setActiveNameField(null);
    setEntryError(null);
    if (prefill.mode === "check-out") {
      setVisibleCard("log");
      setPresenceView("active");
      const ids = new Set(prefill.matches.map((match) => match.id));
      setVoiceCheckInPending(false);
      setVoiceCheckoutMatches(
        (activeVisits.data ?? []).filter((visit) => ids.has(visit.id)),
      );
    } else {
      setVisibleCard("entry");
      setVoiceCheckoutMatches([]);
      setVoiceCheckInPending(prefill.missing.length === 0);
    }
  };
  const applyPrefillRef = useRef(applyPrefill);
  applyPrefillRef.current = applyPrefill;
  useEffect(() => subscribeAskVGatePrefill((prefill) => applyPrefillRef.current(prefill)), []);
  const recentVisits = useQuery({
    queryKey: ["gatekeeper-recent-visits"],
    queryFn: fetchGatekeeperRecentVisits,
    retry: false,
  });
  const assigned = useQuery({
    queryKey: ["gatekeeper-assigned-sites", user?.vendorId],
    queryFn: () => {
      const fetcher = () =>
        resolveAssignedGateSites({
          vendorId: user?.vendorId ?? null,
          listAssigned: fetchAssignedGateSites,
          getSiteContext: fetchSiteContext,
        });
      return user
        ? assignedReadWithOfflineFallback(user, "gate.assigned", fetcher, OFFLINE_SIGN_IN_MS)
        : fetcher();
    },
    retry: false,
  });
  const assignedSites = assigned.data?.sites ?? [];
  const nearestSite = useMemo(
    () => pickNearestAssignedGateSite(assignedSites, origin),
    [assignedSites, origin],
  );
  useEffect(() => {
    if (resolvedPrefillSiteId == null || assignedSites.length === 0) return;
    const resolvedSite = assignedSites.find(
      (site) => site.id === resolvedPrefillSiteId,
    );
    if (resolvedSite) {
      appliedDefault.current = true;
      setSiteCode(resolvedSite.siteCode);
      setConfirmedCode(resolvedSite.siteCode);
    }
    setResolvedPrefillSiteId(null);
  }, [assignedSites, resolvedPrefillSiteId]);
  const appliedRememberedGate = useRef<string | null>(null);
  useEffect(() => {
    const saved = rememberedGate.selection;
    if (!saved) return;
    const key = [
      user?.id,
      activeMembershipId,
      saved.siteId,
      saved.stationId,
    ].join(":");
    if (appliedRememberedGate.current === key) return;
    const site = assignedSites.find((site) => site.id === saved.siteId);
    if (!site) return;
    appliedRememberedGate.current = key;
    appliedDefault.current = true;
    setSiteCode(site.siteCode);
    setConfirmedCode(site.siteCode);
    setGateLocationId(saved.stationId);
  }, [rememberedGate.selection, assignedSites, user?.id, activeMembershipId]);
  const locationResolved =
    origin !== null || gps === "denied" || gps === "unavailable";
  const preferredSite =
    assignedSites.find(
      (site) => site.id === rememberedGate.selection?.siteId,
    ) ??
    nearestSite ??
    pickPreferredGateDefaultSite(
      assignedSites,
      assigned.data?.defaultSite ?? null,
    );
  const defaultSiteCode = locationResolved
    ? preferredSite?.siteCode
    : undefined;
  const selectedAssignedSite =
    assignedSites.find((site) => site.siteCode === confirmedCode) ??
    preferredSite;
  useEffect(() => {
    if (selectedPartnerId !== null || !selectedAssignedSite) return;
    setSelectedPartnerId(selectedAssignedSite.partnerId);
  }, [selectedAssignedSite, selectedPartnerId]);
  const ctxQuery = useQuery<SiteContext>({
    queryKey: ["gatekeeper-site-context", confirmedCode],
    queryFn: () =>
      user
        ? assignedReadWithOfflineFallback(
            user,
            `gate.site.${confirmedCode!}`,
            () => fetchSiteContext(confirmedCode!),
            OFFLINE_SIGN_IN_MS,
          )
        : fetchSiteContext(confirmedCode!),
    enabled: !!confirmedCode,
    retry: false,
  });
  const selectedSiteId = ctxQuery.data?.site.id ?? null;
  const areaTraffic = useQuery({
    queryKey: [
      "gate-area-traffic",
      user?.id,
      activeMembershipId,
      selectedSiteId,
    ],
    queryFn: () => readGateAreaTraffic(selectedSiteId!),
    enabled: !!selectedSiteId,
    retry: false,
    refetchInterval: 15000,
  });
  const gateLocations = useQuery({
    queryKey: [
      "gate-visit-locations",
      user?.id,
      user?.vendorId,
      selectedSiteId,
    ],
    queryFn: () => {
      const read = () =>
        changeOverRequest<{
          stations: {
            id: string;
            name: string;
            latitude: number | null;
            longitude: number | null;
            geofenceRadiusM: number;
          }[];
        }>(`/stations?siteId=${selectedSiteId}`);
      return user
        ? assignedReadWithOfflineFallback(
            user,
            `gate.stations.${selectedSiteId}`,
            read,
            OFFLINE_SIGN_IN_MS,
          )
        : read();
    },
    enabled: Boolean(selectedSiteId),
    retry: false,
  });
  const isInnerGate = Boolean(
    areaTraffic.data?.gates.find((g) => g.id === gateLocationId)?.topology
      ?.area,
  );
  const selectedGate =
    gateLocations.data?.stations.find((g) => g.id === gateLocationId) ??
    (gateLocations.data?.stations.length === 1 && !gateLocationId
      ? gateLocations.data.stations[0]
      : undefined);
  useEffect(() => {
    if (gateLocations.data)
      setGateLocationId((current) =>
        gateLocations.data.stations.some((gate) => gate.id === current)
          ? current
          : "",
      );
  }, [gateLocations.data]);
  useEffect(() => {
    if (!gateLocationId || !gateLocations.data || gateLocations.data.stations.some((gate) => gate.id === gateLocationId)) return;
    // The selector can offer a gate added after this site's station list loaded.
    void gateLocations.refetch().then(({ data }) => {
      if (data && !data.stations.some((gate) => gate.id === gateLocationId))
        setGateLocationId((current) => (current === gateLocationId ? "" : current));
    });
  }, [gateLocationId, gateLocations.data]);
  useEffect(() => {
    if (
      !pendingAskVGate ||
      selectedSiteId !== pendingAskVGate.siteId ||
      !gateLocations.data
    )
      return;
    // Resolve against the newly selected site's authorized gates, never the
    // previous site's list while navigation is still loading.
    if (
      gateLocations.data.stations.some(
        (gate) => gate.id === pendingAskVGate.gateId,
      )
    )
      setGateLocationId(pendingAskVGate.gateId);
    setPendingAskVGate(null);
  }, [pendingAskVGate, selectedSiteId, gateLocations.data]);
  // Secure areas behind this gate. A picked or spoken destination belongs to the gate it was chosen at.
  const checkInDestinations = gateCheckInDestinations(areaTraffic.data?.gates ?? [], selectedGate?.id);
  const destinationContext = useRef({ stationId: selectedGate?.id, choices: checkInDestinations });
  destinationContext.current = { stationId: selectedGate?.id, choices: checkInDestinations };
  const setCheckInDestination = (value: { id?: string; spoken?: string } | null) => {
    const selection = value ? { ...value, stationId: destinationContext.current.stationId } : null;
    areaDestinationRef.current = selection;
    setAreaDestination(selection);
  };
  const readCheckInDestination = (selection = areaDestinationRef.current): { destinationId?: string; destinationName?: string; destinationNeedsReview?: boolean } => {
    const { stationId, choices } = destinationContext.current;
    if (!selection || selection.stationId !== stationId) return {};
    const match = selection.id ? choices.find((item) => item.id === selection.id)
      : selection.spoken ? matchGateCheckInDestination(selection.spoken, choices) : undefined;
    return {
      destinationId: match?.id,
      destinationName: match?.name ?? selection.spoken,
      destinationNeedsReview: !match,
    };
  };
  useEffect(() => {
    const selected = areaDestinationRef.current;
    if (selected && selected.stationId !== selectedGate?.id) setCheckInDestination(null);
  }, [selectedGate?.id]);
  const selectedDestination = readCheckInDestination(areaDestination);
  useEffect(() => {
    if (!selectedSiteId) return;
    return gateEventPoller.start(selectedSiteId, () => {
      void Promise.all([
        qc.invalidateQueries({ queryKey: ["gatekeeper-visits"] }),
        qc.invalidateQueries({ queryKey: ["gatekeeper-recent-visits"] }),
      ]);
    });
  }, [gateEventPoller, qc, selectedSiteId]);
  const preferredPlateStates = useQuery({
    queryKey: ["preferred-plate-states", ctxQuery.data?.site.id, confirmedCode],
    queryFn: () =>
      fetchPreferredPlateStates(ctxQuery.data!.site.id, confirmedCode!),
    enabled: Boolean(ctxQuery.data?.site.id && confirmedCode),
    retry: false,
  });
  const orderedStatePreferences = [
    "OK",
    ...(preferredPlateStates.data?.preferred ?? NATIONAL_PLATE_STATE_FALLBACK),
  ];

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
    if (!defaultSiteCode) return;
    appliedDefault.current = true;
    setSiteCode(defaultSiteCode);
    setConfirmedCode(defaultSiteCode);
    setHostKey(null);
  }, [confirmedCode, defaultSiteCode, siteCode]);

  const hosts = useMemo(() => buildHostOptions(ctxQuery.data), [ctxQuery.data]);
  useEffect(() => {
    if (hostKey || hosts.length === 0) return;
    const next = pickDefaultGateHostKey(hosts);
    if (next) setHostKey(next);
  }, [hostKey, hosts]);

  const brandField = [
    styles.brandField,
    { borderColor: colors.primary, color: colors.foreground },
    brandFocusRing(colors.primary),
  ];
  const matchingDrivers = useMemo(
    () =>
      driverSuggestions(
        recentVisits.data ?? [],
        activeNameField,
        activeNameField === "firstName" ? firstName : lastName,
        company,
      ),
    [activeNameField, company, firstName, lastName, recentVisits.data],
  );

  const useDriver = (visit: ActiveVisit) => {
    plateAutoFillRef.current = null;
    setFirstName(visit.firstName ?? "");
    setLastName(visit.lastName ?? "");
    setCompany(visit.company ?? company);
    if (!vehiclePlate.trim()) {
      setVehiclePlate((visit.vehiclePlate ?? "").toUpperCase());
      if (!plateState) setPlateState(normalizePlateState(visit.plateState));
    }
    if (!purpose.trim()) setPurpose(visit.purpose ?? "");
    if (duration === DEFAULT_DURATION && visit.expectedDurationMinutes)
      setDuration(String(visit.expectedDurationMinutes));
    setActiveNameField(null);
  };

  const finishGateVoiceEntry = async () => {
    const recorder = voiceRecorderRef.current;
    voiceRecorderRef.current = null;
    if (voiceMountedRef.current) setVoiceListening(false);
    setGateVoiceListening(false);
    if (!recorder) return;
    try {
      const { uri, durationSeconds } = await recorder.stop();
      if (durationSeconds < 0.4) return;
      if (voiceMountedRef.current) setVoiceTranscribing(true);
      const transcript = await transcribeAskVRecording(uri);
      if (!voiceMountedRef.current) return;
      if (gateSaveInFlightRef.current) return;
      const context = { path: "/mobile/gate", gateDraft: readGateVoiceDraft() };
      if (gateDictation.current.hear(context, transcript)) return;
      const speech = interpretGateSpeech(transcript);
      if (speech.reset) resetForm();
      if (speech.action === "cancel") return;
      const command = parseGateVoiceCommand(transcript);
      if (command.intent !== "check-out") {
        gateDictation.current.hear(context, `check in ${speech.text}`);
        return;
      }
      const fill = command.fill;
      if (!Object.keys(fill).length && !speech.submit) {
        if (voiceMountedRef.current)
          Alert.alert(t("visitor.error"), t("gatekeeper.voiceNotUnderstood"));
        return;
      }
      if (fill.firstName) setFirstName(fill.firstName);
      if (fill.lastName) setLastName(fill.lastName);
      if (fill.company) setCompany(fill.company);
      const automatedPlate = reconcileAutomatedPlateUpdate({
        currentPlate: draftRef.current.vehiclePlate,
        currentState: draftRef.current.plateState,
        automatedPlate: fill.vehiclePlate,
        automatedState: fill.plateState,
      });
      setVehiclePlate(automatedPlate.vehiclePlate ?? "");
      setPlateState(automatedPlate.plateState);
      draftRef.current = {
        ...draftRef.current,
        ...fill,
        vehiclePlate: automatedPlate.vehiclePlate ?? "",
        plateState: automatedPlate.plateState,
      };
      setPlateStateError(null);
      setOcrStateNotice(null);
      if (fill.purpose) setPurpose(fill.purpose);
      if (fill.notes) setNotes(fill.notes);
      if (fill.duration) setDuration(fill.duration);
      plateAutoFillRef.current = null;
      setActiveNameField(null);
      const matches = matchGateCheckoutVisits(
        (activeVisits.data ?? []).filter(visit => selectedSiteId == null || visit.siteLocationId === selectedSiteId),
        { ...draftRef.current, plateState: draftRef.current.plateState ?? undefined },
      );
      setVoiceCheckInPending(false);
      setVoiceCheckoutMatches(matches);
      if (!matches.length && voiceMountedRef.current)
        Alert.alert(t("visitor.error"), t("gatekeeper.voiceNoCheckoutMatch"));
      if (speech.submit && matches.length === 1) await checkoutVoiceRef.current(matches[0].id);
    } catch (error) {
      if (voiceMountedRef.current) {
        Alert.alert(
          t("visitor.error"),
          error instanceof PttMicPermissionError
            ? t("foremanHome.pttMicDeniedBody")
            : t("gatekeeper.voiceNotUnderstood"),
        );
      }
    } finally {
      if (voiceMountedRef.current) setVoiceTranscribing(false);
      await recorder.dispose();
    }
  };

  const startGateVoiceEntry = async () => {
    if (voiceRecorderRef.current) return;
    let recorder: PttRecorder | null = null;
    try {
      recorder = await createPttRecorder();
      if (!voiceMountedRef.current) {
        await recorder.dispose();
        return;
      }
      voiceRecorderRef.current = recorder;
      await recorder.start();
      if (!voiceMountedRef.current || voiceRecorderRef.current !== recorder) {
        await recorder.dispose();
        return;
      }
      setVoiceListening(true);
      setGateVoiceListening(true);
    } catch (error) {
      if (voiceRecorderRef.current === recorder)
        voiceRecorderRef.current = null;
      setGateVoiceListening(false);
      await recorder?.dispose();
      if (voiceMountedRef.current) {
        setVoiceListening(false);
        Alert.alert(
          t("visitor.error"),
          error instanceof PttMicPermissionError
            ? t("foremanHome.pttMicDeniedBody")
            : t("gatekeeper.voiceNotUnderstood"),
        );
      }
    }
  };

  voiceToggleRef.current = async () => {
    if (voiceRecorderRef.current) await finishGateVoiceEntry();
    else await startGateVoiceEntry();
  };

  // Serialize release behind microphone permission/preparation so a short hold
  // cannot leave the recorder running after the finger has lifted.
  const beginGatePtt = () => {
    if (busy || voiceTranscribing || voiceHeldRef.current) return;
    voiceHeldRef.current = true;
    const start = async () => {
      if (voiceHeldRef.current) await startGateVoiceEntry();
    };
    voiceOperationRef.current = voiceOperationRef.current.then(start, start);
  };
  const endGatePtt = () => {
    voiceHeldRef.current = false;
    voiceOperationRef.current = voiceOperationRef.current.then(finishGateVoiceEntry, finishGateVoiceEntry);
  };

  useEffect(() => {
    if (isAskVNaturalVoiceEnabled()) return;
    return subscribeGateVoiceEntry(() => {
      const toggle = () => voiceToggleRef.current();
      voiceOperationRef.current = voiceOperationRef.current.then(
        toggle,
        toggle,
      );
    });
  }, []);

  useEffect(() => {
    voiceMountedRef.current = true;
    return () => {
      voiceMountedRef.current = false;
      const recorder = voiceRecorderRef.current;
      voiceRecorderRef.current = null;
      setGateVoiceListening(false);
      void recorder?.dispose();
    };
  }, []);

  const resetForm = () => {
    entryRevision.current++;
    silentEntry.current = false;
    setCheckInDestination(null);
    captureState.current = { pending: false, error: "", id: recognitionSequence.current + 1 };
    setEntryError(null);
    setCheckoutError(null);
    draftRef.current = {
      firstName: "",
      lastName: "",
      company: "",
      vehiclePlate: "",
      plateState: null,
      purpose: "",
      notes: "",
      duration: DEFAULT_DURATION,
    };
    plateAutoFillRef.current = null;
    setFirstName("");
    setLastName("");
    setCompany("");
    setVehiclePlate("");
    setPlateState(null);
    setPlateStateError(null);
    setOcrStateNotice(null);
    setPurpose("");
    setNotes("");
    setDuration(DEFAULT_DURATION);
    setCaptureImages([]);
    setPlatePhotoUrl(null);
    setVehiclePhotoUrl(null);
    recognitionSequence.current++;
    setRecognition(null);
    setRecognitionPreview(null);
    setRecognitionError(null);
    setHostKey(null);
    setActiveNameField(null);
    setVoiceCheckInPending(false);
    setVoiceCheckoutMatches([]);
    notifyGateVoiceDraftChanged();
  };
  const resetGateRef = useRef(resetForm);
  resetGateRef.current = resetForm;
  const voiceSiteRef = useRef(selectedSiteId);
  voiceSiteRef.current = selectedSiteId;
  const [hostType, hostId] = (hostKey ?? "").split(":");
  // What AskV reads back and the voice tools verify, beyond the typed fields. Same shape the website form publishes.
  const voiceContextRef = useRef<Record<string, unknown>>({});
  voiceContextRef.current = {
    siteName: ctxQuery.data?.site.name,
    gateStationName: selectedGate?.name,
    ...(hostType === "partner" && Number(hostId) ? { hostType, hostPartnerId: Number(hostId) }
      : hostType === "vendor" && Number(hostId) ? { hostType, hostVendorId: Number(hostId) } : {}),
    gateStationId: selectedGate?.id,
    // Several gates, none picked, and the operator's own watch is not at this site: V asks which, and the answer picks it.
    ...(!selectedGate && (gateLocations.data?.stations.length ?? 0) > 1 && operatingContext.operating?.siteId !== selectedSiteId
      ? { gateChoices: gateLocations.data!.stations.map((gate) => ({ id: gate.id, name: gate.name })) } : {}),
    platePhotoUrl: platePhotoUrl ?? undefined,
    vehiclePhotoUrl: vehiclePhotoUrl ?? undefined,
    gateCapture: { images: captureImages },
    latitude: origin?.latitude,
    longitude: origin?.longitude,
  };
  const chooseGateRef = useRef((_id: string) => {});
  chooseGateRef.current = (id) => {
    setGateLocationId(id);
    if (selectedSiteId) rememberedGate.save(selectedSiteId, id);
  };
  const gateSavedFlagsRef = useRef<string[]>([]);
  const submitGateRef = useRef<(voice: boolean, reviewKey?: string) => Promise<boolean>>(async () => false);
  useEffect(
    () =>
      registerGateVoiceForm({
        read: () => ({
          ...draftRef.current,
          ...readCheckInDestination(),
          checkoutReview: checkoutReviewRef.current,
          voiceMode: "check-in",
          entryRevision: entryRevision.current,
          silentCheckIn: silentEntry.current,
          capturePending: captureState.current.pending,
          captureError: captureState.current.error,
          captureId: captureState.current.id,
          expectedDurationMinutes: Number(draftRef.current.duration),
          siteLocationId: voiceSiteRef.current,
          ...voiceContextRef.current,
        }),
        saved: (submitted) => {
          if (submitted.checkoutCompleted === true) {
            setVoiceCheckoutMatches([]);
            void qc.invalidateQueries({ queryKey: ["gatekeeper-visits"] });
            return;
          }
          if (
            gateDraftMatches(
              { ...draftRef.current, siteLocationId: voiceSiteRef.current },
              submitted,
            )
          )
            resetGateRef.current();
        },
        fill: (values) => applyPrefillRef.current({
          mode: "check-in", values, matches: [],
          missing: ["firstName", "lastName"].filter((key) => !values[key]),
        }),
        open: () => {
          if (gateSaveInFlightRef.current) return;
          silentEntry.current = true;
          gateScrollRef.current?.scrollTo({ y: 0, animated: true });
          setVoiceCheckInPending(false);
          setVoiceCheckoutMatches([]);
          setEntryError(null);
          notifyGateVoiceDraftChanged();
        },
        dismissCheckIn: () => { silentEntry.current = false; notifyGateVoiceDraftChanged(); },
        fillCheckIn: values => {
          if (gateSaveInFlightRef.current) return;
          const current = draftRef.current;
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
          if (typeof values.note === "string" && values.note.trim()) {
            const note = values.note.trim();
            const notes = current.notes.trim();
            if (!notes.split("\n").includes(note)) next.notes = [notes, note].filter(Boolean).join("\n").slice(0, MAX_VISIT_NOTES_LENGTH);
          }
          silentEntry.current = true;
          plateAutoFillRef.current = null;
          draftRef.current = next;
          setFirstName(next.firstName);
          setLastName(next.lastName);
          setCompany(next.company);
          setVehiclePlate(next.vehiclePlate);
          setPlateState(next.plateState);
          setNotes(next.notes);
          setPlateStateError(null);
          setOcrStateNotice(null);
          setActiveNameField(null);
          setVoiceCheckInPending(false);
          notifyGateVoiceDraftChanged();
        },
        confirmCheckIn: async (reviewKey) => {
          const scope = captureAuthScope();
          const changed = () => gateCheckInReview(readGateVoiceDraft())?.key !== reviewKey;
          if (changed()) throw new Error("The check-in changed. Review it before confirming.");
          await waitForGateCapture();
          if (!isAuthScopeCurrent(scope)) throw new Error("Your active account changed. Review the check-in again.");
          if (changed()) throw new Error("The check-in changed. Review it before confirming.");
          if (!(await submitGateRef.current(true, reviewKey))) throw new Error(gateSubmitFailureRef.current || "Check-in could not be saved. Review the Gate form.");
          return gateSavedFlagsRef.current;
        },
        chooseGate: (id) => chooseGateRef.current(id),
        cancel: () => resetGateRef.current(),
      }),
    [],
  );
  useEffect(
    () => notifyGateVoiceDraftChanged(),
    [
      firstName,
      lastName,
      company,
      vehiclePlate,
      plateState,
      purpose,
      notes,
      duration,
      selectedSiteId,
      ctxQuery.data?.site.name,
      selectedGate?.id,
      gateLocations.data?.stations,
      operatingContext.operating?.siteId,
      hostKey,
      selectedDestination.destinationId,
      selectedDestination.destinationName,
      selectedDestination.destinationNeedsReview,
      platePhotoUrl,
      vehiclePhotoUrl,
      captureImages,
      origin?.latitude,
      origin?.longitude,
    ],
  );
  // AskV answers "what is on this screen" and "what is missing" from this, never from the typed values.
  const pageFieldsRef = useRef<{ label: string; filled: boolean; required: boolean; invalid: boolean }[]>([]);
  pageFieldsRef.current = [
    { label: "Vehicle plate", filled: !!vehiclePlate.trim(), required: true, invalid: false },
    { label: "Plate state", filled: !!plateState, required: false, invalid: !!plateStateError },
    { label: "First name", filled: !!firstName.trim(), required: true, invalid: false },
    { label: "Last name", filled: !!lastName.trim(), required: true, invalid: false },
    { label: "Company", filled: !!company.trim(), required: false, invalid: false },
  ];
  useEffect(() => registerVoicePageContext(() => ({
    path: "/gate", title: "Gate",
    activity: {
      title: visibleCardRef.current === "log" ? "Gate log" : "Gate entry",
      kind: "form" as const,
      fields: pageFieldsRef.current,
      controls: [
        { label: "Submit Check-In", disabled: gateSaveInFlightRef.current },
        { label: visibleCardRef.current === "log" ? "Show Gate entry" : "Show Gate log", disabled: false },
      ],
    },
  })), []);
  useEffect(() => notifyVoicePageContextChanged(), [vehiclePlate, plateState, plateStateError, firstName, lastName, company, visibleCard]);
  useEffect(() => {
    if (voiceCheckInPending || voiceListening || voiceTranscribing) setVisibleCard("entry");
  }, [voiceCheckInPending, voiceListening, voiceTranscribing]);

  useEffect(() => {
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;
    void (async () => {
      setGps("searching");
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (perm.status !== "granted") {
          setOrigin(null);
          setGps("denied");
          return;
        }
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, distanceInterval: 8 },
          (pos) => {
            if (cancelled) return;
            setGps("locked");
            setOrigin({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            });
          },
        );
      } catch {
        if (!cancelled) {
          setOrigin(null);
          setGps("unavailable");
        }
      }
    })();
    return () => {
      cancelled = true;
      // In a browser the location watch cannot be removed and throws; that must not take the screen down.
      try {
        subscription?.remove();
      } catch {}
    };
  }, []);

  const fence = evaluateGpsFence({
    gps,
    origin,
    site:
      selectedGate?.latitude != null && selectedGate.longitude != null
        ? {
            latitude: selectedGate.latitude,
            longitude: selectedGate.longitude,
            siteRadiusMeters: selectedGate.geofenceRadiusM ?? 500,
          }
        : null,
  });
  const fenceCopy = formatFenceMilesSentence(fence);
  const selectedActiveVisits = (activeVisits.data ?? []).filter(
    (visit) =>
      selectedSiteId == null || visit.siteLocationId === selectedSiteId,
  );
  const onSiteVisits = selectedActiveVisits.filter(
    (visit) => !visit.checkOutTime && visit.admissionStatus !== "pending",
  );
  const logTraffic = useQuery({
    queryKey: ["gate-area-traffic", user?.id, activeMembershipId, selectedSiteId, selectedGate?.id],
    queryFn: () => readGateAreaTraffic(selectedSiteId!, selectedGate?.id),
    enabled: !!selectedSiteId,
    refetchInterval: 15000,
    retry: false,
  });
  const hasSecureAreas = (logTraffic.data ?? areaTraffic.data)?.gates.some(
    gate => gate.topology?.area || gate.topology?.destinations?.length,
  ) ?? false;
  const recentDepartures = (recentVisits.data ?? [])
    .filter((visit) => visit.siteLocationId === selectedSiteId && !!visit.checkOutTime)
    .sort((a, b) => Date.parse(b.checkOutTime!) - Date.parse(a.checkOutTime!))
    .slice(0, 100);
  const matchesLog = (visit: { firstName?: string | null; lastName?: string | null; company?: string | null; vehiclePlate?: string | null }) =>
    gateLogMatches(logSearch, [`${visit.firstName ?? ""} ${visit.lastName ?? ""}`, visit.company, visit.vehiclePlate]);
  const shownOnSite = onSiteVisits.filter(matchesLog);
  const shownDepartures = recentDepartures.filter(matchesLog);
  const areaDepartures = gateActivityVisits(logTraffic.data, selectedGate?.id, "checked_out");
  const readyToCheckOut = areaDepartures.some(visit => !visit.checkOutTime);
  // Show the spoken checkout review in the panel containing the saved visit.
  useEffect(() => {
    if (!voiceCheckoutMatches.length) return;
    setVisibleCard("log");
    const ready = areaDepartures.some(row => !row.checkOutTime && voiceCheckoutMatches.some(match => match.id === row.id));
    setPresenceView(ready ? "departures" : "active");
  }, [voiceCheckoutMatches, logTraffic.data, selectedGate?.id]);
  const activityCounts = {
    active: hasSecureAreas ? gateActivityVisits(logTraffic.data, selectedGate?.id, "on_site").length : onSiteVisits.length,
    departures: hasSecureAreas ? areaDepartures.filter(visit => visit.checkOutTime).length : recentDepartures.length,
  };
  const logLoaded = !!selectedSiteId && logTraffic.isSuccess;
  const activityAttention = useGateActivityAttention(
    JSON.stringify([user?.id, activeMembershipId, selectedSiteId, selectedGate?.id]),
    {
      arrivals: null,
      active: logLoaded && (hasSecureAreas || activeVisits.isSuccess) ? (hasSecureAreas
        ? gateActivityVisits(logTraffic.data, selectedGate?.id, "on_site").map((visit) => gateActivityEventKey(visit, "on_site", selectedGate?.id))
        : onSiteVisits.map((visit) => `visit:${visit.id}`)) : null,
      departures: logLoaded && (hasSecureAreas || recentVisits.isSuccess) ? (hasSecureAreas
        ? areaDepartures.map((visit) => gateActivityEventKey(visit, "departures", selectedGate?.id))
        : recentDepartures.map((visit) => `visit:${visit.id}:${visit.checkOutTime}`)) : null,
    },
    visibleCard === "log" ? presenceView : null,
  );
  const cardSwap = (card: "entry" | "log") => (
    <GatePulse period={2000} active={card === "entry" && (readyToCheckOut || activityAttention.active || activityAttention.departures)}>
      <SphereBackButton
        size={44}
        testID={`gate-card-switch-${card}`}
        accessibilityLabel={card === "entry" ? c("Show gate activity", "Ver actividad del acceso") : c("Show check in / out", "Volver a entrada / salida")}
        overlay={<Feather name="copy" size={12} color="#ffffff" />}
        onPress={() => {
          if (card === "log") return setVisibleCard("entry");
          const unread = (["departures", "active"] as const).find((view) => activityAttention[view]);
          if (readyToCheckOut) setPresenceView("departures");
          else if (unread) setPresenceView(unread);
          setVisibleCard("log");
        }}
      />
    </GatePulse>
  );
  const holdsHere = !busy && !!operatingContext.holdsGate?.(selectedSiteId, selectedGate?.id);
  const refreshLog = () => {
    void logTraffic.refetch();
    void (presenceView === "departures" ? recentVisits.refetch() : activeVisits.refetch());
  };

  const fenceSentence =
    fenceCopy.kind === "searching"
      ? t("gatekeeper.gpsSearching")
      : fenceCopy.kind === "denied"
        ? t("gatekeeper.gpsDenied")
        : fenceCopy.kind === "unavailable"
          ? t("gatekeeper.gpsUnavailable")
          : fenceCopy.kind === "noSite"
            ? t("gatekeeper.gpsNoSite")
            : fenceCopy.kind === "inside"
              ? t("gatekeeper.gpsMilesInside", {
                  miles: fenceCopy.miles,
                  site: ctxQuery.data?.site.name ?? "",
                  radius: fenceCopy.radius,
                })
              : t("gatekeeper.gpsMilesTooFar", {
                  miles: fenceCopy.miles,
                  site: ctxQuery.data?.site.name ?? "",
                  radius: fenceCopy.radius,
                });

  const previousRecognitionSite = useRef(selectedSiteId);
  useEffect(() => {
    if (
      previousRecognitionSite.current != null &&
      previousRecognitionSite.current !== selectedSiteId
    ) {
      recognitionSequence.current++;
      setRecognition(null);
    }
    previousRecognitionSite.current = selectedSiteId;
  }, [selectedSiteId]);
  useEffect(
    () => () => {
      recognitionSequence.current++;
    },
    [],
  );

  const onCaptureEvidence = async (kind: "plate" | "vehicle") => {
    if (captureImages.length >= 12) {
      setRecognitionError(t("gatekeeper.captureLimit"));
      return;
    }
    const plateAtCapture = draftRef.current.vehiclePlate, stateAtCapture = draftRef.current.plateState;
    const sequence = ++recognitionSequence.current;
    let uploaded = false;
    captureState.current = { pending: true, error: "", id: sequence };
    notifyGateVoiceDraftChanged();
    setBusy(true);
    setRecognition(null);
    setRecognitionError(null);
    try {
      const result = await captureAndUploadImage({
        maxBytes: 8 * 1024 * 1024,
        purpose: "gate-evidence",
        authScope: captureAuthScope(),
      });
      if (!result) return;
      if (sequence !== recognitionSequence.current) {
        void deleteGateEvidence(result.objectPath);
        return;
      }
      setRecognitionPreview(result.localUri ?? null);
      const image = {
        objectPath: result.objectPath,
        originalPath: result.objectPath,
        kind,
        capturedAt: new Date().toISOString(),
      };
      evidenceRef.current = {
        ...evidenceRef.current,
        captureImages: [...evidenceRef.current.captureImages, image],
        [kind === "plate" ? "platePhotoUrl" : "vehiclePhotoUrl"]: result.objectPath,
      };
      setCaptureImages((images) => [...images, image]);
      if (kind === "plate") {
        setPlatePhotoUrl(result.objectPath);
      } else {
        setVehiclePhotoUrl(result.objectPath);
      }
      uploaded = true;
      const candidate = await readGatePlate(result.objectPath, kind);
      if (sequence === recognitionSequence.current) {
        const recognized = { ...candidate, state: candidate.stateConfidence != null && candidate.stateConfidence >= PLATE_OCR_STATE_CONFIDENCE_THRESHOLD ? candidate.state : null };
        setRecognition(recognized);
        if (draftRef.current.vehiclePlate === plateAtCapture && draftRef.current.plateState === stateAtCapture) applyRecognition(recognized);
      }
    } catch {
      if (sequence === recognitionSequence.current) {
        if (!uploaded) captureState.current.error = t("gatekeeper.recognitionCaptureFailed");
        setRecognitionError(
          t(
            uploaded
              ? "gatekeeper.recognitionUnavailable"
              : "gatekeeper.recognitionCaptureFailed",
          ),
        );
      }
    } finally {
      setBusy(false);
      // Publish after React commits the stored photo into the live draft.
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (captureState.current.id === sequence) {
        captureState.current.pending = false;
        notifyGateVoiceDraftChanged();
      }
    }
  };

  const applyRecognition = (recognition: GateRecognition) => {
    if (!recognition.plate || (recognition.plateConfidence != null && recognition.plateConfidence < 0.8)) return;
    const automated = reconcileAutomatedPlateUpdate({
      currentPlate: draftRef.current.vehiclePlate,
      currentState: draftRef.current.plateState,
      automatedPlate: recognition.plate,
      automatedState: recognition.state,
    });
    draftRef.current = { ...draftRef.current, vehiclePlate: automated.vehiclePlate ?? "", plateState: automated.plateState };
    setVehiclePlate(automated.vehiclePlate ?? "");
    setPlateState(automated.plateState);
    setPlateStateError(null);
    setOcrStateNotice(
      automated.plateState
        ? {
            suggestedState: automated.plateState,
            selectedState: automated.plateState,
          }
        : null,
    );
    setVoiceCheckoutMatches(
      onSiteVisits.filter((visit) =>
        recognitionMatchesVisit(recognition, visit),
      ),
    );
    setRecognition(null);
  };

  const forgetPlateAutoFill = (field: PlateAutoFillField) => {
    const snapshot = plateAutoFillRef.current;
    if (!snapshot) return;
    delete snapshot.values[field];
    if (Object.keys(snapshot.values).length === 0)
      plateAutoFillRef.current = null;
  };

  const currentPlateMatchKey = plateMatchKey(plateState, vehiclePlate);
  useEffect(() => {
    const snapshot = plateAutoFillRef.current;
    if (!snapshot || snapshot.matchKey === currentPlateMatchKey) return;
    if (snapshot.values.firstName === firstName) setFirstName("");
    if (snapshot.values.lastName === lastName) setLastName("");
    if (snapshot.values.company === company) setCompany("");
    if (snapshot.values.purpose === purpose) setPurpose("");
    if (snapshot.values.duration === duration) setDuration(DEFAULT_DURATION);
    plateAutoFillRef.current = null;
  }, [currentPlateMatchKey]);

  useEffect(() => {
    const normalized = vehiclePlate.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (normalized.length < 3 || !plateState || silentEntry.current) return;
    const exactKey = plateMatchKey(plateState, vehiclePlate);
    const prior = [...(recentVisits.data ?? [])]
      .filter(
        (visit) =>
          selectedSiteId == null || visit.siteLocationId === selectedSiteId,
      )
      .filter((visit) => {
        if (
          (visit.vehiclePlate ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") !==
          normalized
        )
          return false;
        if (!plateState) return true;
        const visitState = normalizePlateState(visit.plateState);
        return (
          !visitState ||
          plateMatchKey(visitState, visit.vehiclePlate) === exactKey
        );
      })
      .sort((a, b) => {
        const priority = (visit: ActiveVisit) =>
          exactKey &&
          plateMatchKey(visit.plateState, visit.vehiclePlate) === exactKey
            ? 0
            : 1;
        return (
          priority(a) - priority(b) ||
          Date.parse(b.checkInTime) - Date.parse(a.checkInTime)
        );
      })[0];
    if (!prior) return;
    const values =
      plateAutoFillRef.current?.matchKey === exactKey
        ? { ...plateAutoFillRef.current.values }
        : {};
    if (!firstName && prior.firstName) {
      values.firstName = prior.firstName;
      setFirstName(prior.firstName);
    }
    if (!lastName && prior.lastName) {
      values.lastName = prior.lastName;
      setLastName(prior.lastName);
    }
    if (!company && prior.company) {
      values.company = prior.company;
      setCompany(prior.company);
    }
    if (!purpose && prior.purpose) {
      values.purpose = prior.purpose;
      setPurpose(prior.purpose);
    }
    if (duration === DEFAULT_DURATION && prior.expectedDurationMinutes) {
      values.duration = String(prior.expectedDurationMinutes);
      setDuration(values.duration);
    }
    if (exactKey && Object.keys(values).length > 0) {
      plateAutoFillRef.current = { matchKey: exactKey, values };
    }
  }, [
    company,
    duration,
    firstName,
    lastName,
    plateState,
    purpose,
    recentVisits.data,
    vehiclePlate,
  ]);

  /** Saves the check-in. When AskV submits it there are no dialogs: the reason is kept for AskV to speak. */
  const onCheckIn = async (voice = false, reviewedKey?: string): Promise<boolean> => {
    const fail = (message: string) => {
      gateSubmitFailureRef.current = message;
      setEntryError(message);
      if (!voice) Alert.alert(t("visitor.error"), message);
      return false;
    };
    const scope = captureAuthScope();
    gateSubmitFailureRef.current = "";
    setEntryError(null);
    const operating = voice ? await operatingContext.settled() : null;
    if (!isAuthScopeCurrent(scope)) return fail("Your active account changed. Review the check-in again.");
    if (reviewedKey && gateCheckInReview(readGateVoiceDraft())?.key !== reviewedKey) return fail("The check-in changed. Review it before confirming.");
    // A spoken check-in at the selected site without a picked gate is recorded at the operator's own gate there.
    const gateStationId = selectedGate?.id ??
      (operating?.operating?.siteId === selectedSiteId ? operating?.operating?.stationId : undefined);
    if (!(operating ?? operatingContext).canOperate(selectedSiteId, gateStationId))
      return fail(t("gateOperating.readOnly"));
    if (gateSaveInFlightRef.current) {
      gateSubmitFailureRef.current = "A check-in is already saving.";
      return false;
    }
    const {
      firstName,
      lastName,
      company,
      vehiclePlate,
      plateState,
      purpose,
      notes,
      duration,
    } = draftRef.current;
    const ctx = ctxQuery.data;
    if (!ctx) return fail(t("visitor.siteLookupFailed"));
    if ((gateLocations.data?.stations.length ?? 0) > 1 && !gateStationId)
      return fail(t("gatekeeper.selectGateLocation"));
    const destination = readCheckInDestination();
    const statedDestination =
      destination.destinationNeedsReview && destination.destinationName
        ? "Destination stated: " + destination.destinationName
        : "";
    const visitNotes = statedDestination
      ? [notes.trim(), statedDestination].filter(Boolean).join("\n").slice(0, MAX_VISIT_NOTES_LENGTH)
      : notes;
    const fingerprint = JSON.stringify({ actor: pendingCheckInKey, firstName, lastName, company, vehiclePlate, plateState, siteId: ctx.site.id, gateStationId, purpose, notes: visitNotes, duration });
    setPlateStateError(null);
    gateSaveInFlightRef.current = true;
    setBusy(true);
    let responseReceived = Boolean(unverifiedCheckInRef.current?.visitId);
    let dispatched = false;
    let recoveryLoaded = false;
    try {
      if (!isAuthScopeCurrent(scope)) return fail("Your active account changed. Review the check-in again.");
      unverifiedCheckInRef.current = await readPendingGateCheckIn(pendingCheckInKey);
      recoveryLoaded = true;
      if (!isAuthScopeCurrent(scope)) return fail("Your active account changed. Review the check-in again.");
    if (unverifiedCheckInRef.current && unverifiedCheckInRef.current.fingerprint !== fingerprint)
      return fail("An earlier check-in is not verified. Inspect that original visit before recording another.");
    if (unverifiedCheckInRef.current && !unverifiedCheckInRef.current.visitId)
      return fail("The earlier check-in has no verified receipt. Inspect the Gate log before retrying; no duplicate was sent.");
      const retained = unverifiedCheckInRef.current;
      unverifiedCheckInRef.current ??= { fingerprint, flags: [] };
      if (!retained?.visitId) {
        // Only a failed read can prove this attempt never dispatched a mutation.
        // A lost POST response may already have committed and must never be queued again.
        const probeAbort = new AbortController();
        const probeLimit = setTimeout(() => probeAbort.abort(), 12_000);
        try { await apiFetch(`/api/visits?activeOnly=true&siteLocationId=${ctx.site.id}&limit=1`, { signal: probeAbort.signal }); }
        finally { clearTimeout(probeLimit); }
        if (!isAuthScopeCurrent(scope)) throw new Error("Your active account changed. Review the check-in again.");
        if (reviewedKey && gateCheckInReview(readGateVoiceDraft())?.key !== reviewedKey) throw new Error("The check-in changed. Review it before confirming.");
        await writePendingGateCheckIn(pendingCheckInKey, unverifiedCheckInRef.current!);
        const accountChanged = !isAuthScopeCurrent(scope);
        const reviewChanged = reviewedKey && gateCheckInReview(readGateVoiceDraft())?.key !== reviewedKey;
        if (accountChanged || reviewChanged) {
          // This exact receipt was persisted but no mutation has been dispatched.
          await clearPendingGateCheckIn(pendingCheckInKey);
          unverifiedCheckInRef.current = null;
          return fail(accountChanged ? "Your active account changed. Review the check-in again." : "The check-in changed. Review it before confirming.");
        }
        dispatched = true;
      }
      const result = retained?.visitId ? { ok: true as const, visitId: retained.visitId, flags: retained.flags } : await submitGatekeeperVisit({
        ctx,
        firstName,
        lastName,
        company,
        vehiclePlate,
        plateState,
        purpose,
        notes: visitNotes,
        durationStr: duration,
        platePhotoUrl: evidenceRef.current.platePhotoUrl ?? undefined,
        vehiclePhotoUrl: evidenceRef.current.vehiclePhotoUrl ?? undefined,
        gateCapture: {
          images: evidenceRef.current.captureImages,
        },
        coordinates: origin,
        gateStationId,
        destinationId: destination.destinationId,
      });
      if (!result.ok) { await clearPendingGateCheckIn(pendingCheckInKey); unverifiedCheckInRef.current = null; return fail(t("visitor.locationDenied")); }
      responseReceived = true;
      const flags = [...(result.flags ?? [])];
      unverifiedCheckInRef.current = { fingerprint, visitId: result.visitId, flags };
      await writePendingGateCheckIn(pendingCheckInKey, unverifiedCheckInRef.current);
      if (!isAuthScopeCurrent(scope)) throw new Error("Your active account changed. The saved check-in was not verified.");
      if (!Number.isSafeInteger(result.visitId) || result.visitId <= 0) throw new Error("The check-in returned no valid visit ID.");
      const readbackAbort = new AbortController();
      const readbackLimit = setTimeout(() => readbackAbort.abort(), 15_000);
      let saved: ActiveVisit & { checkInGateStationId?: string | null };
      try { saved = await apiFetch<ActiveVisit & { checkInGateStationId?: string | null }>(`/api/visits/${result.visitId}`, { signal: readbackAbort.signal }); }
      finally { clearTimeout(readbackLimit); }
      if (!isAuthScopeCurrent(scope)) throw new Error("Your active account changed. The saved check-in was not verified.");
      const text = (value: string | null | undefined) => (value ?? "").trim();
      if (!saved || saved.id !== result.visitId || saved.siteLocationId !== ctx.site.id ||
          text(saved.firstName) !== firstName.trim() || text(saved.lastName) !== lastName.trim() ||
          text(saved.company) !== company.trim() || text(saved.vehiclePlate) !== vehiclePlate.trim() ||
          text(saved.plateState) !== text(plateState) || text(saved.checkInGateStationId) !== text(gateStationId) ||
          !saved.checkInTime || saved.checkOutTime)
        throw new Error("Saved check-in readback did not match the reviewed visitor, site and gate. The check-in is not verified; no duplicate was sent.");
      await clearPendingGateCheckIn(pendingCheckInKey);
      unverifiedCheckInRef.current = null;
      gateSavedFlagsRef.current = flags;
      resetForm();
      // The crossing is saved. Refresh the lists without holding up the receipt.
      void Promise.allSettled([
        qc.invalidateQueries({ queryKey: ["gatekeeper-visits"] }),
        qc.invalidateQueries({ queryKey: ["gatekeeper-recent-visits"] }),
      ]);
      if (!voice)
        Alert.alert(
          t("gatekeeper.checkedInTitle"),
          t("gatekeeper.checkedInBody"),
        );
      return true;
    } catch (e) {
      if (!recoveryLoaded) return fail("The retained check-in could not be read. No check-in was sent.");
      if (responseReceived) return fail("Check-in not verified: " + (e instanceof Error ? e.message : "Readback failed") + ". Inspect the original visit; no duplicate will be sent.");
      if (dispatched && [400, 401, 403, 404, 409, 422].includes((e as { status?: number })?.status ?? 0)) {
        try { await clearPendingGateCheckIn(pendingCheckInKey); unverifiedCheckInRef.current = null; }
        catch { return fail("The refused check-in receipt could not be cleared. No retry was sent."); }
        return fail(gateFailure(e, t("tickets.errorCheckIn")));
      }
      if (dispatched) return fail("Check-in not verified: the dispatched request returned no verified receipt. Inspect the Gate log before retrying; no duplicate was queued or sent.");
      unverifiedCheckInRef.current = null;
      if (!isAuthScopeCurrent(scope)) return fail("Your active account changed. The check-in was not verified.");
      if (!user || !isOfflineWorkHubFailure(e))
        return fail(gateFailure(e, t("tickets.errorCheckIn")));
      // No connection never stops a check-in: it is kept on this device and uploads, flagged, when the connection returns.
      try {
        await enqueueNativeOperation(user, {
          operationId: nativeUuid(),
          domain: "gate",
          capturedAt: new Date().toISOString(),
          payload: {
            siteLocationId: ctx.site.id,
            gateStationId,
            direction: "entry",
            plate: vehiclePlate.trim().slice(0, 32) || undefined,
            plateState: plateState ?? undefined,
            reportedVisitor: {
              firstName: firstName.trim().slice(0, 100),
              lastName: lastName.trim().slice(0, 100),
              company: company.trim().slice(0, 200) || undefined,
              purpose: purpose.trim().slice(0, 500) || undefined,
              notes: visitNotes.trim().slice(0, 2000) || undefined,
            },
          },
        });
      } catch {
        return fail(t("gateOffline.storageError"));
      }
      unverifiedCheckInRef.current = null;
      gateSavedFlagsRef.current = ["No connection, saved on this device"];
      resetForm();
      setOfflineSaves((count) => count + 1);
      if (!voice)
        Alert.alert(
          t("gatekeeper.savedOnDeviceTitle"),
          t("gatekeeper.savedOnDeviceBody"),
        );
      return true;
    } finally {
      gateSaveInFlightRef.current = false;
      setBusy(false);
    }
  };
  submitGateRef.current = onCheckIn;

  const [exitCaptures, setExitCaptures] = useState<
    Record<
      number,
      NonNullable<
        import("@/lib/gatekeeper").GatekeeperVisitInput["gateCapture"]
      >["images"]
    >
  >({});
  const captureContext = useRef({
    user: user?.id,
    membership: activeMembershipId,
    site: selectedSiteId,
    gate: selectedGate?.id,
  });
  useEffect(() => {
    const previous = captureContext.current;
    const next = {
      user: user?.id,
      membership: activeMembershipId,
      site: selectedSiteId,
      gate: selectedGate?.id,
    };
    captureContext.current = next;
    if (
      previous.user === next.user &&
      previous.membership === next.membership &&
      (!previous.site || previous.site === next.site) &&
      (!previous.gate || previous.gate === next.gate)
    )
      return;
    recognitionSequence.current++;
    setExitCaptures({});
    setCaptureImages([]);
    setPlatePhotoUrl(null);
    setVehiclePhotoUrl(null);
    setRecognition(null);
    setRecognitionPreview(null);
  }, [user?.id, activeMembershipId, selectedSiteId, selectedGate?.id]);
  const captureExit = async (visitId: number) => {
    if (busy || !operatingContext.canOperate(selectedSiteId, selectedGate?.id))
      return;
    const sequence = recognitionSequence.current;
    setBusy(true);
    try {
      if ((exitCaptures[visitId]?.length ?? 0) >= 12)
        throw Error(t("gatekeeper.captureLimit"));
      const photo = await captureAndUploadImage({
        maxBytes: 8 * 1024 * 1024,
        purpose: "gate-evidence",
        authScope: captureAuthScope(),
      });
      if (photo && sequence === recognitionSequence.current)
        setExitCaptures((previous) => ({
          ...previous,
          [visitId]: [
            ...(previous[visitId] ?? []),
            {
              objectPath: photo.objectPath,
              originalPath: photo.objectPath,
              kind: "vehicle",
              capturedAt: new Date().toISOString(),
            },
          ],
        }));
    } catch (error) {
      Alert.alert(
        t("visitor.error"),
        error instanceof Error ? error.message : t("gateProof.unavailable"),
      );
    } finally {
      setBusy(false);
    }
  };
  const onCheckOut = async (visitId: number) => {
    if (!operatingContext.canOperate(selectedSiteId, selectedGate?.id)) {
      setCheckoutError(t("gateOperating.readOnly"));
      Alert.alert(t("visitor.error"), t("gateOperating.readOnly"));
      return;
    }
    if (gateSaveInFlightRef.current) return;
    setCheckoutError(null);
    gateSaveInFlightRef.current = true;
    setBusy(true);
    let innerGate = false;
    try {
      const visit = (activeVisits.data ?? []).find((row) => row.id === visitId);
      // An inner gate records the vehicle leaving its secure area; the outer gate records it leaving the site.
      const areaGate = areaTraffic.data?.gates.find((gate) => gate.id === selectedGate?.id);
      if (areaGate?.topology?.area && selectedSiteId) {
        innerGate = true;
        await recordGateMovement({ siteId: selectedSiteId, gateId: areaGate.id, visitId, operationId: nativeUuid(), kind: "leave", destination: "site_exit" });
        setVoiceCheckoutMatches([]);
        await qc.invalidateQueries({ queryKey: ["gate-area-traffic"] });
        return;
      }
      await gatekeeperCheckOut(visitId, undefined, {
        coordinates: origin,
        gateStationId:
          visit?.siteLocationId === selectedSiteId
            ? selectedGate?.id
            : undefined,
        gateCapture: exitCaptures[visitId]?.length
          ? { images: exitCaptures[visitId] }
          : undefined,
      });
      setExitCaptures((previous) => {
        const next = { ...previous };
        delete next[visitId];
        return next;
      });
      resetForm();
      await qc.invalidateQueries({ queryKey: ["gatekeeper-visits"] });
      await qc.invalidateQueries({ queryKey: ["gatekeeper-recent-visits"] });
    } catch (e) {
      // Only a site exit can wait in the offline journal; an area movement is not a site exit.
      if (!innerGate && user && isOfflineWorkHubFailure(e)) {
        const visit = (activeVisits.data ?? []).find(
          (row) => row.id === visitId,
        );
        // A visitor with no tag is checked out on the device like any other.
        if (visit?.siteLocationId) {
          await enqueueNativeOperation(user, {
            operationId: nativeUuid(),
            domain: "gate",
            capturedAt: new Date().toISOString(),
            payload: {
              siteLocationId: visit.siteLocationId,
              // The gate is named so an office person covering it is recognised when the record uploads.
              gateStationId:
                visit.siteLocationId === selectedSiteId ? selectedGate?.id : undefined,
              direction: "exit",
              originalVisitId: visitId,
              plate: visit.vehiclePlate || undefined,
              plateState: visit.plateState ?? undefined,
            },
          });
          Alert.alert(
            t("gatekeeper.savedOnDeviceTitle"),
            t("gatekeeper.savedOnDeviceBody"),
          );
          return;
        }
      }
      const message = gateFailure(e, t("tickets.errorCheckOut"));
      setCheckoutError(message);
      Alert.alert(t("visitor.error"), message);
    } finally {
      gateSaveInFlightRef.current = false;
      setBusy(false);
    }
  };
  checkoutVoiceRef.current = onCheckOut;
  const canRecordMovements = Boolean(gateLocationId && areaTraffic.data?.movementGateIds?.includes(gateLocationId));
  const pageWorkflows: GatePageWorkflow[] = !user?.vendorId ? [] : [
    ...(!isInnerGate ? [{ id: "gate-vehicle-check-in", title: c("Check in a vehicle", "Registrar entrada de un vehículo"), prompt: c("Check in a vehicle", "Registrar entrada de un vehículo") }] : []),
    { id: "gate-vehicle-check-out", title: c("Check out a vehicle", "Registrar salida de un vehículo"), prompt: c("Check out a vehicle", "Registrar salida de un vehículo") },
    ...(hasSecureAreas && canRecordMovements ? isInnerGate ? [
      { id: "gate-inner-arrival", title: c("Confirm an inner arrival", "Confirmar una llegada interior"), prompt: c("Guide me to confirm an inner arrival at this gate", "Guíame para confirmar una llegada interior en este acceso") },
      { id: "gate-return-to-inner", title: c("Confirm a return to the inner gate", "Confirmar un regreso al acceso interior"), prompt: c("Guide me to confirm a return to this inner gate", "Guíame para confirmar un regreso a este acceso interior") },
    ] : [
      { id: "gate-early-turnaround", title: c("Record an early turnaround", "Registrar una salida anticipada"), prompt: c("Guide me to record an early turnaround at this gate", "Guíame para registrar una salida anticipada en este acceso") },
    ] : []),
  ];

  const fullscreenControl = <TouchableOpacity accessibilityRole="button"
    accessibilityLabel={panelFullscreen ? c("Exit full screen", "Salir de pantalla completa") : c("Full screen", "Pantalla completa")}
    accessibilityState={{ selected: panelFullscreen }} onPress={togglePanelFullscreen} style={styles.panelIcon}>
    <Feather name={panelFullscreen ? "minimize-2" : "maximize-2"} size={16} color={colors.foreground} />
  </TouchableOpacity>;
  return (
    <ScreenSafeArea includeTopGap={!iosPageLayout && !panelFullscreen} style={[styles.flex, panelFullscreen && styles.fullscreenSurface]}>
      <GatePageNextSteps workflows={pageWorkflows} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={gateScrollRef}
          contentContainerStyle={[styles.container, panelFullscreen && styles.fullscreenContainer]}
          keyboardShouldPersistTaps="handled"
          onLayout={event => setPanelHeight(event.nativeEvent.layout.height)}
        >
          <View style={panelFullscreen ? styles.hiddenCard : styles.pageDetails}>
          <NativeJournal />
          <NativeGateJournal
            siteId={selectedSiteId}
            visitor={{
              firstName,
              lastName,
              company,
              purpose,
              notes,
              vehiclePlate,
              plateState,
            }}
            onRecorded={resetForm}
            refresh={offlineSaves}
            expanded={offlineCaptureOpen}
          />
          <BrandTitleRow
            subtitle="iOS Portal"
            logoTestId="gate-brand-logo"
            platformLogoTestId="gate-vndrly-logo"
          />
          <View style={styles.pageTitleRow}>
            <View style={styles.pageTitleStart}>
              <SphereBackButton
                onPress={() => pageBack()}
                size={40}
                accessibilityLabel={c("Back", "Atrás")}
                testID="gate-page-back"
              />
              <Feather name="clipboard" size={20} color={colors.primary} testID="gate-header-icon" />
              <Text
                accessibilityRole="header"
                style={[styles.pageTitle, { color: colors.foreground }]}
              >
                {t("gatekeeper.pageTitle")}
              </Text>
            </View>
            {user && selectedSiteId ? (
              <WorkHubMiniCardButton
                testID="gate-offline-capture"
                accessibilityState={{ expanded: offlineCaptureOpen }}
                solid={offlineCaptureOpen}
                onPress={() => setOfflineCaptureOpen((open) => !open)}
                accessibilityLabel={t("nativeJournal.offlineCapture", { defaultValue: "Offline Gate capture" })}
              >
                <Feather name="shield" size={14} color={colors.destructive} testID="gate-offline-capture-icon" />
                <Text style={{ color: "#ececec", fontSize: 12, fontWeight: "600" }}>
                  {t("nativeJournal.offlineCapture", { defaultValue: "Offline Gate capture" })}
                </Text>
              </WorkHubMiniCardButton>
            ) : null}
            {isAskVNaturalVoiceEnabled() ? null : <GateVoiceControl />}
          </View>
          {(() => {
            const gateSelector = (
              <GateSiteGateSelect
                gatePage
                wide
                gpsStatus={fenceCopy.kind === "inside" ? "verified" : fenceCopy.kind === "tooFar" ? "mismatch" : "unavailable"}
                gpsLabel={fenceSentence}
                sites={assignedSites}
                siteId={selectedSiteId ?? rememberedGate.selection?.siteId}
                gate={selectedGate ?? (rememberedGate.selection && (!selectedSiteId || selectedSiteId === rememberedGate.selection.siteId) && (!gateLocationId || gateLocationId === rememberedGate.selection.stationId)
                  ? { id: rememberedGate.selection.stationId, name: "" } : undefined)}
                origin={origin}
                onChange={(nextSiteId, nextGateId) => {
                  const nextSite = assignedSites.find(
                    (row) => row.id === nextSiteId,
                  );
                  if (!nextSite) return;
                  appliedDefault.current = true;
                  setSiteCode(nextSite.siteCode);
                  setConfirmedCode(nextSite.siteCode);
                  setGateLocationId(nextGateId);
                  rememberedGate.save(nextSite.id, nextGateId);
                  if (confirmedCode !== nextSite.siteCode) setHostKey(null);
                }}
              />
            );
            return iosPageLayout ? <GateSiteGateCard>{gateSelector}</GateSiteGateCard> : activeMembership ? (
              <WorkdayControls webCard showSelectors={!iosPageLayout} watchControl={gateSelector} />
            ) : (
              gateSelector
            );
          })()}
          </View>

          <View
            testID="gate-entry-card"
            onLayout={(event) => {
              const height = event.nativeEvent.layout.height;
              if (height > 0) setEntryCardHeight(height);
            }}
            style={[
              styles.card,
              { borderColor: colors.primary, backgroundColor: colors.card },
              visibleCard === "entry" ? null : styles.hiddenCard,
            ]}
          >
            <View testID="gate-entry-header" style={styles.entryHeader}>
              {cardSwap("entry")}
              <Feather name="log-in" size={20} color={colors.primary} style={gateDashboardTitleIcon} testID="gate-entry-icon" />
              <Text accessibilityRole="header" style={[gateDashboardCardTitle, { color: colors.foreground, flexShrink: 1 }]}>
                {c("Gate entry", "Entrada")}
              </Text>
              <View style={styles.entryActions}>
                <TouchableOpacity testID="gate-reset-entry" accessibilityRole="button" accessibilityLabel={c("Reset form", "Restablecer formulario")}
                  disabled={busy || voiceTranscribing} onPress={resetForm} style={styles.panelIcon}>
                  <Feather name="refresh-cw" size={16} color={colors.foreground} />
                </TouchableOpacity>
                {fullscreenControl}
                {iosPageLayout ? <Pressable
                  testID="gate-entry-ptt"
                  accessibilityRole="button"
                  accessibilityLabel={c("Push to talk", "Pulsar para hablar")}
                  accessibilityHint={c("Hold to speak, release to send", "Mantén pulsado para hablar y suelta para enviar")}
                  accessibilityState={{ disabled: busy || voiceTranscribing, busy: voiceTranscribing }}
                  disabled={busy || voiceTranscribing}
                  onPressIn={beginGatePtt}
                  onPressOut={endGatePtt}
                  style={[styles.entryPtt, { borderColor: colors.primary, backgroundColor: voiceListening ? colors.primary : colors.card }]}
                >
                  <Feather name="mic" size={20} color={voiceListening ? "#fff" : colors.primary} />
                  <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "600" }}>
                    {voiceTranscribing ? c("Working…", "Trabajando…") : voiceListening ? c("Release to send", "Soltar para enviar") : c("PTT", "PTT")}
                  </Text>
                </Pressable> : <WorkHubMiniCardButton
                  testID="check-in-btn"
                  onPress={() => void onCheckIn()}
                  disabled={
                    busy ||
                    !ctxQuery.data ||
                    !operatingContext.canOperate(selectedSiteId, selectedGate?.id)
                  }
                >
                  {busy ? c("Working…", "Trabajando…") : c("Start Check-in", "Iniciar registro")}
                </WorkHubMiniCardButton>}
              </View>
            </View>
            {entryError ? (
              <Text
                testID="gate-entry-error"
                accessibilityRole="alert"
                style={[styles.error, { color: colors.destructive, marginTop: 0 }]}
              >
                {entryError}
              </Text>
            ) : null}
            {voiceListening ? (
              <View
                style={[styles.voiceStatus, { borderColor: colors.primary }]}
              >
                <Feather name="mic" size={18} color={colors.primary} />
                <Text
                  style={[styles.voiceStatusText, { color: colors.primary }]}
                >
                  {t("gatekeeper.voiceListening")}
                </Text>
              </View>
            ) : null}
            {voiceTranscribing ? (
              <View
                style={[styles.voiceStatus, { borderColor: colors.primary }]}
              >
                <ActivityIndicator color={colors.primary} />
                <Text
                  style={[styles.voiceStatusText, { color: colors.primary }]}
                >
                  {t("gatekeeper.voiceTranscribing")}
                </Text>
              </View>
            ) : null}
            {voiceCheckInPending ? (
              <View
                style={[styles.voiceConfirm, { borderColor: colors.primary }]}
              >
                <Text
                  style={[
                    styles.voiceConfirmTitle,
                    { color: colors.foreground },
                  ]}
                >
                  {t("gatekeeper.voiceConfirmCheckIn")}
                </Text>
                <View style={styles.twoCol}>
                  <WorkHubMiniCardButton
                    testID="gate-voice-cancel-checkin"
                    onPress={() => setVoiceCheckInPending(false)}
                    style={styles.field}
                  >
                    {t("common.cancel")}
                  </WorkHubMiniCardButton>
                  <WorkHubMiniCardButton
                    testID="gate-voice-confirm-checkin"
                    disabled={busy}
                    onPress={() => {
                      setVoiceCheckInPending(false);
                      void onCheckIn();
                    }}
                    style={styles.field}
                  >
                    {t("gatekeeper.voiceConfirm")}
                  </WorkHubMiniCardButton>
                </View>
              </View>
            ) : null}
            <View testID="gate-photo-actions" style={[styles.twoCol, { marginTop: 2 }]}>
              <WorkHubMiniCardButton
                testID="gate-capture-tag-photo"
                onPress={() => onCaptureEvidence("plate")}
                disabled={busy}
                style={styles.field}
              >
                <Feather name={platePhotoUrl ? "check-circle" : "camera"} size={14} color="#ececec" />
                <Text style={styles.miniCardLabel}>
                  {platePhotoUrl ? c("Plate attached", "Placa adjunta") : c("Read plate", "Leer placa")}
                </Text>
              </WorkHubMiniCardButton>
              <WorkHubMiniCardButton
                testID="gate-capture-vehicle-photo"
                onPress={() => onCaptureEvidence("vehicle")}
                disabled={busy}
                style={styles.field}
              >
                <Feather name={vehiclePhotoUrl ? "check-circle" : "camera"} size={14} color="#ececec" />
                <Text style={styles.miniCardLabel}>
                  {vehiclePhotoUrl ? c("Vehicle attached", "Vehículo adjunto") : t("gatekeeper.vehiclePhoto")}
                </Text>
              </WorkHubMiniCardButton>
            </View>
            <View style={styles.twoCol}>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.foreground }]}>{t("visitor.vehiclePlate")} *</Text>
                <TextInput
                  ref={plateInputRef}
                  accessibilityLabel={t("visitor.vehiclePlate")}
                  testID="gate-vehicle-plate"
                  value={vehiclePlate}
                  onChangeText={(value) => setVehiclePlate(value.toUpperCase())}
                  autoCapitalize="characters"
                  style={[brandField, styles.plateInput]}
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.foreground }]}>{c("Select Issuing State", "Seleccione el estado emisor")} *</Text>
                <PlateStatePicker
                  emptyLabel={c("State", "Estado")}
                  value={plateState}
                  onChange={(state) => {
                    setPlateState(state);
                    setPlateStateError(null);
                    setOcrStateNotice((notice) =>
                      notice ? { ...notice, selectedState: state } : null,
                    );
                  }}
                  preferredStates={orderedStatePreferences}
                  error={plateStateError ?? undefined}
                />
              </View>
            </View>
            <View style={styles.twoCol}>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.foreground }]}>
                  {t("visitor.firstName")} *
                </Text>
                <TextInput
                  ref={firstNameInputRef}
                  accessibilityLabel={t("visitor.firstName")}
                  testID="gate-first-name"
                  value={firstName}
                  onFocus={() => setActiveNameField("firstName")}
                  onChangeText={(value) => {
                    forgetPlateAutoFill("firstName");
                    setActiveNameField("firstName");
                    setFirstName(value);
                  }}
                  style={brandField}
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.foreground }]}>
                  {t("visitor.lastName")} *
                </Text>
                <TextInput
                  ref={lastNameInputRef}
                  accessibilityLabel={t("visitor.lastName")}
                  testID="gate-last-name"
                  value={lastName}
                  onFocus={() => setActiveNameField("lastName")}
                  onChangeText={(value) => {
                    forgetPlateAutoFill("lastName");
                    setActiveNameField("lastName");
                    setLastName(value);
                  }}
                  style={brandField}
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
            </View>
            {matchingDrivers.length > 0 ? (
              <View
                style={[
                  styles.suggestions,
                  { borderColor: colors.border, backgroundColor: colors.card },
                ]}
              >
                {matchingDrivers.map((visit) => (
                  <TouchableOpacity
                    key={`${visit.firstName}-${visit.lastName}-${visit.company ?? ""}-${visit.id}`}
                    testID={`gate-driver-suggestion-${visit.id}`}
                    onPress={() => useDriver(visit)}
                    style={[
                      styles.suggestionRow,
                      { borderColor: colors.border },
                    ]}
                  >
                    <Text
                      style={[
                        styles.suggestionName,
                        { color: colors.foreground },
                      ]}
                    >
                      {visit.firstName} {visit.lastName}
                    </Text>
                    <Text
                      style={[styles.muted, { color: colors.mutedForeground }]}
                    >
                      {[
                        visit.company,
                        formatPlateForDisplay(
                          visit.plateState,
                          visit.vehiclePlate,
                          t("gatekeeper.plateStateUnconfirmed"),
                        ),
                      ]
                        .filter(Boolean)
                        .join(" - ")}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
            <View style={styles.twoCol}>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.foreground }]}>
                  {t("visitor.company")}
                </Text>
                <TextInput
                  ref={companyInputRef}
                  accessibilityLabel={t("visitor.company")}
                  testID="gate-company"
                  value={company}
                  onChangeText={(value) => {
                    forgetPlateAutoFill("company");
                    setCompany(value);
                  }}
                  style={brandField}
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.foreground }]}>
                  {c("Expected Time", "Tiempo previsto")}
                </Text>
                <GateSelectField
                  testID="gate-duration"
                  label={c("Expected Time", "Tiempo previsto")}
                  value={Number(duration) <= 240 ? "240" : Number(duration) <= 600 ? "600" : "720"}
                  onChange={(value) => {
                    forgetPlateAutoFill("duration");
                    setDuration(value);
                  }}
                  options={DURATION_CHOICES.map((choice) => ({
                    value: String(choice.minutes),
                    label:
                      choice.id === "under4h"
                        ? c("Less than 4hrs", "Menos de 4 horas")
                        : t(choice.id === "allDay" ? "gatekeeper.durationAllDay" : "gatekeeper.durationOvernight"),
                  }))}
                />
              </View>
            </View>
            {platePhotoUrl || vehiclePhotoUrl ? (
              <Text style={[styles.muted, { color: colors.mutedForeground }]}>
                {t("gatekeeper.recognitionCaptureGuide")}
              </Text>
            ) : null}
            {recognitionError && (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.error, { color: colors.destructive }]}
              >
                {recognitionError}
              </Text>
            )}
            {recognition && (
              <View testID="gate-recognition-review">
                {recognitionPreview && (
                  <Image
                    source={{ uri: recognitionPreview }}
                    accessibilityLabel={t("gatekeeper.recognitionPhoto")}
                    style={{ width: "100%", height: 180 }}
                    resizeMode="contain"
                  />
                )}
                <Text style={{ color: colors.foreground }}>
                  {vehicleAppearanceSummary(recognition.appearance)}
                </Text>
                <Text style={{ color: colors.foreground }}>
                  {t(
                    recognition.quality === "multiple_vehicles"
                      ? "gatekeeper.recognitionMultiple"
                      : recognition.plate
                        ? "gatekeeper.recognitionReview"
                        : "gatekeeper.plateUnreadable",
                  )}
                </Text>
                <WorkHubMiniCardButton onPress={() => setRecognition(null)}>
                  {t("common.cancel")}
                </WorkHubMiniCardButton>
              </View>
            )}
            {ocrStateNotice ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.muted, { color: colors.mutedForeground }]}
              >
                {t(
                  ocrStateNotice.selectedState === ocrStateNotice.suggestedState
                    ? "gatekeeper.plateStateSuggested"
                    : "gatekeeper.plateStateCorrected",
                  { state: ocrStateNotice.selectedState },
                )}
              </Text>
            ) : null}
            {checkInDestinations.length > 0 || selectedDestination.destinationNeedsReview ? (
              <View>
                <Text style={[styles.label, { color: colors.foreground }]}>
                  {c("Expected destination", "Destino previsto")}
                </Text>
                <GateSelectField
                  testID="gate-destination"
                  label={c("Expected destination", "Destino previsto")}
                  value={selectedDestination.destinationNeedsReview ? "unmatched" : selectedDestination.destinationId ?? ""}
                  onChange={(value) => setCheckInDestination(value ? { id: value } : null)}
                  options={[
                    ...(selectedDestination.destinationNeedsReview
                      ? [{ value: "unmatched", label: selectedDestination.destinationName ?? "", disabled: true }]
                      : []),
                    { value: "", label: c("No destination specified", "Sin destino especificado") },
                    ...checkInDestinations.map((destination) => ({ value: destination.id, label: destination.name })),
                  ]}
                />
                {selectedDestination.destinationNeedsReview ? (
                  <Text testID="gate-destination-unmatched" style={[styles.muted, { color: colors.mutedForeground }]}>
                    {c(
                      `“${selectedDestination.destinationName ?? ""}” is not a secure area here. It will be saved in the notes.`,
                      `“${selectedDestination.destinationName ?? ""}” no es un área segura aquí. Se guardará en las notas.`,
                    )}
                  </Text>
                ) : null}
              </View>
            ) : null}
            {ctxQuery.error ? (
              <Text style={[styles.error, { color: colors.destructive }]}>
                {t("visitor.siteLookupFailed")}
              </Text>
            ) : null}
            <View>
              <Text style={[styles.label, { color: colors.foreground }]}>
                {c("Visit reason", "Motivo de visita")}
              </Text>
              <GateSelectField
                testID="gate-purpose"
                label={c("Visit reason", "Motivo de visita")}
                value={purpose}
                onChange={(value) => {
                  forgetPlateAutoFill("purpose");
                  setPurpose(value);
                }}
                options={[
                  { value: "", label: c("Select reason", "Seleccionar motivo") },
                  ...VISIT_REASONS.map((reason) => ({ value: reason.value, label: c(reason.value, reason.es) })),
                  ...(purpose && !VISIT_REASONS.some((reason) => reason.value === purpose)
                    ? [{ value: purpose, label: purpose }]
                    : []),
                ]}
              />
            </View>
            <View>
              <Text style={[styles.label, { color: colors.foreground }]}>
                {t("gatekeeper.notes")}
              </Text>
              <TextInput
                testID="notes-input"
                accessibilityLabel={t("gatekeeper.notes")}
                value={notes}
                onChangeText={setNotes}
                multiline
                placeholder={t("gatekeeper.notesPlaceholder")}
                placeholderTextColor={colors.mutedForeground}
                style={[brandField, styles.notesInput]}
              />
            </View>
            {iosPageLayout ? <WorkHubMiniCardButton
              testID="check-in-btn"
              onPress={() => void onCheckIn()}
              disabled={busy || !ctxQuery.data || !operatingContext.canOperate(selectedSiteId, selectedGate?.id)}
              style={{ alignSelf: "flex-end" }}
            >
              {busy ? c("Working…", "Trabajando…") : c("Check in", "Registrar entrada")}
            </WorkHubMiniCardButton> : null}
          </View>
          <View
            testID="gate-log-card"
            style={[
              styles.card,
              { borderColor: colors.primary, backgroundColor: colors.card },
              panelFullscreen && panelHeight ? { height: panelHeight } : entryCardHeight ? { height: entryCardHeight } : null,
              visibleCard === "log" ? null : styles.hiddenCard,
            ]}
          >
            <View style={styles.logHeader}>
              <View style={styles.logTitle}>
                {cardSwap("log")}
                <Feather name="clock" size={20} color={colors.primary} style={gateDashboardTitleIcon} />
                <Text accessibilityRole="header" style={[gateDashboardCardTitle, { color: colors.foreground, flexShrink: 1 }]}>
                  {c("Gate log", "Registro de accesos")}
                </Text>
              </View>
              <View style={styles.panelActions}>
              <TouchableOpacity
                testID="gate-log-refresh"
                accessibilityRole="button"
                accessibilityLabel={c("Refresh", "Actualizar")}
                onPress={refreshLog}
                style={styles.panelIcon}
              >
                <Feather name="refresh-cw" size={16} color={colors.foreground} />
              </TouchableOpacity>
              {fullscreenControl}
              <TouchableOpacity testID="gate-log-search-toggle" accessibilityRole="button"
                accessibilityLabel={c("Search the gate log", "Buscar en el registro")} accessibilityState={{ expanded: logSearchOpen }}
                style={styles.panelIcon} onPress={() => setLogSearchOpen(open => !open)}>
                <Feather name="search" size={16} color={colors.foreground} />
              </TouchableOpacity>
              </View>
            </View>
            {checkoutError ? <Text testID="gate-checkout-error" accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{checkoutError}</Text> : null}
            <View style={styles.logTabs} accessibilityRole="tablist">
                {(["active", "departures"] as const).map((view) => {
                  const selected = presenceView === view;
                  const alert = activityAttention[view];
                  return (
                    <WorkHubMiniCardButton
                      key={view}
                      testID={`gate-log-tab-${view}`}
                      accessibilityState={{ selected }}
                      solid={selected}
                      onPress={() => { setLogSearchOpen(false); setPresenceView(view); }}
                      style={[styles.logTab, selected ? { borderWidth: 2 } : null]}
                    >
                      <GatePulse active={alert}>
                        <Text testID={`gate-unread-${view}`} accessibilityLabel={alert ? c("New activity not yet viewed", "Actividad nueva sin revisar") : undefined} style={[styles.logTabLabel, alert ? styles.logTabAlert : null]}>
                          {t(view === "active" ? "gatekeeper.checkedInTab" : "gatekeeper.checkedOutTab")}
                        </Text>
                        <Text testID={`gate-count-${view}`} style={[styles.logTabCount, alert ? styles.logTabAlert : null]}>
                          {activityCounts[view]}
                        </Text>
                      </GatePulse>
                    </WorkHubMiniCardButton>
                  );
                })}
            </View>
            {logSearchOpen && <TextInput
              ref={logSearchRef}
              testID="gate-log-search"
              value={logSearch}
              onChangeText={setLogSearch}
              onBlur={() => setLogSearchOpen(false)}
              placeholder={c("Search plate, name, company", "Buscar placa, nombre, empresa")}
              placeholderTextColor="#9a9a9a"
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              accessibilityLabel={c("Search the gate log", "Buscar en el registro")}
              style={[brandField, styles.logSearch]}
            />}
            <ScrollView
              testID="gate-log-list"
              indicatorStyle="white"
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              onTouchStart={() => { if (logSearchOpen) setLogSearchOpen(false); }}
              style={[styles.logScroll, { marginTop: 2 }]}
              contentContainerStyle={styles.logList}
            >
            <GateAreaTraffic
              search={logSearch}
              siteId={selectedSiteId}
              gateId={selectedGate?.id}
              view={presenceView === "active" ? "on_site" : "checked_out"}
              onSiteExit={onCheckOut}
              checkoutReviewIds={voiceCheckoutMatches.map(visit => visit.id)}
              clearCheckoutReview={() => setVoiceCheckoutMatches([])}
              exitAction={(visitId) => (
                <WorkHubMiniCardButton
                  testID={`gate-exit-photo-${visitId}`}
                  disabled={busy || !operatingContext.canOperate(selectedSiteId, selectedGate?.id)}
                  inactive={holdsHere}
                  onPress={() => void captureExit(visitId)}
                >
                  {`${t("gateProof.exitPhoto")} (${exitCaptures[visitId]?.length ?? 0})`}
                </WorkHubMiniCardButton>
              )}
            />
            {presenceView === "departures" ? (
              hasSecureAreas || recentVisits.isLoading ? null : shownDepartures.length === 0 ? (
                <Text style={[styles.muted, { color: colors.mutedForeground }]}>
                  {c("No completed checkouts yet.", "Aún no hay salidas.")}
                </Text>
              ) : (
                shownDepartures.map((visit) => (
                  <View key={visit.id} testID="gate-recent-departure" style={styles.logRow}>
                    <View style={styles.logRowText}>
                      <Text style={styles.logName}>{visit.firstName} {visit.lastName}</Text>
                      <Text style={styles.logDetail}>
                        {[visit.company, formatPlateForDisplay(visit.plateState, visit.vehiclePlate, t("gatekeeper.plateStateUnconfirmed"))].filter(Boolean).join(" · ")}
                      </Text>
                      <Text style={styles.logDetail}>
                        {c("Checked out", "Salida")} · {new Date(visit.checkOutTime!).toLocaleString()}
                      </Text>
                    </View>
                    <View style={styles.logActions}>
                      {selectedSiteId && selectedGate ? (
                        <GateVisitActions siteId={selectedSiteId} gateId={selectedGate.id} visit={visit} allowUndo disabled={busy || !operatingContext.canOperate(selectedSiteId, selectedGate.id)} inactive={holdsHere} />
                      ) : null}
                    </View>
                  </View>
                ))
              )
            ) : hasSecureAreas || activeVisits.isLoading ? null : shownOnSite.length === 0 ? (
              <Text style={[styles.muted, { color: colors.mutedForeground }]}>
                {t("gatekeeper.noActive")}
              </Text>
            ) : (
              shownOnSite.map((visit) => {
                const dwell = onSiteDwell({
                  checkInTime: visit.checkInTime,
                  expectedDurationMinutes: visit.expectedDurationMinutes,
                });
                const confirming = voiceCheckoutMatches.some((match) => match.id === visit.id);
                const canOperateHere = operatingContext.canOperate(selectedSiteId, selectedGate?.id);
                return (
                  <View key={visit.id} style={styles.logRow}>
                    <View style={styles.logRowText}>
                      <Text style={styles.logName}>
                        {visit.firstName} {visit.lastName}
                        {visit.reconciliationState === "observed" || visit.reconciliationState === "needs_supervisor_review"
                          ? " · " + t(visit.reconciliationState === "needs_supervisor_review" ? "gatekeeper.reconciliationReview" : "gatekeeper.reconciliationObserved")
                          : ""}
                      </Text>
                      <Text style={styles.logDetail}>
                        {[visit.company, formatPlateForDisplay(visit.plateState, visit.vehiclePlate, t("gatekeeper.plateStateUnconfirmed")), visit.siteName].filter(Boolean).join(" · ")}
                      </Text>
                      <Text style={[styles.logDetail, dwell.overdue ? { color: "#f59e0b" } : null]}>
                        {t("gatekeeper.minutesOnSite", { minutes: dwell.minutesOnSite })}
                        {dwell.overdue ? ` · ${t("gatekeeper.overdue", { minutes: dwell.overdueMinutes })}` : ""}
                      </Text>
                      {gateReviewReasons(visit).map((reason) => (
                        <Text key={reason} style={[styles.logDetail, { color: "#f59e0b" }]}>
                          {t("gatekeeper.flagged", { reason })}
                        </Text>
                      ))}
                    </View>
                    <View style={styles.logActions}>
                      <WorkHubMiniCardButton
                        testID={`gate-exit-photo-${visit.id}`}
                        disabled={busy || isInnerGate || !canOperateHere}
                        inactive={holdsHere && !isInnerGate}
                        onPress={() => void captureExit(visit.id)}
                      >
                        {`${t("gateProof.exitPhoto")} (${exitCaptures[visit.id]?.length ?? 0})`}
                      </WorkHubMiniCardButton>
                      {confirming ? (
                        <>
                          <WorkHubMiniCardButton
                            testID={`gate-confirm-checkout-${visit.id}`}
                            disabled={busy || !canOperateHere}
                            inactive={holdsHere}
                            onPress={() => {
                              setVoiceCheckoutMatches([]);
                              void onCheckOut(visit.id);
                            }}
                          >
                            {c("Confirm", "Confirmar")}
                          </WorkHubMiniCardButton>
                          <WorkHubMiniCardButton
                            testID={`gate-cancel-checkout-${visit.id}`}
                            disabled={busy}
                            onPress={() => setVoiceCheckoutMatches([])}
                          >
                            {c("Cancel", "Cancelar")}
                          </WorkHubMiniCardButton>
                        </>
                      ) : (
                        <WorkHubMiniCardButton
                          testID={`gate-checkout-${visit.id}`}
                          disabled={busy || !canOperateHere}
                            inactive={holdsHere}
                          onPress={() => setVoiceCheckoutMatches([visit])}
                        >
                          {c("Check out", "Registrar salida")}
                        </WorkHubMiniCardButton>
                      )}
                      {selectedSiteId && selectedGate ? (
                        <GateVisitActions siteId={selectedSiteId} gateId={selectedGate.id} visit={visit} disabled={busy || !canOperateHere}
                            inactive={holdsHere} />
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
            </ScrollView>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fullscreenSurface: { backgroundColor: "#242426" },
  fullscreenContainer: { paddingTop: 0, paddingBottom: 0 },
  fullscreenVoiceRow: { alignItems: "flex-end", paddingHorizontal: 8 },
  pageDetails: { gap: 12 },
  container: { gap: 12, paddingTop: iosPageLayout ? SCREEN_TOP_GAP : 20, paddingHorizontal: 2, paddingBottom: 40 },
  pageTitleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
  },
  pageTitleStart: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: 10,
    minWidth: 0,
  },
  pageTitle: { flexShrink: 1, fontFamily: "Inter_700Bold", fontSize: 20 },
  card: { borderWidth: 2, borderRadius: 14, gap: 10, padding: 16 },
  entryHeader: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  entryActions: { flexDirection: "row", gap: 8, marginLeft: "auto" },
  entryPtt: { minHeight: 44, minWidth: 64, paddingHorizontal: 10, borderWidth: 1, borderRadius: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  miniCardLabel: { color: "#ececec", fontSize: 12, fontWeight: "600" },
  brandField: {
    backgroundColor: "#303236",
    borderRadius: 999,
    borderWidth: 2,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 0,
  },
  plateInput: { fontFamily: "Inter_700Bold", letterSpacing: 2 },
  notesInput: { borderRadius: 12, minHeight: 72, paddingVertical: 8, textAlignVertical: "top" },
  logHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
  logTitle: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 },
  panelActions: { flexDirection: "row", alignItems: "center", gap: 2 },
  logTabs: { flexDirection: "row", gap: 6 },
  logTab: { flex: 1, minHeight: 40, paddingVertical: 4 },
  logTabLabel: { color: "#ececec", fontSize: 11, fontWeight: "600" },
  hiddenCard: { display: "none" },
  logTabAlert: { color: "#4ade80" },
  logTabCount: { color: "#ececec", fontSize: 14, fontWeight: "700" },
  logSearch: { width: "100%", height: 36, minWidth: 0, color: "#f4f4f4" },
  logScroll: { flex: 1, minHeight: 0 },
  logList: { gap: 12 },
  panelIcon: { minHeight: 36, minWidth: 32, alignItems: "center", justifyContent: "center" },
  logSection: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  logRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    borderRadius: 8,
    backgroundColor: "#27272a",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  logRowText: { flex: 1, minWidth: 0, gap: 1 },
  logName: gateDashboardRowTitle,
  logDetail: { color: "#d8d8d8", fontFamily: "Inter_400Regular", fontSize: 12 },
  logActions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 6, flexShrink: 1 },
  twoCol: { flexDirection: "row", gap: 10 },
  field: { flex: 1, minWidth: 0 },
  label: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    marginBottom: 6,
    marginTop: 6,
  },
  lookupRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  error: { fontFamily: "Inter_500Medium", fontSize: 13, marginTop: 10 },
  muted: { fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 },
  suggestions: { borderRadius: 10, borderWidth: 1, overflow: "hidden" },
  suggestionRow: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  suggestionName: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  voiceStatus: {
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    padding: 10,
  },
  voiceStatusText: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  voiceConfirm: { borderRadius: 10, borderWidth: 1, gap: 10, padding: 12 },
  voiceConfirmTitle: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
});
import WorkHubMiniCardButton from "@/components/work-hub/WorkHubMiniCardButton";
