import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, Search, Trash2, Loader2, Download, CheckCircle2, Circle, Plus, X, ThumbsDown } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import askVBlank from "@assets/VNDRLYai-Button-blank_1777659893758.png";
import askVBlank2 from "@assets/VNDRLYai-Button-blank2_1777659893758.png";
import askVHighlightLegacy from "@assets/askV_highlight2_1777663120407.png";
import askVHoverHighlight from "@assets/askV_highlight2_1777711700289.png";
import askVIcon from "@assets/askVicon_1777662859803.png";
import glyphV from "@assets/v_1777672387192.png";
import glyphAsk from "@assets/ask_1777672387193.png";
// New 4-layer (default) / 2-layer (Baker) Ask V launcher assets — Nov 2026.
import askVInactive from "@assets/askVinactive_1778249704392.png";
import askVColorOverlay from "@assets/askVcoloroverlay_1778249704391.png";
import askVHighlight from "@assets/askVhighlight_1778250163247.png";
import askVTop from "@assets/askVtop_1778249704393.png";
import askVInactiveBaker from "@assets/askVinactivebaker_1778249704392.png";
import askVActiveBaker from "@assets/askVactivebaker_1778249704391.png";
import { PillButton } from "@/components/pill";
import { Textarea } from "@/components/ui/textarea";
import SidebarButton from "@/components/sidebar-button";
import PillBg from "@/components/pill-bg";
import { pickPillForBrand } from "@/components/baker-pill-button";
import { cn } from "@/lib/utils";
import toolbarPillActiveSrc from "@assets/NewPillPallet_0001s_0004_Layer-5.png";
import bakerNavTealSquareSrc from "@assets/NewPillPallet_0001s_0004_Layer-5.png";
import bakerTealPillRoundSrc from "@assets/NewPillPallet_0001s_0004_Layer-5.png";
import userBubblePillSrc from "@assets/NewPillPallet_0001s_0004_Layer-5.png";
import lightGreySquareSrc from "@assets/900x229_Light-grey_v2r_square_1778256462232.png";
import lightGreyPillSrc from "@assets/900x229_Light-grey_v2r_Pill_1778256462229.png";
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

const FEEDBACK_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: "wrong_fact_or_number", label: "Wrong fact or number" },
  { id: "navigation_not_data", label: "Told me where to click instead of answering" },
  { id: "no_tool_when_needed", label: "Should have looked up my data" },
  { id: "tool_error_or_empty", label: "Lookup failed or returned nothing" },
  { id: "unhelpful_vague", label: "Unhelpful or too vague" },
  { id: "wrong_scope_or_refusal", label: "Wrong refusal or scope" },
  { id: "language_or_tone", label: "Language or tone" },
  { id: "other", label: "Other" },
];

/**
 * Pick the initial signup-mode language from the visitor's browser.
 * Anything that starts with "es" (es, es-MX, es-US, es-ES, ...) → "es";
 * everything else → "en". Centralised so the unit test can pin both
 * the regex and the english fallback.
 *
 * Pre-auth visitors have no profile we can read a `preferredLanguage`
 * from, so this is the only signal we have for picking up
 * Spanish-speaking vendor crews on the public signup pages. The
 * EN/ES toggle in the panel header lets a visitor override this
 * detection at any time.
 */
export function detectSignupBrowserLanguage(
  navigatorLike?: { language?: string; languages?: readonly string[] },
): SignupAssistantLang {
  const nav: { language?: string; languages?: readonly string[] } | undefined =
    navigatorLike ?? (typeof navigator !== "undefined" ? navigator : undefined);
  if (!nav) return "en";
  const candidates: string[] = [];
  if (Array.isArray(nav.languages)) candidates.push(...nav.languages);
  if (typeof nav.language === "string") candidates.push(nav.language);
  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    if (raw.toLowerCase().startsWith("es")) return "es";
  }
  return "en";
}

interface QuickAction {
  label: string;
  prompt: string;
}

// Generic per-role chips used when the user is NOT in the middle of a
// wizard. When onboarding is active we replace these with progress-aware
// chips computed from the live progress row (see `onboardingChiis`).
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
    { label: "1099 e-delivery report", prompt: "Where do I run the 1099 e-delivery report?" },
  ],
};

