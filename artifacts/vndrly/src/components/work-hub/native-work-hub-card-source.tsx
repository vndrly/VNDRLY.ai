import { useLayoutEffect, useRef, type ReactNode } from "react";
import { iosPreviewParentOrigin, localGatePreviewFrame } from "@/lib/gate-dashboard-session";

/** Preserve the existing queries, card geometry, and action handlers for the native renderer. */
export default function NativeWorkHubCardSource({ card: cardId, children }: { card: "shifts" | "tasks" | "certificates" | "calendar"; children: ReactNode }) {
  const source = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const holder = source.current;
    if (!holder) return;
    const channel = new URLSearchParams(location.search).get("gateVoiceChannel");
    const actionType = `work-hub-${cardId}-action`;
    const native = (window as Window & { ReactNativeWebView?: { postMessage(value: string): void } }).ReactNativeWebView;
    const send = (data: object) => {
      const message = { type: `work-hub-${cardId}-view`, channel, ...data };
      if (native) native.postMessage(JSON.stringify(message));
      else if (localGatePreviewFrame) window.parent.postMessage(message, iosPreviewParentOrigin());
    };
    let frame = 0;
    let previous = "";
    let revision = 0;
    let nextAction = 0;
    const ids = new WeakMap<HTMLElement, number>();
    let actions = new Map<number, HTMLElement>();
    const report = () => {
      const card = holder.querySelector<HTMLElement>(cardId === "calendar" ? ".hub-work-calendar" : ".hub-home-card");
      if (!card) { send({ view: null }); return; }
      const origin = card.getBoundingClientRect();
      if (!origin.width || !origin.height) return;
      let base: DOMRect = origin;
      const box = (rect: DOMRect) => ({ x: rect.left - base.left, y: rect.top - base.top, width: rect.width, height: rect.height });
      const numeric = (value: string) => Number.parseFloat(value) || 0;
      const layers: object[] = [];
      let paint = layers;
      const currentActions = new Map<number, HTMLElement>();
      // closed details omit their content even though it is present in the source tree
      const walk = (element: Element) => {
        const css = getComputedStyle(element);
        if (cardId === "calendar" && css.opacity === "0") return;
        if (css.display === "contents") {
          for (const child of element.children) walk(child);
          return;
        }
        const rect = element.getBoundingClientRect();
        if (!element.getClientRects().length || !rect.width || !rect.height) return;
        const position = box(rect);
        const monthLabel = cardId === "calendar" && element instanceof HTMLButtonElement && element.closest(".hub-month-navigation")
          ? element.getAttribute("aria-label") : null;
        if (monthLabel && element instanceof HTMLButtonElement) {
          const id = ids.get(element) ?? nextAction++;
          ids.set(element, id);
          currentActions.set(id, element);
          const sphere = element.querySelector('[data-testid="sphere-back-circle"]');
          paint.push({ kind: "sphere", ...position, id, label: monthLabel, direction: monthLabel === "Next month" ? "right" : "left",
            size: sphere?.getBoundingClientRect().width ?? 40 });
          return;
        }
        if (element instanceof SVGElement) {
          const icon = element.cloneNode(true) as SVGElement;
          icon.removeAttribute("class");
          icon.removeAttribute("aria-hidden");
          paint.push({ kind: "icon", ...position, xml: icon.outerHTML.replace(/currentColor/g, css.color),
            rotated: css.transform === "matrix(0, 1, -1, 0, 0, 0)" });
          return;
        }
        if (element instanceof HTMLImageElement && element.currentSrc) {
          paint.push({ kind: "image", ...position, src: element.currentSrc, alt: element.alt });
          return;
        }
        if (cardId === "calendar" && (element instanceof HTMLInputElement || element instanceof HTMLSelectElement)) {
          const id = ids.get(element) ?? nextAction++;
          ids.set(element, id);
          currentActions.set(id, element);
          paint.push({
            kind: "field", ...position, id, label: element.getAttribute("aria-label") ?? "",
            value: element.value, disabled: element.disabled,
            ...(element instanceof HTMLSelectElement
              ? { options: Array.from(element.options, option => ({ value: option.value, label: option.label, disabled: option.disabled })) }
              : { placeholder: element.placeholder }),
          });
          return;
        }
        const background = css.backgroundColor;
        const top = numeric(css.borderTopWidth), bottom = numeric(css.borderBottomWidth);
        if (element === card || top || bottom || background !== "rgba(0, 0, 0, 0)") {
          paint.push({ kind: "surface", ...position, background, top, bottom,
            border: css.borderTopColor, bottomColor: css.borderBottomColor, radius: numeric(css.borderTopLeftRadius),
            sides: element === card || cardId === "calendar" ? numeric(css.borderLeftWidth) : 0 });
        }
        const clickable = element instanceof HTMLElement && element.matches("button, summary, a[href]");
        if (clickable) {
          const details = element.parentElement;
          const expanded = element.getAttribute("aria-expanded");
          const pressed = element.getAttribute("aria-pressed");
          const id = ids.get(element) ?? nextAction++;
          ids.set(element, id);
          currentActions.set(id, element);
          const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          const label: string[] = [];
          while (text.nextNode()) {
            const part = text.currentNode.textContent?.trim();
            if (part) label.push(part);
          }
          const checked = element.getAttribute("aria-checked");
          paint.push({ kind: "control", ...position, id,
            role: element.matches("a[href]") ? "link" : element.matches('[role="switch"]') ? "switch" : "button",
            label: element.getAttribute("aria-label") || label.join(" ").replace(/\s+/g, " "),
            expanded: expanded === null ? element.matches("summary") ? details?.hasAttribute("open") : undefined : expanded === "true",
            selected: pressed === null ? undefined : pressed === "true", checked: checked === null ? undefined : checked === "true",
            disabled: element.matches(":disabled") });
        }
        const scrolls = element instanceof HTMLElement && (css.overflowY === "auto" || css.overflowY === "scroll") && element.scrollHeight > element.clientHeight;
        const previousBase = base;
        const previousPaint = paint;
        if (scrolls) {
          const scrolledLayers: object[] = [];
          paint.push({ kind: "scroll", ...position, contentHeight: element.scrollHeight, layers: scrolledLayers });
          base = new DOMRect(rect.left - element.scrollLeft, rect.top - element.scrollTop);
          paint = scrolledLayers;
        }
        for (const child of element.childNodes) {
          if (element instanceof HTMLDetailsElement && !element.open &&
              !(child instanceof Element && child.matches("summary"))) continue;
          if (child instanceof Element) { walk(child); continue; }
          const raw = child.textContent ?? "";
          const label = raw.trim().replace(/\s+/g, " ");
          if (child.nodeType !== Node.TEXT_NODE || !label) continue;
          const range = document.createRange();
          range.setStart(child, raw.search(/\S/));
          range.setEnd(child, raw.trimEnd().length);
          const textRect = range.getBoundingClientRect();
          if (!textRect.width || !textRect.height) continue;
          const lineHeight = numeric(css.lineHeight) || numeric(css.fontSize) * 1.5;
          const textBox = box(textRect);
          const firstLine = range.getClientRects()[0];
          paint.push({ kind: "text", ...textBox, y: textBox.y + ((firstLine?.height ?? textRect.height) - lineHeight) / 2,
            label, heading: element.matches("h2"), color: css.color, fontSize: numeric(css.fontSize), lineHeight,
            ...(cardId === "calendar" && css.opacity !== "1" ? { opacity: numeric(css.opacity) } : {}),
            weight: numeric(css.fontWeight), underline: css.textDecorationLine.includes("underline") });
        }
        base = previousBase;
        paint = previousPaint;
        if (element.matches("summary") && css.display === "list-item") {
          // The browser's details marker is generated outside its child nodes.
          paint.push({ kind: "text", ...position, width: 13, label: element.parentElement?.hasAttribute("open") ? "▾" : "▸",
            color: css.color, fontSize: 13, lineHeight: 19.5, weight: 400 });
        }
      };
      walk(card);
      const modal = document.querySelector('[role="dialog"][data-state="open"]');
      const view = { rect: { x: origin.left, y: cardId === "calendar" ? origin.top + window.scrollY : origin.top, width: origin.width, height: origin.height },
        title: card.getAttribute("aria-label"), layers, modal: Boolean(modal) };
      const payload = JSON.stringify(view);
      const visibility = modal ? "visible" : "hidden";
      if (holder.style.visibility !== visibility) holder.style.visibility = visibility;
      actions = currentActions;
      if (payload !== previous) { previous = payload; send({ view: { ...view, revision: ++revision } }); }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(report); };
    const action = (data: { channel?: string; id?: number; revision?: number; value?: string }) => {
      if (data?.channel !== channel || holder.style.visibility === "visible" ||
          typeof data.revision !== "number" || data.revision > revision || !Number.isSafeInteger(data.id)) return;
      const control = actions.get(data.id!);
      if (cardId === "calendar" && typeof data.value === "string" && control?.isConnected && !control.matches(":disabled")) {
        if (control instanceof HTMLSelectElement && Array.from(control.options).some(option => option.value === data.value && !option.disabled)) {
          control.value = data.value;
          control.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (control instanceof HTMLInputElement) {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(control, data.value);
          control.dispatchEvent(new Event("input", { bubbles: true }));
        }
        schedule();
        return;
      }
      // An offer must use the exact view that displayed it. A harmless disclosure or filter
      // can still use its stable DOM identity when a nearby value has refreshed.
      const readsOnly = cardId === "shifts" ? !control?.matches(".workforce-action") :
        control?.matches('a[href], summary, [aria-expanded]:not([aria-haspopup])') || (cardId === "calendar" && control?.matches(".hub-month-day, .hub-month-navigation button"));
      if (control?.isConnected && !control.matches(":disabled") &&
          (data.revision === revision || readsOnly)) control.click();
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source === window.parent && event.origin === iosPreviewParentOrigin() && event.data?.type === actionType) action(event.data);
    };
    const onNative = (event: Event) => action((event as CustomEvent).detail);
    const resize = new ResizeObserver(schedule);
    resize.observe(holder);
    if (holder.parentElement) resize.observe(holder.parentElement);
    const mutation = new MutationObserver(schedule);
    mutation.observe(holder, { subtree: true, attributes: true, childList: true, characterData: true });
    const dialogMutation = new MutationObserver(schedule);
    dialogMutation.observe(document.body, { childList: true });
    holder.addEventListener("load", schedule, true);
    window.addEventListener("resize", schedule);
    if (cardId === "calendar") window.addEventListener("work-hub-calendar-command", onNative);
    window.addEventListener("message", onMessage);
    window.addEventListener(actionType, onNative);
    schedule();
    return () => {
      resize.disconnect(); mutation.disconnect(); dialogMutation.disconnect(); cancelAnimationFrame(frame);
      holder.removeEventListener("load", schedule, true);
      window.removeEventListener("resize", schedule);
      if (cardId === "calendar") window.removeEventListener("work-hub-calendar-command", onNative);
      window.removeEventListener("message", onMessage);
      window.removeEventListener(actionType, onNative);
      send({ view: null });
    };
  }, [cardId]);
  return <div ref={source} className={cardId === "shifts" ? "hub-shifts-card" : cardId === "certificates" ? "hub-home-certificates-slot" : undefined}
    aria-hidden="true" style={{ display: "grid", visibility: "hidden", minWidth: 0 }}>{children}</div>;
}
