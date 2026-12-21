/** Only fresh, routed GPS estimates drive notices; these never admit a vehicle. */
export function fastPassNoticeWindow(minutes: number | null | undefined): 10 | 30 | null {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0 || minutes > 30) return null;
  return minutes <= 10 ? 10 : 30;
}
export function fastPassNoticeKey(tripId: string, window: 10 | 30) { return `fast-pass:${tripId}:${window}`; }
