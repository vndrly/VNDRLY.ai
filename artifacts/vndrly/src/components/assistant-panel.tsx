import { AskVGateHelperOffer } from "@/components/askv-gate-helper-offer";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Archive, Trash2, Loader2, Download, CheckCircle2, Circle, Plus, ArrowUp, X, ThumbsUp, ThumbsDown, Send, Mail, Mic, Copy, Minus, Maximize2 } from "lucide-react";
import "./assistant-panel.css";

import SphereBackButton from "@/components/sphere-back-button";
import { VNDRLY_LOGO_SQUARE } from "@/lib/vndrly-brand-assets";
import { useTranslation } from "react-i18next";
import { AppModalHeader, type AppModalHeaderProps } from "@/components/app-modal-header";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AskVFloatingLauncherMark, ASKV_LAUNCHER_HEIGHT, ASKV_LAUNCHER_WIDTH } from "@/components/askv-logo";
import { PngPillButton as PillButton, brandImagePillSrc } from "@/components/png-pill-rollover";
import BrandPillButton from "@/components/brand-pill-button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ASKV_ATTACHMENT_ACCEPT, askVAttachmentMessage, uploadAskVAttachment, type AskVAttachment } from "@/lib/askv-attachments";
import AskVPaneControls from "@/components/askv-pane-controls";
import { askVMicrophone } from '@workspace/askv-wake';
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { captureAskVMicrophone, meterAskVMicrophone } from "@/lib/askv-microphone";
import { downloadAskVTranscriptPdf } from "@/lib/askv-transcript-pdf";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import {
  useAssistant,
  readPendingSignupChat,
  clearPendingSignupChat,
  type AssistantMessage,
  type SignupAssistantLang,
  type PendingSignupChat,
} from "@/hooks/use-assistant";
import { AssistantMarkdown } from "@/components/assistant-markdown";
import { VWinResults } from "@/components/v-win-results";
import {
  detectSignupBrowserLanguage,
  parseAssistantPageContext,
} from "@/lib/assistant-panel-utils";
import NotificationSendToDialog, {
  type AssistantShareContext,
} from "@/components/notification-send-to-dialog";
import { parseTicketIdFromHref } from "@/lib/ticket-send-to-api";
import { buildAssistantShareMailtoUrl } from "@/lib/notification-mailto";
import { speakAskV, stopAskVSpeech } from "@/lib/askv-speech";
import { transcribeAskVRecording } from "@/lib/askv-transcribe";
import { readAskVTextOnly, writeAskVTextOnly } from "@/lib/askv-voice-preferences";

const messageMiniCardButtonClass = "inline-flex min-h-11 items-center justify-center rounded-lg border border-[color:var(--brand-primary)] bg-[#2b2b2f] px-3 py-1.5 text-xs font-semibold text-gray-100 hover:bg-[#353539] hover:text-[color:var(--brand-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-primary)] disabled:cursor-not-allowed disabled:opacity-50";

interface QuickAction {
  label: string;
  prompt: string;
}

// Generic per-role chips used when the user is NOT in the middle of a
// wizard. When onboarding is active we replace these with progress-aware
// chips computed from the live progress row (see `onboardingChips`).
const QUICK_ACTIONS: Record<string, QuickAction[]> = {
  partner: [
    { label: "Help me finish onboarding", prompt: "Help me finish my partner onboarding step by step." },
    { label: "Print visitor QR posters", prompt: "How do I print visitor QR posters for my sites?" },
    { label: "Run a statement", prompt: "Walk me through generating a statement for one of my vendors." },
  ],
  vendor: [
    { label: "Help me finish onboarding", prompt: "Help me finish my vendor onboarding step by step." },
    { label: "Open invoices", prompt: "Show me my open invoices and what's overdue." },
    { label: "Add a field employee", prompt: "How do I add a new field employee?" },
  ],
  field_employee: [
    { label: "How do I update ticket status?", prompt: "How do I update my ticket status from the field portal?" },
    { label: "Where's my profile photo?", prompt: "How do I update my profile photo and certifications?" },
    { label: "Pause GPS tracking", prompt: "How do I pause GPS tracking for the day?" },
  ],
  admin: [
    { label: "Onboard a new partner", prompt: "Walk me through inviting and onboarding a new partner." },
    { label: "Unlock a closed ticket", prompt: "How do I unlock a closed ticket so I can edit it?" },
    { label: "Communications health", prompt: "Where can I review communications provider readiness?" },
  ],
};

// Friendly label for each step key. Step keys come from the wizard
// pages (onboarding-{partner,vendor}.tsx) and must stay in sync.
const STEP_LABELS: Record<string, string> = {
  "company-basics": "Company basics",
  "platform-eula": "Platform agreement",
  "legal-consent": "Privacy & Messaging",
  "branding": "Branding",
  "first-site": "First site",
  "tax-billing": "Tax & billing",
  "preferences": "Preferences",
  "invite-team": "Admin Profile",
  "tax-ids": "Tax IDs",
  "work-types": "Work types",
  "compliance": "Compliance",
  "rates": "Rates",
  "first-employee": "Admin Profile",
  "done": "Finished",
};

const STEPS_BY_ORG: Record<"partner" | "vendor" | "field_employee", string[]> = {
  partner: ["company-basics", "platform-eula", "legal-consent", "branding", "first-site", "tax-billing", "preferences", "invite-team"],
  vendor: ["company-basics", "platform-eula", "legal-consent", "branding", "tax-ids", "work-types", "first-employee"],
  field_employee: ["personal-info", "photo-certs", "set-password"],
};

// Mirror of the server-side REQUIRED_STEPS (assistant.ts) which in
// turn mirrors validatePartnerPayload / validateVendorPayload in
// routes/onboarding.ts. Steps in this set cannot be skipped — the
// wizard's /complete endpoint will reject the org without them. The UI
// suppresses the "Skip this step" quick chip when the current step is
// required so the user is never offered an action the server refuses.
const REQUIRED_STEPS: Record<"partner" | "vendor" | "field_employee", Set<string>> = {
  partner: new Set(["company-basics", "platform-eula", "legal-consent", "first-site", "tax-billing"]),
  vendor: new Set(["company-basics", "platform-eula", "legal-consent", "tax-ids", "work-types", "first-employee"]),
  field_employee: new Set(["personal-info", "photo-certs", "set-password"]),
};

interface OnboardingProgress {
  orgType: "partner" | "vendor" | "field_employee";
  currentStep: string;
  completedSteps: string[];
  skippedSteps: string[];
}

export interface AssistantPanelProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Keep the complete Ask V experience inside its owning page card. */
  embedded?: boolean;
  windowConversationKey?: string;
  /**
   * When set, the panel runs in unauthenticated field-employee invite
   * mode. It calls the token-scoped chat endpoint, fetches progress
   * via the by-token endpoint, and hides controls that don't apply
   * (no DB delete, no conversation list).
   */
  tokenMode?: { token: string };
  /**
   * When set, the panel runs in unauthenticated signup-page mode for
   * either the partner or vendor public signup form. It calls the
   * persona-scoped public chat endpoint, hides controls that family
   * server-side persistence (no DB delete), and skips the onboarding
   * progress fetch (the visitor has no account yet).
   */
  signupMode?: { persona: "partner" | "vendor" };
}

// Pre-auth chips shown on `/signup/{partner,vendor}` so a brand-new
// visitor has obvious starter prompts. Keep short and concrete: each
// one is a question the public knowledge slice can actually answer.
// Localised per-language so a Spanish-speaking visitor sees Spanish
// chips that prime the assistant for a Spanish reply (the prompt text
// itself is what Claude reads first, so it doubles as a soft language
// nudge alongside the system-prompt directive).
const SIGNUP_QUICK_ACTIONS: Record<
  SignupAssistantLang,
  Record<"partner" | "vendor", QuickAction[]>
