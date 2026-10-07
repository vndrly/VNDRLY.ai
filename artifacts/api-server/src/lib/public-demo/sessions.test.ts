import { describe, expect, it } from "vitest";
import { createDemoSessionAuthority, type DemoSession, type DemoSessionStore } from "./sessions";

function fixture() {
  let time = 1000;
  const rows = new Map<string, DemoSession>();
  const store: DemoSessionStore = {
    async create(row) { rows.set(row.id, structuredClone(row)); },
    async touch(id, now, idleMs) {
      const row = rows.get(id);
      if (!row || row.revokedAt !== null || now >= row.expiresAt || now - row.lastSeenAt >= idleMs) return null;
      row.lastSeenAt = now;
      return structuredClone(row);
    },
    async revoke(id, now) { const row = rows.get(id); if (row) row.revokedAt = now; },
  };
  const authority = createDemoSessionAuthority({ secret: "a".repeat(32), store, now: () => time, absoluteMs: 100, idleMs: 30 });
  return { authority, store, setTime: (value: number) => { time = value; } };
}

describe("public demo session authority", () => {
  it("binds independent visitors to server-owned workspace and persona", async () => {
    const { authority } = fixture();
    const first = await authority.issue("workspace-one", "vendor");
    const second = await authority.issue("workspace-two", "partner");
    expect(first.token).not.toBe(second.token);
    expect(await authority.authenticate(first.token)).toMatchObject({ workspaceId: "workspace-one", persona: "vendor" });
    expect(await authority.authenticate(second.token)).toMatchObject({ workspaceId: "workspace-two", persona: "partner" });
    expect(first.token).not.toContain("workspace-one");
  });
  it("rejects forged tokens and tokens from another authority", async () => {
    const { authority, store } = fixture();
    const { token } = await authority.issue("one", "vendor");
    expect(await authority.authenticate(token.slice(0, 44) + "x".repeat(43))).toBeNull();
    const foreign = createDemoSessionAuthority({ secret: "b".repeat(32), store });
    expect(await foreign.authenticate(token)).toBeNull();
    expect(await authority.authenticate("partner:admin")).toBeNull();
  });
  it("expires idle access without relying on browser closure", async () => {
    const { authority, setTime } = fixture();
    const { token } = await authority.issue("one", "vendor");
    setTime(1030);
    expect(await authority.authenticate(token)).toBeNull();
  });
  it("does not extend the absolute deadline through activity", async () => {
    const { authority, setTime } = fixture();
    const { token } = await authority.issue("one", "vendor");
    for (const time of [1020, 1040, 1060, 1080]) { setTime(time); expect(await authority.authenticate(token)).not.toBeNull(); }
    setTime(1100);
    expect(await authority.authenticate(token)).toBeNull();
  });
  it("revokes only the ended visitor", async () => {
    const { authority } = fixture();
    const first = await authority.issue("one", "vendor");
    const second = await authority.issue("two", "partner");
    await authority.end(first.token);
    expect(await authority.authenticate(first.token)).toBeNull();
    expect(await authority.authenticate(second.token)).not.toBeNull();
  });
});