// Friendly label for each step key. Step keys come from the wizard
// pages (onboarding-{partner,vendor}.tsx) and must stay in sync.
const STEP_LABELS: Record<string, string> = {
  "company-basics": "Company basics",
  "branding": "Branding",
  "first-site": "First site",
  "tax-billing": "Tax & billing",
  "preferences": "Preferences",
  "invite-team": "Invite team",
  "tax-ids": "Tax IDs",
  "work-types": "Work types",
  "compliance": "Compliance",
  "rates": "Rates",
  "first-employee": "First employee",
  "done": "Finished",
};

const STEPS_BY_ORG: Record<"partner" | "vendor" | "field_employee", string[]> = {
  partner: ["company-basics", "branding", "first-site", "tax-billing", "preferences", "invite-team"],
  vendor: ["company-basics", "tax-ids", "work-types", "compliance", "rates", "branding", "first-employee"],
  field_employee: ["personal-info", "photo-certs", "set-password"],
};

// Mirror of the server-side REQUIRED_STEPS (assistant.ts) which in
// turn mirrors validatePartnerPayload / validateVendorPayload in
// routes/onboarding.ts. Steps in this set cannot be skipped — the
// wizard's /complete endpoint will reject the org without them. The UI
// suppresses the "Skip this step" quick chip when the current step is
// required so the user is never offered an action the server refuses.
const REQUIRED_STEPS: Record<"partner" | "vendor" | "field_employee", Set<string>> = {
  partner: new Set(["company-basics", "branding", "first-site", "tax-billing"]),
  vendor: new Set(["company-basics", "tax-ids", "work-types", "compliance", "rates", "first-employee"]),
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
   * persona-scoped public chat endpoint, hides controls that imply
   * server-side persistence (no DB delete), and skips the onboarding
   * progress fetch (the visitor has no account yet).
   */
  signupMode?: { persona: "partner" | "vendor" };
}

// Pre-auth chips shown on `/signup/{partner,vendor}` so a brand-new
// visitor has obvious starter prompts. Kept short and concrete: each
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
      { label: "What info will I need?", prompt: "What information should I have ready to complete vendor onboarding (insurance, tax, etc.)?" },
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
      { label: "¿Qué información necesito?", prompt: "¿Qué información debo tener lista para completar la incorporación como proveedor (seguros, impuestos, etc.)?" },
    ],
  },
};

// Small per-brand "Ask V" icon at its brightest. Mirrors the engaged
// (hovered/open) state of <AssistantLauncher> — Baker uses the active
// baker PNG with the same vibrant filter; default brands comiosite the
// inactive PNG, the brand-tinted color overlay, the highlight, and the
// top gloss all at full opacity. No breathing animation.
function AskVBrightIcon({ size = 24 }: { size?: number }) {
  const brand = useBrand();
  const isBaker = !!brand.name?.toLowerCase().includes("baker");
  return (
    <span
      aria-hidden="true"
      className="relative inline-block shrink-0"
      style={{ width: size, height: size }}
    >
      {isBaker ? (
        <>
          <img
            src={askVInactiveBaker}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.8, pointerEvents: "none" }}
          />
          <img
            src={askVActiveBaker}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              opacity: 1,
              filter: "saturate(1.45) brightness(1.08) contrast(1.05)",
              pointerEvents: "none",
            }}
          />
        </>
      ) : (
        <>
          <img
            src={askVInactive}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.8, pointerEvents: "none" }}
          />
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              WebkitMaskImage: `url("${askVColorOverlay}")`,
              maskImage: `url("${askVColorOverlay}")`,
              WebkitMaskSize: "100% 100%",
              maskSize: "100% 100%",
              WebkitMaskRepeat: "no-repeat",
              maskRepeat: "no-repeat",
              WebkitMaskPosition: "center",
              maskPosition: "center",
              backgroundColor: brand.primary,
              opacity: 1,
              pointerEvents: "none",
            }}
          />
          <img
            src={askVHighlight}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 1, pointerEvents: "none" }}
          />
          <img
            src={askVTop}
            alt=""
            aria-hidden="true"
            draggable={false}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 1, pointerEvents: "none" }}
          />
        </>
      )}
    </span>
  );
}

