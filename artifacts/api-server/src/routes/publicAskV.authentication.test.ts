import { beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import request from "supertest";

let app: Express;

beforeAll(async () => {
  process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL ??= "http://127.0.0.1:9";
  process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY ??= "synthetic-test-key";
  ({ default: app } = await import("../app"));
});

describe("public Ask V through the global authentication boundary", () => {
  it("allows only POST /api/public/askv without a staff session", async () => {
    const response = await request(app)
      .post("/api/public/askv")
      .set("X-Forwarded-For", "198.51.100.10")
      .send({ message: "How do I sign up?", locale: "en" });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ kind: "signup" });
  });

  it("rejects an unrelated API route without a session", async () => {
    const response = await request(app).get("/api/platform-settings");

    expect(response.status).toBe(401);
    expect(response.body.code).toBe("auth.unauthenticated");
  });

  it("preserves public Ask V invalid-input and rate-limit responses", async () => {
    const invalid = await request(app)
      .post("/api/public/askv")
      .set("X-Forwarded-For", "198.51.100.11")
      .send({ message: "" });

    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe("public_askv.invalid_input");

    let response: request.Response | undefined;
    for (let index = 0; index < 13; index += 1) {
      response = await request(app)
        .post("/api/public/askv")
        .set("X-Forwarded-For", "198.51.100.12")
        .send({ message: "What does VNDRLY do?", locale: "en" });
    }

    expect(response?.status).toBe(429);
    expect(response?.body.code).toBe("public_askv.rate_limited");
  });
});
