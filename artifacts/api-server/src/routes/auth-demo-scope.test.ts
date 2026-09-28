import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";

const state = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  resolvedScope: null as null | {
    workspaceId: string;
    audience: "public" | "apple_review";
    generation: number;
    sessionId: string;
  },
  scopeError: null as Error | null,
}));

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const take = () => state.selectResults.shift() ?? [];
  const query = () => {
    const chain: any = {};
    chain.from = () => chain;
    chain.leftJoin = () => chain;
    chain.where = () => chain;
    chain.orderBy = async () => take();
    chain.limit = async () => take();
    return chain;
  };
  return {
    ...schema,
    db: {
      select: () => query(),
      update: () => ({ set: () => ({ where: async () => undefined }) }),
    },
  };
});

vi.mock("../lib/demo-scope", async (importOriginal) => {
  const original = await importOriginal<typeof import("../lib/demo-scope")>();
  return {
    ...original,
    resolveDemoScopeForUser: vi.fn(async () => {
      if (state.scopeError) throw state.scopeError;
      return state.resolvedScope;
    }),
  };
});

vi.mock("bcryptjs", () => ({
  default: {
    compare: vi.fn(async () => true),
    hash: vi.fn(async () => "hash"),
  },
}));

import authRouter, { buildSessionCookie } from "./auth";
import { decodeSession } from "../lib/session";
import { DemoSessionExpiredError } from "../lib/demo-scope";

const workspaceId = "8ea0404e-7768-48bc-93f7-5a1bf8d5998f";
const sessionId = "03ddcbfb-094e-4141-b247-bc2b3c78c3d1";
const scope = {
  workspaceId,
  audience: "apple_review" as const,
  generation: 4,
  sessionId,
};

const user = {
  id: 71,
  username: "reviewer@vndrly.invalid",
  email: "reviewer@vndrly.invalid",
  passwordHash: "unused",
  role: "admin",
  activeMembershipId: null,
  displayName: "Apple Reviewer",
  preferredLanguage: "en",
  createdAt: new Date(),
  sessionVersion: 1,
  suspendedAt: null,
  suspendedBy: null,
  mustChangePassword: false,
  emailVerifiedAt: new Date(),
  emailVerifyToken: null,
  emailVerifyTokenExpiresAt: null,
  askvLastFullGreetingOn: null,
  demoWorkspaceId: workspaceId,
};

const ctx = {
  activeMembershipId: null,
  role: "admin",
  membershipRole: null,
  partnerId: null,
  vendorId: null,
  vendorRole: null,
  vendorPeopleId: null,
  availableMemberships: [],
};

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", authRouter);

beforeEach(() => {
  state.selectResults = [];
  state.resolvedScope = scope;
  state.scopeError = null;
});

describe("authenticated demo scope", () => {
  it("signs only server-derived demo claims", () => {
    const token = buildSessionCookie(user as any, ctx, scope);
    expect(decodeSession(token)).toMatchObject({
      demoWorkspaceId: workspaceId,
      demoAudience: "apple_review",
      demoGeneration: 4,
      demoSessionId: sessionId,
    });
  });

  it("re-resolves /auth/me and ignores forged workspace inputs", async () => {
    state.selectResults = [[user], []];
    const token = buildSessionCookie(user as any, ctx, scope);
    const response = await request(app)
      .get("/api/auth/me?demoWorkspaceId=forged-query")
      .set("Cookie", [
        `vndrly_session=${token}`,
        "demoWorkspaceId=forged-cookie",
      ])
      .set("x-demo-workspace-id", "forged-header")
      .send({ demoWorkspaceId: "forged-body" });

    expect(response.status).toBe(200);
    expect(response.body.demoWorkspaceId).toBe(workspaceId);
    expect(response.body.demoSessionId).toBe(sessionId);
    expect(JSON.stringify(response.body)).not.toContain("forged-");
  });

  it("rejects stale signed generations", async () => {
    state.selectResults = [[user], []];
    const token = buildSessionCookie(user as any, ctx, {
      ...scope,
      generation: 3,
    });
    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `vndrly_session=${token}`);

    expect(response.status).toBe(401);
    expect(response.body.code).toBe("demo.session_expired");
  });

  it("rejects an ended server-side demo session", async () => {
    state.selectResults = [[user]];
    state.scopeError = new DemoSessionExpiredError();
    const token = buildSessionCookie(user as any, ctx, scope);
    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", `vndrly_session=${token}`);

    expect(response.status).toBe(401);
    expect(response.body.code).toBe("demo.session_expired");
  });

  it("rejects login when the stored demo workspace is inactive", async () => {
    state.selectResults = [[user], []];
    state.scopeError = new DemoSessionExpiredError();
    const response = await request(app)
      .post("/api/auth/login")
      .send({ username: user.username, password: "review-password" });

    expect(response.status).toBe(401);
    expect(response.body.code).toBe("demo.session_expired");
  });
});
