export type VoicePageContext = {
  path: string; title?: string; parameters?: Record<string, string>;
  recordsView?: { loading: boolean; error: boolean; page: number; total: number; records: string[] };
  mapView?: { target: string; state: "loading" | "displayed" | "unavailable" | "error" | "none" };
  /** The numbers now displayed on the Gate activity card. */
  activityView?: { scope?: string; window: "current_watch" | "24h"; since?: string; checkIns: number; checkOuts: number; awaitingAdmission: number; itemsToReview: number };
  activity?: { title: string; kind: "dialog" | "form" | "page"; currentField?: string;
    fields: { label: string; filled: boolean; required: boolean; invalid: boolean }[];
    controls: { label: string; disabled: boolean }[] };
  /** Every card's displayed text, in screen order. */
  sections?: { id: string; title: string; lines: string[] }[];
  /** Every control Ask V can reach with focus_control; `value` is its current displayed setting. */
  pageControls?: VoicePageControl[];
};
export type VoicePageControl = {
  id: string; label: string; kind: "button" | "toggle" | "choice" | "text" | "link";
  section?: string; value?: string; options?: string[]; disabled?: boolean; saves?: boolean;
};
const CONTROL_KINDS = ["button", "toggle", "choice", "text", "link"];
const record = (value: unknown): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
const text = (value: unknown, limit: number) => typeof value === "string" ? value.trim().slice(0, limit) : "";
/** UI descriptions/status only: input values, credentials and arbitrary properties are omitted. */
export function parseVoicePageContext(raw: unknown): VoicePageContext | undefined {
  const source = record(raw), path = text(source.path, 512);
  if (!path.startsWith("/") || path.includes("\n")) return undefined;
  const activity = record(source.activity), shown = record(source.activityView);
  const count = (value: unknown) => Math.max(0, Math.min(25000, Math.trunc(Number(value)) || 0));
  const allowed = ["siteId", "siteLocationId", "stationId", "range", "recordType", "from", "to", "search", "page", "recordId", "view", "section", "staffUserId", "staffDeviceId", "equipmentId", "reveal"];
  const parameters = Object.fromEntries(Object.entries(record(source.parameters)).filter(([key, value]) => allowed.includes(key) && typeof value === "string").map(([key, value]) => [key, text(value, 512)]));
  return { path, ...(text(source.title, 160) ? { title: text(source.title, 160) } : {}),
    ...(Object.keys(parameters).length ? { parameters } : {}),
    ...(source.mapView && ["loading", "displayed", "unavailable", "error", "none"].includes(source.mapView.state) ? { mapView: { target: text(source.mapView.target, 400), state: source.mapView.state } } : {}),
    ...(["current_watch", "24h"].includes(shown.window) && typeof shown.checkIns === "number" ? { activityView: {
      ...(text(shown.scope, 100) ? { scope: text(shown.scope, 100) } : {}), window: shown.window,
      ...(Number.isFinite(Date.parse(text(shown.since, 40))) ? { since: text(shown.since, 40) } : {}),
      checkIns: count(shown.checkIns), checkOuts: count(shown.checkOuts), awaitingAdmission: count(shown.awaitingAdmission), itemsToReview: count(shown.itemsToReview),
    } } : {}),
    ...(source.recordsView && typeof source.recordsView === "object" ? { recordsView: { loading: source.recordsView.loading === true, error: source.recordsView.error === true, page: Math.max(1, Math.min(1000, Number(source.recordsView.page) || 1)), total: Math.max(0, Math.min(25000, Number(source.recordsView.total) || 0)), records: (Array.isArray(source.recordsView.records) ? source.recordsView.records : []).slice(0, 25).map((value: unknown) => text(value, 500)) } } : {}),
    ...(text(activity.title, 160) && ["dialog", "form", "page"].includes(activity.kind) ? { activity: {
      title: text(activity.title, 160), kind: activity.kind,
      ...(text(activity.currentField, 100) ? { currentField: text(activity.currentField, 100) } : {}),
      fields: (Array.isArray(activity.fields) ? activity.fields : []).slice(0, 30).map((field: unknown) => { const f = record(field); return { label: text(f.label, 100), filled: f.filled === true, required: f.required === true, invalid: f.invalid === true }; }).filter((f: { label: string }) => f.label),
      controls: (Array.isArray(activity.controls) ? activity.controls : []).slice(0, 16).map((control: unknown) => { const c = record(control); return { label: text(c.label, 100), disabled: c.disabled === true }; }).filter((c: { label: string }) => c.label),
    } } : {}),
    ...(Array.isArray(source.sections) ? { sections: source.sections.slice(0, 20).map((section: unknown) => { const s = record(section); return {
      id: text(s.id, 60), title: text(s.title, 120),
      lines: (Array.isArray(s.lines) ? s.lines : []).slice(0, 150).map((line: unknown) => text(line, 300)).filter(Boolean),
    }; }).filter((s: { id: string }) => s.id) } : {}),
    ...(Array.isArray(source.pageControls) ? { pageControls: source.pageControls.slice(0, 200).flatMap((control: unknown): VoicePageControl[] => {
      const c = record(control), id = text(c.id, 80), label = text(c.label, 120);
      if (!id || !label || !CONTROL_KINDS.includes(c.kind)) return [];
      return [{ id, label, kind: c.kind,
        ...(text(c.section, 60) ? { section: text(c.section, 60) } : {}),
        ...(typeof c.value === "string" ? { value: text(c.value, 200) } : {}),
        ...(Array.isArray(c.options) ? { options: c.options.slice(0, 60).map((option: unknown) => text(option, 120)).filter(Boolean) } : {}),
        ...(c.disabled === true ? { disabled: true } : {}), ...(c.saves === true ? { saves: true } : {}) }];
    }) } : {}),
  };
}
const pages = new Map<symbol, () => VoicePageContext | undefined>(), listeners = new Set<() => void>();
export function notifyVoicePageContextChanged() { listeners.forEach(listener => listener()); }
export function registerVoicePageContext(read: () => VoicePageContext | undefined) {
  const key = Symbol(); pages.set(key, read); notifyVoicePageContextChanged();
  return () => { pages.delete(key); notifyVoicePageContextChanged(); };
}
export function readVoicePageContext(path: string) {
  const normalize = (value: string) => value.replace(/^\/mobile(?=\/|$)/, "").replace(/\/\([^/]+\)/g, "").split(/[?#]/)[0].replace(/\/$/, "").replace(/^\/gate-history$/, "/gate/history").replace(/^\/gate-map$/, "/gate/map").replace(/^\/shift-notes$/, "/gate/shift-notes").replace(/^\/change-over$/, "/gate/change-over");
  const current = [...pages.values()].map(read => read()).filter((page): page is VoicePageContext => Boolean(page && normalize(page.path) === normalize(path)));
  if (!current.length) return undefined;
  const merged = Object.assign({}, ...current) as VoicePageContext;
  const sections = new Map(current.flatMap(page => page.sections ?? []).map(section => [section.id, section]));
  const dialogPage = current.filter(page => page.activity?.kind === "dialog").at(-1);
  const controls = (dialogPage ? [dialogPage] : current).flatMap(page => page.pageControls ?? []);
  const counts = new Map<string, number>();
  for (const control of controls) counts.set(control.id, (counts.get(control.id) ?? 0) + 1);
  if (sections.size) merged.sections = [...sections.values()];
  if (controls.length) {
    const offered = new Map<string, VoicePageControl>();
    for (const control of controls) {
      const id = (counts.get(control.id) ?? 0) > 1 && control.section ? `${control.section}:${control.id}` : control.id;
      const prior = offered.get(id);
      offered.set(id, { ...control, id, ...(prior?.options || control.options ? { options: [...new Set([...(prior?.options ?? []), ...(control.options ?? [])])] } : {}) });
    }
    merged.pageControls = [...offered.values()];
  }
  const dialog = current.map(page => page.activity).filter(activity => activity?.kind === "dialog").at(-1);
  if (dialog) merged.activity = dialog;
  return merged;
}
export function subscribeVoicePageContext(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
