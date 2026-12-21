/** First App Store release: one Gate workspace on iPhone and iPad. */
import { certificationProgramById } from '@workspace/api-zod/certification-program-links';
export const GATE_ONLY_RELEASE = true;
export const GATE_HOME = "/(tabs)/site-security";
const pages = new Set(["fast-pass",
  "employees",
  "gate",
  "site-security",
  "gate-map",
  "gate-history",
  "handoff",
  "profile",
  "askv",
  "gate-notifications",
  "gate-notification-preferences",
  "notifications",
  "notification-preferences",
  "edit-profile",
  "location-consent",
  "compliance",
  "gate-admin",
  "equipment",
  "vendor-admin",
  "vendor-dashboard",
  "vendor-linked-page",
  "vendor-company",
  "field-employees",
  "vendor-catalog",
  "mapping",
  "tickets",
  "groups",
  "gate-staff",
  "gate-person",
  "gate-locations",
  "gate-billing",
  "billing-payroll",
  "import-export",
  "gate-services",
  "gate-documents",
  "gate-account",
  "personal-agreements",
  "gate-password",
  "gate-setup",
  "gate-companies",
  "site-gate-contractors",
  "safety-report",
  "safety-my-reports",
  "safety-event",
  "safety-score",
  "work-hub",
]);
const hubPages = new Set([
  "activity",
  "assets",
  "files",
  "files-notes",
  "implementation-exports",
  "askv",
  "profile",
  "calendar",
  "chat",
  "calls",
  "meetings",
  "meeting",
  "tasks-forms",
  "managed-crews",
  "library",
  "task",
  "my-work",
  "attention",
  "safety",
  "safety-response",
  "search",
  "site-security",
  "gate-map",
  "gate-history",
  "search-item",
  "record",
  "notification",
  "native-entry",
  "native-operations",
  "payroll-documents",
  "form",
  "campaign",
  "certifications",
  "my-assignments",
  "checklist",
  "assignment",
]);
export function isGateReleasePath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || /\\/.test(path))
    return false;
  const parts = path
    .split(/[?#]/, 1)[0]
    .split("/")
    .filter(Boolean)
    .filter((p) => p !== "(tabs)");
  if (parts.some((p) => p === "." || p === ".." || /%2f|%5c|%2e/i.test(p)))
    return false;
  if (!parts.length || parts[0] === "index") return true;
  // Explicit iOS ticket parity: retain only canonical numeric detail and its
  // existing crew-tracker drilldown. This does not enable a ticket list/editor.
  if (parts[0] === "ticket") return /^\/ticket\/[1-9]\d*(?:\/crew-tracker)?$/.test(path.split(/[?#]/,1)[0])
    && Number.isSafeInteger(Number(parts[1]));
  if (parts[0] === "tracking") return /^\/tracking\/[1-9]\d*$/.test(path.split(/[?#]/,1)[0])
    && parts.length === 2 && Number.isSafeInteger(Number(parts[1]));
  if (parts[0] === "invoice") return /^\/invoice\/[1-9]\d*$/.test(path.split(/[?#]/,1)[0])
    && parts.length === 2 && Number.isSafeInteger(Number(parts[1]));
  if (parts[0] === "admin") return parts.length === 2 && parts[1] === "tasks-crews";
  if (!pages.has(parts[0])) return false;
  if (parts[0] === "safety-event") return parts.length === 2;
  if (parts[0] !== "work-hub") return parts.length === 1;
  if (parts.length === 1) return true;
  // Assigned VNDRLY/U learning is available to Gate staff. The API still
  // enforces the active organization and individual assignment permissions.
  // This does not expose the training editor or general course administration.
  if (parts[1] === "training" || parts[1] === "course") {
    if (parts.length !== 3) return false;
    const id = parts[2];
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return true;
    return parts[1] === "course" && certificationProgramById(id.split("-")[0])?.courses.some(course => course.id === id) === true;
  }
  // Compliance links open the existing VNDRLY/U program reference.
  if (parts[1] === 'bundle')
    return parts.length === 3 && (parts[2] === "new" || !!certificationProgramById(parts[2]) || /^[0-9a-f-]{36}$/i.test(parts[2]));
  if (!hubPages.has(parts[1])) return false;
  if (parts[1] === "search-item")
    return [
      "document",
      "task",
      "meeting",
      "file",
      "announcement",
      "message",
      "note",
      "form",
      "transcript",
    ].includes(parts[2] ?? "");
  return true;
}
export function gateReleaseDestination(path: string): string {
  return isGateReleasePath(path) ? path : GATE_HOME;
}
export function gateManager(
  user:
    | {
        role?: string;
        vendorRole?: string | null;
        availableMemberships?: { id: number; role: string }[];
        activeMembershipId?: number | null;
      }
    | null
    | undefined,
) {
  return (
    user?.role === "admin" ||
    ["admin", "office", "gate_supervisor"].includes(user?.vendorRole ?? "") ||
    user?.availableMemberships?.some(
      (m) => m.id === user.activeMembershipId && m.role === "admin",
    ) === true
  );
}
