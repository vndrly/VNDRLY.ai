import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
const native = vi.hoisted(() => ({ fetch: vi.fn(), current: true }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo/fetch", () => ({ fetch: native.fetch }));
vi.mock("@/lib/api", () => ({ getApiBase: () => "https://vndrly.ai" }));
vi.mock("@/lib/auth", () => ({ captureAuthScope: () => ({ generation: 1 }), getToken: async () => "test-session", isAuthScopeCurrent: () => native.current }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: 7 }, activeMembershipId: 3 }) }));
import { readTicketEvent, useTicketLiveConnectionStatus } from "./TicketLive";
afterEach(() => { cleanup(); vi.useRealTimers(); native.fetch.mockReset(); native.current = true; });
describe("native existing ticket SSE transport", () => {
  it("parses CRLF, multiline data, resume IDs and retry without treating comments as events", () => {
    expect(readTicketEvent(":heartbeat")).toBeNull();
    expect(readTicketEvent("id: 42\r\nevent: location.ping\r\ndata: first\r\ndata: second\r\nretry: 1800")).toEqual({ event: "location.ping", data: "first\nsecond", id: "42", retry: 1800 });
    expect(readTicketEvent("id: bad\0id\ndata: {}\nretry: invalid")).toEqual({ event: "message", data: "{}" });
  });
  it("uses original endpoint/auth, reassembles chunks, recovers gaps, and cancels on unmount", async () => {
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const cancelled = vi.fn(), onGap = vi.fn(), onEvent = vi.fn();
    native.fetch.mockResolvedValue({ ok: true, body: new ReadableStream<Uint8Array>({ start(controller) { stream = controller; }, cancel: cancelled }) });
    function Status() { const status = useTicketLiveConnectionStatus({ url: "/api/live-locations/events?vendorId=7", helloEventName: "location.hello", onHelloWithGap: onGap, onEvent }); return <div>{status}</div>; }
    const page = render(<Status />);
    await screen.findByText("live");
    expect(native.fetch.mock.calls[0][0]).toBe("https://vndrly.ai/api/live-locations/events?vendorId=7");
    expect(native.fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer test-session");
    const encode = new TextEncoder();
    await act(async () => { stream.enqueue(encode.encode('id: 8\nevent: location.hello\ndata: {"gap":')); stream.enqueue(encode.encode('true}\n\n')); });
    await waitFor(() => expect(onGap).toHaveBeenCalledOnce());
    expect(onEvent).toHaveBeenCalledWith({ id: "8", event: "location.hello", data: '{"gap":true}' });
    const signal = native.fetch.mock.calls[0][1].signal as AbortSignal;
    page.unmount();
    expect(signal.aborted).toBe(true);
    expect(cancelled).toHaveBeenCalledOnce();
  });
});
