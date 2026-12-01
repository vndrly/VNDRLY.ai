type Rect = { x: number; y: number; width: number; height: number };
export const projectedWorkHubCards = ["shifts", "tasks", "certificates", "calendar"] as const;
export type ProjectedWorkHubCard = typeof projectedWorkHubCards[number];
export type CardLayer = Rect & (
  | { kind: "icon"; xml: string; rotated: boolean }
  | { kind: "image"; src: string; alt?: string }
  | { kind: "surface"; background: string; border: string; bottomColor: string; top: number; bottom: number; sides: number; radius: number }
  | { kind: "text"; label: string; heading?: boolean; color: string; fontSize: number; lineHeight: number; weight: number; underline?: boolean; opacity?: number }
  | { kind: "sphere"; id: number; label: string; direction: "left" | "right"; size: number }
  | { kind: "control"; role?: "button" | "switch" | "link"; id: number; label: string; expanded?: boolean; selected?: boolean; checked?: boolean; disabled: boolean }
  | { kind: "field"; id: number; label: string; value: string; placeholder?: string; disabled: boolean; options?: { value: string; label: string; disabled?: boolean }[] }
  | { kind: "scroll"; contentHeight: number; layers: CardLayer[] }
);
export type WorkHubCardView = { rect: Rect; title: string; layers: CardLayer[]; modal: boolean; revision: number };
export type WorkHubCardSlot = { channel: string; view: WorkHubCardView };
export type WorkHubCardSlots = Partial<Record<ProjectedWorkHubCard, WorkHubCardSlot>>;

export function updateWorkHubCardSlot(prior: WorkHubCardSlot | undefined, message: Record<string, unknown>, channel: string): WorkHubCardSlot | undefined {
  if (message.channel !== channel) return prior;
  if (message.view === null) return undefined;
  const view = message.view as WorkHubCardView | undefined;
  if (!view?.rect || !Number.isSafeInteger(view.revision) || typeof view.title !== "string" || typeof view.modal !== "boolean" ||
      !Array.isArray(view.layers) || ![view.rect.x, view.rect.y, view.rect.width, view.rect.height].every(Number.isFinite) ||
      view.rect.width <= 0 || view.rect.height <= 0) return prior;
  return { channel, view };
}
