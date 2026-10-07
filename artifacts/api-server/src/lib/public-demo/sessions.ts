import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type DemoPersona = "vendor" | "partner";
export type DemoSession = {
  id: string; workspaceId: string; persona: DemoPersona;
  createdAt: number; lastSeenAt: number; expiresAt: number; revokedAt: number | null;
};
export interface DemoSessionStore {
  create(session: DemoSession): Promise<void>;
  /** Must atomically check revocation and expiry before updating lastSeenAt. */
  touch(id: string, now: number, idleMs: number): Promise<DemoSession | null>;
  revoke(id: string, now: number): Promise<void>;
}

/** Session authority only: provisioning and route authorization must bind the workspace server-side. */
export function createDemoSessionAuthority(options: {
  secret: string; store: DemoSessionStore; now?: () => number;
  absoluteMs?: number; idleMs?: number;
}) {
  if (Buffer.byteLength(options.secret) < 32) throw new Error("A dedicated demo signing secret is required");
  const now = options.now ?? Date.now;
  const absoluteMs = options.absoluteMs ?? 2 * 60 * 60 * 1000;
  const idleMs = options.idleMs ?? 30 * 60 * 1000;
  if (!Number.isSafeInteger(absoluteMs) || !Number.isSafeInteger(idleMs) || absoluteMs <= 0 || idleMs <= 0 || idleMs > absoluteMs) throw new Error("Invalid demo expiry policy");
  const sign = (id: string) => createHmac("sha256", options.secret).update(`public-demo-session:v1:${id}`).digest();
  async function authenticate(token: string): Promise<DemoSession | null> {
    if (token.length > 180) return null;
    const match = /^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/.exec(token);
    if (!match) return null;
    const supplied = Buffer.from(match[2], "base64url");
    const expected = sign(match[1]);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    return options.store.touch(match[1], now(), idleMs);
  }
  return {
    async issue(workspaceId: string, persona: DemoPersona) {
      if (!workspaceId || workspaceId.length > 160 || !["vendor", "partner"].includes(persona)) throw new Error("Invalid server-owned demo identity");
      const timestamp = now();
      const session: DemoSession = { id: randomBytes(32).toString("base64url"), workspaceId, persona, createdAt: timestamp, lastSeenAt: timestamp, expiresAt: timestamp + absoluteMs, revokedAt: null };
      await options.store.create(session);
      return { token: `${session.id}.${sign(session.id).toString("base64url")}`, expiresAt: session.expiresAt };
    },
    authenticate,
    async end(token: string) {
      const session = await authenticate(token);
      if (session) await options.store.revoke(session.id, now());
    },
  };
}
