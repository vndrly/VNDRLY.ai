import { describe, expect, it, vi } from "vitest";
import { siteLocationsTable, ticketsTable, ticketStatusHistoryTable, workHubTaskEventsTable, workHubTasksTable } from "@workspace/db";
import { readTicketTaskAttributions, recordTaskTicketAttribution, taskTicketAttributionPayload, taskTicketNumber } from "./task-ticket-attribution";

const canRead = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../lib/field-ticket-access", () => ({ canReadTicket: canRead }));
vi.mock("./task-assignment", () => ({ canManageTaskAssignments: ({ membershipRole }: { membershipRole: string }) => membershipRole === "admin" }));

const session = { userId: 1, vendorId: 24, role: "vendor", membershipRole: "admin" };
const owner = { type: "vendor", id: 24 } as const;
const taskId = "bfd170ec-e595-4764-846f-e67b949d0f4d";
const payload = { ticketId: 42, minutesWorked: 420 };

function fixture(overrides: { taskOwner?: number; ticketVendor?: number; status?: string; revision?: number; submitted?: boolean; linked?: boolean } = {}) {
  const lock = vi.fn();
  const writeEvent = vi.fn();
  const update = vi.fn();
  const task = { id: taskId, title: "Synthetic task", description: "Synthetic details", ownerOrgType: "vendor", ownerOrgId: overrides.taskOwner ?? 24, status: "completed", version: 3 };
  const ticket = { id: 42, siteName: "Example site", vendorId: overrides.ticketVendor ?? 24, status: overrides.status ?? "initiated", revision: overrides.revision ?? 0 };
  const events = overrides.linked ? [{ id: taskId, title: task.title, description: task.description, detail: payload }] : [];
  const database = {
    select: () => ({ from: (table: unknown) => {
      const rows = table === ticketsTable ? [ticket] : table === workHubTasksTable ? [task] : table === ticketStatusHistoryTable && overrides.submitted ? [{ id: 1 }] : table === workHubTaskEventsTable ? events : [];
      const where = () => Object.assign(Promise.resolve(rows), {
        limit: () => Object.assign(Promise.resolve(rows), { for: () => { lock(table); return rows; } }),
        for: () => { lock(table); return rows; },
        orderBy: () => Promise.resolve(rows),
      });
      return { where, innerJoin: (joined: unknown) => {
        expect(joined).toBe(table === workHubTaskEventsTable ? workHubTasksTable : siteLocationsTable);
        return { where };
      } };
    } }),
    insert: () => ({ values: writeEvent }),
    update: () => ({ set: update.mockReturnValue({ where: vi.fn() }) }),
  } as unknown as Parameters<typeof recordTaskTicketAttribution>[0];
  return { database, lock, writeEvent, update };
}

describe("task hours attributed to a ticket", () => {
  it("resolves real ticket-number forms and requires explicitly supplied whole minutes", () => {
    for (const value of ["V-00000042", "#42", "42"]) expect(taskTicketNumber.parse(value)).toBe(42);
    for (const value of ["0", "42.5", "no ticket", "2147483648"]) expect(taskTicketNumber.safeParse(value).success).toBe(false);
    for (const minutesWorked of [undefined, -1, 7.5]) expect(taskTicketAttributionPayload.safeParse({ ticketId: 42, minutesWorked }).success).toBe(false);
  });

  it("links a completed task to an unsubmitted ticket using the entered time and only updates the task version", async () => {
    const f = fixture();
    await expect(recordTaskTicketAttribution(f.database, session, taskId, owner, 3, payload)).resolves.toEqual({ taskId, ...payload });
    expect(f.lock.mock.calls).toEqual([[ticketsTable], [workHubTasksTable]]);
    expect(f.writeEvent).toHaveBeenCalledExactlyOnceWith({ taskId, actorUserId: session.userId, eventType: "ticket.linked", detail: payload });
    expect(f.update).toHaveBeenCalledExactlyOnceWith({ version: 4, updatedAt: expect.any(Date) });
  });

  it("blocks submitted and reopened tickets, foreign tickets, stale task versions, and duplicate links", async () => {
    for (const [options, version, expected] of [
      [{ status: "submitted" }, 3, "work_hub.ticket_not_linkable"],
      [{ status: "kicked_back", submitted: true }, 3, "work_hub.ticket_not_linkable"],
      [{ revision: 1 }, 3, "work_hub.ticket_not_linkable"],
      [{ taskOwner: 25 }, 3, "work_hub.not_found"],
      [{ ticketVendor: 25 }, 3, "work_hub.not_found"],
      [{ linked: true }, 3, "work_hub.task_already_linked"],
    ] as const) {
      const f = fixture(options);
      await expect(recordTaskTicketAttribution(f.database, session, taskId, owner, version, payload)).rejects.toMatchObject({ code: expected });
      expect(f.writeEvent).not.toHaveBeenCalled();
    }
    const stale = fixture();
    await expect(recordTaskTicketAttribution(stale.database, session, taskId, owner, 2, payload)).rejects.toThrow("work_hub.version_conflict");
    expect(stale.writeEvent).not.toHaveBeenCalled();
  });

  it("reads saved hours and task descriptions for the ticket breakdown", async () => {
    const f = fixture({ linked: true });
    await expect(readTicketTaskAttributions(f.database, session, 42)).resolves.toEqual([{ id: taskId, title: "Synthetic task", description: "Synthetic details", minutesWorked: 420 }]);
  });
});
