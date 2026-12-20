import { afterEach, describe, it, expect, vi } from "vitest";
const fetcher = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ apiFetchRaw: fetcher }));
import {
  readJourney,
  JourneyReadError,
  journeyAccessDenied,
} from "./TicketJourneyRead";
afterEach(() => {
  vi.useRealTimers();
  fetcher.mockReset();
});
describe("journey reads", () => {
  it("keeps the original endpoint and explicit auth-denied status", async () => {
    fetcher.mockResolvedValue({ ok: false, status: 403 });
    await expect(
      readJourney("/dashboard/ticket-journeys", new AbortController().signal),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetcher.mock.calls[0][0]).toBe("/api/dashboard/ticket-journeys");
    expect(journeyAccessDenied(new JourneyReadError(403))).toBe(true);
    expect(journeyAccessDenied(new JourneyReadError(500))).toBe(false);
  });
  it("aborts reads at the original ten-second deadline", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    fetcher.mockImplementation((_path, options) => {
      signal = options.signal;
      return new Promise((_resolve, reject) =>
        signal!.addEventListener("abort", () => reject(Error("aborted")), {
          once: true,
        }),
      );
    });
    const promise = readJourney(
      "/dashboard/ticket-journeys/8",
      new AbortController().signal,
    );
    const check = expect(promise).rejects.toThrow("aborted");
    expect(signal!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(10000);
    await check;
    expect(signal!.aborted).toBe(true);
  });
  it("propagates query cancellation before the timeout", async () => {
    const controller = new AbortController();
    let signal: AbortSignal | undefined;
    fetcher.mockImplementation((_path, options) => {
      signal = options.signal;
      return new Promise((_resolve, reject) =>
        signal!.addEventListener("abort", () => reject(Error("cancelled")), {
          once: true,
        }),
      );
    });
    const promise = readJourney(
      "/dashboard/ticket-journeys",
      controller.signal,
    );
    const check = expect(promise).rejects.toThrow("cancelled");
    controller.abort();
    await check;
    expect(signal!.aborted).toBe(true);
  });
});
