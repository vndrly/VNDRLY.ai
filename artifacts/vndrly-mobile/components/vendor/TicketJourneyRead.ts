import { apiFetchRaw } from "@/lib/api";
export class JourneyReadError extends Error {
  constructor(readonly status: number) {
    super("Unable to load ticket journey");
  }
}
export const journeyAccessDenied = (error: unknown) =>
  error instanceof JourneyReadError &&
  (error.status === 401 || error.status === 403);
export async function readJourney<T>(
  path: string,
  signal: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, 10000);
  try {
    const response = await apiFetchRaw(`/api${path}`, {
      signal: controller.signal,
    });
    if (!response.ok) throw new JourneyReadError(response.status);
    return response.json();
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}
