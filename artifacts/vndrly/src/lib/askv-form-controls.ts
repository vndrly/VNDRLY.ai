export type AskVFormResult = { ok: boolean; message: string; verified?: boolean };
export type AskVFormControl = {
  kind: "text" | "choice" | "toggle" | "button";
  options?: () => string[];
  saves?: boolean;
  run: (value: string) => AskVFormResult | Promise<AskVFormResult>;
};

const registrations = new WeakMap<HTMLElement, AskVFormControl>();
const running = new WeakSet<HTMLElement>();
let queued = false;
function notify() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; window.dispatchEvent(new Event("askv:form-controls-changed")); });
}
/** Registration exposes only the exact component handler, never a generic save click. */
export function registerAskVFormControl(element: HTMLElement, control: AskVFormControl) {
  registrations.set(element, control); notify();
  return () => { if (registrations.get(element) === control) { registrations.delete(element); notify(); } };
}
export function readAskVFormControl(element: HTMLElement): AskVFormControl | undefined {
  return element?.isConnected ? registrations.get(element) : undefined;
}
export async function executeAskVFormControl(element: HTMLElement, value: unknown): Promise<AskVFormResult> {
  const control = readAskVFormControl(element);
  if (!control || typeof value !== "string" || value.length > 10000 || running.has(element)
    || element.matches(":disabled,[aria-disabled='true']") || element.closest("[hidden],[aria-hidden='true'],[inert]"))
    return { ok: false, message: "That registered form control is unavailable or busy." };
  if (control.options && !control.options().includes(value))
    return { ok: false, message: "Choose one exact currently offered form option or review the current form again." };
  running.add(element);
  try {
    const result = await control.run(value);
    // A component may close itself after canonical readback. Only that explicit
    // verified receipt can outlive the dialog; other late responses remain unknown.
    if ((!element.isConnected || registrations.get(element) !== control) && result.verified !== true)
      return {ok:false,message:"The form changed before its result could be verified. Check the saved record before retrying."};
    return result;
  } catch {
    return {ok:false,message:"The form action did not complete. Verify its saved state before retrying."};
  } finally { running.delete(element); notify(); }
}
