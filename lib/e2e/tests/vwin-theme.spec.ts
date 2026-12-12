import { expect, test } from "@playwright/test";
import { loginAsAdmin } from "../helpers/auth";

test("V/Win theme follows shared pages, deep links and dialogs without per-page opt-in", async ({ page }) => {
  await loginAsAdmin(page);
  // Same existing document flag set by the Windows WebView, including older hosts.
  await page.addInitScript(() => {
    const mark = () => document.documentElement.setAttribute("data-vwin-embedded", "true");
    if (document.documentElement) mark(); else document.addEventListener("DOMContentLoaded", mark, { once: true });
  });
  for (const path of ["/work-hub", "/site-security", "/gate/history", "/gate/shift-notes"]) {
    await page.goto(path);
    await expect(page.locator("main h1").last()).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("font-family", /Segoe UI/);
    const surface = page.locator('[data-slot="card"],.hub-home-card,.shift-card').filter({ visible: true }).first();
    await expect(surface).toHaveCSS("background-image", "none");
    await expect(surface).toHaveCSS("border-radius", "12px");
    await expect(surface).toHaveCSS("background-color", /rgba\(25, 39, 59, 0\.68/);
  }
  await page.goto("/site-security");
  await expect(page.getByTestId("input-gate-first-name")).toHaveCSS("height", "30px");
  await page.getByRole("button", { name: "Report incident", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS("background-color", /rgba\(25, 39, 59, 0\.68/);
  await expect(dialog.locator(".modal-safe-footer")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(dialog.getByRole("textbox", { name: "Short summary", exact: true })).toHaveCSS("height", "30px");
});
