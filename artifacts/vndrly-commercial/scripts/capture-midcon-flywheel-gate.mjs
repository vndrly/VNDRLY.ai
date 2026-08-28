import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

import { DEMO_CONTEXT, installMidconFlywheelGateRoutes } from "./fixtures/midcon-flywheel-gate.mjs";

const CAPTURE_NAMES = ["staffed-entry.png", "plate-ocr.png", "live-roster.png", "gate-log.png", "exports.png"];
const CANONICAL_DEMO_USERNAMES = ["admin", "baker", "winchester", "mach", "exxon", "joe.boggs"];
const DEFAULT_BASE_URL = "http://127.0.0.1:5173";
const LOCAL_CHROMIUM_PATHS = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];
const outputDirectory = fileURLToPath(
  new URL("../public/campaigns/midcon-flywheel-gate/captures/", import.meta.url),
);

function argValue(name) {
  const position = process.argv.indexOf(name);
  return position === -1 ? null : process.argv[position + 1] ?? null;
}

function safeBaseUrl(value) {
  const url = new URL(value ?? DEFAULT_BASE_URL);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("--base-url must be an http or https URL");
  }
  return url;
}

function assertNoDemoCredentials(text, captureName) {
  const rendered = text.toLowerCase();
  const match = CANONICAL_DEMO_USERNAMES.find((username) => rendered.includes(username));
  if (match) throw new Error(`redaction check failed for ${captureName}: found ${match}`);
}

async function createPage(context, baseUrl, persona, externalResponses) {
  const page = await context.newPage();
  page.on("response", (response) => {
    const responseUrl = new URL(response.url());
    if (responseUrl.origin !== baseUrl.origin) externalResponses.add(responseUrl.origin);
  });
  await page.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== baseUrl.origin) {
      await route.abort();
      return;
    }
    if (requestUrl.pathname.startsWith("/api/")) {
      await route.fallback();
      return;
    }
    await route.continue();
  });
  await installMidconFlywheelGateRoutes(page, { persona });
  return page;
}

async function capture(page, name) {
  await page.screenshot({ path: `${outputDirectory}/${name}`, fullPage: false });
  assertNoDemoCredentials(await page.locator("body").innerText(), name);
}

async function openGate(page, baseUrl) {
  await page.goto(new URL("/gate", baseUrl).href, { waitUntil: "networkidle" });
  await page.getByTestId("gatekeeper-page").waitFor();
  await page.getByTestId("input-gate-first-name").waitFor();
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const baseUrl = safeBaseUrl(argValue("--base-url"));
  if (dryRun) {
    console.log(`Dry run: ${CAPTURE_NAMES.join(", ")}`);
    console.log("External requests: 0");
    return;
  }

  await mkdir(outputDirectory, { recursive: true });
  const executablePath = LOCAL_CHROMIUM_PATHS.find((candidate) => existsSync(candidate));
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const externalResponses = new Set();
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });

    const entry = await createPage(context, baseUrl, "gatekeeper", externalResponses);
    await openGate(entry, baseUrl);
    await entry.getByTestId("input-gate-first-name").fill(DEMO_CONTEXT.visitor.firstName);
    await entry.getByTestId("input-gate-last-name").fill(DEMO_CONTEXT.visitor.lastName);
    await entry.getByTestId("input-gate-company").fill(DEMO_CONTEXT.visitor.company);
    await entry.getByTestId("input-gate-plate").fill(DEMO_CONTEXT.visitor.vehiclePlate);
    await entry.locator("textarea").fill(DEMO_CONTEXT.visitor.purpose);
    await capture(entry, "staffed-entry.png");

    const plateInput = entry.locator('input[type="file"]').first();
    await plateInput.setInputFiles({
      name: "demo-plate.png",
      mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9r6zQAAAAASUVORK5CYII=", "base64"),
    });
    await entry.getByText(DEMO_CONTEXT.visitor.vehiclePlate, { exact: false }).last().waitFor();
    await capture(entry, "plate-ocr.png");

    const roster = await createPage(context, baseUrl, "gatekeeper", externalResponses);
    await openGate(roster, baseUrl);
    await roster.getByText(`${DEMO_CONTEXT.visitor.firstName} ${DEMO_CONTEXT.visitor.lastName}`, { exact: true }).first().waitFor();
    await capture(roster, "live-roster.png");

    const log = await createPage(context, baseUrl, "office", externalResponses);
    await log.goto(new URL("/gate-log", baseUrl).href, { waitUntil: "networkidle" });
    await log.getByTestId("gate-log-page").waitFor();
    await log.getByTestId("gate-log-on-site").waitFor();
    await capture(log, "gate-log.png");

    const exports = await createPage(context, baseUrl, "gatekeeper", externalResponses);
    await openGate(exports, baseUrl);
    await exports.getByRole("button", { name: "PDF" }).waitFor();
    await capture(exports, "exports.png");

    if (externalResponses.size > 0) {
      throw new Error(`external responses reached the capture: ${[...externalResponses].join(", ")}`);
    }
    console.log(`Captured ${CAPTURE_NAMES.length} PNGs at 1920x1080.`);
    console.log("External requests: 0");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