> = {
  en: {
    partner: [
      { label: "What is VNDRLY?", prompt: "What is VNDRLY and what does it do for partners?" },
      { label: "What happens after signup?", prompt: "After I finish this signup form, what does partner onboarding look like?" },
      { label: "What info will I need?", prompt: "What information should I have ready to complete partner onboarding?" },
    ],
    vendor: [
      { label: "What is VNDRLY?", prompt: "What is VNDRLY and what does it do for vendors?" },
      { label: "What happens after signup?", prompt: "After I finish this signup form, what does vendor onboarding look like?" },
      { label: "What info will I need?", prompt: "What information should I have ready to complete vendor onboarding?" },
    ],
  },
  es: {
    partner: [
      { label: "¿Qué es VNDRLY?", prompt: "¿Qué es VNDRLY y qué hace para los socios?" },
      { label: "¿Y después del registro?", prompt: "Cuando termine este formulario de registro, ¿cómo es el proceso de incorporación para socios?" },
      { label: "¿Qué información necesito?", prompt: "¿Qué información debo tener lista para completar la incorporación de socios?" },
    ],
    vendor: [
      { label: "¿Qué es VNDRLY?", prompt: "¿Qué es VNDRLY y qué hace para los proveedores?" },
      { label: "¿Y después del registro?", prompt: "Cuando termine este formulario de registro, ¿cómo es el proceso de incorporación para proveedores?" },
      { label: "¿Qué información necesito?", prompt: "¿Qué información debo tener lista para completar la incorporación como proveedor?" },
    ],
  },
};

// Header icon-only control — no pill/square chrome, just the glyph on the modal bar.
const headerIconClassName = cn(
  "inline-flex h-9 w-9 items-center justify-center rounded-sm text-gray-300 transition-colors select-none",
  "hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40",
);

function HeaderIconButton({
  children,
  onClick,
  disabled,
  testId,
  title,
  pressed,
  lightSurface = false,
  brandedDark = false,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  testId?: string;
  title?: string;
  pressed?: boolean;
  lightSurface?: boolean;
  brandedDark?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      title={title}
      aria-pressed={pressed}
      className={cn(
        headerIconClassName,
        lightSurface && "text-gray-400 hover:text-[color:var(--brand-primary)] focus-visible:ring-[color:var(--brand-primary)]",
        brandedDark && "text-gray-100 hover:text-[color:var(--brand-primary)] focus-visible:ring-[color:var(--brand-primary)]",
        "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-gray-300",
        pressed && "text-[color:var(--brand-primary)]",
      )}
    >
      {children}
    </button>
  );
}

function AskVPageToolbar({ title, settings }: AppModalHeaderProps) {
  return <div className="flex shrink-0 items-center justify-end gap-2 bg-[#3a3d42] px-3 py-2" data-testid="assistant-page-toolbar">
    <img src={VNDRLY_LOGO_SQUARE} alt="VNDRLY.ai" className="mr-auto h-6 w-6 shrink-0 rounded-[4px]" draggable={false} />
    {title}{settings}
  </div>;
}

function AskVPanelHeader({ embedded, ...props }: AppModalHeaderProps & { embedded: boolean }) {
  return embedded ? <AskVPageToolbar {...props} /> : <AppModalHeader {...props} />;
}

function HeaderIconLink({
  children,
  href,
  testId,
  title,
}: {
  children: React.ReactNode;
  href: string;
  testId?: string;
  title?: string;
}) {
  return (
    <a
      href={href}
      data-testid={testId}
      title={title}
      className={headerIconClassName}
    >
      {children}
    </a>
  );
}

function pickAskVRecordingMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const preferred = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/mpeg",
    "audio/wav",
  ];
  return preferred.find((type) => MediaRecorder.isTypeSupported(type));
}

