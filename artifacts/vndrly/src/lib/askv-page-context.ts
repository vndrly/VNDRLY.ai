import {readAskVSurfaceControls} from "./askv-surface-controls";
import { staffProfileSaveOptions, staffProfileDraft } from "./askv-staff-profile-save";
import {readAskVFormControl} from "./askv-form-controls";
import { parseVoicePageContext, type VoicePageControl, type VoicePageContext } from "@workspace/gate-booth";
const assistant = "[data-testid='askv-pane'], [data-testid='assistant-panel']";
let lastForm: { path: string; form: HTMLFormElement } | undefined;
const visible = (element: Element) => {
  if (element.closest(`${assistant}, [hidden], [aria-hidden='true'], [inert]`)) return false;
  for (let current: Element | null = element; current; current = current.parentElement) {
    const style = getComputedStyle(current);
    if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return false;
  }
  return true;
};
/** Exact, currently exposed DOM controls only; no label-derived selectors or private inputs. */
export function readAskVWebControls(): { element: HTMLElement; control: VoicePageControl }[] {
  const dialog = [...document.querySelectorAll("[role='dialog']")].filter(visible).at(-1);
  const scope = dialog ?? document.querySelector("main") ?? document.body;
  return [...scope.querySelectorAll<HTMLElement>("input,textarea,select,button,a[href],[role='tab'],[role='button']")].flatMap(element => {
    const id = element.id || element.dataset.testid;
    if (!id || !visible(element) || element.closest("[data-askv-private], [autocomplete='one-time-code']")) return [];
    if (element instanceof HTMLInputElement && !["text", "email", "tel", "search", "url", "number", "date", "time", "datetime-local", "checkbox", "radio", "button", "submit"].includes(element.type)) return [];
    if (element.matches("[autocomplete*='password'],[autocomplete*='cc-'],[name*='password' i],[name*='token' i],[name*='otp' i]")) return [];
    const disabled = element.matches(":disabled,[aria-disabled='true']") || !!element.closest("[aria-disabled='true']");
    const draft = staffProfileDraft(element);
    const registered = readAskVFormControl(element);
    const kind: VoicePageControl["kind"] = registered?.kind ?? draft?.kind ?? ( element instanceof HTMLSelectElement ? "choice" : element instanceof HTMLInputElement && ["checkbox", "radio"].includes(element.type) ? "toggle" : element instanceof HTMLInputElement && !["button", "submit"].includes(element.type) || element instanceof HTMLTextAreaElement ? "text" : element instanceof HTMLAnchorElement ? "link" : "button");
    return [{ element, control: { id, label: name(element) || element.textContent?.trim().slice(0,120) || id, kind, disabled,
      ...(staffProfileSaveOptions(element) ? { options: staffProfileSaveOptions(element) } : {}),
      ...(!registered && element instanceof HTMLSelectElement ? { options: [...element.options].filter(option => !option.disabled).map(option => option.label) } : {}),
      ...((kind === "button" || kind === "link") && element.dataset.askvAction === "activate" && element.dataset.askvSaves === "false" ? { options: ["activate"] } : {}),
      ...(draft ? { options: draft.options } : {}),
      ...(registered?.options ? { options: registered.options() } : {}),
      ...(registered?.saves ? { saves: true } : {}),
      ...((!registered && !draft && (element.dataset.askvSaves === "true" || ((kind === "text" || kind === "choice" || kind === "toggle") ? element.dataset.askvDraft !== "true" : element.dataset.askvSaves !== "false"))) ? { saves: true } : {}) } }];
  });
}
const name = (element: Element | null): string => {
  if (!element) return "";
  const labelled = element.getAttribute("aria-labelledby")?.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? "").join(" ");
  return (element.getAttribute("aria-label") || labelled || (element as HTMLInputElement).labels?.[0]?.textContent || element.getAttribute("placeholder") || "").trim().slice(0, 100);
};
/** Current rendered activity, not a copy of form values or assistant conversation text. */
export function readAskVPageContext(path: string): VoicePageContext {
  const main = document.querySelector("main") ?? document.body;
  const dialog = [...document.querySelectorAll("[role='dialog']")].filter(visible).at(-1);
  const focused = document.activeElement && visible(document.activeElement) ? document.activeElement : null;
  const focusedForm = focused?.closest("form");
  if (focusedForm) lastForm = { path, form: focusedForm };
  const form = focusedForm ?? (lastForm?.path === path && lastForm.form.isConnected && visible(lastForm.form) ? lastForm.form : undefined) ?? [...main.querySelectorAll("form")].find(visible);
  const scope = dialog ?? form ?? main;
  const title = main.querySelector("h1")?.textContent?.trim().slice(0, 160);
  const activityTitle = name(scope) || scope.querySelector("h1,h2,h3,legend")?.textContent?.trim().slice(0, 160) || title || path;
  const fields = [...scope.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input,select,textarea")]
    .filter(element => visible(element) && !["hidden", "password", "submit", "button"].includes(element.type))
    .map(element => ({ label: name(element), filled: Boolean(element.value.trim()), required: element.required || element.getAttribute("aria-required") === "true", invalid: element.getAttribute("aria-invalid") === "true" })).filter(field => field.label);
  const controls = [...scope.querySelectorAll<HTMLButtonElement>("button,input[type='submit']")].filter(visible)
    .map(element => ({ label: name(element) || element.textContent?.trim().slice(0, 100) || "", disabled: element.disabled }));
  const log = document.querySelector<HTMLElement>("[data-testid='gate-history-page']");
  const map = document.querySelector<HTMLElement>("[data-askv-map]");
  const mapCanvas=document.getElementById("gate-map-canvas-native-slot")??map;
  const mapView = map ? { target: map.dataset.mapTarget, state: mapCanvas?.querySelector('[data-map-error="true"]') ? "error" : map.dataset.focusState === "displayed" && !mapCanvas?.querySelector('[data-map-ready="true"]') ? "loading" : map.dataset.focusState } : undefined;
  const recordsView = log ? { loading: log.dataset.loading === "true", error: log.dataset.error === "true", page: Number(log.dataset.page), total: Number(log.dataset.recordCount), records: [...log.querySelectorAll<HTMLElement>("[data-testid='gate-history-row']")].map(row => `${row.dataset.person ?? ""} | in ${row.dataset.entry ?? "unknown"} | out ${row.dataset.exit || "not recorded"}`) } : undefined;
  const card = document.querySelector<HTMLElement>("#gate-activity-native-slot")?.dataset;
  const activityView = card?.checkIns ? { scope: card.scopeLabel, window: card.activityWindow === "24h" ? "24h" : "current_watch", since: card.since, checkIns: Number(card.checkIns), checkOuts: Number(card.checkOuts), awaitingAdmission: Number(card.pendingAdmission), itemsToReview: Number(card.itemsToReview) } : undefined;
  return parseVoicePageContext({ path, title, pageControls: [...readAskVSurfaceControls().map(({run:_run,...control})=>control),...readAskVWebControls().map(item => item.control)], parameters: Object.fromEntries(new URLSearchParams(window.location.search)), recordsView, mapView, activityView, activity: { title: activityTitle, kind: dialog ? "dialog" : form ? "form" : "page", currentField: name(focused), fields, controls } })!;
}
export function subscribeAskVPageContext(listener: () => void): () => void {
  let queued = false, disposed = false;
  const changed = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; if (!disposed) listener(); }); } };
  const input = (event: Event) => { if (event.target instanceof Element && !event.target.closest(assistant)) changed(); };
  const observer = new MutationObserver(records => {
    if (records.some(record => record.type === "attributes" && record.target instanceof Element && record.target.matches("[data-testid='gate-history-page'],[data-askv-map],[data-map-ready],#gate-activity-native-slot"))) changed();
    if (records.some(record => record.target instanceof Element && !record.target.closest(assistant) &&
      [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element && (node.matches("form,[role='dialog'],h1,h2") || node.querySelector("form,[role='dialog'],h1,h2"))))) changed();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-loading", "data-error", "data-page", "data-record-count", "data-from", "data-to", "data-site-id", "data-station-id", "data-focus-state", "data-map-target", "data-map-ready", "data-map-error", "data-check-ins", "data-check-outs", "data-pending-admission", "data-items-to-review"] });
  window.addEventListener("popstate", changed);
  window.addEventListener("askv:staff-controls-changed", changed);
  window.addEventListener("askv:form-controls-changed", changed);
  window.addEventListener("askv:surface-controls-changed", changed);
  for (const event of ["input", "change", "focusin", "click"]) document.addEventListener(event, input);
  return () => { disposed = true; observer.disconnect(); window.removeEventListener("popstate", changed); window.removeEventListener("askv:staff-controls-changed", changed); window.removeEventListener("askv:form-controls-changed", changed); window.removeEventListener("askv:surface-controls-changed", changed); for (const event of ["input", "change", "focusin", "click"]) document.removeEventListener(event, input); };
}

/** Read-only, filtered screen inventory for the existing V/Win workspace bridge. */
declare global { interface Window { __vndrlyAskVPageContext?: () => VoicePageContext } }
if (typeof window !== "undefined") window.__vndrlyAskVPageContext = () => readAskVPageContext(window.location.pathname);
