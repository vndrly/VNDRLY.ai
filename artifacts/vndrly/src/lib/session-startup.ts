import { startVendorCatalogRead } from "./vendor-catalog-startup";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const SIGN_OUT_OWED = "vndrly.auth.sign-out-owed";
let initialRequest: { controller: AbortController; response: Promise<Response> } | undefined;

export const signOutOwed = () => {
  try { return localStorage.getItem(SIGN_OUT_OWED) === "1"; } catch { return false; }
};

function discardInitialRequest() {
  initialRequest?.controller.abort();
  initialRequest = undefined;
}

export const oweSignOut = (owed: boolean) => {
  // A response started before a session change must never restore that session.
  discardInitialRequest();
  try {
    if (owed) localStorage.setItem(SIGN_OUT_OWED, "1");
    else localStorage.removeItem(SIGN_OUT_OWED);
  } catch { /* Preserve the existing offline sign-out behavior. */ }
};

export function startInitialSessionRequest() {
  if (initialRequest || signOutOwed()) return;
  const controller = new AbortController();
  const response = fetch(`${BASE}/api/auth/me`, { credentials: "include", cache: "no-store", signal: controller.signal });
  void response.then(async result => {
    if (!result.ok || !["/", "/vendor-catalog"].includes(window.location.pathname)) return;
    const user=await result.clone().json();
    if(user.role === "vendor" && typeof user.vendorId === "number") startVendorCatalogRead(user.vendorId);
  }).catch(() => undefined);
  void response.catch(() => undefined);
  initialRequest = { controller, response };
}

export function requestSession(signal: AbortSignal): Promise<Response> {
  const started = initialRequest;
  initialRequest = undefined;
  if (!started) return fetch(`${BASE}/api/auth/me`, { credentials: "include", cache: "no-store", signal });
  const abort = () => started.controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  return started.response.finally(() => signal.removeEventListener("abort", abort));
}
