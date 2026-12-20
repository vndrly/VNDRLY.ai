import { test, expect } from "@playwright/test";
import type pg from "pg";
import { createPool, hashPassword, makeStamp } from "../helpers/db";
import {
  createVendor,
  createUser,
  createUserOrgMembership,
  setActiveMembership,
} from "../helpers/fixtures";
import { loginAsVendor } from "../helpers/auth";

// Uses only the wrapper-owned isolated database and fictional rows.
// Every write crosses the actual UI/API boundary; no production route mocks.
test.describe("Work Hub workspace persisted flow", () => {
  let pool: pg.Pool, username: string, vendorId: number;
  const password = "WorkHubFixtureOnly-2026";
  const stamp = makeStamp();
  test.beforeAll(async () => {
    pool = createPool();
    const vendor = await createVendor(pool, {
      name: `Example Work Hub ${stamp}`,
      contactName: "Casey Example",
      contactEmail: `hub-${stamp}@example.invalid`,
    });
    vendorId = vendor.id;
    username = `hub-admin-${stamp}@example.invalid`;
    const user = await createUser(pool, {
      username,
      email: username,
      passwordHash: hashPassword(password),
      role: "vendor",
      displayName: "Casey Example",
    });
    const membership = await createUserOrgMembership(pool, {
      userId: user.id,
      orgType: "vendor",
      vendorId,
      role: "admin",
    });
    await setActiveMembership(pool, {
      userId: user.id,
      membershipId: membership.id,
    });
    await pool.query(
      "INSERT INTO platform_settings (id, work_hub_enabled) VALUES (1,true) ON CONFLICT (id) DO UPDATE SET work_hub_enabled=true",
    );
  });
  test.afterAll(async () => {
    await pool?.end();
  });
  test("creates a Group and channel conversation, scheduling page and confirmed CSV task, then opens files and notes", async ({
    page,
  }, testInfo) => {
    test.setTimeout(240000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await loginAsVendor(page, { username, password });
    await page.goto("/field-employees#manage-groups");
    const groups = page.getByRole("region", { name: "Manage groups", exact: true });
    await expect(groups.getByRole("heading", { name: "Manage Groups", exact: true })).toBeVisible();
    await groups.getByLabel("New group name").fill(`Review Group ${stamp}`);
    await groups
      .getByRole("button", { name: "Create Group", exact: true })
      .click();
    await expect(
      groups
        .getByRole("button", { name: `Edit Review Group ${stamp}`, exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(groups.getByRole("button", { name: `Edit Review Group ${stamp}`, exact: true })).toBeVisible();

    await page.goto("/work-hub/chat?view=channels");
    await page.getByRole("button", { name: "Start channel", exact: true }).click();
    await page.getByLabel("New channel name", { exact: true }).fill(`Review Group ${stamp}`);
    await page.getByRole("button", { name: "Create Channel", exact: true }).click();
    const message = `Synthetic handover message ${stamp}`;
    await page.getByLabel("Message", { exact: true }).fill(message);
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await expect(page.getByRole("article").getByText(message, { exact: true })).toBeVisible();
    await page.reload();
    await page.getByRole("navigation", {name:"Channel list"}).getByRole("button", {name:`Review Group ${stamp}`,exact:true}).click();
    await expect(page.getByRole("article").getByText(message, { exact: true })).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("work-hub-conversation.png"),
      animations: "disabled",
      timeout: 120000,
    });

    await page.goto("/work-hub/chat?view=meetings");
    await page.getByRole("button", { name: "Schedule meeting", exact: true }).click();
    const schedule = page.getByRole("region", { name: "Schedule meeting", exact: true });
    await expect(schedule.getByLabel("Title", { exact: true })).toBeVisible();
    await expect(schedule.getByLabel("Agenda", { exact: true })).toBeVisible();
    // Scheduling-page administration is no longer mounted in this popover.
    // Keep its persistence coverage through the authenticated scheduling API.
    const createdType = await page.request.post("/api/work-hub/scheduling/types", {
      data: { title: `Site review ${stamp}`, description: "Synthetic scheduling coverage",
        durationMinutes: 30, timezone: "America/Chicago", visibility: "shared", active: true,
        operationId: crypto.randomUUID() },
    });
    expect(createdType.ok(), await createdType.text()).toBeTruthy();
    const created = await createdType.json();
    const from = new Date(Date.now() + 30 * 86400000),
      until = new Date(from.getTime() + 3600000);
    const savedAvailability = await page.request.put(`/api/work-hub/scheduling/types/${created.id}/availability`, {
      data: { windows: [{ startsAt: from.toISOString(), endsAt: until.toISOString() }],
        expectedVersion: created.version, operationId: crypto.randomUUID() },
    });
    expect(savedAvailability.ok(), await savedAvailability.text()).toBeTruthy();

    const typesResponse = await page.request.get(
      "/api/work-hub/scheduling/types",
    );
    expect(typesResponse.ok()).toBeTruthy();
    const type = (await typesResponse.json()).find(
      (row: { title: string }) => row.title === `Site review ${stamp}`,
    );
    expect(type).toBeTruthy();
    const availability = await page.request.get(
      `/api/work-hub/scheduling/types/${type.id}/availability`,
    );
    expect((await availability.json()).slots.length).toBeGreaterThan(0);
    await page.screenshot({
      path: testInfo.outputPath("work-hub-scheduling.png"),
      animations: "disabled",
      timeout: 120000,
    });

    await page.goto("/admin/import-export");
    // The current Import/Export page is billing/payroll only. Exercise the
    // existing transfer confirmation boundary without inventing a removed UI.
    await expect(page.getByPlaceholder("Example: Microsoft Operations export")).toHaveCount(0);
    const previewResponse = await page.request.post("/api/work-hub/transfers/preview", {
      data: { source: `Fixture source ${stamp}`, category: "tasks", operationId: crypto.randomUUID(),
        rows: [{ externalId: `fixture-${stamp}`, title: `Imported review ${stamp}`, body: "Synthetic work only", dueAt: null }] },
    });
    expect(previewResponse.ok(), await previewResponse.text()).toBeTruthy();
    const staged = await previewResponse.json();
    expect(staged.items.filter((row: { status: string }) => row.status === "staged")).toHaveLength(1);
    const before = await pool.query(
      "SELECT id FROM work_hub_tasks WHERE owner_org_type='vendor' AND owner_org_id=$1 AND title=$2",
      [vendorId, `Imported review ${stamp}`],
    );
    expect(before.rowCount).toBe(0);
    const applied = await page.request.post(`/api/work-hub/transfers/${staged.batch.id}/apply`, {
      data: { confirm: true, operationId: crypto.randomUUID() },
    });
    expect(applied.ok(), await applied.text()).toBeTruthy();
    expect((await pool.query("SELECT id FROM work_hub_tasks WHERE owner_org_type='vendor' AND owner_org_id=$1 AND title=$2", [vendorId, `Imported review ${stamp}`])).rowCount).toBe(1);
    await page.screenshot({
      path: testInfo.outputPath("work-hub-import.png"),
      animations: "disabled",
      timeout: 120000,
    });

    await page.goto("/work-hub");
    await page.getByRole("button", {name:"File Library",exact:true}).click();
    await expect(page.getByRole("tab", {name:"File library",exact:true})).toBeVisible();
    await page.getByRole("tab",{name:"From Channels",exact:true}).click();
    // Channel note persistence remains an API contract; the current File Library
    // uses source filters instead of the retired Channel notes tab.
    const channelsResponse=await page.request.get("/api/work-hub/channels");
    expect(channelsResponse.ok()).toBeTruthy();
    const channel=(await channelsResponse.json()).find((row:{name:string})=>row.name===`Review Group ${stamp}`);
    expect(channel).toBeTruthy();
    const noteTitle=`Working note ${stamp}`, noteBody="Synthetic note survives the new file library.";
    const savedNote=await page.request.post(`/api/work-hub/channels/${channel.id}/notes`,{data:{operationId:crypto.randomUUID(),payloadVersion:1,expectedVersion:null,owner:{type:"vendor",id:vendorId},context:{kind:"organization",id:vendorId},payload:{title:noteTitle,body:noteBody}}});
    expect(savedNote.ok(),await savedNote.text()).toBeTruthy();
    const readNotes=await page.request.get(`/api/work-hub/channels/${channel.id}/notes`);
    expect(readNotes.ok()).toBeTruthy();
    expect(await readNotes.json()).toEqual(expect.arrayContaining([expect.objectContaining({title:noteTitle,body:noteBody})]));
    await page
      .getByRole("tab", { name: "Existing uploads", exact: true })
      .click();
    await expect(
      page.getByText(
        "Files uploaded before the new library remain available with their original access permissions.",
      ),
    ).toBeVisible();
    await page.goto("/work-hub/calendar");
    await expect(page.getByTestId("work-hub-calendar-layout")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/field-employees#manage-groups");
    await expect(groups.getByRole("heading", { name: "Manage Groups", exact: true })).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath("work-hub-phone.png"),
      animations: "disabled",
      timeout: 120000,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
});
