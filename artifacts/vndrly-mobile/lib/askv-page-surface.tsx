import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { View, type ScrollView, type ViewStyle } from "react-native";
import { notifyVoicePageContextChanged, readVoicePageContext, registerVoicePageContext, type VoicePageContext, type VoicePageControl } from "@workspace/gate-booth";
import { registerAskVControlResolver, type AskVControlOutcome } from "./askv-client-tools";

export type AskVSurfaceControl = Omit<VoicePageControl, "section"> & { run: (value?: string) => AskVControlOutcome; review?: { key: string; summary: string } };
export type AskVSurfaceSection = { id: string; title: string; lines: string[]; controls?: AskVSurfaceControl[] };
type Registry = {
  sections: Map<symbol, () => AskVSurfaceSection | null>;
  targets: Map<string, { title: string; y: number }>;
  changed: () => void;
};
const SurfaceContext = createContext<Registry | null>(null);
const OffsetContext = createContext(0);

const SAVE_REFUSAL = "This control saves a change. Read back exactly what will be saved, get the user's explicit confirmation, then send value \"confirmed\".";
const truthy = (value: string) => ["on", "true", "yes", "show", "open", "1"].includes(value.trim().toLowerCase());
const falsy = (value: string) => ["off", "false", "no", "hide", "close", "closed", "0"].includes(value.trim().toLowerCase());
/** The option a spoken value names: exact first, then the only option containing it. */
export function matchOption(options: readonly string[], value: string): string | undefined {
  const wanted = value.trim().toLowerCase();
  const exact = options.find(option => option.toLowerCase() === wanted);
  if (exact) return exact;
  const partial = options.filter(option => option.toLowerCase().includes(wanted));
  return partial.length === 1 ? partial[0] : undefined;
}

function runSurfaceControl(control: AskVSurfaceControl, value?: string, reviews?: Map<string, { key: string; expiresAt: number }>): AskVControlOutcome {
  if (control.saves && value?.trim().toLowerCase() === "cancel") { reviews?.delete(control.id); return "Save review cancelled. Nothing was saved."; }
  if (control.disabled) return `${control.label} is not available right now.`;
  if (control.id === "create-site-and-start-checkins" && control.saves && control.options?.includes("create-and-start-checkins") && value === "create-and-start-checkins") return control.run();
  if (control.saves && control.review) {
    if (value?.trim().toLowerCase() !== "confirmed") {
      reviews?.set(control.id, { key: control.review.key, expiresAt: Date.now() + 120000 });
      return `${control.review.summary} ${SAVE_REFUSAL}`;
    }
    const reviewed = reviews?.get(control.id);
    reviews?.delete(control.id);
    if (reviewed?.key !== control.review.key || reviewed.expiresAt < Date.now()) return "The form changed or no exact review was presented. Request a fresh review before confirming.";
  } else if (control.saves && value?.trim().toLowerCase() !== "confirmed") return SAVE_REFUSAL;
  if (control.kind === "choice") {
    if (value === undefined) return `Choose one of: ${(control.options ?? []).join(", ")}.`;
    const option = matchOption(control.options ?? [], value);
    if (!option) return `Choose one of: ${(control.options ?? []).join(", ")}.`;
    return control.run(option);
  }
  if (control.kind === "toggle" && value !== undefined && !truthy(value) && !falsy(value)) return `Say on or off for ${control.label}.`;
  if (control.kind === "toggle" && value !== undefined) {
    const on = truthy(value);
    if ((control.value === "on") === on) return true;
    return control.run(on ? "on" : "off");
  }
  if (control.kind === "text" && value === undefined) return control.run();
  return control.run(control.saves ? undefined : value);
}

/**
 * The screen-level owner: publishes every registered card's text and controls as the page Ask V reads,
 * answers focus_control for them, and adds "go-to" to scroll to any card.
 */
