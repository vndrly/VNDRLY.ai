export type AskVClientIntent = {
  name: string;
  arguments?: Record<string, unknown>;
};
import { executeStaffProfileSave, staffProfileSaveOptions, staffProfileDraft, executeStaffProfileDraft } from "./askv-staff-profile-save";
import {readAskVFormControl, executeAskVFormControl} from "./askv-form-controls";
import { gateLogViewPath, waitForGateLogView, waitForGateMapView } from "@workspace/gate-booth";
import { readAskVPageContext, readAskVWebControls, subscribeAskVPageContext } from "./askv-page-context";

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
export function readAskVSafetyDraft() { return safetyDraft; }
export function clearAskVClientDrafts() { safetyDraft = null; }

/** Gate Map acknowledgement requires its rendered page, not just pushState. */
export async function applyAskVClientIntentVerified(intent: AskVClientIntent) {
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
    __vndrlyAskVStaffControl?: (controlId: string, value: string) => Promise<{ok:boolean;message:string}>;
  }
}
if (typeof window !== "undefined") window.__vndrlyAskVStaffControl = async (controlId, value) => {
  const matches = readAskVWebControls().filter(item=>item.control.id === controlId);
  if (matches.length !== 1 || matches[0].control.disabled || !(staffProfileDraft(matches[0].element) || staffProfileSaveOptions(matches[0].element) || readAskVFormControl(matches[0].element))) return {ok:false,message:"That registered form control is unavailable in the current dialog."};
  return applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId,value}});
};
