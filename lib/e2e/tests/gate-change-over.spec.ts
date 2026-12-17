import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { createPool, makeStamp } from "../helpers/db";
import { createVendorActor } from "../helpers/implementation-a";
import { createPartner, createSiteLocation } from "../helpers/fixtures";
import { loginAsVendor } from "../helpers/auth";

test("gate watch survives sign-out and transfers only after the incoming account reviews and assumes it", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const pool = createPool();
  try {
    await pool.query(
      await readFile(
        new URL("../../db/drizzle/gate_change_over.sql", import.meta.url),
        "utf8",
      ),
    );
    const stamp = makeStamp();
    const outgoing = await createVendorActor(pool, "Outgoing Gate");
    const incoming = await createVendorActor(pool, "Incoming Gate");
    const partner = await createPartner(pool, {
      name: `Handoff ${stamp}`,
      contactName: "Fixture",
      contactEmail: `${stamp}@example.invalid`,
    });
    const site = await createSiteLocation(pool, {
      partnerId: partner.id,
      name: `Handoff site ${stamp}`,
      address: "Fixture",
      latitude: 30,
      longitude: -100,
      siteCode: stamp,
      siteRadiusMeters: 100,
    });
    const work = (
      await pool.query(
        "INSERT INTO work_types(name,category) VALUES($1,'gate') RETURNING id",
        [stamp],
      )
    ).rows[0].id;
    for (const actor of [outgoing, incoming]) {
      const person = (
        await pool.query(
          "INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,'gatekeeper','Gate',$3) RETURNING id",
          [actor.vendorId, actor.userId, actor.username],
        )
      ).rows[0].id;
      await pool.query(
        "UPDATE user_org_memberships SET vendor_people_id=$1 WHERE user_id=$2",
        [person, actor.userId],
      );
      await pool.query(
        "INSERT INTO site_work_assignments(site_location_id,work_type_id,vendor_id,is_gate_contractor) VALUES($1,$2,$3,true)",
        [site.id, work, actor.vendorId],
      );
      await pool.query("INSERT INTO partner_vendor_relationships(partner_id,vendor_id,status) VALUES($1,$2,'approved')", [partner.id, actor.vendorId]);
      await pool.query("INSERT INTO vendor_work_types(vendor_id,work_type_id,unit_price,unit) VALUES($1,$2,50,'per_hour')", [actor.vendorId, work]);
      await pool.query("INSERT INTO partner_vendor_work_type_approvals(partner_id,vendor_id,work_type_id,approved_unit_price,approved_unit) VALUES($1,$2,$3,50,'per_hour')", [partner.id, actor.vendorId, work]);
    }
    const gate = (
      await pool.query(
        "INSERT INTO gate_stations(site_id,name) VALUES($1,'Second gate') RETURNING id",
        [site.id],
      )
    ).rows[0].id;
    await loginAsVendor(page, outgoing);
    await page.goto(`/site-security?siteId=${site.id}&stationId=${gate}`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .getByRole("button", { name: "Assume Watch", exact: true })
      .last().click();
    await expect(page.getByText("No handover prepared", { exact: true })).toBeVisible();
    expect((await pool.query("SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL",[gate])).rows).toEqual([]);
    await page.getByRole("button", { name: "ASSUME", exact: true }).click();
    await expect.poll(async () => (await pool.query(
      "SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL", [gate],
    )).rows).toEqual([{ operator_id: outgoing.userId }]);
    await expect(page.getByRole("button", { name: "Prepare Handoff", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Prepare Handoff", exact: true }).click();
    await page
      .getByRole("textbox", { name: "New shift note", exact: true })
      .fill("Inspect the north barrier before admitting heavy loads.");
    await page.getByRole("button", { name: "Add shift note", exact: true }).click();
    await expect.poll(async()=> (await pool.query("SELECT p.notes FROM gate_shifts s JOIN gate_preparations p ON p.id=s.preparation_id WHERE s.station_id=$1 AND s.ended_at IS NULL",[gate])).rows[0]?.notes).toContain("Inspect the north barrier before admitting heavy loads.");
    await page.getByRole("region", { name: "Prepare Shift Handoff", exact: true }).getByRole("button", { name: "Sign Handoff", exact: true }).click();
    await expect(page.getByText("Ready for next watch", { exact: true })).toHaveCount(0);
    await expect.poll(async()=> (await pool.query("SELECT p.notes FROM gate_shifts s JOIN gate_preparations p ON p.id=s.preparation_id WHERE s.station_id=$1 AND s.ended_at IS NULL",[gate])).rows[0]?.notes).toContain("Inspect the north barrier before admitting heavy loads.");

    await page.screenshot({path:'.local/releases/handoff-outgoing-desktop.png',fullPage:true});
    await page.getByRole("button",{name:"Close",exact:true}).click();
    const logout=await page.request.post('/api/auth/logout');
    expect(logout.ok()).toBe(true);
    expect((await pool.query("SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL",[gate])).rows).toEqual([{operator_id:outgoing.userId}]);
    await loginAsVendor(page,outgoing);
    await page.goto(`/site-security?siteId=${site.id}&stationId=${gate}`,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Release Watch',exact:true}).click();
    await expect.poll(async () => (await pool.query(
      "SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL", [gate],
    )).rows).toEqual([]);
    expect((await page.request.post('/api/auth/logout')).ok()).toBe(true);
    await loginAsVendor(page,incoming);
    await page.goto(`/site-security?siteId=${site.id}&stationId=${gate}`,{waitUntil:'domcontentloaded'});
    expect((await pool.query("SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL",[gate])).rows).toEqual([]);
    await expect(page.getByRole('button',{name:'Assume Watch',exact:true})).toBeVisible();
    await page.screenshot({path:'.local/releases/handoff-uncovered-desktop.png',fullPage:true});
    await page.getByRole('button',{name:'Assume Watch',exact:true}).click();
    await expect(page.getByRole('dialog')).toContainText('Inspect the north barrier');
    await page.screenshot({path:'.local/releases/handoff-incoming-desktop.png',fullPage:true});
    await page.getByRole('button',{name:'Close watch summary',exact:true}).click();
    await page.setViewportSize({width:390,height:844});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Assume Watch',exact:true}).click();
    await expect(page.getByRole('dialog')).toContainText('Inspect the north barrier');
    await page.getByRole('dialog').screenshot({path:'.local/releases/handoff-incoming-phone.png'});
    expect((await pool.query("SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL",[gate])).rows).toEqual([]);
    const dialog = page.getByRole('dialog');
    const discrepancy = "North barrier latch needs inspection.";
    await dialog.getByText("Report a turnover discrepancy", { exact: true }).click();
    await dialog.getByRole("textbox").fill(discrepancy);
    await dialog.getByRole("button", { name: "Save discrepancy" }).click();
    await expect.poll(async () => (await pool.query(
      "SELECT text FROM gate_shift_actions WHERE station_id=$1 AND actor_id=$2 AND kind='open'",
      [gate, incoming.userId],
    )).rows.map(row => row.text)).toEqual([`Turnover discrepancy: ${discrepancy}`]);
    expect((await pool.query(
      "SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL", [gate],
    )).rows).toEqual([]);
    await page.getByRole('button',{name:'ASSUME',exact:true}).click();
    await expect.poll(async () => (await pool.query(
      "SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL", [gate],
    )).rows).toEqual([{ operator_id: incoming.userId }]);
    await page.getByRole("button",{name:"Prepare Handoff",exact:true}).click();
    await expect(page.getByRole("textbox", { name: "New shift note", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign Handoff", exact: true }).first()).toBeEnabled();
    expect((await pool.query("SELECT session_version FROM users WHERE id=ANY($1::int[]) ORDER BY id",[[outgoing.userId,incoming.userId]])).rows.map(row=>row.session_version)).toEqual([1,1]);
    expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE target_type='workday' AND user_id=ANY($1::int[])",[[outgoing.userId,incoming.userId]])).rows[0].count).toBe(0);
    await page.getByRole('button',{name:'Close',exact:true}).click();
    await page.getByRole('button',{name:'Show gate activity',exact:true}).click();
    await page.getByRole('button',{name:'Shift history',exact:true}).click();
    await expect(page.getByTestId('gate-shift-history-panel')).toBeVisible();
    await page.locator('.gate-note-list-record > summary').first().click();
    await expect(page.locator('.gate-note-list-record').first()).toContainText('Inspect the north barrier before admitting heavy loads.');
    await page.getByRole("link", {name:"Open full shift record",exact:true}).first().click();
    await expect(
      page.getByRole("heading", { name: "Shift Notes", exact: true, level: 1 }),
    ).toBeVisible();
    await page.locator('.gate-note-list-record > summary').first().click();
    await expect(page.getByRole("main").getByText("Inspect the north barrier before admitting heavy loads.",{exact:true}).first()).toBeVisible();
    // Retain the scoped return link in the condensed page header.
    const phoneBack = page.getByRole("main").getByRole("link", { name: "Dashboard", exact: true });
    await expect(phoneBack).toBeVisible();
    await phoneBack.click();
    await expect(page).toHaveURL(new RegExp(`/site-security\\?siteId=${site.id}&stationId=${gate}$`));
    await expect(page.getByRole('heading',{name:'SiteCom',exact:true})).toBeVisible();
    const active = (
      await pool.query(
        "SELECT operator_id FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL",
        [gate],
      )
    ).rows;
    expect(active).toEqual([{ operator_id: incoming.userId }]);
  } finally {
    await pool.end();
  }
});
