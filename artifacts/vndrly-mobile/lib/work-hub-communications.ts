import type { CommunicationsCardRow } from "@/components/work-hub/HomeCommunicationsCard";

type Row = Omit<CommunicationsCardRow, "items" | "onPress" | "onViewAll"> & {
  href?: string;
  items?: readonly { key: string; title: string; href: string }[];
};
type Rect = { left: number; top: number; width: number; height: number };
export type CommunicationsSlot = {
  channel: string;
  rect?: Rect;
  data?: { title: string; subtitle: string; rows: readonly Row[] };
};

const sections = ["polls", "channels", "chats", "calls", "meetings", "notifications", "emails"];
const isLink = (value: unknown): value is string => typeof value === "string" && value.startsWith("/work-hub/chat?");

export function updateCommunicationsSlot(prior: CommunicationsSlot | undefined, message: Record<string, unknown>, channel: string): CommunicationsSlot | undefined {
  if (message.channel !== channel) return prior;
  const current = prior?.channel === channel ? prior : { channel };
  if (message.type === "work-hub-communications-layout") {
    if (message.rect === null) return { ...current, rect: undefined };
    const rect = message.rect as Rect | undefined;
    return rect && [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0
      ? { ...current, rect } : prior;
  }
  if (message.type !== "work-hub-communications-data" || typeof message.title !== "string" ||
      typeof message.subtitle !== "string" || !Array.isArray(message.rows) || message.rows.length < sections.length) return prior;
  const rows = message.rows as Row[];
  if (!rows.every((row, index) => row && typeof row.label === "string" && typeof row.value === "string" &&
    (index < sections.length ? row.key === sections[index] && !row.provider &&
      (row.href === undefined || isLink(row.href)) && (row.viewAll === undefined || typeof row.viewAll === "string") &&
      (row.empty === undefined || typeof row.empty === "string") &&
      (row.items === undefined || Array.isArray(row.items) && row.items.every(item => item && typeof item.key === "string" && typeof item.title === "string" && isLink(item.href)))
    : typeof row.key === "string" && row.key.startsWith("email:") && (row.provider === "gmail" || row.provider === "outlook") && isLink(row.href)))) return prior;
  return { ...current, data: { title: message.title, subtitle: message.subtitle, rows } };
}
