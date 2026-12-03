import { test, expect, type Page } from "@playwright/test";
import { loginAsAdmin } from "../helpers/auth";

const routes = [
  ["/", /Dashboard/], ["/partners", /^Partners$/], ["/vendors", /^Vendors$/],
  ["/field-employees", /^Employees$/], ["/groups", /^Groups$/],
  ["/mapping", /^Mapping$/], ["/tickets", /Ticket Tracking/], ["/flagged", /Flagged/],
  ["/site-map", /Site Map/], ["/gate-log", /Gate Log/], ["/visitors", /^Visitors$/],
  ["/reports", /Financial Reports/], ["/payroll", /^Payroll$/],
  ["/catalog", /Platform catalog/], ["/catalog-health", /Catalog health/],
  ["/admin/vndrly", /VNDRLY Settings/], ["/admin/rate-limits", /Rate-limit budgets/],
  ["/admin/removed-comments", /Removed comments/], ["/admin/askv-audit", /AskV Action Audit/],
  ["/admin/communications-health", /Communications Health/],
  ["/admin/service-mappings", /Service mapping review/],
  ["/admin/import-export", /Import & Export/], ["/admin/subscriptions", /^Subscriptions$/],
] as const;

async function boundedDialog(page: Page, width: number, height: number) {
  const dialog = page.getByRole("dialog").last();
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(8);
  expect(box!.y).toBeGreaterThanOrEqual(8);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width - 8);
  expect(box!.y + box!.height).toBeLessThanOrEqual(height - 8);
  const logo = dialog.getByTestId("app-modal-header-logo").locator("img");
  if (await logo.count()) {
    const image = await logo.boundingBox();
    expect(image!.width).toBeLessThanOrEqual(48);
    expect(image!.height).toBeLessThanOrEqual(48);
  }
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeVisible();
}

for (const [pass, viewport] of [[1, { width: 1280, height: 800 }], [2, { width: 390, height: 740 }]] as const) {
  test(`Admin formatting pass ${pass}: routes, forms, menus and dialogs`, async ({ page }, info) => {
    test.setTimeout(600_000);
    await page.setViewportSize(viewport);
    await loginAsAdmin(page);
    const blockedWrites: string[] = [];
    await page.route("**/api/**", async route => {
      const request = route.request();
      if (!["GET", "HEAD"].includes(request.method())) {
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
        await expect(page.locator("main").getByRole("heading", { name: heading }).first()).toBeVisible({ timeout: 20_000 });
        const main = page.locator('[data-admin-portal="true"]');
        await expect(main).toBeVisible();
        await expect(main).toHaveCSS("background-color", "rgb(58, 61, 66)");
        const dimensions = await main.evaluate(el => ({ width: el.clientWidth, scrollWidth: el.scrollWidth }));
        expect(dimensions.scrollWidth, `${path} must scroll tables inside their wrapper`).toBeLessThanOrEqual(dimensions.width + 2);
        await page.screenshot({ path: info.outputPath(`pass-${pass}-${path.replace(/\W/g, "_") || "home"}.png`) });
        coverage.push({ pass, path, ...dimensions });
      });
    }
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
