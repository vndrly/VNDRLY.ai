import { expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ stored: vi.fn(), log: vi.fn() }));
vi.mock("../lib/logger", () => ({ logger: { info: mock.log } }));
vi.mock("@workspace/db", () => ({
  assistantActionAuditTable: { userId: "userId", actionType: "actionType", id: "id" },
  db: { transaction: async (work: (tx: unknown) => Promise<unknown>) => work({
    execute: vi.fn(),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    insert: () => ({ values: mock.stored }),
  }) },
}));
vi.mock("drizzle-orm", () => ({ and: (...values: unknown[]) => values, eq: (...values: unknown[]) => values, sql: (...values: unknown[]) => values }));
import { parseVoiceMetric, recordVoiceMetric } from "./voice-metrics";
it("persists the provider error and emits the same diagnostic in server logs", async () => {
  const diagnostic = { code: "rate_limit_exceeded", type: "server_error", eventId: "evt_123", transportState: "connected", phase: "sdk" };
  const metric = parseVoiceMetric({ sessionId: "s1", eventId: "metric_1", event: "error", clientSurface: "ios", reason: "error", diagnostic });
  expect(metric).not.toBeNull();
  await recordVoiceMetric({ userId: 7, role: "vendor", vendorId: 11 } as Parameters<typeof recordVoiceMetric>[0], metric!);
  expect(mock.stored).toHaveBeenCalledWith(expect.objectContaining({ parsedIntent: expect.objectContaining({ event: "error", diagnostic }) }));
  expect(mock.log).toHaveBeenCalledWith(expect.objectContaining({ kind: "askv_voice_metric", event: "error", diagnostic }), "AskV voice metric");
});
