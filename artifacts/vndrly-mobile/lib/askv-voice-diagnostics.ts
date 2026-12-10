/** Provider identifiers only; messages can contain speech or credentials. */
export type VoiceDiagnostic = {
  code: string; type: string; eventId?: string; transportState: string; phase: string;
};
const identifier = (value: unknown) => typeof value === "string" && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value) ? value : undefined;
export function voiceDiagnostic(failure: unknown, transportState: unknown, phase: string): VoiceDiagnostic {
  let current = failure, code: string | undefined, type: string | undefined, eventId: string | undefined;
  for (let depth = 0; depth < 6 && current && typeof current === "object"; depth++) {
    const error = current as Record<string, unknown>;
    code = identifier(error.code) ?? code;
    type = identifier(error.type) ?? identifier(error.name) ?? type;
    eventId = identifier(error.event_id) ?? eventId;
    current = error.error;
  }
  return { code: code ?? "unknown", type: type ?? "unknown", ...(eventId ? { eventId } : {}),
    transportState: ["connected", "connecting", "disconnected", "disconnecting"].includes(String(transportState)) ? String(transportState) : "unknown", phase };
}
export function isVoiceCleanupError(code: string): boolean {
  // Empty manual capture is handled against its exact event id by the transport listener.
  return code === "response_cancel_not_active" || code === "item_delete_invalid_item_id" || code === "input_audio_buffer_commit_empty";
}
