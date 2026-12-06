/** The only registered save surface is the canonical staff profile dialog. */
type Result = { ok: boolean; message: string };
type Handler = { snapshot: () => string | null; review: () => string; save: () => Promise<Result> };
let notificationQueued = false;
const notify = () => { if (!notificationQueued) { notificationQueued = true; queueMicrotask(() => { notificationQueued = false; window.dispatchEvent(new Event("askv:staff-controls-changed")); }); } };
const registrations = new WeakMap<HTMLElement, Handler>();
const reviews = new WeakMap<HTMLElement, { token: string; snapshot: string; expires: number }>();
export function registerStaffProfileSave(element: HTMLElement, handler: Handler) {
  registrations.set(element, handler); notify();
  return () => { registrations.delete(element); reviews.delete(element); notify(); };
}
export function staffProfileSaveOptions(element: HTMLElement): string[] | undefined {
  if (!registrations.has(element)) return;
  const review = reviews.get(element);
  return ["review", "cancel", ...(review && review.expires > Date.now() ? [`confirm:${review.token}`] : [])];
}
export async function executeStaffProfileSave(element: HTMLElement, value: unknown): Promise<Result> {
  const handler = registrations.get(element);
  const refused = { ok: false, message: "Employee save review is unavailable, changed, busy, invalid or expired. Review the current dialog again. Nothing further was submitted." };
  if (!handler || !element.isConnected) return refused;
  if (value === "cancel") { reviews.delete(element); notify(); return {ok:true,message:"Employee save review cancelled. Nothing was submitted."}; }
  const snapshot = handler.snapshot();
  if (!snapshot) { reviews.delete(element); return refused; }
  if (value === "review") {
    const token = crypto.randomUUID();
    reviews.set(element, {token,snapshot,expires:Date.now()+120000}); notify();
    return {ok:true,message:`${handler.review()} Nothing has been saved. Ask for explicit confirmation of this exact review, then send confirm:${token} within 120 seconds.`};
  }
  const review = reviews.get(element);
  reviews.delete(element); notify();
  if (!review || value !== `confirm:${review.token}` || review.snapshot !== snapshot || review.expires <= Date.now()) return refused;
  return handler.save();
}

type Draft = { available: () => boolean; kind: "choice" | "toggle" | "button"; options: string[]; apply: (value: string) => void };
const drafts = new WeakMap<HTMLElement, Draft>();
export function registerStaffProfileDraft(element: HTMLElement, draft: Draft) {
  drafts.set(element, draft); notify();
  return () => { drafts.delete(element); notify(); };
}
export function staffProfileDraft(element: HTMLElement) { const draft = drafts.get(element); return draft?.available() ? draft : undefined; }
export function executeStaffProfileDraft(element: HTMLElement, value: unknown): Result {
  const draft = staffProfileDraft(element);
  if (!element.isConnected || !draft || typeof value !== "string" || !draft.options.includes(value)) return {ok:false,message:"Choose one exact currently available employee draft option."};
  draft.apply(value); notify();
  return {ok:true,message:"Employee draft updated. Nothing has been saved; review the exact current profile before confirming."};
}
