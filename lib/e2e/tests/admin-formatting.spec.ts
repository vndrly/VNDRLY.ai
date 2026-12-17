import { test, expect, type Page } from "@playwright/test";
import { loginAsAdmin } from "../helpers/auth";
import { createPool } from "../helpers/db";
import { createTicket } from "../helpers/fixtures";

test.use({ actionTimeout: 15_000 });

const routes = [
  ["/", /Dashboard/], ["/partners", /^Partners$/], ["/vendors", /^Vendors$/],
  ["/field-employees", /^Employees$/], ["/groups", /^Employees$/],
  ["/mapping", /^Mapping$/], ["/tickets", /Ticket Tracking/], ["/flagged", /Ticket Tracking/],
  ["/site-map", /Site Map/], ["/gate-log", /Site Log/], ["/visitors", /Site Log/],
  ["/reports", /Financial Reports/], ["/payroll", /^Payroll$/],
  ["/catalog", /Platform catalog/], ["/catalog-health", /Catalog health/],
  ["/admin/vndrly", /VNDRLY Settings/], ["/admin/rate-limits", /Rate-limit budgets/],
  ["/admin/removed-comments", /Removed comments/], ["/admin/askv-audit", /AskV Action Audit/],
  ["/admin/communications-health", /Communications Health/],
  ["/admin/service-mappings", /Service mapping review/],
  ["/admin/import-export", /Import & Export/], ["/admin/subscriptions", /^Employees$/],
  ["/safety", /Safety inbox/], ["/safety-rubric", /Safety Rubric/],
  ["/safety-report", /Report safety issue/], ["/safety-training", /Safety training/],
] as const;

const movedPages: Record<string, { target: string; section?: string }> = {
  "/groups": { target: "/field-employees#manage-groups", section: "manage-groups" },
  "/flagged": { target: "/tickets#flagged-tickets", section: "flagged-tickets" },
  "/admin/subscriptions": { target: "/field-employees#employee-subscriptions", section: "employee-subscriptions" },
  "/gate-log": { target: "/gate/history" },
  "/visitors": { target: "/gate/history" },
};

async function boundedDialog(page: Page, width: number, height: number, inset = 8) {
  const dialog = page.getByRole("dialog").last();
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(inset);
  expect(box!.y).toBeGreaterThanOrEqual(inset);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width - inset);
  expect(box!.y + box!.height).toBeLessThanOrEqual(height - inset);
  const logo = dialog.getByTestId("app-modal-header-logo").locator("img");
  if (await logo.count()) {
    const image = await logo.boundingBox();
    expect(image!.width).toBeLessThanOrEqual(48);
    expect(image!.height).toBeLessThanOrEqual(48);
  }
  await expect(dialog.getByRole("button", { name: /^(Close|Cancel)$/ }).first()).toBeVisible();
}

