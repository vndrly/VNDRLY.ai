import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

import {
  DEMO_CONTEXT,
  DEMO_VEHICLE_ACTIVITY,
  installHealthyGateEventSource,
  installMidconFlywheelGateRoutes,
} from "./fixtures/midcon-flywheel-gate.mjs";

const CAPTURE_NAMES = ["staffed-entry.png", "plate-ocr.png", "live-roster.png", "gate-log.png", "exports.png"];
const CANONICAL_DEMO_USERNAMES = ["admin", "baker", "winchester", "mach", "exxon", "joe.boggs"];
const DEFAULT_BASE_URL = "http://127.0.0.1:5173";
const LOOPBACK_CAPTURE_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const EXPORT_PREVIEW_PROBE_ORIGIN = "https://export-preview.invalid";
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
  if (!isLoopbackCaptureOrigin(url)) {
    throw new Error("--base-url must use a loopback-only capture origin");
  }
  return url;
}

function isLoopbackCaptureOrigin(url) {
  return LOOPBACK_CAPTURE_HOSTS.has(url.hostname.toLowerCase());
}

function assertNoDemoCredentials(text, captureName) {
  const rendered = text.toLowerCase();
  const match = CANONICAL_DEMO_USERNAMES.find((username) => rendered.includes(username));
  if (match) throw new Error(`redaction check failed for ${captureName}: found ${match}`);
}

async function createPage(context, baseUrl, persona, externalResponses, blockedExternalOrigins) {
  const page = await context.newPage();
  page.on("response", (response) => {
    const responseUrl = new URL(response.url());
    if (responseUrl.origin !== baseUrl.origin) externalResponses.add(responseUrl.origin);
  });
  await page.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== baseUrl.origin) {
      blockedExternalOrigins.add(requestUrl.origin);
      await route.abort();
      return;
    }
    if (requestUrl.pathname.startsWith("/api/")) {
      await route.fallback();
      return;
    }
    await route.continue();
  });
  await installHealthyGateEventSource(page);
  await installMidconFlywheelGateRoutes(page, { persona });
  return page;
}

async function configureControlledGeolocation(context, baseUrl) {
  await context.grantPermissions(["geolocation"], { origin: baseUrl.origin });
  await context.setGeolocation({
    latitude: DEMO_CONTEXT.site.latitude,
    longitude: DEMO_CONTEXT.site.longitude,
    accuracy: 8,
  });
}

async function capture(page, name) {
  await page.screenshot({ path: `${outputDirectory}/${name}`, fullPage: false });
  assertNoDemoCredentials(await page.locator("body").innerText(), name);
}

async function openGate(page, baseUrl) {
  await page.goto(new URL("/gate", baseUrl).href, { waitUntil: "networkidle" });
  await page.getByTestId("gatekeeper-page").waitFor();
  await page.getByTestId("input-gate-first-name").waitFor();
  const voiceButton = page.getByTestId("button-gate-voice");
  await voiceButton.waitFor();
  if (!(await voiceButton.locator("svg").isVisible())) {
    throw new Error("current Gate microphone graphic is missing from the controlled capture");
  }
}

async function waitForHealthyLiveConnection(page) {
  const liveConnection = page.getByTestId("live-connection-pill").first();
  await liveConnection.waitFor();
  await page.waitForFunction(() => {
    return document.querySelector('[data-testid="live-connection-pill"]')?.getAttribute("data-status") === "live";
  });
}

function assertNoExternalResponses(externalResponses) {
  if (externalResponses.size > 0) {
    throw new Error(`external responses reached the capture: ${[...externalResponses].join(", ")}`);
  }
}

async function verifyExportPreviewFirewall(context, baseUrl, externalResponses, blockedExternalOrigins) {
  const preview = await createPage(context, baseUrl, "gatekeeper", externalResponses, blockedExternalOrigins);
  const failedRequest = preview.waitForEvent(
    "requestfailed",
    (request) => request.url().startsWith(EXPORT_PREVIEW_PROBE_ORIGIN),
  );
  await preview.setContent(`<img src="${EXPORT_PREVIEW_PROBE_ORIGIN}/firewall-probe.png" alt="">`);
  await failedRequest;
  if (!blockedExternalOrigins.has(EXPORT_PREVIEW_PROBE_ORIGIN)) {
    throw new Error("export preview firewall did not abort the off-origin regression probe");
  }
  assertNoExternalResponses(externalResponses);
  await preview.close();
}

async function assertDistinctCaptures() {
  const hashes = await Promise.all(
    CAPTURE_NAMES.map(async (name) => {
      const contents = await readFile(`${outputDirectory}/${name}`);
      return [name, createHash("sha256").update(contents).digest("hex")];
    }),
  );
  if (new Set(hashes.map(([, hash]) => hash)).size !== CAPTURE_NAMES.length) {
    throw new Error("capture proof failed: required PNG views must be meaningfully distinct");
  }
}

async function launchBrowser() {
  const executablePath = LOCAL_CHROMIUM_PATHS.find((candidate) => existsSync(candidate));
  return chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
}

