import { useEffect, useLayoutEffect, useRef } from "react";
import { iosPreviewParentOrigin, localGatePreviewFrame } from "@/lib/gate-dashboard-session";

export default function NativeTodaySlot({ title, subtitle, rows, onNavigate, card = "today" }: { title: string; subtitle: string; rows: readonly object[]; onNavigate: (href: string) => void; card?: "today" | "communications" }) {
  const slot = useRef<HTMLDivElement>(null);
  const messagePrefix = `work-hub-${card}`;
  const navigate = useRef(onNavigate);
  navigate.current = onNavigate;
  const payload = JSON.stringify({ title, subtitle, rows });

  useEffect(() => {
    send({ type: `${messagePrefix}-data`, ...JSON.parse(payload) });
  }, [messagePrefix, payload]);

  useLayoutEffect(() => {
    const element = slot.current;
    if (!element) return;
    let previous = "";
    let contentHeight = card === "today" ? 292 : 385.5;
    const report = () => {
      const wide = window.innerWidth >= 768;
      const minHeight = `${contentHeight}px`;
      if (element.style.minHeight !== minHeight) element.style.minHeight = minHeight;
      const { left, top, width, height } = element.getBoundingClientRect();
      const rect = { left, top, width, height, inset: wide ? 30 : 0 };
      const key = JSON.stringify(rect);
      if (key === previous) return;
      previous = key;
      send({ type: `${messagePrefix}-layout`, rect });
    };
    const apply = (message: { type?: string; channel?: string; height?: number; href?: string }) => {
      if (message?.channel !== channel()) return;
      if (message.type === `${messagePrefix}-height` && typeof message.height === "number" &&
          (card === "today" ? Number.isSafeInteger(message.height) : Number.isFinite(message.height)) && message.height > 0) {
        contentHeight = message.height!;
        report();
      }
      if (message.type === `${messagePrefix}-navigate` && typeof message.href === "string" && /^\/(?![\\/])/.test(message.href)) navigate.current(message.href);
    };
    const receive = (event: MessageEvent) => {
      if (event.source === window.parent && event.origin === iosPreviewParentOrigin()) apply(event.data);
    };
    const receiveNative = (event: Event) => apply((event as CustomEvent).detail);
    const observer = new ResizeObserver(report);
    observer.observe(element);
    if (element.parentElement) observer.observe(element.parentElement);
    window.addEventListener("resize", report);
    window.addEventListener("scroll", report, true);
    window.addEventListener("message", receive);
    window.addEventListener(`${messagePrefix}-command`, receiveNative);
    report();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", report);
      window.removeEventListener("scroll", report, true);
      window.removeEventListener("message", receive);
      window.removeEventListener(`${messagePrefix}-command`, receiveNative);
      send({ type: `${messagePrefix}-layout`, rect: null });
    };
  }, [card, messagePrefix]);

  return <div ref={slot} aria-hidden="true" style={{ alignSelf: card === "today" ? "start" : undefined, minWidth: 0 }} />;
}

const channel = () => new URLSearchParams(window.location.search).get("gateVoiceChannel");
function send(data: object) {
  const message = { ...data, channel: channel() };
  const native = (window as Window & { ReactNativeWebView?: { postMessage(value: string): void } }).ReactNativeWebView;
  if (native) native.postMessage(JSON.stringify(message));
  else if (localGatePreviewFrame) window.parent.postMessage(message, iosPreviewParentOrigin());
}
