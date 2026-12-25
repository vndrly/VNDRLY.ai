import { afterEach, beforeEach, expect, it, vi } from "vitest";

beforeEach(() => { vi.resetModules(); localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

it("starts one fresh credentialed request before the application mounts and consumes it once", async () => {
  const response = new Response("{}", { status: 200 });
  const fetcher = vi.fn<typeof fetch>(async () => response);
  vi.stubGlobal("fetch", fetcher);
  const startup = await import("./session-startup");
  startup.startInitialSessionRequest();
  startup.startInitialSessionRequest();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0]?.[1]).toEqual(expect.objectContaining({ credentials: "include", cache: "no-store" }));
  expect(await startup.requestSession(new AbortController().signal)).toBe(response);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await startup.requestSession(new AbortController().signal);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("does not begin verification while a sign-out is owed", async () => {
  localStorage.setItem("vndrly.auth.sign-out-owed", "1");
  const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  const startup = await import("./session-startup");
  startup.startInitialSessionRequest();
  expect(fetcher).not.toHaveBeenCalled();
});

it("discards a response started before a session change", async () => {
  const before = new Response('{"userId":1}');
  const after = new Response('{"userId":2}');
  const fetcher = vi.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(after);
  vi.stubGlobal("fetch", fetcher);
  const startup = await import("./session-startup");
  startup.startInitialSessionRequest();
  const initialSignal = fetcher.mock.calls[0][1].signal;
  startup.oweSignOut(false);
  expect(initialSignal.aborted).toBe(true);
  expect(await startup.requestSession(new AbortController().signal)).toBe(after);
});

it("keeps the existing verification cancellation attached to the early request", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  const startup = await import("./session-startup");
  startup.startInitialSessionRequest();
  const initialSignal = fetcher.mock.calls[0]![1]!.signal!;
  const controller = new AbortController();
  const response = startup.requestSession(controller.signal);
  controller.abort();
  expect(initialSignal.aborted).toBe(true);
  await response;
});
