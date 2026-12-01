import { useEffect, useLayoutEffect, useRef } from "react";
import { iosPreviewParentOrigin, localGatePreviewFrame } from "@/lib/gate-dashboard-session";

type Props = { card: "coverage" | "away" }
  | { card: "project-timeline"; data: object; onAction: (message: { action?: unknown; value?: unknown }) => void }
  | { title: string; subtitle: string; rows: readonly object[]; onNavigate: (href: string) => void; card?: "today" | "communications" };

export default function NativeTodaySlot(props: Props) {
  const card = props.card ?? "today";
  const slot = useRef<HTMLDivElement>(null);
  const messagePrefix = `work-hub-${card}`;
  const calendarCard = card === "coverage" || card === "away" || card === "project-timeline";
  const navigate = useRef("onNavigate" in props ? props.onNavigate : undefined);
  navigate.current = "onNavigate" in props ? props.onNavigate : undefined;
  const action = useRef("onAction" in props ? props.onAction : undefined);
  action.current = "onAction" in props ? props.onAction : undefined;
  const payload = "title" in props ? JSON.stringify({ title: props.title, subtitle: props.subtitle, rows: props.rows })
    : "data" in props ? JSON.stringify(props.data) : "";

  useEffect(() => {
    if (payload) sendNativeWorkHubSlotMessage({ type: `${messagePrefix}-data`, ...JSON.parse(payload) });
  }, [messagePrefix, payload]);

  useLayoutEffect(() => {
    const element = slot.current;
    if (!element) return;
    let previous = "";
    let contentHeight = card === "today" ? 292 : card === "coverage" ? (window.innerWidth >= 768 ? 256 : 296)
      : card === "project-timeline" ? 173 : 385.5;
    const report = () => {
      const wide = window.innerWidth >= 768;
      const minHeight = `${contentHeight}px`;
      if (element.style.minHeight !== minHeight) element.style.minHeight = minHeight;
      const { left, top, width, height } = element.getBoundingClientRect();
      const rect = { left, top: calendarCard ? top + window.scrollY : top, width, height, inset: wide ? 30 : 0 };
      const key = JSON.stringify(rect);
      if (key === previous) return;
      previous = key;
      sendNativeWorkHubSlotMessage({ type: `${messagePrefix}-layout`, rect });
    };
    const apply = (message: { type?: string; channel?: string; height?: number; href?: string; action?: unknown; value?: unknown }) => {
      if (message?.channel !== channel()) return;
      if (message.type === `${messagePrefix}-height` && typeof message.height === "number" &&
          (card === "today" ? Number.isSafeInteger(message.height) : Number.isFinite(message.height)) && message.height > 0) {
        contentHeight = message.height!;
        report();
      }
      if (message.type === `${messagePrefix}-navigate` && typeof message.href === "string" && /^\/(?![\\/])/.test(message.href)) navigate.current?.(message.href);
      if (message.type === `${messagePrefix}-action`) action.current?.(message);
    };
    const receive = (event: MessageEvent) => {
      if (event.source === window.parent && event.origin === iosPreviewParentOrigin()) apply(event.data);
    };
    const receiveNative = (event: Event) => apply((event as CustomEvent).detail);
    const observer = new ResizeObserver(report);
    observer.observe(element);
    if (element.parentElement) observer.observe(element.parentElement);
    const workspace = calendarCard ? element.closest("main") : null;
    if (workspace) observer.observe(workspace);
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
      sendNativeWorkHubSlotMessage({ type: `${messagePrefix}-layout`, rect: null });
    };
  }, [calendarCard, card, messagePrefix]);

  return <div ref={slot} aria-hidden="true" data-native-coverage-slot={card === "coverage" ? "" : undefined}
    data-native-away-slot={card === "away" ? "" : undefined}
    data-native-project-timeline-slot={card === "project-timeline" ? "" : undefined}
    style={{ alignSelf: card === "communications" ? undefined : "start", minWidth: 0 }} />;
}

const channel = () => new URLSearchParams(window.location.search).get("gateVoiceChannel");
export function sendNativeWorkHubSlotMessage(data: object) {
  const message = { ...data, channel: channel() };
  const native = (window as Window & { ReactNativeWebView?: { postMessage(value: string): void } }).ReactNativeWebView;
  if (native) native.postMessage(JSON.stringify(message));
  else if (localGatePreviewFrame) window.parent.postMessage(message, iosPreviewParentOrigin());
}
