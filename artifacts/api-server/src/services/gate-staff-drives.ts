import { metersBetween, type WorkLocation } from "./gate-post-policy";

export type GateStaffMotion = { state: "moving" | "stopped"; speedMps: number; capturedAt: string; stoppedSince?: string };
export type GateStaffDrive = { startedAt: string; endedAt: string | null; coordinates: Array<[number, number]> };

const maxGapMs = 180_000;
const driveSpeedMps = 0.5;
const capturedTime = (fix: WorkLocation) => Date.parse(fix.capturedAt);

function usableFix(fix: WorkLocation) {
  return Number.isFinite(capturedTime(fix)) && Number.isFinite(fix.accuracy) && fix.accuracy >= 0 && fix.accuracy <= 50 &&
    Number.isFinite(fix.latitude) && Number.isFinite(fix.longitude) && Math.abs(fix.latitude) <= 90 && Math.abs(fix.longitude) <= 180;
}

export function gateStaffMotion(fix: WorkLocation, previous?: WorkLocation): GateStaffMotion | null {
  if (!usableFix(fix)) return null;
  const result = (speedMps: number): GateStaffMotion => ({
    state: speedMps <= 0.5 ? "stopped" : "moving",
    speedMps,
    capturedAt: fix.capturedAt,
  });
  if (fix.speedMps !== undefined && Number.isFinite(fix.speedMps) && fix.speedMps >= 0 && fix.speedMps <= 70) {
    return result(fix.speedMps <= 0.5 ? 0 : fix.speedMps);
  }
  if (!previous || !usableFix(previous)) return null;
  const elapsed = capturedTime(fix) - capturedTime(previous);
  if (elapsed < 5_000 || elapsed > maxGapMs) return null;
  const distance = metersBetween(fix, previous);
  const uncertainty = fix.accuracy + previous.accuracy;
  if (elapsed >= 15_000 && Math.max(fix.accuracy, previous.accuracy) <= 15 && distance <= Math.max(5, uncertainty)) return result(0);
  if (distance <= Math.max(10, 2 * uncertainty)) return null;
  const speed = distance / (elapsed / 1000);
  return speed > 0.5 && speed <= 70 ? result(speed) : null;
}

export function latestGateStaffMotion(fixes: WorkLocation[]) {
  const [latest, ...earlier] = fixes;
  if (!latest) return null;
  const previous = earlier.find(fix => capturedTime(latest) - capturedTime(fix) >= 5_000);
  const motion = gateStaffMotion(latest, previous);
  if (motion?.state !== "stopped" || latest.accuracy > 15) return motion;
  let last = latest;
  for (const fix of earlier) {
    const gap = capturedTime(last) - capturedTime(fix);
    if (gap < 5_000) continue;
    if (gap > maxGapMs || fix.accuracy > 15 || !usableFix(fix) ||
      (fix.speedMps !== undefined && fix.speedMps > 0.5) ||
      metersBetween(fix, latest) > Math.max(5, fix.accuracy + latest.accuracy)) break;
    last = fix;
  }
  if (capturedTime(latest) - capturedTime(last) >= 60_000) motion.stoppedSince = last.capturedAt;
  return motion;
}

export function gateStaffDrives(fixes: WorkLocation[], now: Date): GateStaffDrive[] {
  const ordered = fixes.filter(usableFix).sort((a, b) => capturedTime(a) - capturedTime(b));
  const drives: GateStaffDrive[] = [];
  let previous: WorkLocation | undefined;
  let drive: GateStaffDrive | undefined;
  let lastMotionFix: WorkLocation | undefined;
  let slowSince: WorkLocation | undefined;
  const finish = () => {
    if (drive && lastMotionFix) {
      drive.endedAt = lastMotionFix.capturedAt;
      drives.push(drive);
    }
    drive = lastMotionFix = slowSince = undefined;
  };
  for (const fix of ordered) {
    if (!previous) { previous = fix; continue; }
    const gap = capturedTime(fix) - capturedTime(previous);
    if (gap > maxGapMs) { finish(); previous = fix; continue; }
    if (gap < 5_000) continue;
    if (metersBetween(fix, previous) / (gap / 1000) > 70) { finish(); previous = fix; continue; }
    const motion = gateStaffMotion(fix, previous);
    if (motion && motion.speedMps >= driveSpeedMps) {
      if (!drive) drive = { startedAt: previous.capturedAt, endedAt: null, coordinates: [[previous.latitude, previous.longitude]] };
      drive.coordinates.push([fix.latitude, fix.longitude]);
      lastMotionFix = fix;
      slowSince = undefined;
    } else if (drive && motion) {
      slowSince ??= fix;
      if (capturedTime(fix) - capturedTime(slowSince) >= 60_000) finish();
    }
    if (drive && lastMotionFix && capturedTime(fix) - capturedTime(lastMotionFix) > maxGapMs) finish();
    previous = fix;
  }
  if (drive && lastMotionFix) {
    if (now.getTime() - capturedTime(lastMotionFix) > maxGapMs) finish();
    else drives.push(drive);
  }
  return drives.reverse();
}
