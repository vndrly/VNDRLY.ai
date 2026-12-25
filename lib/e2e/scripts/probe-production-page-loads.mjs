import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, request } from "@playwright/test";

const origin = "https://vndrly.ai";
const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const reportDir = path.join(repository, "lib/e2e/test-results");
fs.mkdirSync(reportDir, { recursive: true });
const quote = String.fromCharCode(96);
const inline = new RegExp(quote + "([^" + quote + "]+)" + quote, "g");
const rows = fs.readFileSync(path.join(repository, "docs/canonical-credentials.md"), "utf8")
  .split(/\r?\n/).filter(line => line.trim().startsWith("|"))
  .map(line => line.split("|").slice(1, -1).map(cell => cell.trim()));
const account = rows.slice(2).find(row => /\badmin\b/i.test(row[2] || ""));
if (!account) throw new Error("Canonical administrator test account is unavailable");
const logins = [...account[0].matchAll(inline)].map(match => match[1]);
const password = [...account[1].matchAll(inline)][0]?.[1];
const username = logins.find(login => login === "admin") || logins[0];
if (!username || !password) throw new Error("Canonical test account format is unsupported");

const api = await request.newContext({ baseURL: origin });
const login = await api.post("/api/auth/login", { data: { username, password }, timeout: 30000 });
if (!login.ok()) throw new Error("Canonical account authentication returned HTTP " + login.status());
const state = await api.storageState();
const browser = await chromium.launch({ headless: true });
const pages = [
  { name: "Work Hub", route: "/work-hub", heading: "Work calendar" },
  { name: "ATLAS", route: "/equipment-tracking", heading: "Equipment map" },
  { name: "SiteCom", route: "/site-security", heading: "Check-ins" },
  { name: "VNDRLY/U", route: "/vndrly-u", region: "VNDRLY/U catalog" },
  { name: "Workflows", route: "/workflows", heading: "Workflows" },
];
const results = [];
try {
  for (const target of pages) {
    const context = await browser.newContext({
      storageState: { cookies: state.cookies, origins: [] },
      serviceWorkers: "block",
      viewport: { width: 1440, height: 1000 },
    });
    // Authentication above is the only permitted non-read request.
    await context.route("**/*", async route => {
      if (!["GET", "HEAD", "OPTIONS"].includes(route.request().method())) {
        await route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"Read-only load verification"}' });
      } else await route.continue();
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message.slice(0, 500)));
    let authRequests = 0;
    page.on("request", req => { if (new URL(req.url()).pathname === "/api/auth/me") authRequests++; });
    await page.addInitScript(target => {
      window.__vndrlyLoadProbe = { frameMs: null };
      let scheduled = false;
      const check = () => {
        if (scheduled || window.__vndrlyLoadProbe.frameMs !== null) return;
        const elements = target.region
          ? [...document.querySelectorAll("[aria-label]")].filter(el => el.getAttribute("aria-label") === target.region)
          : [...document.querySelectorAll("h1,h2,h3,[role=heading]")].filter(el => el.textContent.trim() === target.heading);
        const element = elements.find(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
        if (!element) return;
        scheduled = true;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (element.isConnected && element.getClientRects().length) window.__vndrlyLoadProbe.frameMs = performance.now();
          else { scheduled = false; check(); }
        }));
      };
      new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "hidden"] });
      document.addEventListener("DOMContentLoaded", check);
      check();
    }, target);
    const authResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/me", { timeout: 30000 });
    try {
      await page.goto(origin + target.route, { waitUntil: "commit", timeout: 30000 });
      await page.waitForFunction(() => window.__vndrlyLoadProbe?.frameMs !== null && window.__vndrlyLoadProbe?.frameMs !== undefined, { timeout: 30000 });
      const session = await authResponse;
      if (session.status() !== 200) throw new Error("Fresh session verification returned HTTP " + session.status());
      const measured = await page.evaluate(() => ({
        frameMs: window.__vndrlyLoadProbe.frameMs,
        entry: performance.getEntriesByType("resource")
          .filter(item => new URL(item.name).pathname === "/assets/index-B-2hgZpH.js")
          .map(item => ({ path: new URL(item.name).pathname, transferBytes: item.transferSize, decodedBytes: item.decodedBodySize })),
        auth: performance.getEntriesByType("resource")
          .filter(item => new URL(item.name).pathname === "/api/auth/me")
          .map(item => ({ startMs: item.startTime, endMs: item.responseEnd, transferBytes: item.transferSize })),
      }));
      results.push({ page: target.name, ...measured, authRequests, errors });
    } catch (error) {
      void authResponse.catch(() => undefined);
      results.push({ page: target.name, failure: error.message.slice(0, 500), authRequests, errors });
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await api.dispose();
}
const report = {
  deployedCommit: "383ae27392106373915114f68255dcd39b5d405e",
  method: "Independent Chromium, fresh context per route, no persisted page state, HTTP cache disabled, service workers blocked, card structure timestamped after two animation frames; only authentication may write.",
  results,
};
fs.writeFileSync(path.join(reportDir, "production-page-loads.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (results.some(result => result.failure || result.frameMs > 2000 || !result.entry?.some(entry => entry.transferBytes > 0) || result.authRequests !== 1 || result.errors.length)) {
  throw new Error("One or more uncached production frame checks failed");
}