// Header icon-only "bubble" button for the Ask VNDRLY modal. Renders the
// shared light-grey square chrome PNG at 70% (matching the inactive Search
// pill) with the icon overlaid; bumps to 100% on hover.
function HeaderChromeButton({
  children,
  onClick,
  disabled,
  testId,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  testId?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      title={title}
      className="relative inline-flex items-center justify-center w-9 h-9 group select-none disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <PillBg
        src={lightGreySquareSrc}
        imageAspect={900 / 229}
        stretch
        className="opacity-70 transition-opacity duration-200 group-hover:opacity-100 group-disabled:opacity-70"
      />
      <span className="relative z-10 text-gray-700 group-hover:text-gray-900">
        {children}
      </span>
    </button>
  );
}

export function AssistantPanel({ open, onOpenChange, tokenMode, signupMode }: AssistantPanelProps) {
  const { user } = useAuth();
  const brand = useBrand();
  const isBaker = !!brand.name?.toLowerCase().includes("baker");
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
  const {
    messages,
    streaming,
    activeTool,
    error,
    send,
    clear,
    startNew,
    loadLatest,
    resetRestoreGuard,
    adoptSignupHistory,
    reportFeedback,
    markFeedbackSubmitted,
  } = useAssistant({ tokenMode, signupMode: effectiveSignupMode });
  const canReportFeedback = !tokenMode && !signupMode;
  const [feedbackTarget, setFeedbackTarget] = useState<AssistantMessage | null>(null);
  const [feedbackCategory, setFeedbackCategory] = useState("unhelpful_vague");
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [input, setInput] = useState("");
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
  const scrollRef = useRef<HTMLDivElement>(null);

  // In token mode the user isn't logged in so `useAuth` is null. Use
  // the field employee's name (resolved by /onboarding/field/by-token)
  // for the greeting and treat the role as field_employee. Signup
  // mode has no user at all yet — the panel uses persona-scoped chips
  // and a generic greeting (see below) and never reads `role` for any
  // persisted-data lookup since none exists.
  const role = tokenMode ? "field_employee" : user?.role ?? "any";

  // Restore the user's most recent server-side conversation on first
  // open so a return visit picks up where they left off. The hook is
  // one-shot per session — it bails out after the first call until
  // the panel is closed and reopened (which calls resetRestoreGuard).
  // Effect deis are intentionally just `open` so messages.length /
  // streaming churn never retriggers the restore mid-conversation.
  useEffect(() => {
    if (!open) return;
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
    if (tokenMode || signupMode) return;
    setPendingSignup(readPendingSignupChat());
  }, [open, tokenMode, signupMode]);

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
    const stepLabel = STEP_LABELS[progress.currentStep] ?? progress.currentStep;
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
  }, [progress]);

  // Signup chips win over the role/onboarding chips when we're on the
  // public signup pages — those are the only ones that actually
  // corresiond to questions the public knowledge slice can answer.
  // The chip set is also language-scoped so a Spanish visitor sees
  // Spanish prompts (and clicking one primes the assistant in Spanish
  // even before the system prompt's directive lands).
  const quickActions = signupMode
    ? SIGNUP_QUICK_ACTIONS[signupLang][signupMode.persona]
    : (onboardingChips ?? QUICK_ACTIONS[role] ?? []);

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
    if (progress) {
      const stepLabel = STEP_LABELS[progress.currentStep] ?? progress.currentStep;
      const orgLabel = progress.orgType === "field_employee" ? "field-employee" : progress.orgType;
      return `Hi ${name}! Looks like you're mid-way through ${orgLabel} onboarding — currently on "${stepLabel}". I can help you finish it from here.`;
    }
    return `Hi ${name}! I can answer how-to questions about VNDRLY and walk you through onboarding. What can I help with?`;
  }, [user, progress, tokenMode, tokenName, signupMode, signupLang]);

  // Auto-scroll to bottom on new content.
  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, streaming]);

  const handleSend = (text?: string) => {
    const v = (text ?? input).trim();
    if (!v) return;
    send(v);
    setInput("");
  };

  // Accept the offered pre-auth chat: ask the server to spin up a new
  // conversation row seeded with the visitor's irior turns, then hide
  // the banner. On failure we leave the banner up so the user can try
  // again — the only failure modes are a transient network blip or a
  // 401, both of which a retry will fix.
  const handleAcceptPendingSignup = async () => {
    if (!pendingSignup || adopting) return;
    setAdopting(true);
    const ok = await adoptSignupHistory(pendingSignup);
    setAdopting(false);
    if (ok) setPendingSignup(null);
  };

  // Decline the offer: drop the saved chat and dismiss the banner.
  // The visitor can still ask their question fresh; we just won't
  // pre-load the prior context into the model.
  const handleDeclinePendingSignup = () => {
    clearPendingSignupChat();
    setPendingSignup(null);
  };

  const handleExport = () => {
    if (messages.length === 0) return;
    const md = transcriptToMarkdown(messages, user?.displayName ?? "You");
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    a.download = `vndrly-assistant-${ts}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        bare
        className="sm:max-w-lg h-[min(80vh,640px)] bg-[#3a3d42] text-gray-100 border-white/20"
        data-testid="assistant-panel"
        hideClose
      >
        <DialogHeader
          className={cn(
            "relative z-10 shrink-0 border-b border-white/20 bg-transparent px-3 py-0 flex-row items-center justify-between space-y-0 pr-3",
            // No vertical padding — header height = tallest child only, so
            // the strip collapses to exactly the space its content needs.
          )}
        >
          <div className="flex items-center gap-2">
            <AskVBrightIcon size={42} />
            <DialogTitle className="text-base text-white">Ask VNDRLY</DialogTitle>
            <DialogDescription className="sr-only">
              Conversational assistant for VNDRLY. Ask questions about
              your account, tickets, sites, and onboarding.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-1">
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
                      aria-pressed={active}
                      className={
                        "px-2 py-1 transition-colors uppercase " +
                        (active
                          ? "bg-primary text-primary-foreground"
                          : "bg-background hover:bg-muted text-muted-foreground")
                      }
                      data-testid={`assistant-lang-${code}`}
                      title={code === "en" ? "English" : "Español"}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
            )}
            {/* Header action buttons only render once a conversation is in
                progress; before that they're all disabled, so hiding them
                lets the header collaise to its minimum height. */}
            {messages.length > 0 && (
              <>
                <PillButton
                  color="image"
                  onClick={() => startNew()}
                  disabled={streaming}
                  data-testid="assistant-new"
                  title="New chat (keeps history)"
                  className="min-w-[28px] px-0 h-6"
                >
                  <Plus className="w-4 h-4" />
                </PillButton>
                <PillButton
                  color="image"
                  onClick={handleExport}
                  disabled={streaming}
                  data-testid="assistant-export"
                  title="Download transcript (Markdown)"
                  className="min-w-[28px] px-0 h-6"
                >
                  <Download className="w-4 h-4" />
                </PillButton>
                {/* No server-side history in token or signup mode, so no DB delete to offer */}
                {!tokenMode && !signupMode && (
                  <PillButton
                    color="red"
                    onClick={() => clear()}
                    disabled={streaming}
                    data-testid="assistant-clear"
                    title="Delete this conversation"
                    className="min-w-[28px] px-0 h-6"
                  >
                    <Trash2 className="w-4 h-4" />
                  </PillButton>
                )}
              </>
            )}
            {/* Inline close button — keit in the same flex row as the
                Plus/Download/Trash actions so it stays vertically
                centered with them. The DialogContent's built-in X is
                suppressed via `hideClose` because it's anchored to
                `top-4` and would sit below the header center on this
                py-0 header. */}
            <PillButton
              color="red"
              onClick={() => onOpenChange(false)}
              data-testid="assistant-close"
              title="Close"
              className="min-w-[28px] px-0 h-6"
            >
              <X className="w-4 h-4" />
            </PillButton>
          </div>
        </DialogHeader>

        {progress && (
          <OnboardingMiniStepper progress={progress} />
        )}

        {pendingSignup && (
          <PendingSignupChatOffer
            chat={pendingSignup}
            adopting={adopting}
            onAccept={handleAcceptPendingSignup}
            onDecline={handleDeclinePendingSignup}
          />
        )}

        <div ref={scrollRef} className="relative z-10 min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 && (
            <div className="space-y-3">
              <div className="relative px-4 py-2 text-sm text-gray-300">
                <PillBg
                  src={lightGreySquareSrc}
                  imageAspect={900 / 229}
                  className="opacity-40"
                />
                <span className="relative z-10">{greeting}</span>
              </div>
              {quickActions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {quickActions.map((qa) => (
                    <button
                      key={qa.label}
                      type="button"
                      onClick={() => handleSend(qa.prompt)}
                      className="relative inline-flex items-center text-xs px-4 py-1.5 text-gray-300 hover:text-white group transition-colors"
                      data-testid={`assistant-quick-${qa.label.replace(/\s+/g, "-").toLowerCase()}`}
                    >
                      <PillBg
                        src={isBaker ? bakerTealPillRoundSrc : pickPillForBrand(brand.primary, "pill", brand.name)}
                        imageAspect={900 / 229}
                        className="opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                      />
                      <PillBg
                        src={lightGreyPillSrc}
                        imageAspect={900 / 229}
                        className="opacity-40 transition-opacity duration-200 group-hover:opacity-0"
                      />
                      <span className="relative z-10">{qa.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={
                m.role === "user"
                  ? "flex justify-end"
                  : "flex justify-start"
              }
              data-testid={`assistant-msg-${m.role}`}
            >
              <div
                className={
                  m.role === "user"
                    ? "relative max-w-[85%] text-white px-4 py-2 text-sm"
                    : "max-w-[90%] rounded-2xl bg-white/10 text-gray-100 px-3 py-2"
                }
              >
                {m.role === "user" && (
                  <PillBg
                    src={isBaker ? userBubblePillSrc : pickPillForBrand(brand.primary, "pill", brand.name)}
                    imageAspect={900 / 229}
                  />
                )}
                {m.role === "assistant" ? (
                  m.content ? (
                    <>
                      <AssistantMarkdown text={m.content} />
                      {canReportFeedback && m.dbMessageId && !m.pending ? (
                        <div className="mt-2 flex items-center gap-2 border-t border-white/10 pt-2">
                          {m.feedbackSubmitted ? (
                            <span className="text-[10px] text-muted-foreground">Thanks — sent to review queue</span>
                          ) : (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-gray-200"
                              data-testid="assistant-feedback-btn"
                              onClick={() => {
                                setFeedbackTarget(m);
                                setFeedbackCategory("unhelpful_vague");
                                setFeedbackComment("");
                              }}
                            >
                              <ThumbsDown className="w-3 h-3" />
                              Not helpful
                            </button>
                          )}
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Thinking…
                    </div>
                  )
                ) : (
                  <span className="relative z-10 block whitespace-pre-wrap">{m.content}</span>
                )}
              </div>
            </div>
          ))}

          {activeTool && (
            <div className="text-xs text-muted-foreground italic px-1">
              Looking up {prettyTool(activeTool)}…
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 text-destructive text-sm px-3 py-2">
              {error}
            </div>
          )}
        </div>

        <form
          className="relative z-10 shrink-0 border-t border-white/20 bg-transparent px-3 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything about VNDRLY..."
              className="resize-none min-h-[40px] max-h-32 bg-white text-gray-900"
              rows={1}
              disabled={streaming}
              data-testid="assistant-input"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
            />
            <div className="shrink-0">
              <SidebarButton
                isActive={false}
                theme="light"
                shape="pill"
                activeSrcOverride={isBaker ? toolbarPillActiveSrc : undefined}
                className="!h-[40px]"
                idleOpacityClass="opacity-70"
                solidIdleText
                testId="assistant-send"
                onClick={() => {
                  if (!input.trim() || streaming) return;
                  handleSend();
                }}
              >
                {streaming ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Search className="w-4 h-4 text-white" />}
              </SidebarButton>
            </div>
          </div>
          <i className="mt-2 text-[10px] text-gray-400">
            Replies are AI-generated. Verify important details before acting on them.
          </i>
        </form>

        <Dialog open={!!feedbackTarget} onOpenChange={(v) => !v && setFeedbackTarget(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Report this answer</DialogTitle>
              <DialogDescription>
                Helps us improve AskV. Your report goes to the admin review queue on the dashboard.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">What went wrong?</label>
                <Select value={feedbackCategory} onValueChange={setFeedbackCategory}>
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FEEDBACK_CATEGORIES.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Details (optional)</label>
                <Textarea
                  className="mt-1"
                  rows={3}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="What did you expect instead?"
                />
              </div>
              {feedbackNotice ? (
                <p className="text-xs text-destructive">{feedbackNotice}</p>
              ) : null}
              <PillButton
                color="blue"
                disabled={feedbackSending || !feedbackTarget?.dbMessageId}
                onClick={async () => {
                  if (!feedbackTarget?.dbMessageId) return;
                  setFeedbackSending(true);
                  setFeedbackNotice(null);
                  const result = await reportFeedback({
                    assistantMessageId: feedbackTarget.dbMessageId,
                    category: feedbackCategory,
                    comment: feedbackComment,
                  });
                  setFeedbackSending(false);
                  if (result.ok) {
                    markFeedbackSubmitted(feedbackTarget.id);
                    setFeedbackTarget(null);
                  } else {
                    setFeedbackNotice(result.error ?? "Could not send report");
                  }
                }}
              >
                {feedbackSending ? "Sending…" : "Send to review queue"}
              </PillButton>
            </div>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

// Banner offering to continue the chat the visitor saved on the
// pre-auth signup page. Shown once at the top of the panel after the
  // user signs in / signs up; dismissed (by accept or decline) it never
// resurfaces because both branches clear the sessionStorage entry.
function PendingSignupChatOffer({
  chat,
  adopting,
  onAccept,
  onDecline,
}: {
  chat: PendingSignupChat;
  adopting: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  // Pull the most recent user message as a preview so the offer is
  // recognizable ("oh right, I asked about insurance") without
  // needing the full transcript.
  const lastUser = [...chat.messages].reverse().find((m) => m.role === "user");
  const preview = lastUser?.content.trim().split(/\n+/)[0] ?? "";
  const turnCount = chat.messages.length;
  return (
    <div
      className="border-b bg-primary/5 px-4 py-3 space-y-2"
      data-testid="assistant-pending-signup-offer"
    >
      <div className="text-sm font-medium">Continue your earlier chat?</div>
      <div className="text-xs text-muted-foreground">
        We saved the {turnCount}-message conversation you started before signing
        in. Pick it back up so you don't have to re-explain.
      </div>
      {preview && (
        <div className="rounded-md bg-background border px-2 py-1.5 text-xs text-muted-foreground line-clamp-2">
          “{preview}”
        </div>
      )}
      <div className="flex items-center gap-2 pt-1">
        <PillButton
          type="button"
          color="blue"
          onClick={onAccept}
          disabled={adopting}
          data-testid="assistant-pending-accept"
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

// Compact horizontal stepper shown above the message list when an
// onboarding flow is in progress. Mirrors the dot/check pattern from
// the wizard pages so users get a consistent sense of "where am I".
function OnboardingMiniStepper({ progress }: { progress: OnboardingProgress }) {
  const steps = STEPS_BY_ORG[progress.orgType];
  const currentIdx = steps.indexOf(progress.currentStep);
  const completed = new Set(progress.completedSteps);
  const skipped = new Set(progress.skippedSteps);
  const totalDone = completed.size + skipped.size;
  return (
    <div
      className="border-b bg-muted/20 px-4 py-2 space-y-1.5"
      data-testid="assistant-mini-stepper"
    >
      <div className="flex items-center justify-between text-[14px] text-white">
        <span className="font-medium uppercase tracking-wide">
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
              title={STEP_LABELS[s] ?? s}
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
                    "h-px flex-1 " + (isDone ? "bg-primary/60" : "bg-muted-foreground/20")
                  }
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="text-[12px] text-white">
        Current: <span className="font-medium">{STEP_LABELS[progress.currentStep] ?? progress.currentStep}</span>
      </div>
    </div>
  );
}

// Render the conversation as a self-contained markdown document the
// user can save, paste into a ticket, or share with their account
// manager. Tool-call traces are intentionally omitted — those are an
// implementation detail, not user-facing.
function transcriptToMarkdown(messages: AssistantMessage[], userName: string): string {
  const lines: string[] = [];
  lines.push(`# Ask VNDRLY transcript`);
  lines.push("");
  lines.push(`_Exported ${new Date().toLocaleString()}_`);
  lines.push("");
  for (const m of messages) {
    const who = m.role === "user" ? userName : "VNDRLY Assistant";
    lines.push(`## ${who}`);
    lines.push("");
    lines.push((m.content ?? "").trim());
    lines.push("");
  }
  return lines.join("\n");
}