for (const [pass, viewport] of [[1, { width: 1280, height: 800 }], [2, { width: 390, height: 740 }]] as const) {
  test(`Admin formatting pass ${pass}: routes, forms, menus and dialogs`, async ({ page }, info) => {
    test.setTimeout(600_000);
    await page.setViewportSize(viewport);
    await loginAsAdmin(page);
    const blockedWrites: string[] = [];
    await page.route("**/api/**", async route => {
      const request = route.request();
      if(request.method()==="POST" && new URL(request.url()).pathname==="/api/stats/qoe"){await route.fulfill({status:204,body:""});return;}
      const readOnlyReport = request.method() === "POST" && new URL(request.url()).pathname === "/api/gate-report/query";
      if (!["GET", "HEAD"].includes(request.method()) && !readOnlyReport) {
        blockedWrites.push(new URL(request.url()).pathname);
        await route.fulfill({ status: 409, contentType: "application/json", body: '{"error":"Formatting review: saves disabled"}' });
      } else if (/stream|\/events(?:\?|$)/.test(request.url())) {
        await route.fulfill({ status: 200, contentType: "text/event-stream", body: ": formatting review\n\n" });
      } else await route.continue();
    });
    const coverage: object[] = [];
    for (const [path, heading] of routes) {
      await test.step(path, async () => {
        await page.goto(path);
        const moved = movedPages[path];
        if (moved) {
          await expect.poll(() => { const url = new URL(page.url()); return url.pathname + url.hash; }).toBe(moved.target);
          if (moved.section) await expect(page.locator(`#${moved.section}`)).toBeAttached();
        }
        // The phone navigation can render a fallback heading before the lazy
        // page has mounted. Wait for its actual heading and loading states too.
        await expect(page.locator('main h1:not([data-condensed-navigation] h1)').filter({ hasText: heading }).first()).toBeAttached({ timeout: 20_000 });
        await expect(page.locator("main").getByRole("heading", { name: heading }).first()).toBeVisible({ timeout: 20_000 });
        const main = path === "/gate-log" || path === "/visitors" ? page.locator("main") : page.locator('[data-admin-portal="true"]');
        await expect(main).toBeVisible();
        await expect(main.getByText(/^Loading(?:[ .…]|$)/)).toHaveCount(0, { timeout: 20_000 });
        if (path === "/catalog") await expect(page.getByTestId("button-add-catalog-item")).toBeVisible();
        if (path === "/partners") {
          const add = page.getByTestId("button-add-partner");
          const label = add.locator("span.text-gray-700");
          await expect(label).toHaveCSS("color", "rgb(55, 65, 81)");
          await add.hover();
          await expect(label).toHaveCSS("color", "rgb(255, 255, 255)");
          await page.mouse.move(0, 0);
          if (viewport.width < 640) expect((await page.getByTestId("text-page-title").boundingBox())!.width).toBeGreaterThan(140);
        }
        await expect(main).toHaveCSS("background-color", "rgb(58, 61, 66)");
        if (viewport.width < 640) {
          const back = main.locator('[data-page-back], [data-testid="button-back"]').first();
          if (await back.isVisible()) {
            const menuBox = await page.getByTestId("button-phone-menu").boundingBox(), backBox = await back.boundingBox();
            expect.soft(Math.abs(menuBox!.y - backBox!.y), `${path} navigation must share a top line`).toBeLessThan(8);
          }
        }
        const dimensions = await main.evaluate(el => ({ width: el.clientWidth, scrollWidth: el.scrollWidth }));
        expect.soft(dimensions.scrollWidth, `${path} must scroll tables inside their wrapper`).toBeLessThanOrEqual(dimensions.width + 2);
        await page.screenshot({ path: info.outputPath(`pass-${pass}-${path.replace(/\W/g, "_") || "home"}.png`) });
        coverage.push({ pass, path, ...dimensions });
      });
    }
    await test.step("Portaled filters and notifications", async () => {
      await page.goto("/vendors");
      await page.getByTestId("select-recon-alert-filter").click();
      const menu = page.getByRole("listbox");
      await expect(menu).toBeVisible();
      const box = await menu.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
      await page.keyboard.press("Escape");
      if (viewport.width < 640) await page.getByTestId("button-phone-menu").click();
      await page.getByRole("button", { name: /^Notifications/ }).click();
      await expect(page.getByTestId("modal-notifications")).toBeVisible();
      await boundedDialog(page, viewport.width, viewport.height);
      await page.screenshot({ path: info.outputPath(`pass-${pass}-notifications.png`) });
      await page.getByRole("dialog").last().getByRole("button", { name: "Cancel", exact: true }).click();
    });
    for (const [path, action] of [["/admin/vndrly", "Add Employee"], ["/partners", "Add Partner"], ["/vendors", "Add Vendor"], ["/catalog", "Add Product/Service"], ["/", "Post Job"]]) {
      await test.step(action, async () => {
        await page.goto(path);
        await page.getByRole("button", { name: action, exact: true }).click();
        await boundedDialog(page, viewport.width, viewport.height);
        const dialog = page.getByRole("dialog").last();
        await page.screenshot({ path: info.outputPath(`pass-${pass}-dialog-${action.replace(/\W/g, "_")}.png`) });
        await dialog.getByRole("button", { name: "Close", exact: true }).click();
        await expect(dialog).toBeHidden();
      });
    }
    await info.attach("Admin pass coverage", { body: JSON.stringify({ viewport, coverage, blockedWrites }, null, 2), contentType: "application/json" });
    expect(blockedWrites).toEqual([]);
  });
}

test("Admin dialogs retain reachable exits in short landscape", async ({ page }, info) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await loginAsAdmin(page);
  await page.goto("/partners");
  await page.getByRole("button", { name: "Add Partner", exact: true }).click();
  await boundedDialog(page, 844, 390);
  const body = page.getByTestId("modal-body");
  expect(await body.evaluate(el => el.scrollHeight)).toBeGreaterThan(await body.evaluate(el => el.clientHeight));
  await page.screenshot({ path: info.outputPath("admin-short-landscape-dialog.png") });
});