async function verifyDryRun(baseUrl) {
  const browser = await launchBrowser();
  const externalResponses = new Set();
  const blockedExternalOrigins = new Set();
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await configureControlledGeolocation(context, baseUrl);
    const page = await createPage(context, baseUrl, "gatekeeper", externalResponses, blockedExternalOrigins);
    await openGate(page, baseUrl);
    await waitForHealthyLiveConnection(page);
    await verifyExportPreviewFirewall(context, baseUrl, externalResponses, blockedExternalOrigins);
    assertNoExternalResponses(externalResponses);
  } finally {
    await browser.close();
  }
  console.log(`Dry-run fixture/firewall validation passed: ${CAPTURE_NAMES.join(", ")}`);
  console.log("External requests: 0");
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const baseUrl = safeBaseUrl(argValue("--base-url"));
  if (dryRun) {
    await verifyDryRun(baseUrl);
    return;
  }

  await mkdir(outputDirectory, { recursive: true });
  const browser = await launchBrowser();
  const externalResponses = new Set();
  const blockedExternalOrigins = new Set();
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await configureControlledGeolocation(context, baseUrl);

    const entry = await createPage(context, baseUrl, "gatekeeper", externalResponses, blockedExternalOrigins);
    await openGate(entry, baseUrl);
    await waitForHealthyLiveConnection(entry);
    await entry.getByTestId("input-gate-first-name").fill(DEMO_CONTEXT.visitor.firstName);
    await entry.getByTestId("input-gate-last-name").fill(DEMO_CONTEXT.visitor.lastName);
    await entry.getByTestId("input-gate-company").fill(DEMO_CONTEXT.visitor.company);
    await entry.getByTestId("input-gate-plate").fill(DEMO_CONTEXT.visitor.vehiclePlate);
    await entry.locator("textarea").fill(DEMO_CONTEXT.visitor.purpose);
    const plateInput = entry.locator('input[type="file"]').first();
    await plateInput.setInputFiles({
      name: "demo-plate.png",
      mimeType: "image/png",
      buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9r6zQAAAAASUVORK5CYII=", "base64"),
    });
    await entry.getByText(`Read ${DEMO_CONTEXT.visitor.vehiclePlate} from the photo.`, { exact: true }).waitFor();
    await capture(entry, "plate-ocr.png");
    await entry.getByRole("button", { name: "Check in visitor" }).click();
    const checkedInFlash = entry.getByTestId("gate-live-flash");
    await checkedInFlash.waitFor();
    await checkedInFlash.getByText(`${DEMO_CONTEXT.visitor.firstName} ${DEMO_CONTEXT.visitor.lastName}`, { exact: false }).waitFor();
    await capture(entry, "staffed-entry.png");

    const roster = await createPage(context, baseUrl, "gatekeeper", externalResponses, blockedExternalOrigins);
    await openGate(roster, baseUrl);
    await waitForHealthyLiveConnection(roster);
    await roster.getByText(`${DEMO_CONTEXT.visitor.firstName} ${DEMO_CONTEXT.visitor.lastName}`, { exact: true }).first().waitFor();
    await capture(roster, "live-roster.png");

    const log = await createPage(context, baseUrl, "office", externalResponses, blockedExternalOrigins);
    await log.goto(new URL("/gate-log", baseUrl).href, { waitUntil: "networkidle" });
    await log.getByTestId("gate-log-page").waitFor();
    await log.getByTestId("gate-log-on-site").waitFor();
    await waitForHealthyLiveConnection(log);
    if (DEMO_VEHICLE_ACTIVITY.length < 12) throw new Error("controlled activity fixture must include at least twelve vehicles");
    await log.getByText("Jordan Reed", { exact: true }).first().waitFor();
    await log.getByText("Dakota Shaw", { exact: true }).first().waitFor();
    await log.evaluate(() => { document.body.style.zoom = "0.75"; });
    await log.getByTestId("gate-log-history").scrollIntoViewIfNeeded();
    await capture(log, "gate-log.png");

    const exports = await createPage(context, baseUrl, "gatekeeper", externalResponses, blockedExternalOrigins);
    await openGate(exports, baseUrl);
    await waitForHealthyLiveConnection(exports);
    const downloadPromise = exports.waitForEvent("download");
    await exports.getByRole("button", { name: "Word" }).click();
    const download = await downloadPromise;
    if (download.suggestedFilename() !== "vndrly-gate-log.doc") {
      throw new Error(`unexpected Gate export filename: ${download.suggestedFilename()}`);
    }
    const exportPath = await download.path();
    if (!exportPath) throw new Error("Gate export did not produce a local file");
    const exportPage = await createPage(context, baseUrl, "gatekeeper", externalResponses, blockedExternalOrigins);
    await exportPage.setContent(await readFile(exportPath, "utf8"), { waitUntil: "load" });
    await exportPage.getByRole("heading", { name: "VNDRLY.ai Gate Log", exact: true }).waitFor();
    if (await exportPage.getByRole("heading", { name: "VNDRLY Gate Log", exact: true }).count()) {
      throw new Error("controlled export preview contains stale VNDRLY Gate Log branding");
    }
    await capture(exportPage, "exports.png");

    assertNoExternalResponses(externalResponses);
    await assertDistinctCaptures();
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