// Map raw tool names from the server to a friendly verb the user reads
// in the "Looking up …" indicator.
function prettyTool(name: string): string {
  switch (name) {
    case "lookup_user_progress":
    case "start_onboarding":
      return "your onboarding";
    case "set_onboarding_field":
      return "the wizard field";
    case "complete_onboarding_step":
      return "the next step";
    case "finalize_onboarding":
      return "wizard completion";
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
// opt-in if they want.
//   • Pass `tokenMode` on the unauthenticated `/onboarding/field/:token`
//     page so the panel uses the token-scoped chat endpoint.
//   • Pass `signupMode` on the unauthenticated `/signup/{partner,vendor}`
//     pages so the panel uses the persona-scoped public chat endpoint.
//   • Pass neither on session-authenticated surfaces.
export function AssistantLauncher({
  tokenMode,
  signupMode,
}: {
  tokenMode?: { token: string };
  signupMode?: { persona: "partner" | "vendor" };
} = {}) {
  const [open, setOpen] = useState(false);
  const brand = useBrand();
  const { primary } = brand;
  const isBaker = !!brand.name?.toLowerCase().includes("baker");
  // Keep the visible AskV mark fully lit at rest and while the panel is
  // open. Hover still scales the button, but the brand layer no longer
  // fades out and looks "off".
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 left-5 z-[1100] inline-flex items-center justify-center transition-transform hover:scale-105"
        style={{ width: 56, height: 56 }}
        data-testid="assistant-launcher"
        aria-label="ask V"
      >
        <span className="sr-only">ask V</span>
        {isBaker ? (
          <>
            {/* Baker — 2 layers. Bottom: askVinactivebaker @ 80%.
                Top: askVactivebaker held at 100%. */}
            <img
              src={askVInactiveBaker}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.8, pointerEvents: "none" }}
            />
            <img
              src={askVActiveBaker}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                opacity: 1,
                filter: "saturate(1.45) brightness(1.08) contrast(1.05)",
                pointerEvents: "none",
              }}
            />
            {/* Hidden preload of legacy assets so existing bundle
                expectations stay intact. */}
            <img src={askVBlank} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVBlank2} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVHighlightLegacy} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVHoverHighlight} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVIcon} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={glyphV} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={glyphAsk} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
          </>
        ) : (
          <>
            {/* Default (non-Baker) — 4 layers. Bottom-to-top:
                  1. askVinactive @ 80%.
                  2. askVcoloroverlay tinted with brand primary,
                     held at 100%.
                  3. askVhighlight @ 100%.
                  4. askVtop @ 100%. */}
            <img
              src={askVInactive}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.8, pointerEvents: "none" }}
            />
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                WebkitMaskImage: `url("${askVColorOverlay}")`,
                maskImage: `url("${askVColorOverlay}")`,
                WebkitMaskSize: "100% 100%",
                maskSize: "100% 100%",
                WebkitMaskRepeat: "no-repeat",
                maskRepeat: "no-repeat",
                WebkitMaskPosition: "center",
                maskPosition: "center",
                backgroundColor: primary,
                opacity: 1,
                pointerEvents: "none",
              }}
            />
            <img
              src={askVHighlight}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 1, pointerEvents: "none" }}
            />
            <img
              src={askVTop}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 1, pointerEvents: "none" }}
            />
            {/* Hidden preload of legacy assets so existing bundle
                expectations stay intact. */}
            <img src={askVBlank} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVBlank2} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVHighlightLegacy} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVHoverHighlight} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={askVIcon} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={glyphV} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
            <img src={glyphAsk} alt="" aria-hidden="true" hidden style={{ display: "none" }} />
          </>
        )}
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
