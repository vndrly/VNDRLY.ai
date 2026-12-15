import { afterEach, describe, expect, it } from "vitest";
import { liveKitCallToken, liveKitMeetingVideoToken } from "./livekit-call";

const callId = "8b6d6c3e-0c1a-4f0e-9a1b-2c3d4e5f6071";

describe("liveKitCallToken", () => {
  afterEach(() => {
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
  });

  it("refuses when the server is not configured", async () => {
    await expect(liveKitCallToken(42, callId)).rejects.toThrow("livekit.unconfigured");
  });

  it("signs a token for that call room and that user", async () => {
    process.env.LIVEKIT_URL = "wss://vndrly.ai/livekit";
    process.env.LIVEKIT_API_KEY = "vndrlytestkey";
    process.env.LIVEKIT_API_SECRET = "0123456789abcdef0123456789abcdef";
    const creds = await liveKitCallToken(42, callId);
    expect(creds.url).toBe("wss://vndrly.ai/livekit");
    const payload = JSON.parse(Buffer.from(creds.token.split(".")[1], "base64url").toString());
    expect(payload.sub).toBe("user-42");
    expect(payload.video).toMatchObject({
      room: `call-${callId}`,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
    });
  });
  it("isolates meeting cameras from call rooms and forbids publishing microphone audio", async () => {
    process.env.LIVEKIT_URL = "wss://vndrly.ai/livekit";
    process.env.LIVEKIT_API_KEY = "vndrlytestkey";
    process.env.LIVEKIT_API_SECRET = "0123456789abcdef0123456789abcdef";
    const credentials = await liveKitMeetingVideoToken(42, callId);
    const payload = JSON.parse(Buffer.from(credentials.token.split(".")[1], "base64url").toString());
    expect(payload.sub).toBe("user-42");
    expect(payload.video).toMatchObject({ room: `meeting-video-${callId}`, roomJoin: true, canPublishSources: ["camera"] });
    expect(payload.exp - payload.nbf).toBeLessThanOrEqual(300);
  });
});
