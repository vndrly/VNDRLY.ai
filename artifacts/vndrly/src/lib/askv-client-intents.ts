import {executeAskVSurfaceControl} from "./askv-surface-controls";
export type AskVClientIntent = {
  name: string;
  arguments?: Record<string, unknown>;
};
import { executeStaffProfileSave, staffProfileSaveOptions, staffProfileDraft, executeStaffProfileDraft } from "./askv-staff-profile-save";
import {readAskVFormControl, executeAskVFormControl} from "./askv-form-controls";
import { gateLogViewPath, waitForGateLogView, waitForGateMapView, readGateVoiceDraft, subscribeGateVoiceDraft, gateCheckInReview, confirmGateCheckIn, openGateCheckIn } from "@workspace/gate-booth";
import { readAskVPageContext, readAskVWebControls, subscribeAskVPageContext } from "./askv-page-context";
import { V_WIN_SESSION_CHANGE } from "./v-win";

/** Must stay equal to the server-emitted intent catalog. */
export const ASKV_WEB_CLIENT_INTENT_NAMES = Object.freeze([
  "open_screen",
  "focus_control",
  "prefill_draft",
  "prefill_gate_visit",
  "launch_camera",
  "launch_maps",
  "launch_scanner",
  "start_ticket_entry",
]);

export function parseAskVClientIntent(output: string): AskVClientIntent | null {
  try {
    const parsed = JSON.parse(output) as { execution?: string; intent?: AskVClientIntent };
    if (parsed.execution !== "client" || !parsed.intent?.name) return null;
    return parsed.intent;
  } catch {
    return null;
  }
}

let safetyDraft: Record<string, unknown> | null = null;
let checkInReview: {key:string;scope:unknown;version:string|null;token:string;expires:number} | null = null;
let checkInSaving = false;
const sessionVersion=()=>{try{return localStorage.getItem(V_WIN_SESSION_CHANGE);}catch{return null;}};
subscribeGateVoiceDraft(()=>{if(checkInReview && gateCheckInReview(readGateVoiceDraft())?.key!==checkInReview.key)checkInReview=null;});
export function readAskVSafetyDraft() { return safetyDraft; }
export function clearAskVClientDrafts() { safetyDraft = null; }

