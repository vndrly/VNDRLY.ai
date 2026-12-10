import { expect, it } from "vitest";
import { voiceDiagnostic, isVoiceCleanupError } from "../askv-voice-diagnostics";
it("extracts nested service codes and event ids without recording error prose", () => {
  const diagnostic = voiceDiagnostic({ type: "error", error: { event_id: "evt_123", error: {
    code: "rate_limit_exceeded", type: "server_error", message: "private visitor details",
  } } }, "connected", "sdk");
  expect(diagnostic).toEqual({ code: "rate_limit_exceeded", type: "server_error", eventId: "evt_123", transportState: "connected", phase: "sdk" });
  expect(JSON.stringify(diagnostic)).not.toContain("private");
  expect(voiceDiagnostic(new Error("secret"), undefined, "sdk")).toMatchObject({ code: "unknown", type: "Error", transportState: "unknown" });
  expect(voiceDiagnostic({ code: "private speech", event_id: "a".repeat(161) }, "connected", "sdk")).toEqual({ code: "unknown", type: "unknown", transportState: "connected", phase: "sdk" });
});
it("only exempts harmless cleanup errors from recovery", () => {
  expect(isVoiceCleanupError("response_cancel_not_active")).toBe(true);
  expect(isVoiceCleanupError("item_delete_invalid_item_id")).toBe(true);
  expect(isVoiceCleanupError("conversation_already_has_active_response")).toBe(false);
  expect(isVoiceCleanupError("")).toBe(false);
});
