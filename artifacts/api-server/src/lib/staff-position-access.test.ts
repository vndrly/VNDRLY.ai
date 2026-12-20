import { describe, expect, it, vi } from "vitest";
vi.mock("@workspace/db", () => ({ db: { execute: vi.fn() } }));
import { positionFunctions, readStaffPositionAccess } from "./staff-position-access";
import { deriveWorkHubCapabilities } from "../work-hub/context-access";

describe("functional staff positions", () => {
  it("delegates Company Training Assessor through a company-assigned position, including a renamed position",()=>{
    const catalog={entries:[{id:"training-lead",label:"Training Lead",aliases:["Safety Trainer"],trainingAssessor:true}]};
    expect(positionFunctions(["Training Lead"],catalog).capabilities).toContain("training.assess");
    expect(positionFunctions(["Safety Trainer"],catalog).capabilities).toContain("training.assess");
    expect(positionFunctions(["Training Lead"]).capabilities).not.toContain("training.assess");
    expect(positionFunctions(["Other"],catalog).capabilities).not.toContain("training.assess");
  });
  it("connects each position to its actual duties without admin or finance grants", () => {
    expect(positionFunctions(["Scheduler"])).toEqual({ ticketScheduling: true, capabilities: ["shift.manage", "meeting.host"] });
    expect(positionFunctions(["Project Coordinator"]).capabilities).toContain("task.assign");
    expect(positionFunctions(["Inventory Coordinator"]).capabilities).toContain("asset.create");
    for (const title of ["Scheduler", "Project Coordinator", "Inventory Coordinator"])
      expect(positionFunctions([title]).capabilities).not.toEqual(expect.arrayContaining(["policy.manage"]));
    expect(positionFunctions(["Office Staff", "Team Member", "Unknown"])).toEqual({ ticketScheduling: false, capabilities: [] });
  });
  it("preserves the functional identity of a renamed canonical position", () => {
    const catalog = { entries: [{ id: "common:Scheduler", label: "Watch Planner", aliases: ["Scheduler"] }] };
    expect(positionFunctions(["Watch Planner"], catalog).ticketScheduling).toBe(true);
    expect(positionFunctions(["Scheduler"], catalog).ticketScheduling).toBe(true);
  });
  it("reads current active assignments rather than trusting a claimed title", async () => {
    const execute = vi.fn().mockResolvedValueOnce({ rows: [{ job_title: "Scheduler", roles: [], staff_role_catalog: null }] }).mockResolvedValueOnce({ rows: [] });
    const database = { execute } as unknown as Parameters<typeof readStaffPositionAccess>[1];
    const session = { userId: 9, role: "vendor", vendorId: 7 };
    expect((await readStaffPositionAccess(session, database)).ticketScheduling).toBe(true);
    expect((await readStaffPositionAccess(session, database)).ticketScheduling).toBe(false);
  });
  it("does not derive company authority for foreign, personal, or managed-worker contexts", async () => {
    const execute = vi.fn(); const database = { execute } as unknown as Parameters<typeof readStaffPositionAccess>[1];
    for (const session of [
      { userId: 9, role: "vendor" },
      { userId: 9, role: "partner", partnerId: 7 },
      { userId: 9, role: "vendor", vendorId: 7, managedSubcontractor: { siteGrants: [] } },
    ]) expect((await readStaffPositionAccess(session, database)).capabilities).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
  });
  it("limits position capabilities to their owning company", () => {
    const session = { userId: 9, role: "vendor", vendorId: 7, staffPositionCapabilities: positionFunctions(["Project Coordinator"]).capabilities };
    const input = { session, context: { kind: "organization" as const, id: 7 }, participant: true };
    expect(deriveWorkHubCapabilities({ ...input, owner: { type: "vendor", id: 7 } })).toContain("task.assign");
    expect(deriveWorkHubCapabilities({ ...input, owner: { type: "vendor", id: 8 } })).not.toContain("task.assign");
  });
});
