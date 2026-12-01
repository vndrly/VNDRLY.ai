import { useEffect, useRef, type ReactNode } from "react";
import { useLocation, useSearch } from "wouter";
import { GateNativeHeaderBridge } from "@/components/gate-native-header-bridge";
import { brandStyleVars, useBrand } from "@/hooks/use-brand";
import { embeddedIosGatePage, iosPreviewParentOrigin, localGatePreviewFrame } from "@/lib/gate-dashboard-session";

/** The app owns navigation and AskV; the companion page owns its original cards. */
export default function EmbeddedWorkspace({ children }: { children: ReactNode }) {
  const brand = useBrand();
  const [location] = useLocation();
  const search = useSearch();
  const initial = useRef({ path: location, search, channel: new URLSearchParams(search).get("gateVoiceChannel") });
  const workspace = useRef<HTMLElement>(null);
  const nativeWorkday = embeddedIosGatePage && initial.current.path === "/work-hub" && new URLSearchParams(initial.current.search).get("gateNativeWorkday") === "1";
  const nativeCalendar = embeddedIosGatePage && initial.current.path === "/work-hub/calendar" && new URLSearchParams(initial.current.search).get("gateNativeCalendar") === "1";
  const appScrolls = nativeWorkday || nativeCalendar;
  const sendToApp = (message: object) => {
    const native = (window as Window & { ReactNativeWebView?: { postMessage(value: string): void } }).ReactNativeWebView;
    if (native) native.postMessage(JSON.stringify(message));
    else if (localGatePreviewFrame) window.parent.postMessage(message, iosPreviewParentOrigin());
    else return false;
    return true;
  };
  const sendNavigation = (href: string) => {
    return sendToApp({ type: "workspace-navigate", href, channel: initial.current.channel });
  };
  useEffect(() => {
    const element = workspace.current;
    if (!appScrolls || !element) return;
    let last = 0;
    const report = () => {
      const height = Math.ceil(element.getBoundingClientRect().height);
      if (height === last || height <= 0) return;
      last = height;
      sendToApp({ type: "work-hub-content-height", channel: initial.current.channel, height });
    };
    const observer = new ResizeObserver(report);
    observer.observe(element);
    report();
    return () => observer.disconnect();
  }, [appScrolls]);
  useEffect(() => {
    if (!nativeCalendar) return;
    const root = document.documentElement;
    root.dataset.nativeCalendarScroll = "";
    const applyViewport = (message: { type?: string; channel?: string; top?: unknown; height?: unknown }) => {
      if (message?.type !== "work-hub-calendar-viewport" || message.channel !== initial.current.channel ||
          typeof message.top !== "number" || !Number.isFinite(message.top) || message.top < 0 ||
          typeof message.height !== "number" || !Number.isFinite(message.height) || message.height <= 0) return;
      root.style.setProperty("--calendar-scroll-top", `${message.top}px`);
      root.style.setProperty("--calendar-viewport-height", `${message.height}px`);
    };
    const fromPreview = (event: MessageEvent) => {
      if (event.source === window.parent && event.origin === iosPreviewParentOrigin()) applyViewport(event.data);
    };
    const fromApp = (event: Event) => applyViewport((event as CustomEvent).detail);
    window.addEventListener("message", fromPreview);
    window.addEventListener("work-hub-calendar-viewport", fromApp);
    return () => {
      window.removeEventListener("message", fromPreview);
      window.removeEventListener("work-hub-calendar-viewport", fromApp);
      delete root.dataset.nativeCalendarScroll;
      root.style.removeProperty("--calendar-scroll-top");
      root.style.removeProperty("--calendar-viewport-height");
    };
  }, [nativeCalendar]);
  useEffect(() => {
    // Wouter form submissions and redirects must also update the owning app route.
    if (location !== initial.current.path || search !== initial.current.search) {
      sendNavigation(location + (search ? `?${search}` : "") + window.location.hash);
    }
  }, [location, search]);
  useEffect(() => {
    const navigate = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.getAttribute("target") === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.getAttribute("href")!, window.location.href);
      if (url.origin !== window.location.origin || !/^\/(work-hub(?:\/|$)|gate(?:\/|$))/.test(url.pathname) || (url.pathname === location && url.hash)) return;
      if (!sendNavigation(url.pathname + url.search + url.hash)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener("click", navigate, true);
    return () => document.removeEventListener("click", navigate, true);
  }, [location]);
  return <main ref={workspace} className={`gate-portal-workspace ${appScrolls ? "" : "min-h-screen"} min-w-0 p-4 ${embeddedIosGatePage ? "pt-3 ios-edge-pages" : "pt-2"}`} style={brandStyleVars(brand)}>
    <GateNativeHeaderBridge />
    {children}
  </main>;
}