export function AskVSurfaceProvider({ path, controlPaths, title, base, scroll, beforeScroll, children }: {
  path: string; controlPaths: readonly string[]; title: string;
  base?: () => Partial<VoicePageContext>;
  scroll?: React.RefObject<ScrollView | null>;
  beforeScroll?: () => boolean;
  children: React.ReactNode;
}) {
  const reviews = useRef(new Map<string, { key: string; expiresAt: number }>());
  const baseRef = useRef(base);
  baseRef.current = base;
  const beforeScrollRef = useRef(beforeScroll);
  beforeScrollRef.current = beforeScroll;
  const registry = useMemo<Registry>(() => {
    let last = "", pending = false;
    const value: Registry = { sections: new Map(), targets: new Map(), changed: () => {
      if (pending) return;
      pending = true;
      void Promise.resolve().then(() => {
        pending = false;
        const next = JSON.stringify(snapshot());
        if (next !== last) { last = next; notifyVoicePageContextChanged(); }
      });
    } };
    return value;
  }, []);
  const goTo = (): AskVSurfaceControl => {
    const targets = [...registry.targets.entries()];
    return { id: "go-to", label: "Go to a card", kind: "choice", options: targets.map(([, target]) => target.title), run: choice => {
      const id = targets.find(([, item]) => item.title === choice)?.[0];
      if (!id) return "Choose one of the currently available cards.";
      const move = () => scroll?.current?.scrollTo({ y: Math.max(0, (registry.targets.get(id)?.y ?? 0) - 8), animated: true });
      if (beforeScrollRef.current?.()) setTimeout(move, 250); else move();
      return true;
    } };
  };
  const read = () => {
    const sections = [...registry.sections.values()].map(section => section()).filter((section): section is AskVSurfaceSection => !!section);
    return { sections, controls: [{ ...goTo(), section: "navigation" }, ...sections.flatMap(section => (section.controls ?? []).map(control => ({ ...control, section: section.id })))] };
  };
  const snapshot = (): VoicePageContext => {
    const { sections, controls } = read();
    return { path, title, ...baseRef.current?.(),
      sections: sections.map(({ id, title: heading, lines }) => ({ id, title: heading, lines })),
      pageControls: controls.map(({ run: _run, review: _review, ...control }) => control) };
  };
  useEffect(() => registerVoicePageContext(snapshot), []);
  useEffect(() => registerAskVControlResolver(controlPaths, (id, value) => {
    const active = readVoicePageContext(path);
    if (active?.activity?.kind === "dialog" && baseRef.current?.().activity?.kind !== "dialog") return undefined;
    const available = read().controls;
    const matches = available.filter(item => item.id === id || `${item.section}:${item.id}` === id);
    if (matches.length > 1) return "More than one control matches. Use its exact section and control ID.";
    const control = matches[0];
    if (control?.kind === "choice" && value !== undefined && !matchOption(control.options ?? [], value)) {
      // A merged navigation choice may belong to the other embedded card's provider.
      // An invalid choice still receives the owning control's offered options.
      const elsewhere = active?.pageControls?.some(offered => (offered.id === id || offered.id === `${control.section}:${control.id}`) && matchOption(offered.options ?? [], value));
      if (elsewhere) return undefined;
    }
    return control ? runSurfaceControl(control, value, reviews.current) : undefined;
  }), [controlPaths.join("|")]);
  useEffect(() => { registry.changed(); });
  return <SurfaceContext.Provider value={registry}>{children}</SurfaceContext.Provider>;
}

/** A card's displayed text and controls; read only when Ask V reads the page. No-op outside a provider. */
export function useAskVSection(read: () => AskVSurfaceSection | null) {
  const registry = useContext(SurfaceContext);
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (!registry) return;
    const key = Symbol();
    registry.sections.set(key, () => latest.current());
    registry.changed();
    return () => { registry.sections.delete(key); registry.changed(); };
  }, [registry]);
  useEffect(() => { registry?.changed(); });
}

/** useAskVSection for a screen that owns the provider itself. */
export function AskVSection({ read }: { read: () => AskVSurfaceSection | null }) {
  useAskVSection(read);
  return null;
}

/** Marks a card's place in the screen's scroll view so "go-to" can bring it into view. */
export function AskVScrollTarget({ id, title, style, onY, children }: { id: string; title: string; style?: ViewStyle; onY?: (y: number) => void; children: React.ReactNode }) {
  const registry = useContext(SurfaceContext);
  const base = useContext(OffsetContext);
  const [y, setY] = useState(0);
  useEffect(() => {
    if (!registry) return;
    registry.targets.set(id, { title, y: base + y });
    return () => { registry.targets.delete(id); };
  }, [registry, id, title, base, y]);
  return <OffsetContext.Provider value={base + y}><View style={style} onLayout={event => { setY(event.nativeEvent.layout.y); onY?.(base + event.nativeEvent.layout.y); }}>{children}</View></OffsetContext.Provider>;
}
