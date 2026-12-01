import { workHubRequest } from "./work-hub-client";
import { changeOverRequest } from "./change-over-api";

const paths = ["/home", "/home?workOrder=assigned"] as const;
const startupReads = new Map<string, Promise<unknown>>();
let armed: { additionalPaths: readonly string[]; warmGateSites: boolean } | undefined;
let startupGateSites: Promise<unknown> | undefined;

export function armWorkHubHomeReads(additionalPaths: readonly string[], warmGateSites: boolean) {
  armed = { additionalPaths, warmGateSites };
}

export function startArmedWorkHubHomeReads() {
  if (!armed) return;
  const { additionalPaths, warmGateSites } = armed;
  armed = undefined;
  if (warmGateSites) {
    startupGateSites = changeOverRequest("/sites");
    void startupGateSites.catch(() => undefined);
  }
  startWorkHubHomeReads(additionalPaths);
}

/** Start the same reads the iOS dashboard uses as soon as its bearer is installed. */
export function startWorkHubHomeReads(additionalPaths: readonly string[] = []) {
  for (const path of [...paths, ...additionalPaths]) {
    const request = dashboardRead(path);
    startupReads.set(path, request);
    // The dashboard owns errors and retries once it consumes the request.
    void request.catch(() => undefined);
  }
}

function dashboardRead<T>(path: string, init?: RequestInit) {
  if (path === "/tasks?dashboard=summary") return workHubRequest<T>(path, { ...init, cache: "no-store" });
  return init ? workHubRequest<T>(path, init) : workHubRequest<T>(path);
}

export function readWorkHubHome<T>(path: string, init?: RequestInit): Promise<T> {
  const request = startupReads.get(path);
  startupReads.delete(path);
  return request ? request as Promise<T> : dashboardRead<T>(path, init);
}

export function readWorkHubGateSites<T>(): Promise<T> {
  const request = startupGateSites;
  startupGateSites = undefined;
  return request ? request as Promise<T> : changeOverRequest<T>("/sites");
}
