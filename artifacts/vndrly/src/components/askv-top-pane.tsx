import { readGateVoiceDraft, subscribeGateVoiceDraft, gateCheckInFocusAvailable, gateCheckInReview } from "@workspace/gate-booth";
import { selectGuidance, useGuidanceMode } from "./guidance-surface";
import { createPortal } from "react-dom";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {useLocation} from "wouter";
import { useTranslation } from "react-i18next";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { AskVFloatingLauncherMark, ASKV_LAUNCHER_HEIGHT, ASKV_LAUNCHER_WIDTH } from "./askv-logo";
import AskVStatusIndicator from "./askv-status-indicator";
import AskVAudioTrace from "./askv-audio-trace";
import { AssistantMarkdown } from "./assistant-markdown";
import { ASKV_PANE_BG } from "./nav-pane-tokens";
import { AskVGateHelperOffer } from "./askv-gate-helper-offer";

const AssistantPanel = lazy(() => import("./assistant-panel").then(m => ({ default: m.AssistantPanel })));

/** A content-sized conversation strip; the page below keeps its own scroll. */
export function AskVCompanion() {
  const voice = useAskVVoiceSession(), { i18n } = useTranslation();
  const [page]=useLocation();
  const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
  const [open, setOpen] = useState(false), [more, setMore] = useState(false);
  const [mapPanel, setMapPanel] = useState<{ target: HTMLElement; open: boolean } | null>(null);
  useEffect(() => {
    const update = (event: Event) => {
      const panel = (event as CustomEvent<{ target: HTMLElement; open: boolean } | null>).detail;
      setMapPanel(panel);
      if (panel && !panel.open) setMore(false);
    };
    window.addEventListener("vndrly-gate-map-askv", update);
    return () => window.removeEventListener("vndrly-gate-map-askv", update);
  }, []);
  const [sendError, setSendError] = useState("");
  const [mapRequest, setMapRequest] = useState("");
  const [mapSending, setMapSending] = useState(false);
  const [gateDraft, setGateDraft] = useState(readGateVoiceDraft);
  const focusEntered = useRef(false);
  const focusReply = useRef<string | number | undefined>(undefined);
  const nativeReplyRef = useRef<string | undefined>(undefined), focusNativeReply = useRef<string | undefined>(undefined);
  const recentReply = voice.assistant?.messages.filter(m => m.role === "assistant").at(-1)?.id;
  const recentReplyRef = useRef(recentReply); recentReplyRef.current = recentReply;
  useEffect(() => {
    let disposed = false;
    const update = () => queueMicrotask(() => {
      if (disposed) return;
      const draft = readGateVoiceDraft(); setGateDraft(draft);
      const focused = gateCheckInFocusAvailable({ path: window.location.pathname, gateDraft: draft });
      if (focused && !focusEntered.current) {
        focusReply.current = recentReplyRef.current; focusNativeReply.current = nativeReplyRef.current;
      }
      focusEntered.current = focused;
    });
    update(); const unsubscribe = subscribeGateVoiceDraft(update);
    return () => { disposed = true; unsubscribe(); };
  }, []);
  const [nativeState,setNativeState] = useState<{message?:string;confirmationReference?:string;busy?:boolean;error?:string}|null>(null);
  nativeReplyRef.current = nativeState?.message;
  const [nativeSending,setNativeSending] = useState(false);
  const pendingNative = useRef<string|null>(null);
  useEffect(() => {
    if (!nativeSending) return;
    const timer = window.setTimeout(() => { pendingNative.current=null;setNativeSending(false);setSendError("AskV has not acknowledged this message. Check the conversation before retrying."); }, 120000);
    return () => window.clearTimeout(timer);
  }, [nativeSending]);
  useEffect(() => {
    const state = (event:Event) => setNativeState((event as CustomEvent).detail);
    const result = (event:Event) => { const value=(event as CustomEvent).detail; if(value?.id !== pendingNative.current)return;pendingNative.current=null;setNativeSending(false);if(!value.ok)setSendError(value.error || "Could not send. Try again."); };
    window.addEventListener("gate-companion-state",state);window.addEventListener("gate-companion-result",result);
    return () => {window.removeEventListener("gate-companion-state",state);window.removeEventListener("gate-companion-result",result);};
  },[]);
  function nativeSend(text?:string, confirmationReference?:string) {
    const native=(window as Window & {ReactNativeWebView?:{postMessage:(value:string)=>void}}).ReactNativeWebView;
    if(!native || nativeSending)return;
    const id=crypto.randomUUID();pendingNative.current=id;setNativeSending(true);setSendError("");
    native.postMessage(JSON.stringify({type:"gate-companion-send",id,channel:new URLSearchParams(window.location.search).get("gateVoiceChannel"),text,confirmationReference}));
  }
  const [workflowPrompt, setWorkflowPrompt] = useState("");
  const mode = useGuidanceMode();
  useEffect(() => {
    if (!workflowPrompt) return;
    setWorkflowPrompt("");
    if ((window as Window & {ReactNativeWebView?:unknown}).ReactNativeWebView) { nativeSend(workflowPrompt); return; }
    voice.setModalVoice?.(true);
    void voice.sendText(workflowPrompt).catch(() => setSendError("Could not start workflow guidance. Try again in Ask V."));
  }, [workflowPrompt, voice.sendText, voice.setModalVoice]);
  useEffect(() => { const reveal = (event: Event) => { setOpen(true); if ((event as CustomEvent).detail?.modal) setMore(true); if ((event as CustomEvent).detail?.workflowPrompt) setWorkflowPrompt((event as CustomEvent).detail.workflowPrompt); }; window.addEventListener("vndrly-guidance-askv", reveal); return () => window.removeEventListener("vndrly-guidance-askv", reveal); }, []);
  useEffect(() => { const close = () => {setOpen(false);setMore(false);voice.closePanel();};window.addEventListener("vndrly-guidance-close",close);return()=>window.removeEventListener("vndrly-guidance-close",close); }, [voice.closePanel]);
  useEffect(() => {window.dispatchEvent(new CustomEvent("vndrly-guidance-visible",{detail:open && mode === "askv"}));}, [open,mode]);
  const assistant = voice.assistant;
  const latestReply = assistant?.messages.filter(m => m.role === "assistant").at(-1);
  const latestUser = assistant?.messages.filter(m => m.role === "user").at(-1);
  const focused = gateCheckInFocusAvailable({ path: window.location.pathname, gateDraft });
  const checkout = gateDraft?.checkoutReview as { firstName?: string; lastName?: string; company?: string; plateState?: string; vehiclePlate?: string } | undefined;
  const review = checkout ? { firstName: checkout.firstName ?? "", lastName: checkout.lastName ?? "", company: checkout.company ?? "", plateState: checkout.plateState ?? "", vehiclePlate: checkout.vehiclePlate ?? "", missing: [] } : gateCheckInReview(gateDraft);
  // Away from the Gate page the entry belongs to the operator's own watch; name that gate.
  const watchGate = gateDraft?.watchForm === true && typeof gateDraft.gateStationName === "string" ? gateDraft.gateStationName : "";
  const where = watchGate ? c(` at ${watchGate}`, ` en ${watchGate}`) : "";
  // What V said about the last attempt, or what a save now would be flagged for. Only a gate that is not chosen holds a save.
  const needed = { firstName: c("first name", "nombre"), lastName: c("last name", "apellido"), company: c("company", "empresa"), vehiclePlate: c("tag", "placa"), plateState: c("state", "estado") };
  const missing = (review?.missing ?? []).flatMap(field => field === "gate" ? [] : [needed[field]]);
  const reviewStatus = voice.error || [
    review?.missing.some(field => field === "gate") ? c("Gate not chosen.", "Acceso no elegido.") : "",
    missing.length ? c("Missing: ", "Falta: ") + missing.join(", ") + "." : "",
  ].filter(Boolean).join(" ");
  const live = !voice.muted && ["connecting", "listening", "thinking", "speaking"].includes(voice.state);
  // The entry shows once "check in" was said, before any detail is in it; an untouched Gate form shows nothing.
  const entryOpen = Boolean(review && (checkout || gateDraft?.silentCheckIn === true || [review.firstName, review.lastName, review.company, review.plateState, review.vehiclePlate].some(value => value.trim())));
  const showReview = entryOpen && live;
  // Paused, V stays connected and treats what she hears as background until she is called or resumed.
  const pausedHint = c("V is paused. Say “Hey V” or tap Resume.", "V está en pausa. Di «Hey V» o toca Reanudar.");
  const pauseToggle = null;
  // After a save V sleeps with her panel closed; calling her or tapping AskV opens it again.
  const wasAsleep = useRef(false);
  useEffect(() => {
    if (voice.asleep) { setOpen(false); setMore(false); }
    else if (wasAsleep.current && live) { selectGuidance("askv"); setOpen(true); }
    wasAsleep.current = Boolean(voice.asleep);
  }, [voice.asleep]);
  const reply = voice.headerGateActive !== undefined ? (voice.headerGateActive ? voice.headerGateReply : undefined)
    : focused && latestReply?.id === focusReply.current ? undefined : latestReply?.content;
  // Voice and form activity do not grant permission to display a companion panel.
  // Only the shared AskV button's explicit open event reveals this surface.
  const previousPage = useRef(page);
  useEffect(() => {
    const withinWorkHub = /^\/work-hub(?:\/|$)/.test(previousPage.current) && /^\/work-hub(?:\/|$)/.test(page);
    previousPage.current = page;
    if (!withinWorkHub) { setOpen(false); setMore(false); }
  }, [page]);
  useEffect(() => {
    voice.setPanelOpen?.(mapPanel ? mapPanel.open : open || more);
    return () => voice.setPanelOpen?.(false);
  }, [open, more, mapPanel, voice.setPanelOpen]);
  useEffect(() => { if(open && !focused && !nativeState && !assistant?.messages.length) void assistant?.loadLatest(); }, [open, focused]);
  const message = voice.recording ? c("V is listening", "V está escuchando") : ["connecting", "thinking"].includes(voice.state) ? c("V is sending…", "V está enviando…") : gateDraft?.silentCheckIn === true
    ? c("Use the form’s check-in button when ready.", "Usa el botón del formulario cuando esté listo.")
    : sendError || nativeState?.error || (!focused || nativeState?.message !== focusNativeReply.current ? nativeState?.message : undefined) || assistant?.error || voice.error || reply || voice.greeting ||
      (voice.state === "listening" ? c("Listening…", "Escuchando…") : voice.state === "thinking" || assistant?.streaming ? c("Thinking…", "Pensando…") : focused ? c("Say check in to start.", "Di «check in» para empezar.") : c("Ask V about your work.", "Pregunta a V sobre tu trabajo."));
  const [conversationSlot, setConversationSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    // Authentication and route loading may mount the header after this root companion.
    const update = () => {
      const slot = document.getElementById("askv-conversation-slot");
      setConversationSlot(previous => previous === slot ? previous : slot);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  const target = mapPanel?.target ?? conversationSlot;
  const visible = !more && !voice.modalOpen && (mapPanel ? mapPanel.open : Boolean(open || voice.recording));
  return <>
    {visible && target && createPortal(<section data-guidance-surface className={mapPanel ? "gate-map-askv-content" : "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1 text-gray-100"} style={{ backgroundColor: ASKV_PANE_BG }} data-testid="askv-top-conversation" aria-label="AskV">
      <div className="askv-four-line-dialogue" role="log" aria-live="polite">
        {voice.recording && latestUser?.content && <div data-testid="askv-focus-dialog">{latestUser.content}</div>}
        {!review && focused && gateDraft && <div data-testid="askv-live-check-in">{[gateDraft.firstName, gateDraft.lastName, gateDraft.company, gateDraft.plateState, gateDraft.vehiclePlate].filter(Boolean).map(String).join(" · ")}</div>}
        {review && entryOpen && <div data-testid="askv-live-check-in">
          <span>{checkout ? c(`Check out${where}:`, `Registrar salida${where}:`) : c(`Check in${where}:`, `Registrar entrada${where}:`)}</span>{" "}
          <span>{[review.firstName, review.lastName].filter(Boolean).join(" ")}</span>{" · "}
          <span>{review.company}</span>{" · "}<span>{[review.plateState, review.vehiclePlate].filter(Boolean).join(" ")}</span>
          {reviewStatus && <div data-testid="askv-check-in-status">{reviewStatus}</div>}
        </div>}
        <div data-testid="askv-top-reply" aria-label={c("AskV reply", "Respuesta de AskV")}><AssistantMarkdown text={!mapPanel && voice.headerGateActive===false ? c("Use PTT for check-ins and check-outs.","Usa PTT para registrar entradas y salidas.") : message} /></div>
      </div>
      {review && entryOpen && <button type="button" onClick={() => void voice.sendText("confirm")}>{c("Confirm?", "¿Confirmar?")}</button>}
      {!mapPanel && <><button type="button" className="vendor-mini-card-button askv-pane-action" onClick={() => setMore(true)}>{c("MORE", "MÁS")}</button><button type="button" className="vendor-mini-card-button askv-pane-action" onClick={() => {setMore(false);setOpen(false);voice.closePanel();}} aria-label={c("Close AskV", "Cerrar AskV")}>CLOSE</button></>}
      {mapPanel && !nativeState && <form className="gate-map-askv-composer" onSubmit={async event => {
        event.preventDefault();
        const text = mapRequest.trim();
        if (!text || mapSending || assistant?.streaming) return;
        setMapSending(true);
        setSendError("");
        try { await voice.sendText(text); setMapRequest(""); }
        catch { setSendError(c("Could not send. Try again.", "No se pudo enviar. Inténtalo de nuevo.")); }
        finally { setMapSending(false); }
      }}>
        {pauseToggle}
        <input aria-label={c("Ask V about the map", "Preguntar a V sobre el mapa")} placeholder={c("Ask V…", "Pregunta a V…")} value={mapRequest} onChange={event => setMapRequest(event.target.value)} />
        <button type="submit" disabled={!mapRequest.trim() || mapSending || assistant?.streaming}>{c("Send", "Enviar")}</button>
      </form>}
      {!focused && nativeState?.confirmationReference && <button type="button" className="min-h-11" disabled={nativeSending || nativeState.busy} onClick={() => nativeSend(undefined,nativeState.confirmationReference)}>{c("Confirm current request", "Confirmar solicitud actual")}</button>}
      {!mapPanel && !focused && !nativeState && <AskVGateHelperOffer question={latestUser?.content ?? ""} workflowOffer={latestReply?.gateWorkflowOffer} setupProgress={latestReply?.gateSetupProgress} toolCalls={latestReply?.toolCalls} />}
    </section>, target)}
    {!mapPanel && more && <Suspense fallback={null}><AssistantPanel open onOpenChange={next=>{setMore(next);if(!next)setOpen(false);}} /></Suspense>}
  </>;
}

export default function AskVTopPane({ children }: { children?: ReactNode }) {
  const voice = useAskVVoiceSession();
  const [open,setOpen] = useState(false);
  useEffect(()=>{const update=(event:Event)=>setOpen(Boolean((event as CustomEvent).detail));window.addEventListener("vndrly-guidance-visible",update);return()=>window.removeEventListener("vndrly-guidance-visible",update);},[]);
  const active = ["connecting", "greeting", "listening", "thinking", "speaking"].includes(voice.state);
  return <div data-testid="askv-pane" className="relative z-40 flex min-h-12 shrink-0 items-center gap-1 border-b border-[var(--brand-primary)] px-2 text-gray-100" style={{ backgroundColor: ASKV_PANE_BG }}>
    <div className="askv-combined-control" data-testid="askv-combined-control">
      <button type="button" className="askv-combined-launcher" aria-label="Open Ask V" aria-expanded={open} data-testid="assistant-launcher" style={{width: ASKV_LAUNCHER_WIDTH,height: ASKV_LAUNCHER_HEIGHT}} onClick={() => {
        selectGuidance("askv"); window.dispatchEvent(new CustomEvent("vndrly-guidance-askv", { detail: { modal: true } }));
      }}><AskVFloatingLauncherMark engaged={active} panelOpen={open} /><span className="askv-logo-vocoder" aria-hidden="true"><AskVAudioTrace active={Boolean(voice.recording)} shape="oval" /></span></button>
      <AskVStatusIndicator placement="top-strip" />
    </div>
    <div id="askv-conversation-slot" className="min-w-0 flex-1" />
    <div className="ml-auto flex min-h-12 self-start items-center">{children}</div>
  </div>;
}