/** Gate Map acknowledgement requires its rendered page, not just pushState. */
export async function applyAskVClientIntentVerified(intent: AskVClientIntent): Promise<{ok:boolean;message:string;verified?:boolean;completedAction?:"visitor_checked_in";verification?:"canonical_readback"}> {
  if (intent.name === "focus_control") {
    const result=await executeAskVSurfaceControl(intent.arguments?.controlId,intent.arguments?.value);
    if(result)return result;
  }
  if (intent.name === "focus_control" && intent.arguments?.controlId === "save-check-in" && ["/gate","/site-security"].includes(window.location.pathname)) {
    const value=intent.arguments.value;
    const review=gateCheckInReview(readGateVoiceDraft());
    if(checkInSaving || !review?.savable)return {ok:false,message:"Open the current Gate check-in form and choose its gate before saving."};
    if(value==="review"){
      checkInReview={key:review.key,scope:readGateVoiceDraft()?.actorScope,version:sessionVersion(),token:crypto.randomUUID(),expires:Date.now()+120000};
      return {ok:true,message:`Review check-in: ${review.firstName} ${review.lastName}; company ${review.company}; ${review.plateState} ${review.vehiclePlate}. ${review.details.join(" ")} ${review.destinationName?`Destination: ${review.destinationName}.`:""} Nothing saved. Only after the user confirms, use confirm:${checkInReview.token}`};
    }
    if(!checkInReview || value!==`confirm:${checkInReview.token}` || checkInReview.key!==review.key || checkInReview.scope!==readGateVoiceDraft()?.actorScope || checkInReview.version!==sessionVersion() || checkInReview.expires<Date.now())return {ok:false,message:"Read the current check-in review and explicitly confirm its exact details first."};
    checkInReview=null;checkInSaving=true;
    try{const flags=await confirmGateCheckIn(review.key);return {ok:true,completedAction:"visitor_checked_in",verification:"canonical_readback",message:`Check-in saved by the Gate form.${flags?.length?` Flags: ${flags.join(", ")}.`:""}`};}
    catch(error){return {ok:false,message:error instanceof Error?error.message:"Check-in was not verified. Check the current Gate record before retrying."};}
    finally{checkInSaving=false;}
  }
  if (intent.name === "prefill_gate_visit" && intent.arguments?.mode !== "check-out") {
    const startingVersion=sessionVersion();
    const initialScope=readGateVoiceDraft()?.actorScope;
    const current=()=>sessionVersion()===startingVersion && (initialScope===undefined || readGateVoiceDraft()?.actorScope===initialScope);
    const mounted=()=>["/gate","/site-security"].includes(window.location.pathname) && !!readGateVoiceDraft();
    if(!mounted())await new Promise<void>(resolve=>{
      const unsubscribe=subscribeGateVoiceDraft(()=>{if(mounted())finish();});
      const finish=()=>{unsubscribe();clearTimeout(timer);resolve();};
      const timer=setTimeout(finish,5000);
    });
    if(!mounted() || !current())return {ok:false,message:"The Gate check-in form or account changed. Nothing was filled or submitted."};
    const requestId=crypto.randomUUID();
    return new Promise<{ok:boolean;message:string}>(resolve=>{
      const receive=(event:Event)=>{
        if((event as CustomEvent).detail?.requestId!==requestId)return;
        setTimeout(()=>{
          if(!mounted() || !current())return finish({ok:false,message:"The check-in form or account changed before its visitor details could be verified."});
          const draft=readGateVoiceDraft();
          const values=intent.arguments?.values as Record<string,unknown> | undefined;
          if(values && ["siteLocationId","gateStationId","firstName","lastName","company","vehiclePlate","plateState"].some(key=>values[key]!==undefined && String(draft?.[key]??"").trim().toUpperCase()!==String(values[key]).trim().toUpperCase()))
            return finish({ok:false,message:"The current check-in form does not match the requested visitor or gate. Nothing was submitted."});
          void applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:"review"}}).then(finish);
        },0);
      };
      const finish=(result:{ok:boolean;message:string})=>{window.removeEventListener("askv:gate-prefill-result",receive);clearTimeout(timer);resolve(result);};
      const timer=setTimeout(()=>finish({ok:false,message:"The check-in form did not acknowledge the visitor details. Nothing was submitted."}),5000);
      window.addEventListener("askv:gate-prefill-result",receive);
      openGateCheckIn();
      window.dispatchEvent(new CustomEvent("askv:gate-prefill",{detail:{...intent.arguments,requestId}}));
    });
  }
  if (intent.name === "prefill_draft" && intent.arguments?.form === "gate-create") {
    let values: Record<string, unknown>;
    try { values = typeof intent.arguments.values === "string" ? JSON.parse(intent.arguments.values) : intent.arguments.values as Record<string, unknown>; }
    catch { return {ok:false,message:"The gate draft is invalid. Nothing was saved."}; }
    if (!values || typeof values !== "object" || Array.isArray(values)
      || Object.keys(values).some(key=>!["siteId","name","latitude","longitude","address","createSite","partnerId","siteName"].includes(key))
      || (values.name !== undefined && (typeof values.name !== "string" || values.name.length>80))
      || (values.address !== undefined && (typeof values.address !== "string" || values.address.length>500))
      || (values.siteId !== undefined && (!Number.isSafeInteger(values.siteId) || Number(values.siteId)<=0))
      || ["latitude","longitude"].some(key=>values[key]!==undefined && (typeof values[key]!=="number" || !Number.isFinite(values[key]) || Math.abs(Number(values[key]))>(key==="latitude"?90:180)))
      || (values.createSite !== undefined && typeof values.createSite !== "boolean")
      || (values.partnerId !== undefined && (!Number.isSafeInteger(values.partnerId) || Number(values.partnerId)<=0))
      || (values.siteName !== undefined && (typeof values.siteName !== "string" || values.siteName.length>200))
      || (!values.createSite && values.address !== undefined && (values.latitude !== undefined || values.longitude !== undefined)))
      return {ok:false,message:"The gate draft has unsupported or invalid fields. Nothing was saved."};
    const requestId=crypto.randomUUID();
    return new Promise<{ok:boolean;message:string}>(resolve=>{
      const finish=(result:{ok:boolean;message:string})=>{clearTimeout(timer);window.removeEventListener("askv:gate-create-draft-result",receive);resolve(result);};
      const receive=(event:Event)=>{
        const reply=(event as CustomEvent).detail;
        if(reply?.requestId!==requestId)return;
        const missing=Array.isArray(reply.state?.missing)?reply.state.missing:[];
        finish({ok:reply.ok===true,message:reply.ok===true?missing.length?`Gate draft updated. Still needed: ${missing.join(", ")}. Nothing saved.`:"Gate form filled and ready for review. Nothing saved.":String(reply.reason||"The gate form refused this draft. Nothing saved.")});
      };
      const timer=setTimeout(()=>finish({ok:false,message:"The gate form did not acknowledge the draft. Nothing was saved."}),5000);
      window.addEventListener("askv:gate-create-draft-result",receive);
      window.dispatchEvent(new CustomEvent("askv:gate-create-draft",{detail:{...values,requestId,target:"administration"}}));
    });
  }
  if (intent.name === "focus_control") {
    const matches = readAskVWebControls().filter(item => item.control.id === intent.arguments?.controlId);
    if (matches.length === 1 && !matches[0].control.disabled && readAskVFormControl(matches[0].element) && intent.arguments?.value !== undefined)
      return executeAskVFormControl(matches[0].element, intent.arguments.value);
  }
  if (intent.name === "focus_control" && intent.arguments?.controlId === "staff-profile-save") {
    const matches = readAskVWebControls().filter(item => item.control.id === "staff-profile-save");
    if (matches.length !== 1 || matches[0].control.disabled || !staffProfileSaveOptions(matches[0].element)) return {ok:false,message:"The current employee save control is unavailable."};
    return executeStaffProfileSave(matches[0].element, intent.arguments.value);
  }
  if (intent.name === "open_screen" && intent.arguments?.screen === "gate-log" && typeof intent.arguments.path === "string") {
    intent = { ...intent, arguments: { ...intent.arguments, path: gateLogViewPath(intent.arguments.path, readAskVPageContext(window.location.pathname)) } };
  }
  const result = applyAskVClientIntent(intent);
  if (result.ok && intent.name === "open_screen" && intent.arguments?.screen === "gate-log") return waitForGateLogView(String(intent.arguments.path), () => readAskVPageContext(window.location.pathname), subscribeAskVPageContext);
  if (!result.ok || intent.name !== 'open_screen' || intent.arguments?.screen !== 'gate-map') return result;
  if (intent.arguments.staffUserId || intent.arguments.equipmentId || intent.arguments.reveal) return waitForGateMapView(String(intent.arguments.path), () => readAskVPageContext(window.location.pathname), subscribeAskVPageContext);
  const expected = new URL(String(intent.arguments.path), window.location.origin);
  const rendered = () => window.location.pathname.endsWith(expected.pathname)
    && window.location.search === expected.search
    && document.querySelector('.gate-map-page h1') !== null;
  const confirmed = { ...result, message: 'Requested screen opened.' };
  if (rendered()) return confirmed;
  return new Promise<typeof result>(resolve => {
    const observer = new MutationObserver(() => { if (rendered()) finish(confirmed); });
    const finish = (value: typeof result) => { observer.disconnect(); clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => finish({ ok: false, message: 'Gate Map navigation was requested, but the page did not finish rendering. I cannot confirm it opened.' }), 5000);
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

export function applyAskVClientIntent(intent: AskVClientIntent): { ok: boolean; message: string } {
  const args = intent.arguments ?? {};
  const navigate = (path: unknown) => {
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return false;
    const url = new URL(path, window.location.origin);
    if (url.origin !== window.location.origin) return false;
    window.history.pushState({}, '', `${import.meta.env.BASE_URL.replace(/\/$/, '')}${url.pathname}${url.search}${url.hash}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new CustomEvent('askv:client-intent', { detail: intent }));
    return true;
  };
  if (intent.name === 'prefill_gate_visit') {
    const mode = args.mode === 'check-out' ? 'check-out' : 'check-in';
    const raw = args.values && typeof args.values === 'object' && !Array.isArray(args.values) ? args.values as Record<string, unknown> : {};
    const allowed = new Set([
      'firstName', 'lastName', 'company', 'vehiclePlate', 'plateState',
      'purpose', 'notes', 'expectedDurationMinutes', 'siteLocationId',
      'hostType', 'hostPartnerId', 'hostVendorId', 'gateStationId',
      'entryCategory',
    ]);
    const values = Object.fromEntries(Object.entries(raw).filter(([key, value]) => allowed.has(key) && (typeof value === 'string' || typeof value === 'number')));
    const detail = { mode, values, provenance: args.provenance ?? {}, matches: Array.isArray(args.matches) ? args.matches : [], missing: Array.isArray(args.missing) ? args.missing : [] };
    window.dispatchEvent(new CustomEvent('askv:gate-prefill', { detail }));
    return { ok: true, message: detail.missing.length ? `Gate form filled. Still needed: ${detail.missing.join(', ')}.` : 'Gate form filled and ready for review.' };
  }
  if (intent.name === 'prefill_draft' && args.form === 'safety-report') {
    let values: Record<string, unknown>;
    try { values = typeof args.values === 'string' ? JSON.parse(args.values) : args.values as Record<string, unknown>; }
    catch { return { ok: false, message: 'The safety draft was invalid.' }; }
    if (!values || Array.isArray(values) || typeof values !== 'object') return { ok: false, message: 'No safety draft facts were provided.' };
    safetyDraft = Object.fromEntries(Object.entries(values).filter(([key]) => ['title', 'description', 'eventType', 'siteLocationId', 'ticketId'].includes(key)));
    return { ok: navigate(args.path ?? '/safety-report'), message: 'Safety draft prepared for review. It has not been submitted.' };
  }
  if (intent.name === 'open_screen' || intent.name === 'start_ticket_entry') {
    const ok = navigate(args.path);
    return { ok, message: ok ? 'Screen navigation requested; rendering is not confirmed.' : 'The navigation response did not contain a valid web destination.' };
  }
  if (intent.name === 'launch_scanner') return { ok: navigate('/work-hub/my-work'), message: 'Assigned work opened. QR job starts have been retired.' };
  if (intent.name === 'focus_control') {
    const matches = readAskVWebControls().filter(item => item.control.id === args.controlId);
    if (matches.length !== 1 || matches[0].control.disabled) return { ok: false, message: 'That control is not available on the current screen.' };
    const { element, control } = matches[0];
    if (args.value !== undefined && staffProfileDraft(element)) return executeStaffProfileDraft(element, args.value);
    if (args.value === undefined) {
      element.focus(); element.scrollIntoView?.({ block: 'center' });
      return { ok: true, message: 'Control highlighted. Nothing has been submitted.' };
    }
    if (typeof args.value !== 'string' || args.value.length > 500) return { ok: false, message: 'Use a text value of at most 500 characters.' };
    if (control.saves) return { ok: false, message: 'This action needs a bound review and explicit confirmation through its existing save flow. Nothing was submitted.' };
    if ((control.kind === 'button' || control.kind === 'link') && element.dataset.askvAction !== 'activate') return { ok: false, message: 'This control does not expose an Ask V action. Use the displayed control directly.' };
    if ((control.kind === 'button' || control.kind === 'link') && args.value !== 'activate') return { ok: false, message: 'Send activate to open this declared control.' };
    if (control.kind === 'text' && (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
      if (element.readOnly) return { ok: false, message: 'That field is read-only.' };
      const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, args.value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (control.kind === 'choice' && element instanceof HTMLSelectElement) {
      const options = [...element.options].filter(option => !option.disabled && (option.label === args.value || option.value === args.value));
      if (options.length !== 1) return { ok: false, message: 'Choose one exact available option.' };
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, options[0].value);
      element.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (control.kind === 'toggle' && element instanceof HTMLInputElement) {
      const value = args.value.trim().toLowerCase();
      if (!['on','off','true','false'].includes(value)) return { ok: false, message: 'Say on or off.' };
      const checked = ['on','true'].includes(value);
      if (element.type === 'radio' && !checked) return { ok: false, message: 'A radio option cannot be turned off directly. Choose another option.' };
      if (element.checked !== checked) element.click();
      if (element.checked !== checked) return { ok: false, message: 'The requested setting was not applied.' };
    } else {
      if (element instanceof HTMLAnchorElement && (!element.href.startsWith(window.location.origin + '/') || element.hasAttribute('download'))) return { ok: false, message: 'Use the displayed link directly.' };
      element.click();
    }
    return { ok: true, message: 'Requested control interaction applied. Persistence is not confirmed; inspect the page result.' };
  }
  if (intent.name === 'launch_camera') {
    const requestedTarget = args.target === 'vehicle' ? 'vehicle' : args.target === 'plate' ? 'plate' : null;
    const input = requestedTarget
      ? document.querySelector<HTMLInputElement>(`input[data-askv-camera="${requestedTarget}"]`)
      : document.querySelector<HTMLInputElement>('input[type="file"][accept*="image"]');
    if (!input) return { ok: false, message: 'Open the relevant ticket or Gate photo form first, then use its camera control.' };
    input.click(); return { ok: true, message: 'Photo picker requested. Select or take a photo on screen; nothing has been attached yet.' };
  }
  if (intent.name === 'launch_maps') {
    const coordinates = typeof args.latitude === 'number' && Number.isFinite(args.latitude) && Math.abs(args.latitude) <= 90
      && typeof args.longitude === 'number' && Number.isFinite(args.longitude) && Math.abs(args.longitude) <= 180;
    const destination = coordinates ? `${args.latitude},${args.longitude}` : typeof args.query === 'string' ? args.query.trim() : '';
    if (!destination) return { ok: false, message: 'Choose a map destination first.' };
    const opened = window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`, '_blank', 'noopener,noreferrer');
    return { ok: Boolean(opened), message: opened ? 'Maps opened.' : 'Allow the maps popup or open the location link on screen.' };
  }
  return { ok: false, message: 'This client capability is unavailable here.' };
}

/** V/WIN can await this narrow bridge; unregistered web controls are never executed. */
declare global {
  interface Window {
    __vndrlyAskVGateScope?: () => string | null;
    __vndrlyAskVClientIntent?: typeof applyAskVClientIntentVerified;
    __vndrlyAskVStaffControl?: (controlId: string, value: string) => Promise<{ok:boolean;message:string}>;
  }
}
if (typeof window !== "undefined") window.__vndrlyAskVClientIntent = applyAskVClientIntentVerified;
if (typeof window !== "undefined") window.__vndrlyAskVGateScope = () => {
  const draft=readGateVoiceDraft();
  return draft ? JSON.stringify([sessionVersion(),window.location.pathname,draft.actorScope,draft.siteLocationId,draft.gateStationId]) : null;
};
if (typeof window !== "undefined") window.__vndrlyAskVStaffControl = async (controlId, value) => {
  const matches = readAskVWebControls().filter(item=>item.control.id === controlId);
  if (matches.length !== 1 || matches[0].control.disabled || !(staffProfileDraft(matches[0].element) || staffProfileSaveOptions(matches[0].element) || readAskVFormControl(matches[0].element))) return {ok:false,message:"That registered form control is unavailable in the current dialog."};
  return applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId,value}});
};
