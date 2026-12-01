import type { TodayKey } from "@/components/work-hub/HomeTodayCard";

type TodayRect = { left: number; top: number; width: number; height: number; inset: number };
type TodayData = {
  title: string;
  subtitle: string;
  rows: readonly { key: TodayKey; label: string; value: string; warning?: string; empty?: string; items: readonly { key: string | number; title: string; href?: string }[] }[];
};
export type TodaySlot = { channel: string; rect?: TodayRect; data?: TodayData };
const keys = ["calendar", "work", "attention", "safety", "tasks"];
const optionalText = (value: unknown) => value === undefined || typeof value === "string";

export function updateTodaySlot(prior: TodaySlot | undefined, message: Record<string, unknown>, channel: string): TodaySlot | undefined {
  if (message.channel !== channel) return prior;
  const current = prior?.channel === channel ? prior : { channel };
  if (message.type === "work-hub-today-layout") {
    if (message.rect === null) return { ...current, rect: undefined };
    const rect = message.rect as TodayRect | undefined;
    if (!rect || ![rect.left, rect.top, rect.width, rect.height, rect.inset].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0 || ![0, 30].includes(rect.inset)) return prior;
    return { ...current, rect };
  }
  if (message.type !== "work-hub-today-data" || typeof message.title !== "string" || typeof message.subtitle !== "string" || !Array.isArray(message.rows) || message.rows.length !== keys.length) return prior;
  const rows = message.rows as TodayData["rows"];
  if (!rows.every((row, index) => row && row.key === keys[index] && typeof row.label === "string" && typeof row.value === "string" && optionalText(row.warning) && optionalText(row.empty) &&
    Array.isArray(row.items) && row.items.every(item => item && (typeof item.key === "number" || typeof item.key === "string") && typeof item.title === "string" && optionalText(item.href)))) return prior;
  return { ...current, data: { title: message.title, subtitle: message.subtitle, rows } };
}