export function AssistantPanel({ open, onOpenChange, tokenMode, signupMode, embedded = false, windowConversationKey }: AssistantPanelProps) {
  const windowMode = Boolean(windowConversationKey);
  const [minimized, setMinimized] = useState(false);
  const { t } = useTranslation();
  const { user } = useAuth();
  const voiceSession = useAskVVoiceSession();
  const brand = useBrand();
  const [location] = useLocation();
  useEffect(() => {
    if (!open || tokenMode || signupMode) return;
    return () => voiceSession.closePanel();
  }, [open, tokenMode, signupMode, voiceSession.closePanel]);
  const sendHoverPillSrc = brandImagePillSrc(brand.primary, brand.name);
  const pageContext = useMemo(
    () => (tokenMode || signupMode ? undefined : parseAssistantPageContext(location)),
    [location, tokenMode, signupMode],
  );
  const ticketIdFromPage = useMemo(() => {
    if (!pageContext) return null;
    const fromPath = parseTicketIdFromHref(pageContext.path);
    if (fromPath != null) return fromPath;
    if (/\/tickets?\//i.test(pageContext.path) && pageContext.entityId) {
      return pageContext.entityId;
    }
    return null;
  }, [pageContext]);
  // Signup-mode language: derived from `navigator.language` on first
  // render and overridable via the EN/ES toggle in the header. Held
  // here (not in the hook) so the toggle can re-render the greeting +
  // chips alongside the next assistant turn. Outside signup mode this
  // state is never read — token-mode and post-auth chat both source
  // their language from server-side preferences.
  const [signupLang, setSignupLang] = useState<SignupAssistantLang>(() =>
    detectSignupBrowserLanguage(),
  );
  // Memoise so the hook's signupMode prop only changes identity when
  // persona or lang actually change (otherwise the language ref
  // sync-effect would fire on every parent re-render).
  const effectiveSignupMode = useMemo(
    () => (signupMode ? { ...signupMode, lang: signupLang } : undefined),
    [signupMode, signupLang],
  );
  const askVUserId = typeof user?.userId === "number" ? user.userId : null;
  const [textOnly, setTextOnly] = useState(false);
  const handleAssistantReply = useCallback((text: string) => {
    if (tokenMode || signupMode || textOnly) return;
    speakAskV(text);
  }, [textOnly, tokenMode, signupMode]);
  const legacyAssistant = useAssistant({ tokenMode, signupMode: effectiveSignupMode, pageContext, onAssistantReply: handleAssistantReply, liveUpdates: false, windowConversationKey });
  const sharedAssistant = !tokenMode && !signupMode ? voiceSession.assistant : undefined;
  useEffect(() => {
    if (tokenMode || signupMode) return;
    voiceSession.setPanelOpen?.(open);
    return () => voiceSession.setPanelOpen?.(false);
  }, [open, signupMode, tokenMode, voiceSession.setPanelOpen]);
  const {
    messages: currentMessages,
    conversationId,
    streaming,
    restoringWindow,
    activeTool,
    error,
    send: legacySend,
    clear,
    startNew,
    loadLatest,
    resetRestoreGuard,
    adoptSignupHistory,
    submitFeedback,
  } = sharedAssistant ?? legacyAssistant;
  const [archivedView, setArchivedView] = useState<{id: number; title: string; messages: AssistantMessage[]} | null>(null);
  const messages = archivedView?.messages ?? currentMessages;
  const send = sharedAssistant ? voiceSession.sendText : legacySend;
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<AskVAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const attachmentUpload = useRef<AbortController | null>(null);
  useEffect(() => {
    setAttachments([]); setAttachmentError(null); setUploading(false);
    return () => { attachmentUpload.current?.abort(); };
  }, [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId]);
  const attachFiles = async (files: File[]) => {
    if (uploading || streaming) return;
    setAttachmentError(null);
    if (attachments.length + files.length > 4) { setAttachmentError("Attach at most four files per message."); return; }
    const controller = new AbortController(); attachmentUpload.current = controller; setUploading(true);
    try {
      for (const file of files) {
        const uploaded = await uploadAskVAttachment(file, controller.signal);
        if (!controller.signal.aborted) setAttachments(previous => [...previous, uploaded]);
      }
    } catch (error) {
      if (!controller.signal.aborted) setAttachmentError(error instanceof Error ? error.message : "Upload failed.");
    } finally { if (!controller.signal.aborted) setUploading(false); }
  };
  const [archivedConversations, setArchivedConversations] = useState<Array<{ id: number; title: string }>>([]);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const archiveEpoch = useRef(0);
  const archiveScope = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId].join(":");
  const archiveScopeRef = useRef(archiveScope); archiveScopeRef.current = archiveScope;
  const refreshArchive = async () => {
    const scope = archiveScopeRef.current;
    const response = await fetch(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/assistant/conversations?archived=true`, { credentials: "include" });
    if (!response.ok) throw new Error("Archive unavailable");
    const data = await response.json();
    if (scope === archiveScopeRef.current) setArchivedConversations(data.conversations ?? []);
    return data.conversations as Array<{id: number; title: string}> | undefined;
  };
  useEffect(() => {
    archiveEpoch.current++; setArchivedView(null); setArchivedConversations([]); setArchiveBusy(false);
    if (open && !tokenMode && !signupMode) void refreshArchive().catch(() => undefined);
  }, [archiveScope, open, tokenMode, signupMode]);
  useEffect(() => {
    if (!open || tokenMode || signupMode || windowMode) return;
    const prefill = window.sessionStorage.getItem("vndrly.askv.prefill");
    if (!prefill) return;
    window.sessionStorage.removeItem("vndrly.askv.prefill");
    setInput(prefill);
  }, [open, tokenMode, signupMode, windowMode]);

  const [feedbackPendingId, setFeedbackPendingId] = useState<number | null>(null);
  const [assistantShare, setAssistantShare] = useState<AssistantShareContext | null>(null);
  const [progress, setProgress] = useState<OnboardingProgress | null>(null);
  const [tokenName, setTokenName] = useState<string | null>(null);
  // Pending pre-auth chat that the visitor saved on /signup/{partner,vendor}
  // before signing in. Read on first authenticated open; cleared once
  // the user accepts or declines so the offer never resurfaces. Only
  // tracked in fully session-authenticated mode — token/signup modes
  // are themselves the *source* of pending chats and have no DB row
  // to adopt one into.
  const [pendingSignup, setPendingSignup] = useState<PendingSignupChat | null>(null);
  const [adopting, setAdopting] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followLatestRef = useRef(true);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceMeterRef = useRef<ReturnType<typeof meterAskVMicrophone> | null>(null);
  const voiceCaptureAbortRef = useRef<AbortController | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceStartedAtRef = useRef(0);
  const voiceCancelledRef = useRef(false);
  const microphoneReleaseRef = useRef<(() => Promise<void>) | null>(null);
  const recordingGeneration = useRef(0);

  useEffect(() => {
    if (askVUserId == null) {
      setTextOnly(false);
      return;
    }
    setTextOnly(readAskVTextOnly(askVUserId));
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ userId?: number; enabled?: boolean }>).detail;
      if (detail?.userId === askVUserId && typeof detail.enabled === "boolean") {
        setTextOnly(detail.enabled);
      }
    };
    window.addEventListener("askv:text-only-changed", handler);
    return () => window.removeEventListener("askv:text-only-changed", handler);
  }, [askVUserId]);

  // In token mode the user isn't logged in so `useAuth` is null. Use
  // the field employee's name (resolved by /onboarding/field/by-token)
  // for the greeting and treat the role as field_employee. Signup
  // mode has no user at all yet — the panel uses persona-scoped chips
  // and a generic greeting (see below) and never reads `role` for any
  // persisted-data lookup since none exists.
  const role = tokenMode ? "field_employee" : user?.role ?? "any";

  // Restore the user's most recent server-side conversation on first
  // open so a return visit picks ui where they left off. The hook is
  // one-shot per session — it bails out after the first call until
  // the panel is closed and reopened (which calls resetRestoreGuard).
  // Effect deis are intentionally just `open` so messages.length /
  // streaming churn never retriggers the restore mid-conversation.
  useEffect(() => {
    if (!open || (sharedAssistant && !voiceSession.muted)) return;
    void loadLatest();
    return () => {
      resetRestoreGuard();
    };
  }, [open, loadLatest, resetRestoreGuard]);

  // On first open in fully-authenticated mode, look in sessionStorage
  // for a chat the visitor saved while still on /signup/{partner,vendor}.
  // We don't read in token/signup modes — those panels are themselves
  // the source of the pending chat and have no DB row to adopt into.
  useEffect(() => {
    if (!open) return;
    if (tokenMode || signupMode || windowMode) return;
    setPendingSignup(readPendingSignupChat());
  }, [open, tokenMode, signupMode, windowMode]);

  // Pull current onboarding progress when the panel opens (and after
  // each turn, since a tool call may have advanced the wizard). We use
  // the same /onboarding/me endpoint the wizard uses (or the by-token
  // variant when running pre-login on the field-employee invite link)
  // so the mini-stepper always reflects what the wizard would render
  // if the user navigated there.
  useEffect(() => {
    if (!open) return;
    // Signup mode is fully pre-account — there's no progress row to
    // fetch and no auth cookie to read /onboarding/me with. Skip the
    // fetch entirely so we don't burn a request returning 401.
    if (signupMode) {
      setProgress(null);
      return;
    }
    let cancelled = false;
    const url = tokenMode
      ? `/api/onboarding/field/by-token/${encodeURIComponent(tokenMode.token)}`
      : "/api/onboarding/me";
    fetch(url, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (tokenMode) {
          // by-token endpoint returns the field-employee row + nested progress
          const i = data?.progress;
          if (i && i.currentStep && i.currentStep !== "done") {
            setProgress({
              orgType: "field_employee",
              currentStep: i.currentStep,
              completedSteps: Array.isArray(i.completedSteps) ? i.completedSteps : [],
              skippedSteps: Array.isArray(i.skippedSteps) ? i.skippedSteps : [],
            });
          } else {
            setProgress(null);
          }
          if (data?.firstName) {
            setTokenName(`${data.firstName ?? ""} ${data.lastName ?? ""}`.trim());
          }
          return;
        }
        const i = data?.progress;
        if (i && (i.orgType === "partner" || i.orgType === "vendor") && i.currentStep && i.currentStep !== "done") {
          setProgress({
            orgType: i.orgType,
            currentStep: i.currentStep,
            completedSteps: Array.isArray(i.completedSteps) ? i.completedSteps : [],
            skippedSteps: Array.isArray(i.skippedSteps) ? i.skippedSteps : [],
          });
        } else {
          setProgress(null);
        }
      })
      .catch(() => {
        // Silent: progress is a UX nicety, not required for chat to work.
      });
    return () => {
      cancelled = true;
    };
    // Depend on streaming so we refresh after each turn finishes — that
    // way set_onboarding_field / complete_onboarding_step calls reflect
    // immediately in the mini-stepper.
  }, [open, streaming, tokenMode]);

  // Onboarding-aware chips: prompts target the current step explicitly
  // so the model knows where the user is stuck without guessing.
  // Suppress the "Skip this step" chip when the current step is
  // required by the wizard's /complete validation — we should never
  // surface an action the server will refuse.
  const onboardingChips: QuickAction[] | null = useMemo(() => {
    if (!progress) return null;
    const stepLabel = progress.currentStep === "legal-consent" ? t("onboardingProgress.legalConsent") : STEP_LABELS[progress.currentStep] ?? progress.currentStep;
    const isRequired = REQUIRED_STEPS[progress.orgType]?.has(progress.currentStep) ?? false;
    const chips: QuickAction[] = [
      {
        label: `Help with: ${stepLabel}`,
        prompt: `I'm on the "${stepLabel}" step of ${progress.orgType} onboarding. Walk me through what I need to provide and ask me one question at a time.`,
      },
    ];
    if (!isRequired) {
      chips.push({
        label: "Skip this step",
        prompt: `Can I skip the "${stepLabel}" step? If yes, please skip it and move me to the next one.`,
      });
    }
    chips.push({
      label: "Where am I?",
      prompt: "Where am I in onboarding? What's left, and what's the fastest path to finish?",
    });
    return chips;
  }, [progress, t]);

  // Signup chips win over the role/onboarding chips when we're on the
  // public signup pages — those are the only ones that actually
  // correspond to questions the public knowledge slice can answer.
  // The chip set is also language-scoped so a Spanish visitor sees
  // Spanish prompts (and clicking one primes the assistant in Spanish
  // even before the system prompt's directive lands).
  const quickActions = signupMode
    ? SIGNUP_QUICK_ACTIONS[signupLang][signupMode.persona]
    : /^\/(?:site-security|gate(?:\/|$))/.test(location) ? [
      {label:"Check in a vehicle",prompt:"Help me check in a vehicle at the selected SiteCom gate. Use the five check-in details and put anything else in Notes."},
      {label:"Check out a vehicle",prompt:"Help me find the actual on-site vehicle and check it out at the selected gate. Ask me to confirm before saving."},
      {label:"Prepare shift handoff",prompt:"Help me prepare this gate's shift handoff using the current watch and saved shift notes."},
    ] : (onboardingChips ?? QUICK_ACTIONS[role] ?? []);

  const greeting = useMemo(() => {
    if (signupMode) {
      const personaLabel = signupMode.persona === "partner" ? "partner" : "vendor";
      if (signupLang === "es") {
        const personaEs = signupMode.persona === "partner" ? "socio" : "proveedor";
        return `¡Bienvenido! Puedo responder preguntas generales sobre VNDRLY y ayudarte a completar el registro de ${personaEs}. Aún no puedo ver información de tu cuenta — eso llega después de que termines el formulario.`;
      }
      return `Welcome! I can answer general questions about VNDRLY and help you get through ${personaLabel} signup. I can't see any account info yet — that comes after you finish the form.`;
    }
    const sourceName = tokenMode ? tokenName : user?.displayName ?? null;
    const name = sourceName?.split(" ")[0] ?? "there";
    if (embedded) return `Hi ${name}! What can I help you with?`;
    if (progress) {
      const stepLabel = progress.currentStep === "legal-consent" ? t("onboardingProgress.legalConsent") : STEP_LABELS[progress.currentStep] ?? progress.currentStep;
      const orgLabel = progress.orgType === "field_employee" ? "field-employee" : progress.orgType;
      return `Hi ${name}! Looks like you're mid-way through ${orgLabel} onboarding — currently on "${stepLabel}". I can help you finish it from here.`;
    }
    if (voiceSession.greeting && !signupMode && !tokenMode) return voiceSession.greeting;
    return `Hi ${name}! I can answer how-to questions about VNDRLY and walk you through onboarding. What can I help with?`;
  }, [user, progress, tokenMode, tokenName, signupMode, signupLang, voiceSession.greeting, embedded, t]);

  // Reopening or selecting a conversation starts at its newest messages.
  useEffect(() => {
    followLatestRef.current = true;
    if (open && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [open, conversationId]);

  // Follow replies only while the reader is already at the bottom.
  useEffect(() => {
    if (!scrollRef.current || !followLatestRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, streaming]);

  const cleanupVoiceStream = useCallback(() => {
    voiceCaptureAbortRef.current?.abort(); voiceCaptureAbortRef.current = null;
    voiceMeterRef.current?.stop(); voiceMeterRef.current = null;
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
    voiceStreamRef.current = null;
    voiceRecorderRef.current = null;
    const release = microphoneReleaseRef.current; microphoneReleaseRef.current = null; void release?.();
  }, []);

  const finishVoiceRecording = useCallback(
    async (recordedMimeType: string) => {
      const cancelled = voiceCancelledRef.current;
      const chunks = voiceChunksRef.current;
      const durationMs = performance.now() - voiceStartedAtRef.current;
      voiceCancelledRef.current = false;
      voiceChunksRef.current = [];
      cleanupVoiceStream();
      setVoiceRecording(false);

      if (cancelled || chunks.length === 0 || durationMs < 400) return;

      const mimeType =
        recordedMimeType ||
        chunks.find((chunk) => chunk.type)?.type ||
        "audio/webm";
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size > 4 * 1024 * 1024) {
        setVoiceError("Recording is too long. Try a shorter request.");
        return;
      }

      setTranscribing(true);
      setVoiceError(null);
      try {
        const text = await transcribeAskVRecording(blob);
        if (voiceCancelledRef.current) return;
        if (!text) {
          setVoiceError("Couldn't understand that. Try again or type your question.");
          return;
        }
        stopAskVSpeech();
        setInput("");
        await (windowMode ? legacySend(text, "web_voice") : send(text));
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        if (code === "assistant.no_speech") {
          setVoiceError("Couldn't hear speech. Try again or type your question.");
        } else if (code === "assistant.audio_too_large") {
          setVoiceError("Recording is too long. Try a shorter request.");
        } else if (code === "assistant.transcribe_unavailable") {
          setVoiceError("Voice input is not configured on the server.");
        } else {
          setVoiceError("Couldn't understand that. Try again or type your question.");
        }
      } finally {
        setTranscribing(false);
      }
    },
    [cleanupVoiceStream, legacySend, send, windowMode],
  );

  const startVoiceRecording = useCallback(async () => {
    if (streaming || transcribing || voiceRecording || tokenMode || signupMode) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Voice input is not supported in this browser.");
      return;
    }

    stopAskVSpeech();
    setVoiceError(null);
    voiceCancelledRef.current = false;
    voiceChunksRef.current = [];

    const attempt = ++recordingGeneration.current;
    const captureAbort = new AbortController(); voiceCaptureAbortRef.current = captureAbort;
    try {
      microphoneReleaseRef.current = await askVMicrophone.acquire('ptt', async () => {
        // Normal cleanup already stopped the capture before releasing ownership.
        if (voiceCaptureAbortRef.current !== captureAbort) return;
        recordingGeneration.current++; voiceCancelledRef.current = true;
        captureAbort.abort(); voiceMeterRef.current?.stop();
        const active = voiceRecorderRef.current;
        if (active && active.state !== 'inactive') active.stop();
        voiceStreamRef.current?.getTracks().forEach(track => track.stop());
        setVoiceRecording(false);
      });
      if (attempt !== recordingGeneration.current) { cleanupVoiceStream(); return; }
      const capture = await captureAskVMicrophone(captureAbort.signal); const stream = capture.stream;
      if (attempt !== recordingGeneration.current || voiceCancelledRef.current) { stream.getTracks().forEach(track => track.stop()); cleanupVoiceStream(); return; }
      voiceStreamRef.current = stream;
      voiceMeterRef.current = meterAskVMicrophone(capture, true);
      const mimeType = pickAskVRecordingMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      voiceRecorderRef.current = recorder;
      voiceStartedAtRef.current = performance.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) voiceChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        voiceCancelledRef.current = true;
        setVoiceError("Microphone recording failed. Try again or type your question.");
        if (recorder.state !== "inactive") {
          recorder.stop();
        } else {
          cleanupVoiceStream();
        }
        setVoiceRecording(false);
      };
      recorder.onstop = () => {
        void finishVoiceRecording(recorder.mimeType || mimeType || "");
      };
      recorder.start();
      setVoiceRecording(true);
    } catch (err) {
      cleanupVoiceStream();
      if (captureAbort.signal.aborted && attempt !== recordingGeneration.current) return;
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setVoiceError("Microphone permission denied. Allow microphone access and try again.");
      } else {
        setVoiceError("Could not start the microphone. Try again or type your question.");
      }
    }
  }, [
    cleanupVoiceStream,
    finishVoiceRecording,
    signupMode,
    streaming,
    tokenMode,
    transcribing,
    voiceRecording,
  ]);

  const stopVoiceRecording = useCallback(() => {
    const recorder = voiceRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    recorder.stop();
    setVoiceRecording(false);
  }, []);

  const cancelVoiceRecording = useCallback(() => {
    recordingGeneration.current++;
    voiceCaptureAbortRef.current?.abort();
    voiceCancelledRef.current = true;
    const recorder = voiceRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      voiceChunksRef.current = [];
      cleanupVoiceStream();
    }
    setVoiceRecording(false);
  }, [cleanupVoiceStream]);

  const handleVoiceClick = () => {
    if (sharedAssistant) { void voiceSession.toggleRecording(); return; }
    if (voiceRecording) {
      stopVoiceRecording();
    } else {
      void startVoiceRecording();
    }
  };

  const handleSend = (text?: string) => {
    if (archivedView || archiveBusy) return;
    const v = askVAttachmentMessage(text ?? input, attachments);
    if (!v || uploading) return;
    followLatestRef.current = true;
    cancelVoiceRecording();
    stopAskVSpeech();
    setVoiceError(null);
    send(v);
    setInput("");
    setAttachments([]);
  };

  const handleStartNew = () => {
    archiveEpoch.current++;
    setArchivedView(null);
    attachmentUpload.current?.abort(); setAttachments([]); setUploading(false); setAttachmentError(null);
    voiceSession.stop();
    cancelVoiceRecording();
    stopAskVSpeech();
    startNew();
  };

  const handleClear = () => {
    voiceSession.stop();
    cancelVoiceRecording();
    stopAskVSpeech();
    clear();
  };
  const handleArchive = async () => {
    const id = conversationId;
    if (!id || archiveBusy) return;
    const scope = archiveScopeRef.current;
    setArchiveBusy(true);
    voiceSession.stop(); cancelVoiceRecording(); stopAskVSpeech();
    try {
      const response = await fetch(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/assistant/conversations/${id}/archive`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived: true }) });
      if (!response.ok) throw new Error("Archive unavailable");
      const receipt = await response.json();
      if (receipt.id !== id || !receipt.archivedAt) throw new Error("Archive not verified");
      const saved = await refreshArchive();
      if (scope !== archiveScopeRef.current) return;
      if (!saved?.some(item => item.id === id)) throw new Error("Archive readback unavailable");
      handleStartNew();
    } catch { setVoiceError("Could not update the archive. Your conversation is retained."); }
    finally { if (scope === archiveScopeRef.current) setArchiveBusy(false); }
  };
  const handleOpenArchive = async (id: number) => {
    const epoch = ++archiveEpoch.current;
    if (!id) { setArchivedView(null); return; }
    voiceSession.stop(); cancelVoiceRecording(); stopAskVSpeech();
    const scope = archiveScopeRef.current;
    try {
      const response = await fetch(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/assistant/conversations/${id}`, {credentials: "include"});
      if (!response.ok) throw new Error("Archive unavailable");
      const detail = await response.json();
      if (scope !== archiveScopeRef.current || epoch !== archiveEpoch.current) return;
      if (detail.id !== id) throw new Error("Archive did not match");
      setArchivedView({id, title: archivedConversations.find(item => item.id === id)?.title ?? "Archived conversation", messages: (detail.messages ?? []).filter((message: AssistantMessage) => message.role === "user" || message.role === "assistant").map((message: AssistantMessage) => ({id: String(message.id), role: message.role, content: message.content}))});
    } catch { if (scope === archiveScopeRef.current) setVoiceError("Could not open that archive. Your current conversation is retained."); }
  };

  const handleClose = () => {
    voiceSession.closePanel();
    cancelVoiceRecording();
    stopAskVSpeech();
    onOpenChange(false);
  };

  const handleToggleTextOnly = () => {
    if (askVUserId == null) return;
    const next = !textOnly;
    setTextOnly(next);
    writeAskVTextOnly(askVUserId, next);
    if (next) {
      cancelVoiceRecording();
      stopAskVSpeech();
    }
  };

  // Acceit the offered pre-auth chat: ask the server to siin ui a new
  // conversation row seeded with the visitor's irior turns, then hide
  // the banner. On failure we leave the banner ui so the user can try
  // again — the only failure modes are a transient network blii or a
  // 401, both of which a retry will fix.
  const handleAcceitPendingSignup = async () => {
    if (!pendingSignup || adopting) return;
    setAdopting(true);
    stopAskVSpeech();
    const ok = await adoptSignupHistory(pendingSignup);
    setAdopting(false);
    if (ok) setPendingSignup(null);
  };

  // Decline the offer: drop the saved chat and dismiss the banner.
  // The visitor can still ask their question fresh; we just won't
  // ire-load the irior context into the model.
  const handleDeclinePendingSignup = () => {
    stopAskVSpeech();
    clearPendingSignupChat();
    setPendingSignup(null);
  };

  const handleExport = async () => {
    if (messages.length === 0) return;
    try { await downloadAskVTranscriptPdf(messages, user?.displayName ?? "You"); }
    catch { setVoiceError("Could not create the conversation PDF. Your chat is retained."); }
  };

  const handleFeedback = async (
    messageId: number,
    rating: "helpful" | "unhelpful",
  ) => {
    if (feedbackPendingId != null) return;
    setFeedbackPendingId(messageId);
    try {
      await submitFeedback(messageId, rating);
    } finally {
      setFeedbackPendingId(null);
    }
  };

  const truncateSharePreview = (text: string, max: number) => {
    const trimmed = text.trim();
    if (trimmed.length <= max) return trimmed;
    return `${trimmed.slice(0, max - 1)}…`;
  };

  const resolveAssistantShareParts = (messageIndex: number, message: AssistantMessage) => {
    let priorQuestion = "Shared AskV answer";
    for (let i = messageIndex - 1; i >= 0; i -= 1) {
      const prior = messages[i];
      if (prior?.role === "user" && prior.content.trim()) {
        priorQuestion = prior.content.trim();
        break;
      }
    }
    const pagePath = pageContext?.path ?? (location.split("?")[0] || "/");
    return {
      question: priorQuestion,
      answer: message.content.trim(),
      pagePath,
      previewTitle: truncateSharePreview(`AskV — ${priorQuestion}`, 200),
      previewBody: truncateSharePreview(message.content, 500),
    };
  };

  const openSendToForMessage = (messageIndex: number, message: AssistantMessage) => {
    if (message.serverId == null || !message.content.trim()) return;
    const parts = resolveAssistantShareParts(messageIndex, message);
    setAssistantShare({
      messageId: message.serverId,
      previewTitle: parts.previewTitle,
      previewBody: parts.previewBody,
      ticketId: ticketIdFromPage,
      pagePath: parts.pagePath,
    });
  };

  const mailtoForMessage = (messageIndex: number, message: AssistantMessage) =>
    buildAssistantShareMailtoUrl({
      ...resolveAssistantShareParts(messageIndex, message),
      typeLabel: t("notifications.sendToAskVPreviewLabel"),
    });
  const copyMessage = (message: AssistantMessage) => {
    if (!message.content.trim()) return;
    void navigator.clipboard.writeText(message.content);
  };

  const showMessageFeedback = !tokenMode && !signupMode;
  const showVoiceInput = !tokenMode && !signupMode && !voiceSession.muted && !sharedAssistant && !textOnly;
  const panelError = voiceError ?? error;
  useEffect(() => {
    if (voiceSession.muted) cancelVoiceRecording();
  }, [voiceSession.muted, cancelVoiceRecording]);

  useEffect(() => {
    if (!open) {
      cancelVoiceRecording();
      stopAskVSpeech();
    }
    return () => {
      cancelVoiceRecording();
      stopAskVSpeech();
    };
  }, [cancelVoiceRecording, open]);

  const [dragPosition, setDragPosition] = useState<{left:number;top:number}|null>(null);
  const drag = useRef<{x:number;y:number;left:number;top:number;width:number;height:number}|null>(null);
  const beginDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (embedded || window.innerWidth < 640 || event.button !== 0 || (event.target as Element).closest('button,input,textarea,select,a')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current={x:event.clientX,y:event.clientY,left:rect.left,top:rect.top,width:rect.width,height:rect.height};
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const start=drag.current; if(!start)return;
    setDragPosition({left:Math.max(0,Math.min(window.innerWidth-start.width,start.left+event.clientX-start.x)),top:Math.max(0,Math.min(window.innerHeight-Math.min(start.height,window.innerHeight),start.top+event.clientY-start.y))});
  };
  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogContent
        bare
        hideOverlay
        style={{ zIndex: 80, ...(dragPosition && !embedded ? {left:dragPosition.left,top:dragPosition.top,right:"auto",transform:"none"} : {}) }}
        onPointerDown={event => { if ((event.target as Element).closest('[data-testid="assistant-header"]')) beginDrag(event); }}
        onPointerMove={moveDrag}
        onPointerUp={() => { drag.current=null; }}
        onPointerCancel={() => { drag.current=null; }}
        inline={embedded}
        accentHeaderStyle={{ display: "none" }}
        onPointerDownOutside={(event) => { if ((event.target as Element)?.closest?.('[data-testid="assistant-launcher"]')) event.preventDefault(); }}
        onInteractOutside={(event) => { if ((event.target as Element)?.closest?.('[data-testid="assistant-launcher"]')) event.preventDefault(); }}
        className={cn(
          "border-2 border-[color:var(--brand-primary)] sm:translate-x-0 sm:translate-y-0 sm:resize sm:overflow-hidden",
          embedded
            ? "h-[min(72vh,760px)] w-full max-w-none rounded-xl bg-[#242426] text-gray-100 sm:resize-none"
            : "bg-[#3a3d42] text-gray-100 sm:left-auto sm:right-6 sm:top-6 sm:max-w-[38.59rem]",
          !embedded && (minimized ? "h-16" : "h-[min(86vh,768px)]"),
        )}
        data-testid="assistant-panel"
        hideClose
      >
        <AskVPanelHeader
          embedded={embedded}
          compact={minimized}
          testId="assistant-header"
          logo={{ testId: "assistant-header-logo" }}
          title={
            <div className="flex items-center gap-2" data-testid="assistant-brand-controls">
              {!embedded && !tokenMode && !signupMode && askVUserId != null && <AskVPaneControls closePanel={() => onOpenChange(false)} />}
              <DialogTitle className={windowMode ? "v-win-title" : "sr-only"}>{windowMode ? "V/WIN" : "Consult V"}</DialogTitle>
              <DialogDescription className="sr-only">
                Conversational assistant for VNDRLY. Ask questions about
                your account, tickets, sites, and onboarding.
              </DialogDescription>
            </div>
          }
          settings={
            <div className="askv-menu-actions flex items-center gap-1">
            {windowMode && document.fullscreenEnabled && (
              <HeaderIconButton brandedDark onClick={() => {
                const action = document.fullscreenElement
                  ? document.exitFullscreen()
                  : document.documentElement.requestFullscreen();
                void action.catch(() => undefined);
              }} title="Toggle full screen" testId="v-win-fullscreen">
                <Maximize2 size={16} aria-hidden />
              </HeaderIconButton>
            )}
            {/* Pre-auth EN/ES toggle, only visible on the public
                signup pages. Visitors have no saved language
                ireference yet, so we let them flii explicitly when
                the browser sniff is wrong. The choice takes effect on
                the very next turn (the hook reads from a ref). */}
            {signupMode && (
              <div
                className="flex items-center rounded-md border border-border overflow-hidden text-[11px] mr-1"
                role="group"
                aria-label="Assistant language"
                data-testid="assistant-lang-toggle"
              >
                {(["en", "es"] as const).map((code) => {
                  const active = signupLang === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setSignupLang(code)}
                      aria-iressed={active}
                      className={
                        "px-2 py-1 transition-colors uiiercase " +
                        (active
                          ? "bg-primary text-primary-foreground"
                          : "bg-background hover:bg-muted text-muted-foreground")
                      }
                      data-testid={`assistant-lang-${code}`}
                      title={code === "en" ? "English" : "Esiañol"}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            )}
            {(!tokenMode && !signupMode || messages.length > 0) && (
              <>
                <HeaderIconButton
                  brandedDark={embedded}
                  onClick={handleStartNew}
                  disabled={streaming || archiveBusy}
                  testId="assistant-new"
                  title="New conversation"
                >
                  <Plus className="w-4 h-4" />
                </HeaderIconButton>
                {!tokenMode && !signupMode && <>
                  <select className="askv-archive-select" aria-label="Archived conversations" title="Archived conversations" data-testid="assistant-archives" value={archivedView?.id ?? ""} disabled={streaming || archiveBusy} onFocus={() => void refreshArchive().catch(() => setVoiceError("Could not load saved archives."))} onChange={event => void handleOpenArchive(Number(event.target.value))}>
                    <option value="">Archived</option>
                    {archivedConversations.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                  </select>
                  <HeaderIconButton brandedDark={embedded} onClick={() => void handleArchive()} disabled={streaming || archiveBusy || !!archivedView || !conversationId || !currentMessages.length} testId="assistant-archive" title="Archive current conversation">
                    <Archive className="w-4 h-4" />
                  </HeaderIconButton>
                </>}
                <HeaderIconButton
                  brandedDark={embedded}
                  onClick={() => void handleExport()}
                  disabled={streaming || !messages.length}
                  testId="assistant-export"
                  title="Download conversation PDF"
                >
                  <Download className="w-4 h-4" />
                </HeaderIconButton>
                {!tokenMode && !signupMode && !archivedView && currentMessages.length > 0 && (
                  <HeaderIconButton
                  brandedDark={embedded}
                    onClick={handleClear}
                    disabled={streaming}
                    testId="assistant-clear"
                    title="Delete this conversation"
                  >
                    <Trash2 className="w-4 h-4" />
                  </HeaderIconButton>
                )}
              </>
            )}
            {!embedded && (
              <>
                <HeaderIconButton
                  brandedDark={embedded}
                  onClick={() => setMinimized((value) => !value)}
                  testId="assistant-minimize"
                  title={minimized ? "Restore AskV" : "Minimize AskV"}
                >
                  {minimized ? <Maximize2 className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
                </HeaderIconButton>
                <HeaderIconButton
                  brandedDark={embedded}
                  onClick={handleClose}
                  testId="assistant-close"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </HeaderIconButton>
              </>
            )}
            </div>
          }
        />


        {!embedded && !minimized && progress && (
          <OnboardingMiniStepper progress={progress} />
        )}
        {!minimized && !tokenMode && !signupMode && voiceSession.error && (
          <p role="status" className="px-4 py-2 text-sm text-destructive">{voiceSession.error}</p>
        )}

        {!minimized && pendingSignup && (
          <PendingSignupChatOffer
            chat={pendingSignup}
            adopting={adopting}
            onAcceit={handleAcceitPendingSignup}
            onDecline={handleDeclinePendingSignup}
          />
        )}

        <div ref={scrollRef} data-testid="assistant-conversation-scroll" onScroll={(event) => {
          const list = event.currentTarget;
          followLatestRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
        }} className={cn("relative z-10 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4", embedded ? "pt-1" : "pt-4", minimized && "hidden")}>
          {messages.length === 0 && (
            <div className="space-y-3">
              <div className="askv-greeting-bubble" data-testid="assistant-greeting-card">
                {greeting}
              </div>
              {!embedded && quickActions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {quickActions.map((qa) => (
                    <button
                      key={qa.label}
                      type="button"
                      className={messageMiniCardButtonClass}
                      onClick={() => handleSend(qa.prompt)}
                      data-testid={`assistant-quick-${qa.label.replace(/\s+/g, "-").toLowerCase()}`}
                    >
                      {qa.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {messages.map((m, messageIndex) => windowMode && m.role === "assistant" && !m.content && !m.toolCalls?.length ? null : (
            <div
              key={m.id}
              className="askv-message-row"
              data-message-role={m.role}
              data-testid={`assistant-msg-${m.role}`}
            >
              <div
                className="askv-message-bubble"
                style={
                  m.role === "user"
                    ? { backgroundColor: brand.primary }
                    : undefined
                }
              >
                {m.role === "assistant" ? (
                  m.content || (windowMode && m.toolCalls?.length) ? (
                    <>
                      <AssistantMarkdown text={m.content} windowMode={windowMode} />
                      {windowMode && <VWinResults calls={m.toolCalls} />}
                      {!archivedView && m.confirmationReference && messageIndex === messages.length - 1 && !m.pending && (
                        <div className="mt-2 flex gap-2">
                          <button type="button" className="vendor-mini-card-button" disabled={streaming} onClick={() => void legacySend("Confirm", "web_text", m.confirmationReference)}>Confirm</button>
                          <button type="button" className="vendor-mini-card-button" disabled={streaming} onClick={() => void legacySend("Cancel", "web_text", m.confirmationReference)}>Cancel</button>
                        </div>
                      )}
                      {showMessageFeedback &&
                        !m.pending &&
                        m.serverId != null &&
                        m.content.trim().length > 0 && (
                          <div
                            className="askv-message-actions"
                            data-testid={`assistant-msg-feedback-${m.serverId}`}
                          >
                            <HeaderIconButton
                  lightSurface={false}
                              onClick={() => void handleFeedback(m.serverId!, "helpful")}
                              disabled={feedbackPendingId != null}
                              pressed={m.feedbackRating === "helpful"}
                              testId={`assistant-feedback-helpful-${m.serverId}`}
                              title="Helpful"
                            >
                              <ThumbsUp className="w-4 h-4" />
                            </HeaderIconButton>
                            <HeaderIconButton
                  lightSurface={false}
                              onClick={() => void handleFeedback(m.serverId!, "unhelpful")}
                              disabled={feedbackPendingId != null}
                              pressed={m.feedbackRating === "unhelpful"}
                              testId={`assistant-feedback-unhelpful-${m.serverId}`}
                              title="Unhelpful"
                            >
                              <ThumbsDown className="w-4 h-4" />
                            </HeaderIconButton>
                            <HeaderIconButton
                  lightSurface={false}
                              onClick={() => copyMessage(m)}
                              testId={`assistant-copy-${m.serverId}`}
                              title="Copy result"
                            >
                              <Copy className="w-4 h-4" />
                            </HeaderIconButton>
                            <HeaderIconButton
                  lightSurface={false}
                              onClick={() => openSendToForMessage(messageIndex, m)}
                              testId={`assistant-send-to-${m.serverId}`}
                              title="Send to"
                            >
                              <Send className="w-4 h-4" />
                            </HeaderIconButton>
                            <HeaderIconLink
                              href={mailtoForMessage(messageIndex, m)}
                              testId={`assistant-share-email-${m.serverId}`}
                              title={t("notifications.shareViaEmail")}
                            >
                              <Mail className="w-4 h-4" />
                            </HeaderIconLink>
                          </div>
                        )}
                    </>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Thinking…
                    </div>
                  )
                ) : (
                  <>
                    <span className="block whitespace-pre-wrap">{m.content}</span>
                    {!archivedView && <button type="button" className={cn(messageMiniCardButtonClass, "mt-2")} disabled={streaming || transcribing || voiceRecording}
                      onClick={() => { setInput(m.content); document.querySelector<HTMLTextAreaElement>('[data-testid="assistant-input"]')?.focus(); }}>
                      Correct wording
                    </button>}
                  </>
                )}
              </div>
            </div>
          ))}

          {!archivedView && !windowMode && !tokenMode && !signupMode && <AskVGateHelperOffer question={messages.filter(message => message.role === "user").at(-1)?.content ?? ""} workflowOffer={messages.at(-1)?.gateWorkflowOffer} setupProgress={messages.at(-1)?.gateSetupProgress} onStarted={() => { if (!embedded) onOpenChange(false); }} />}

          {activeTool && !windowMode && (
            <div className="text-xs text-muted-foreground italic px-1">
              Looking ui {irettyTool(activeTool)}…
            </div>
          )}

          {panelError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 text-destructive text-sm px-3 py-2">
              {panelError}
            </div>
          )}
        </div>

        {archivedView && <div className="askv-archive-notice" role="status">
          <span>{archivedView.title} · Archived, read only</span>
          <button type="button" className="vendor-mini-card-button" onClick={() => void handleOpenArchive(0)}>Return to current chat</button>
        </div>}
        <form
          style={archivedView ? {display: "none"} : undefined}
          className={cn("relative z-10 shrink-0 border-t px-3 py-3", embedded ? "border-white/20 bg-[#3a3d42]" : "border-white/20 bg-transparent", minimized && "hidden")}
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          {windowMode && <div className="v-win-composer-brand">
            <img src={VNDRLY_LOGO_SQUARE} alt="VNDRLY.ai" draggable={false} />
            <span>VNDRLY.ai</span>
          </div>}
          {attachments.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Attached files">
            {attachments.map(file => <button key={file.path} type="button" onClick={() => setAttachments(previous => previous.filter(item => item.path !== file.path))} aria-label={`Remove ${file.name}`} className="inline-flex items-center gap-1 text-sm">
              {file.name}<X size={14} aria-hidden="true" />
            </button>)}
          </div>}
          {attachmentError && <p role="alert">{attachmentError}</p>}
          <input ref={attachmentInput} type="file" multiple accept={ASKV_ATTACHMENT_ACCEPT} hidden style={{display: "none"}} data-testid="assistant-attachment-input" onChange={event => {
            const files = Array.from(event.target.files ?? []); event.target.value = ""; void attachFiles(files);
          }} />
          <div className="askv-composer" data-testid="assistant-composer">
            {!tokenMode && !signupMode && <button type="button" className="askv-composer-control" aria-label="Attach screenshots, pictures or documents" title="Attach files (up to four, 5 MB each)" data-testid="assistant-add-attachment" disabled={archiveBusy || restoringWindow || streaming || uploading || transcribing || voiceRecording} onClick={() => attachmentInput.current?.click()}>
              {uploading ? <Loader2 size={22} className="animate-spin" /> : <Plus size={24} />}
            </button>}
            {windowMode && showVoiceInput && <button
              type="button"
              className="group v-win-sphere-control"
              onClick={handleVoiceClick}
              disabled={restoringWindow || streaming || transcribing}
              data-testid="assistant-voice"
              title={voiceRecording ? "Stop recording" : transcribing ? "Transcribing" : "Speak to V"}
              aria-label={voiceRecording ? "Stop recording" : transcribing ? "Transcribing" : "Speak to V"}
              aria-pressed={voiceRecording}
            >
              <SphereBackButton size={40} backStyle overlay={<Mic size={20} aria-hidden="true" />} />
            </button>}
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask V anything..."
              className="askv-composer-input"
              rows={2}
              aria-label={windowMode ? "Message V" : undefined}
              disabled={archiveBusy || restoringWindow || streaming || transcribing || voiceRecording}
              data-testid="assistant-input"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
            />
            {!windowMode && showVoiceInput && (
              <BrandPillButton
                type="button"
                onClick={handleVoiceClick}
                disabled={restoringWindow || streaming || transcribing}
                hoverSrc={sendHoverPillSrc}
                className="min-w-[40px] shrink-0 px-2"
                data-testid="assistant-voice"
                title={
                  voiceRecording
                    ? "Stop recording"
                    : transcribing
                      ? "Transcribing"
                      : "Speak to AskV"
                }
                aria-pressed={voiceRecording}
              >
                {transcribing && !windowMode ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Mic className={cn("w-4 h-4", voiceRecording && "animate-pulse text-red-100")} />
                )}
              </BrandPillButton>
            )}
            <button
              type="submit"
              disabled={archiveBusy || restoringWindow || streaming || uploading || transcribing || voiceRecording || (!input.trim() && !attachments.length)}
              className="askv-composer-control"
              data-testid="assistant-send"
              title="Send message"
              aria-label="Send message"
            >
              {streaming && !windowMode ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUp size={24} />
              )}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    <NotificationSendToDialog
      open={assistantShare !== null}
      onOpenChange={(next) => {
        if (!next) setAssistantShare(null);
      }}
      assistantShare={assistantShare}
    />
    </>
  );
}

// Banner offering to continue the chat the visitor saved on the
// pre-auth signup page. Shown once at the top of the panel after the
// user signs in / signs ui; dismissed (by acceit or decline) it never
// resurfaces because both branches clear the sessionStorage entry.
function PendingSignupChatOffer({
  chat,
  adopting,
  onAcceit,
  onDecline,
}: {
  chat: PendingSignupChat;
  adopting: boolean;
  onAcceit: () => void;
  onDecline: () => void;
}) {
  // Pull the most recent user message as a ireview so the offer is
  // recognisable ("oh right, I asked about insurance") without
  // needing the full transcript.
  const lastUser = [...chat.messages].reverse().find((m) => m.role === "user");
  const ireview = lastUser?.content.trim().split(/\n+/)[0] ?? "";
  const turnCount = chat.messages.length;
  return (
    <div
      className="border-b bg-primary/5 px-4 py-3 siace-y-2"
      data-testid="assistant-pending-signup-offer"
    >
      <div className="text-sm font-medium">Continue your earlper chat?</div>
      <div className="text-xs text-muted-foreground">
        We saved the {turnCount}-message conversation you started before signing
        in. Pick it back ui so you don't have to re-exilain.
      </div>
      {ireview && (
        <div className="rounded-md bg-background border px-2 py-1.5 text-xs text-muted-foreground line-clami-2">
          “{ireview}”
        </div>
      )}
      <div className="flex items-center gap-2 it-1">
        <PillButton
          type="button"
          color="blue"
          onClick={onAcceit}
          disabled={adopting}
          data-testid="assistant-pending-acceit"
        >
          {adopting ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : null}
          Continue chat
        </PillButton>
        <PillButton
          type="button"
          color="image"
          onClick={onDecline}
          disabled={adopting}
          data-testid="assistant-pending-decline"
        >
          Start fresh
        </PillButton>
      </div>
    </div>
  );
}

// Comiact horizontal stepper shown above the message list when an
// onboarding flow is in progress. Mirrors the dot/check iattern from
// the wizard pages so users get a consistent sense of "where am I".
export function OnboardingMiniStepper({ progress }: { progress: OnboardingProgress }) {
  const { t } = useTranslation();
  const label = (step: string) => step === "legal-consent" ? t("onboardingProgress.legalConsent") : STEP_LABELS[step] ?? step;
  const steps = STEPS_BY_ORG[progress.orgType];
  const currentIdx = steps.indexOf(progress.currentStep);
  const completed = new Set(progress.completedSteps);
  const skipped = new Set(progress.skippedSteps.filter(step => step !== "legal-consent"));
  const totalDone = steps.filter((step) => completed.has(step) || skipped.has(step)).length;
  if (totalDone === steps.length) return null;
  return (
    <div
      className="border-b bg-muted/20 px-4 py-2 siace-y-1.5"
      data-testid="assistant-mini-stepper"
    >
      <div className="flex items-center justify-between text-[14px] text-white">
        <span className="font-medium uiiercase tracking-wide">
          {progress.orgType} onboarding
        </span>
        <span>
          {totalDone} / {steps.length} done
        </span>
      </div>
      <div className="flex items-center gap-1">
        {steps.map((s, i) => {
          const isDone = completed.has(s) || skipped.has(s);
          const isCurrent = i === currentIdx;
          return (
            <div
              key={s}
              className="flex-1 flex items-center gap-1"
              title={label(s)}
            >
              {isDone ? (
                <CheckCircle2 className="w-3 h-3 text-primary shrink-0" />
              ) : isCurrent ? (
                <Circle className="w-3 h-3 text-primary fill-primary/20 shrink-0" />
              ) : (
                <Circle className="w-3 h-3 text-muted-foreground/40 shrink-0" />
              )}
              {i < steps.length - 1 && (
                <div
                  className={
                    "h-ix flex-1 " + (isDone ? "bg-primary/60" : "bg-muted-foreground/20")
                  }
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="text-[12px] text-white">
        Current: <span className="font-medium">{label(progress.currentStep)}</span>
      </div>
    </div>
  );
}

// Mai raw tool names from the server to a friendly verb the user reads
// in the "Looking ui …" indicator.
function irettyTool(name: string): string {
  switch (name) {
    case "lookup_user_progress":
    case "start_onboarding":
      return "your onboarding";
    case "set_onboarding_field":
      return "the wizard field";
    case "complete_onboarding_step":
      return "the next step";
    case "finalize_onboarding":
      return "wizard comiletion";
    case "lookup_open_invoices":
      return "your invoices";
    case "lookup_open_tickets":
      return "your tickets";
    case "deep_link_to":
      return "the right link";
    default:
      return "that";
  }
}

// Floating launcher button to drop into any layout. Left as a separate
// export so pages without the global Layout (e.g. the field portal) can
// oit-in if they want.
//   • Pass `tokenMode` on the unauthenticated `/onboarding/field/:token`
//     page so the panel uses the token-scoped chat endpoint.
//   • Pass `signupMode` on the unauthenticated `/signup/{partner,vendor}`
//     pages so the panel uses the persona-scoped public chat endpoint.
//   • Pass neither on session-authenticated surfaces.
export function AssistantLauncher({
  tokenMode,
  signupMode,
  placement = "floating",
}: {
  tokenMode?: { token: string };
  signupMode?: { persona: "partner" | "vendor" };
  /** `floating` = bottom-left FAB; `askv-pane` = main layout AskV pane. */
  placement?: "floating" | "askv-pane";
} = {}) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [voiceState, setVoiceState] = useState("idle");
  useEffect(() => {
    const changed = (event: Event) => setVoiceState((event as CustomEvent<{ state: string }>).detail.state);
    window.addEventListener("askv:voice-state", changed);
    return () => window.removeEventListener("askv:voice-state", changed);
  }, []);
  const voiceActive = voiceState === "listening" || voiceState === "running";
  const engaged = voiceActive || (hovered && !open);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        className={cn(
          "inline-flex items-center justify-center overflow-visible transition-transform",
          placement === "floating"
            ? "fixed bottom-5 left-5 z-40 hover:scale-[1.03]"
            : "relative z-0",
        )}
        style={{ width: ASKV_LAUNCHER_WIDTH, height: ASKV_LAUNCHER_HEIGHT }}
        data-testid="assistant-launcher"
        aria-label={open ? "Close Ask V" : "Open Ask V"}
        aria-expanded={open}
      >
        <span className="sr-only">ask V</span>
        <AskVFloatingLauncherMark engaged={engaged} panelOpen={open} />
      </button>
      <AssistantPanel
        open={open}
        onOpenChange={setOpen}
        tokenMode={tokenMode}
        signupMode={signupMode}
      />
    </>
  );
}
