export const embeddedGateHeader = window.location.pathname === "/gate/header" && new URLSearchParams(window.location.search).get("gateDashboardEmbed") === "1";
export const embeddedGatePage = new URLSearchParams(window.location.search).get("gateDashboardEmbed") === "1"
  && (window.location.pathname === "/work-hub" || window.location.pathname.startsWith("/work-hub/") ||
    window.location.pathname === "/mapping" || window.location.pathname.startsWith("/mapping/") ||
    (/^\/tickets\/[1-9]\d*$/.test(window.location.pathname) && new URLSearchParams(window.location.search).get("gateVisitMap") === "1") ||
    /^\/partners\/[1-9]\d*$/.test(window.location.pathname) ||
    /^\/billing-settings\/[1-9]\d*\/[1-9]\d*$/.test(window.location.pathname) ||
    window.location.pathname === "/onboarding/vendor" ||
    /^\/field-employees\/[1-9]\d*$/.test(window.location.pathname) ||
    ["/workflows", "/gate/vendor-dashboard-map", "/", "/gate/change-over", "/gate", "/site-security", "/gate/map", "/gate/history", "/gate/shift-notes", "/personal-agreements", "/admin/billing", "/admin/payroll", "/admin/billing-payroll", "/admin/import-export"].includes(window.location.pathname));
export const embeddedIosGatePage = embeddedGatePage && new URLSearchParams(window.location.search).get("gateDevice") === "ios";
export const localGatePreviewFrame = window.parent !== window && (
  location.origin === "http://localhost:5173" ||
  (embeddedIosGatePage && location.pathname === "/work-hub" && location.origin === "http://127.0.0.1:5173")
);

const PREVIEW_PORT = "8081";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** The iOS web preview may be opened as localhost or 127.0.0.1, over http or https. */
export function iosPreviewParentOrigin(referrer = typeof document === "undefined" ? "" : document.referrer): string {
  const requested = typeof location === "undefined" ? "" : new URLSearchParams(location.search).get("gatePreviewOrigin") ?? "";
  for (const candidate of [requested, referrer]) {
    try {
      if (!candidate) continue;
      const url = new URL(candidate);
      if (LOOPBACK_HOSTS.has(url.hostname) && url.port === PREVIEW_PORT) return url.origin;
    } catch { /* try the next candidate */ }
  }
  return "http://localhost:8081";
}

export function isIosPreviewParent(origin: string): boolean {
  try {
    const url = new URL(origin);
    return LOOPBACK_HOSTS.has(url.hostname) && url.port === PREVIEW_PORT;
  } catch {
    return false;
  }
}

function installSession(token: string, apiOrigin = location.origin) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return originalFetch(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("Authorization", `Bearer ${token}`);
    const target = new URL(url.pathname + url.search, apiOrigin);
    const request = input instanceof Request ? new Request(target, input) : target;
    return originalFetch(request, { ...init, headers, credentials: "omit", redirect: "error" });
  };
}

export async function prepareGateDashboardSession(): Promise<boolean> {
  if (!embeddedGatePage && !embeddedGateHeader) return false;
  const host = window as Window & { __gateDashboardSession?: string };
  const nativeToken = host.__gateDashboardSession;
  delete host.__gateDashboardSession;
  if (nativeToken) {
    installSession(nativeToken);
    return true;
  }
  if (!localGatePreviewFrame) return false;
  const requested = new URLSearchParams(location.search).get("gatePreviewOrigin");
  if (!isIosPreviewParent(requested ?? "") && !isIosPreviewParent(document.referrer)) return false;
  const token = await waitForPreviewSession(window.parent, iosPreviewParentOrigin());
  if (token) installSession(token, "http://localhost:8099");
  return Boolean(token);
}

export function waitForPreviewSession(parent: Window, origin: string): Promise<string | null> {
  return new Promise(resolve => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== parent || event.data?.type !== "gate-dashboard-session") return;
      const { token } = event.data;
      if (token !== null && typeof token !== "string") return;
      window.removeEventListener("message", receive);
      window.clearInterval(retry);
      resolve(token);
    };
    const request = () => parent.postMessage({ type: "gate-dashboard-ready" }, origin);
    window.addEventListener("message", receive);
    // A request sent before the preview mounts its listener can be lost.
    const retry = window.setInterval(request, 2000);
    request();
  });
}
