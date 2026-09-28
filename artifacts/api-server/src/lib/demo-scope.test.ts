import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const state = vi.hoisted(() => ({
  results: [] as unknown[][],
}));

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const take = () => state.results.shift() ?? [];
  const query = () => {
    const chain: Record<string, unknown> = {};
    for (const method of ["from", "leftJoin", "where", "orderBy"]) {
      chain[method] = () => chain;
    }
    chain.limit = async () => take();
    return chain;
  };
  return { ...schema, db: { select: () => query() } };
});

import { usersTable } from "@workspace/db";
import {
  DemoSessionExpiredError,
  requireMatchingDemoWorkspace,
  resolveDemoScopeForUser,
  validateDemoSessionClaimsForUser,
  workspaceVisibilityCondition,
} from "./demo-scope";

const activeWorkspace = {
  id: "8ea0404e-7768-48bc-93f7-5a1bf8d5998f",
  audience: "apple_review" as const,
  generation: 4,
  status: "active",
  expiresAt: new Date(Date.now() + 60_000),
};

const activeSession = {
  id: "03ddcbfb-094e-4141-b247-bc2b3c78c3d1",
  status: "active",
  expiresAt: new Date(Date.now() + 60_000),
  endedAt: null,
};

beforeEach(() => {
  state.results = [];
});

describe("server-derived demo scope", () => {
  it("returns null for a production user", async () => {
    state.results = [[{ demoWorkspaceId: null }]];
    await expect(resolveDemoScopeForUser(7)).resolves.toBeNull();
    expect(state.results).toHaveLength(0);
  });

  it("resolves the stored workspace and active demo session", async () => {
    state.results = [
      [{ demoWorkspaceId: activeWorkspace.id }],
      [[activeWorkspace][0]],
      [[activeSession][0]],
    ];

    await expect(resolveDemoScopeForUser(7)).resolves.toEqual({
      workspaceId: activeWorkspace.id,
      audience: "apple_review",
      generation: 4,
      sessionId: activeSession.id,
    });
  });

  it.each([
    [{ ...activeWorkspace, status: "expired" }, activeSession],
    [{ ...activeWorkspace, expiresAt: new Date(1) }, activeSession],
    [activeWorkspace, { ...activeSession, status: "ended" }],
    [activeWorkspace, { ...activeSession, endedAt: new Date() }],
    [activeWorkspace, { ...activeSession, expiresAt: new Date(1) }],
  ])("rejects an inactive or expired workspace/session", async (workspace, session) => {
    state.results = [
      [{ demoWorkspaceId: activeWorkspace.id }],
      [workspace],
      [session],
    ];
    await expect(resolveDemoScopeForUser(7)).rejects.toBeInstanceOf(
      DemoSessionExpiredError,
    );
  });

  it("fails closed across production and demo resource ownership", () => {
    const scope = {
      workspaceId: activeWorkspace.id,
      audience: "apple_review" as const,
      generation: 4,
      sessionId: activeSession.id,
    };
    expect(() => requireMatchingDemoWorkspace(scope, activeWorkspace.id)).not.toThrow();
    expect(() => requireMatchingDemoWorkspace(scope, null)).toThrow();
    expect(() => requireMatchingDemoWorkspace(scope, crypto.randomUUID())).toThrow();
    expect(() => requireMatchingDemoWorkspace(null, null)).not.toThrow();
    expect(() => requireMatchingDemoWorkspace(null, activeWorkspace.id)).toThrow();
  });

  it("builds visibility predicates that separate production and demo rows", () => {
    const dialect = new PgDialect();
    const production = dialect.sqlToQuery(
      workspaceVisibilityCondition(usersTable.demoWorkspaceId, null).getSQL(),
    );
    const demo = dialect.sqlToQuery(
      workspaceVisibilityCondition(usersTable.demoWorkspaceId, {
        workspaceId: activeWorkspace.id,
        audience: "apple_review",
        generation: 4,
        sessionId: activeSession.id,
      }).getSQL(),
    );
    expect(production.sql).toContain("is null");
    expect(demo.sql).toContain("= $1");
    expect(demo.params).toEqual([activeWorkspace.id]);
  });

  it("rejects stale claims on non-authenticated-route session checks", async () => {
    state.results = [
      [{ demoWorkspaceId: activeWorkspace.id }],
      [activeWorkspace],
      [activeSession],
    ];
    await expect(
      validateDemoSessionClaimsForUser(7, {
        demoWorkspaceId: activeWorkspace.id,
        demoAudience: "apple_review",
        demoGeneration: 3,
        demoSessionId: activeSession.id,
      }),
    ).rejects.toBeInstanceOf(DemoSessionExpiredError);
  });
});
