import { workHubItemDestination } from "@workspace/api-client-react/work-hub-destinations";
import { withRequestDeadline } from "./request-deadline";
import { trainingProgressMethod } from "./training-progress-experiment";
export type WorkHubOwner = { type: "vendor" | "partner"; id: number };
export type WorkHubUser = {
  role: string;
  vendorId: number | null;
  partnerId: number | null;
  membershipRole?: string | null;
  activeMembershipId?: number | null;
  availableMemberships?: Array<{ id: number; role: string }>;
  vendorRole?: string | null;
};

type WorkHubCrypto = {
  randomUUID?: () => string;
  getRandomValues?: (bytes: Uint8Array) => Uint8Array;
};

export function createWorkHubOperationId(
  cryptoApi: WorkHubCrypto | undefined = globalThis.crypto,
): string {
  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === "function") {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

export function canManageWorkHubChannels(
  user: WorkHubUser | null | undefined,
): boolean {
  const activeMembershipRole = user?.availableMemberships?.find(
    (membership) => membership.id === user.activeMembershipId,
  )?.role;
  return Boolean(
    user &&
    (user.role === "admin" ||
      user.membershipRole === "admin" ||
      activeMembershipRole === "admin"),
  );
}

export const isWorkHubAdmin = canManageWorkHubChannels;

export function canCreateWorkHubChannels(
  user: WorkHubUser | null | undefined,
): boolean {
  return canManageWorkHubChannels(user) ||
    user?.vendorRole === "office" ||
    user?.vendorRole === "both";
}

export function canModerateWorkHubMessages(
  user: WorkHubUser | null | undefined,
): boolean {
  const activeMembershipRole = user?.availableMemberships?.find(
    (membership) => membership.id === user.activeMembershipId,
  )?.role;
  return Boolean(
    user &&
    (user.role === "admin" ||
      user.membershipRole === "admin" ||
      activeMembershipRole === "admin"),
  );
}

export function isWorkHubScheduler(
  user: WorkHubUser | null | undefined,
): boolean {
  return isWorkHubAdmin(user) || user?.vendorRole === "gate_supervisor";
}

export function ownerForUser(
  user: WorkHubUser | null | undefined,
): WorkHubOwner | null {
  if (!user) return null;
  if (user.partnerId) return { type: "partner", id: user.partnerId };
  if (user.vendorId) return { type: "vendor", id: user.vendorId };
  return null;
}

export function commandEnvelope<T>(
  owner: WorkHubOwner,
  payload: T,
  operationId = createWorkHubOperationId(),
  expectedVersion?: number,
  context: {
    kind:
      | "organization"
      | "ticket"
      | "site"
      | "crew"
      | "gate"
      | "project"
      | "channel"
      | "meeting";
    id: number | string;
  } = {
    kind: "organization",
    id: owner.id,
  },
) {
  return {
    operationId,
    owner,
    context,
    expectedVersion: expectedVersion ?? null,
    payloadVersion: 1 as const,
    payload,
  };
}

const WORK_HUB_READ_TIMEOUT_MESSAGE = "VNDRLY did not respond in time. Refresh to read the latest records.";

export function isWorkHubReadTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "RequestTimeoutError" && error.message === WORK_HUB_READ_TIMEOUT_MESSAGE;
}

export async function workHubRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const experiment = trainingProgressMethod();
  const experimentHeaders: Record<string, string> = experiment && ["baseline", "server", "render", "cache"].includes(experiment)
    ? { "x-vndrly-progress-method": experiment } : {};
  return withRequestDeadline(async signal => {
  // Local event streams can occupy the preview's HTTP/1 slots. Directory reads
  // use the existing API listener and its normal session authorization.
  const localDirectoryRead = path.split("?")[0] === "/people" && (!init?.method || init.method.toUpperCase() === "GET")
    && typeof window !== "undefined" && window.location.origin === "http://localhost:5173";
  const response = await fetch(`${localDirectoryRead ? "http://localhost:8080" : ""}/api/work-hub${path}`, {
    credentials: "include",
    ...init,
    headers: { "Content-Type": "application/json", ...experimentHeaders, ...init?.headers },
    signal,
  });
  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new Event("vndrly:authentication-required"));
    }
    const body = await response.json().catch(() => null);
    throw Object.assign(new Error(
      (typeof body?.error === "string" ? body.error : body?.error?.message) ??
        body?.message ??
        `Request failed (${response.status})`,
      ),{status:response.status});
  }
  return response.json();
  }, { signal: init?.signal, timeoutMs: 30_000, timeoutMessage:
    !init?.method || ["GET", "HEAD"].includes(init.method.toUpperCase())
      ? WORK_HUB_READ_TIMEOUT_MESSAGE
      : "VNDRLY did not confirm this change in time. Its result is unverified; check the saved record before submitting again." });
}

export type WorkHubSearchResponse<T> = { results: T[]; cappedSources: string[]; nextCursor: string | null };
export function normalizeWorkHubSearchResponse<T>(value: T[] | WorkHubSearchResponse<T>): WorkHubSearchResponse<T> {
  return Array.isArray(value) ? { results: value, cappedSources: [], nextCursor: null } : value;
}

export function workHubModulePath(subjectType: string, subjectId: string) {
  return workHubItemDestination(subjectType, subjectId)?.webPath ?? "/work-hub/search";
}