test("Gate incident forms retain their icon, dark surface and reachable exit on desktop and phone", async ({ page }, info) => {
  await loginAsAdmin(page);
  await page.route("**/api/**", route => ["GET", "HEAD"].includes(route.request().method())
    ? route.continue()
    : route.fulfill({ status: 409, json: { error: "Formatting review: saves disabled" } }));
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 560 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/gate/change-over", { waitUntil: "domcontentloaded" });
    const launch = page.locator("[data-gate-report-incident]");
    await expect(launch).toBeVisible();
    await expect.poll(() => launch.locator("img").evaluate(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await launch.click();
    // A side sheet is intentionally edge-anchored; centered Admin dialogs retain their inset checks.
    await boundedDialog(page, viewport.width, viewport.height, 0);
    const dialog = page.getByRole("dialog").last();
    await expect(dialog).toHaveCSS("background-color", "rgb(36, 36, 38)");
    const description = dialog.locator("textarea").first();
    await expect(description).toBeVisible();
    expect((await description.boundingBox())!.height).toBeGreaterThanOrEqual(80);
    await page.screenshot({ path: info.outputPath(`gate-incident-${viewport.width}.png`) });
    const exit = dialog.getByRole("button", { name: /^(Cancel|Close)$/ }).first();
    const exitBox = await exit.boundingBox();
    expect(exitBox!.y).toBeGreaterThanOrEqual(0);
    expect(exitBox!.y + exitBox!.height).toBeLessThanOrEqual(viewport.height);
    await exit.click();
    await expect(dialog).toBeHidden();
  }
});

test("Admin detail editors, catalog import and confirmation layouts", async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginAsAdmin(page);
  await page.route("**/api/**", route => ["GET", "HEAD"].includes(route.request().method())
    ? route.continue()
    : route.fulfill({ status: 409, json: { error: "Formatting review: saves disabled" } }));
  await page.goto("/partners");
  const poster = page.getByRole("button", { name: /Preview .*visitor sign-in poster/ }).first();
  await expect(poster).toBeVisible();
  await poster.click();
  await expect(page.getByTestId("poster-preview")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await boundedDialog(page, 1280, 800);
  await page.screenshot({ path: info.outputPath("partner-poster.png") });
  await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  const partner = page.locator('[data-testid^="link-partner-"]').first();
  await expect(partner).toBeVisible();
  await partner.click();
  await expect(page.getByTestId("button-edit-partner")).toBeVisible();
  for (const action of ["Edit", "Add Company Contact", "Add Staff", "Add Note"]) {
    await test.step(`Partner ${action}`, async () => {
      await page.getByRole("button", { name: action, exact: true }).click();
      await boundedDialog(page, 1280, 800);
      const dialog = page.getByRole("dialog").last();
      await page.screenshot({ path: info.outputPath(`partner-${action.replace(/\W/g, "_")}.png`) });
      await dialog.getByRole("button", { name: /^(Close|Cancel)$/ }).first().click();
      await expect(dialog).toBeHidden();
    });
  }
  await page.goto("/vendors");
  await page.locator('[data-testid^="link-vendor-"]').first().click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await boundedDialog(page, 1280, 800);
  await page.screenshot({ path: info.outputPath("vendor-edit.png") });
  await page.getByRole("dialog").last().getByRole("button", { name: /^(Close|Cancel)$/ }).first().click();
  await page.goto("/catalog");
  await page.getByTestId("button-import-csv").click();
  await boundedDialog(page, 1280, 800);
  await page.screenshot({ path: info.outputPath("catalog-import.png") });
  await page.getByRole("dialog").last().getByRole("button", { name: "Close", exact: true }).first().click();
  await page.locator('[data-testid^="button-delete-"]').first().click();
  await boundedDialog(page, 1280, 800);
  await expect(page.getByTestId("button-confirm-delete")).toBeVisible();
  await page.screenshot({ path: info.outputPath("catalog-remove-confirmation.png") });
  await page.getByTestId("button-cancel-delete").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  // Use a fresh standard ticket on the wrapper-owned isolated database.
  // Historical Fleet fixtures have an independent unsupported financial
  // metadata version; do not alter them or weaken their calculation guard.
  const pool = createPool();
  let ticketId: number;
  try {
    const { rows } = await pool.query('SELECT site_location_id, vendor_id, work_type_id FROM tickets ORDER BY id LIMIT 1');
    expect(rows).toHaveLength(1);
    const row = rows[0];
    ticketId = (await createTicket(pool, { siteLocationId: row.site_location_id, vendorId: row.vendor_id, workTypeId: row.work_type_id, status: "initiated", intakeChannel: "partner_self_service", description: "Synthetic Admin formatting review ticket" })).id;
  } finally { await pool.end(); }
  await page.goto(`/tickets/${ticketId}`);
  const stepper = page.getByTestId("ticket-status-stepper");
  await expect(stepper).toBeVisible();
  const steps = stepper.getByRole("img");
  await expect(steps).toHaveCount(6);
  const first = await steps.nth(0).boundingBox(), second = await steps.nth(1).boundingBox();
  expect(Math.abs(first!.y - second!.y)).toBeLessThan(2);
  expect(second!.x).toBeGreaterThan(first!.x);
  const partnerLogo = page.getByTestId("img-partner-logo");
  if (await partnerLogo.count()) expect((await partnerLogo.boundingBox())!.width).toBeLessThanOrEqual(200);
  await page.screenshot({ path: info.outputPath("ticket-status-horizontal.png") });
});
