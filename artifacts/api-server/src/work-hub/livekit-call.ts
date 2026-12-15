import { AccessToken, TrackSource } from "livekit-server-sdk";

export function liveKitCallConfig() {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) return null;
  return { url, apiKey, apiSecret };
}

/** Camera-only room; meeting audio and moderation retain their existing transport. */
export async function liveKitMeetingVideoToken(userId: number, occurrenceId: string) {
  const config = liveKitCallConfig();
  if (!config) throw new Error("livekit.unconfigured");
  const token = new AccessToken(config.apiKey, config.apiSecret, { identity: `user-${userId}`, ttl: "5m" });
  token.addGrant({ roomJoin: true, room: `meeting-video-${occurrenceId}`, canPublish: true, canSubscribe: true, canPublishSources: [TrackSource.CAMERA] });
  return { url: config.url, token: await token.toJwt() };
}

/** A short-lived pass for the two people on this call. The room name is the call. */
export async function liveKitCallToken(userId: number, callId: string) {
  const config = liveKitCallConfig();
  if (!config) throw new Error("livekit.unconfigured");
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: `user-${userId}`,
    ttl: "4h",
  });
  token.addGrant({
    roomJoin: true,
    room: `call-${callId}`,
    canPublish: true,
    canSubscribe: true,
  });
  return { url: config.url, token: await token.toJwt() };
}
