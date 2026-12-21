import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ transaction: vi.fn(), validate: vi.fn() }));
vi.mock("@workspace/db", async (original) => ({
  ...(await original<object>()),
  db: { transaction: m.transaction },
}));
vi.mock("../assistant/chatgpt-grant-store", () => ({
  validateAssistantSession: m.validate,
}));
import {
  readEditableTask,
  authorizeTaskEditCommand,
} from "./work-hub-task-editing";
const session: any = {
  userId: 4,
  sv: 1,
  role: "vendor",
  vendorId: 8,
  activeMembershipId: 2,
  membershipRole: "member",
};
const task = {
  id: "11111111-1111-4111-8111-111111111111",
  ownerOrgType: "vendor",
  ownerOrgId: 8,
  assigneeUserId: 4,
  createdById: 5,
  version: 3,
};
let rows: any[], trace: string[];
beforeEach(() => {
  m.validate.mockReset().mockResolvedValue(session);
  trace = [];
  rows = [[{ id: 4 }], [{ id: 2 }], [task]];
  const tx = {
    select: () => {
      const result = rows.shift();
      const q: any = {
        from: () => q,
        where: () => q,
        for: (lock: string) => {
          trace.push(lock);
          return Promise.resolve(result);
        },
        limit: () => Promise.resolve(result),
      };
      return q;
    },
  };
  m.transaction.mockImplementation((fn) => fn(tx));
});
it("locks actor/member/task then revalidates current session and exact own edit authority", async () => {
  expect(await readEditableTask(session, task.id)).toEqual({
    task,
    canEdit: true,
  });
  expect(trace).toEqual(["no key update", "share", "update"]);
  expect(m.validate).toHaveBeenCalledTimes(1);
});
it("denies revoked session and unrelated current task before receipt lookup", async () => {
  m.validate.mockRejectedValueOnce(Error("revoked"));
  await expect(readEditableTask(session, task.id)).rejects.toThrow();
  m.validate.mockResolvedValue(session);
  rows = [[{}], [{}], [{ ...task, assigneeUserId: 9 }]];
  await expect(readEditableTask(session, task.id)).rejects.toThrow();
});
it("returns only actor/company/exact-task original receipt and refuses substitution", async () => {
  const op = { userId:4, commandKind:"task.update",operationId:"22222222-2222-4222-8222-222222222222",
    ownerOrgType: "vendor",
    ownerOrgId: 8,
    resultJson: task,
    appliedAt: new Date("2026-10-07T10:00:00Z"),
  };
  rows.push([op]);
  expect(
    await readEditableTask(
      session,
      task.id,
      "22222222-2222-4222-8222-222222222222",
    ),
  ).toMatchObject({ receipt: { resource: task, replayed: true } });
  rows = [
    [{}],
    [{}],
    [task],
    [{ ...op, resultJson: { ...task, id: "foreign" } }],
  ];
  await expect(
    readEditableTask(session, task.id, "22222222-2222-4222-8222-222222222222"),
  ).rejects.toThrow();
});
it("exact replay reauthorizes and refuses a different task or payload for the same operation", async () => {
  const envelope: any = {
    operationId: "22222222-2222-4222-8222-222222222222",
    owner: { type: "vendor", id: 8 },
    expectedVersion: 2,
    payload: { title: "Reviewed" },
  };
  const op = { userId:4, commandKind:"task.update",operationId:"22222222-2222-4222-8222-222222222222",
    ownerOrgType: "vendor",
    ownerOrgId: 8,
    resultJson: { ...task, title: "Reviewed" },
    appliedAt: new Date(),
  };
  rows.push([op]);
  await m.transaction(async (tx: any) =>
    authorizeTaskEditCommand(session, task.id, envelope, tx),
  );
  rows = [[{}], [{}], [task], [op]];
  await expect(
    m.transaction(async (tx: any) =>
      authorizeTaskEditCommand(
        session,
        task.id,
        { ...envelope, payload: { title: "Changed" } },
        tx,
      ),
    ),
  ).rejects.toThrow();
  rows = [
    [{}],
    [{}],
    [task],
    [{ ...op, resultJson: { ...op.resultJson, id: "foreign" } }],
  ];
  await expect(
    m.transaction(async (tx: any) =>
      authorizeTaskEditCommand(session, task.id, envelope, tx),
    ),
  ).rejects.toThrow();
});
