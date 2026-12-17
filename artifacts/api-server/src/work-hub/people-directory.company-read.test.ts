import { beforeEach, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
const mock = vi.hoisted(() => ({ select: vi.fn(), where: vi.fn(), channels: vi.fn() }));
vi.mock("@workspace/db", async original => ({ ...await original<any>(), db: { select: mock.select } }));
vi.mock("./queries", () => ({ listOwnedWorkHubChannels: mock.channels }));
import { listCompanyWorkHubPeople } from "./people-directory";
beforeEach(() => {
  const query: any = { from: () => query, innerJoin: () => query, where: (scope: unknown) => { mock.where(scope); return query; }, orderBy: async () => [{ id: 31, displayName: "Synthetic Coworker" }] };
  mock.select.mockReset().mockReturnValue(query);
  mock.where.mockReset(); mock.channels.mockReset();
});
it.each(["vendor", "partner"] as const)("uses one read restricted to the actor's %s company", async type => {
  const rows = await listCompanyWorkHubPeople({ userId: 11, role: type, vendorId: type === "vendor" ? 22 : null, partnerId: type === "partner" ? 22 : null });
  const scope = new PgDialect().sqlToQuery(mock.where.mock.calls[0][0]);
  expect(scope.params).toEqual([type, 22, 11]);
  expect(scope.sql).toContain(type === "vendor" ? '"vendor_id"' : '"partner_id"');
  expect(scope.sql).toContain('"suspended_at" is null');
  expect(mock.select).toHaveBeenCalledOnce();
  expect(mock.channels).not.toHaveBeenCalled();
  expect(rows).toEqual([{ id: 31, displayName: "Synthetic Coworker", sameCompany: true }]);
});
