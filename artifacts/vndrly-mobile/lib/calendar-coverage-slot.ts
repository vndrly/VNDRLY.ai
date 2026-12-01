type Slot = { channel: string; left: number; top: number; width: number; height: number; compact: boolean };

export function updateCalendarCoverageSlot(prior: Slot | undefined, message: Record<string, unknown>, channel: string): Slot | undefined {
  if (message.channel !== channel) return prior;
  if (message.rect === null) return undefined;
  const rect = message.rect as { left?: unknown; top?: unknown; width?: unknown; height?: unknown; inset?: unknown } | undefined;
  if (!rect || typeof rect.left !== "number" || typeof rect.top !== "number" || typeof rect.width !== "number" ||
      typeof rect.height !== "number" || ![rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) ||
      rect.width <= 0 || rect.height <= 0) return prior;
  return { channel, left: rect.left, top: rect.top, width: rect.width, height: rect.height, compact: rect.inset === 30 };
}

export type CalendarCoverageSlot = ReturnType<typeof updateCalendarCoverageSlot>;
