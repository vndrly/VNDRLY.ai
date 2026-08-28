import { access, readdir, readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_SCENES = [
  "problem",
  "answer",
  "verified-entry",
  "live-awareness",
  "intelligence",
  "pilot-close",
];
const REQUIRED_COPY = ["Mid Consolutions", "Flywheel Energy", "Flywheel Energy Spur", "Vendorly"];
const EXPECTED_DURATION_MS = 120_000;
const FINAL_SENTENCE =
  "Let Mid Consolutions launch Vendorly Gate at Flywheel Energy Spur—and measure what a smarter gate can do.";
const FORBIDDEN_CLAIMS = ["guarantees safety", "SOC 2 certified", "eliminates all risk", "fully autonomous"];

const scriptPath = fileURLToPath(new URL("../SCRIPT-MIDCON-FLYWHEEL-GATE.md", import.meta.url));
const narrationSourcePath = fileURLToPath(
  new URL("../src/campaigns/midcon-flywheel-gate/script.ts", import.meta.url),
);
const fixturePath = fileURLToPath(
  new URL("./fixtures/midcon-flywheel-gate.mjs", import.meta.url),
);
const captureScriptPath = fileURLToPath(
  new URL("./capture-midcon-flywheel-gate.mjs", import.meta.url),
);
const campaignRootPath = fileURLToPath(
  new URL("../src/campaigns/midcon-flywheel-gate", import.meta.url),
);
const appPath = fileURLToPath(new URL("../src/App.tsx", import.meta.url));
const assetManifestPath = fileURLToPath(
  new URL("../public/campaigns/midcon-flywheel-gate/assets.json", import.meta.url),
);
const assetResolverPath = fileURLToPath(
  new URL("../src/campaigns/midcon-flywheel-gate/assets.ts", import.meta.url),
);
const commercialPublicRoot = dirname(assetManifestPath);
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const REQUIRED_FOOTAGE = ["gate-arrival.mp4", "field-crew.mp4", "active-site.mp4", "site-wide.mp4"];
const REQUIRED_SCENE_COMPONENTS = [
  "ProblemScene",
  "AnswerScene",
  "VerifiedEntryScene",
  "LiveAwarenessScene",
  "IntelligenceScene",
  "PilotCloseScene",
];
const REQUIRED_CAPTURES = [
  "staffed-entry.png",
  "plate-ocr.png",
  "live-roster.png",
  "gate-log.png",
  "exports.png",
];
const REQUIRED_PALETTE = ["#005DAA", "#0B4F7C", "#F5A623"];
const PILOT_CTA = "APPROVE THE VENDORLY GATE PILOT AT FLYWHEEL ENERGY SPUR.";
const CAPTURE_POLICY_FORBIDDEN = [
  "vndrly.ai",
  "DATABASE_URL",
  "SUPABASE_SERVER_KEY",
  "storageState",
];

function fail(message) {
  throw new Error(`Midcon Flywheel Gate validation failed: ${message}`);
}

async function validateAssets() {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(assetManifestPath, "utf8"));
  } catch {
    fail(`asset manifest is absent or invalid: ${assetManifestPath}`);
  }
  if (!Array.isArray(manifest)) fail("asset manifest must be an array");
  const requiredFields = ["id", "kind", "path", "sourceUrl", "license", "licenseEvidence", "approved", "usedInScenes"];
  const ids = new Set();
  const paths = new Set();
  for (const asset of manifest) {
    for (const field of requiredFields) if (!(field in asset)) fail(`asset record is missing ${field}: ${asset.id ?? "unknown"}`);
    if (typeof asset.id !== "string" || !asset.id) fail("asset id must be a non-empty string");
    if (ids.has(asset.id)) fail(`duplicate asset id: ${asset.id}`);
    if (paths.has(asset.path)) fail(`duplicate asset path: ${asset.path}`);
    ids.add(asset.id);
    paths.add(asset.path);
    if (asset.approved !== true) fail(`asset is not approved: ${asset.id}`);
    if (!Array.isArray(asset.usedInScenes) || asset.usedInScenes.length === 0) fail(`asset must be assigned to at least one scene: ${asset.id}`);
    const isRepositoryAsset = asset.sourceUrl.startsWith("repository://");
    if (!isRepositoryAsset && !/^https:\/\//.test(asset.sourceUrl)) fail(`external asset needs an HTTPS source URL: ${asset.id}`);
    if (typeof asset.license !== "string" || !asset.license.trim()) fail(`asset needs a named license: ${asset.id}`);
    await access(resolve(repoRoot, asset.licenseEvidence)).catch(() => fail(`license evidence does not resolve: ${asset.id}`));
    await access(resolve(repoRoot, asset.path)).catch(() => fail(`approved asset does not resolve: ${asset.id}`));
  }
  const footage = manifest.filter((asset) => asset.kind === "footage");
  if (footage.length !== 4) fail(`expected exactly four footage records, found ${footage.length}`);
  for (const filename of REQUIRED_FOOTAGE) {
    if (!footage.some((asset) => asset.path.endsWith(`/footage/${filename}`))) fail(`missing required footage: ${filename}`);
  }
  const publicFiles = [];
  for (const folder of ["captures", "footage"]) {
    for (const entry of await readdir(resolve(commercialPublicRoot, folder), { withFileTypes: true })) {
      if (entry.isFile() && /\.(?:png|mp4)$/i.test(entry.name)) publicFiles.push(relative(repoRoot, resolve(commercialPublicRoot, folder, entry.name)).replaceAll("\\", "/"));
    }
  }
  for (const file of publicFiles) if (!paths.has(file)) fail(`campaign media has no provenance record: ${file}`);
  const assetResolver = await readFile(assetResolverPath, "utf8");
  for (const asset of manifest) {
    const publicPath = asset.path.replace(/^artifacts\/vndrly-commercial\/public\//, "");
    if (!assetResolver.includes(JSON.stringify(asset.id)) || !assetResolver.includes(JSON.stringify(publicPath))) fail(`asset resolver is not synchronized with manifest: ${asset.id}`);
  }
  console.log(`Midcon Flywheel Gate asset validation passed: ${manifest.length} provenance records, exactly four approved footage clips.`);
}

async function validateCapturePolicy() {
  let fixture;
  let captureScript;
  try {
    [fixture, captureScript] = await Promise.all([
      readFile(fixturePath, "utf8"),
      readFile(captureScriptPath, "utf8"),
    ]);
  } catch (error) {
    const target = error instanceof Error && "path" in error ? error.path : "capture fixture files";
    fail(`could not read capture fixture policy input: ${target}`);
  }

  const sources = [
    ["fixture", fixture],
    ["capture script", captureScript],
  ];
  for (const [label, source] of sources) {
    for (const forbidden of CAPTURE_POLICY_FORBIDDEN) {
      if (source.includes(forbidden)) fail(`${label} includes forbidden token: ${forbidden}`);
    }
    if (/\b(?:cookies|addCookies|setCookie)\s*\(/i.test(source)) {
      fail(`${label} includes a cookie-loading call`);
    }
  }

  if (!fixture.includes("page.route(") || !fixture.includes("route.fulfill(")) {
    fail("fixture must fulfill API responses from page.route() handlers");
  }
  if (!captureScript.includes("page.route(") || !captureScript.includes("route.abort(")) {
    fail("capture script must reject requests outside the fixture and local assets");
  }
  if (!fixture.includes("installHealthyGateEventSource")) {
    fail("fixture must keep the mocked Gate live connection healthy");
  }
  if (!captureScript.includes("isLoopbackCaptureOrigin")) {
    fail("capture script must restrict captures to a loopback origin");
  }
  if (!captureScript.includes("waitForEvent(\"download\")")) {
    fail("capture script must invoke and verify a real Gate export");
  }
  if (!captureScript.includes("verifyDryRun")) {
    fail("capture script dry run must exercise the route firewall");
  }
  if (!captureScript.includes("verifyExportPreviewFirewall")) {
    fail("capture script must regression-test the export preview firewall");
  }
  if (!fixture.includes("assertInsideFixtureGeofence")) {
    fail("fixture must reject check-ins without in-geofence coordinates");
  }
  if (!captureScript.includes('grantPermissions(["geolocation"]')) {
    fail("capture script must grant controlled geolocation permission");
  }
  if (!captureScript.includes('getByTestId("gate-live-flash")')) {
    fail("capture script must wait for the real checked-in confirmation state");
  }

  console.log("Midcon Flywheel Gate capture policy validation passed.");
}

function countWords(value) {
  return value.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
}

async function validateScenes() {
  const commercialPath = `${campaignRootPath}/MidconFlywheelGateCommercial.tsx`;
  let commercial;
  let campaign;
  let app;
  try {
    [commercial, campaign, app] = await Promise.all([
      readFile(commercialPath, "utf8"),
      readFile(`${campaignRootPath}/campaign.ts`, "utf8"),
      readFile(appPath, "utf8"),
    ]);
  } catch (error) {
    const target = error instanceof Error && "path" in error ? error.path : "campaign scene files";
    fail(`could not read scene validation input: ${target}`);
  }

  const sceneSources = [];
  for (const component of REQUIRED_SCENE_COMPONENTS) {
    if (!new RegExp(`import\\s+(?:\\{\\s*)?${component}(?:\\s*\\})?\\s+from`).test(commercial)) {
      fail(`missing scene import: ${component}`);
    }
    const source = await readFile(`${campaignRootPath}/scenes/${component}.tsx`, "utf8");
    sceneSources.push(source);
    const floatingClaims = [...source.matchAll(/<FloatingClaim[^>]*>([^<]+)<\/FloatingClaim>/g)];
    for (const claim of floatingClaims) {
      const words = countWords(claim[1]);
      if (words > 18) fail(`${component} floating copy exceeds 18 words: ${words}`);
    }
  }
  const allSceneSource = sceneSources.join("\n");
  const assetResolver = await readFile(assetResolverPath, "utf8");

  for (const capture of REQUIRED_CAPTURES) {
    if (!assetResolver.includes(capture)) fail(`missing capture filename: ${capture}`);
  }
  for (const color of REQUIRED_PALETTE) {
    if (!campaign.includes(color)) fail(`missing manifest palette value: ${color}`);
  }
  if (!allSceneSource.includes(PILOT_CTA)) fail("missing exact pilot call to action");
  if (!allSceneSource.includes("Check-in time") || !allSceneSource.includes("Live visibility") || !allSceneSource.includes("Reporting quality")) {
    fail("missing one or more pilot measures");
  }
  if (!app.includes('campaign === "midcon-flywheel-gate"')) fail("campaign query routing is missing");
  if (!commercial.includes('params.get("startScene")') || !commercial.includes("startScene,")) {
    fail("campaign player must parse and pass the startScene query parameter");
  }
  for (const contradictedOverlay of ["CASEY MORGAN", "PURPOSE • DELIVERY", "LOCATION PERMISSION REQUIRED"]) {
    if (allSceneSource.includes(contradictedOverlay)) {
      fail(`verified-entry overlay contradicts capture: ${contradictedOverlay}`);
    }
  }
  for (const capturedEvidence of [
    "HOST • FLYWHEEL ENERGY",
    "PURPOSE • COMPRESSOR INSPECTION",
    "GEOFENCE VERIFIED • CHECKED IN",
  ]) {
    if (!allSceneSource.includes(capturedEvidence)) {
      fail(`verified-entry overlay omits visible capture evidence: ${capturedEvidence}`);
    }
  }

  console.log("Midcon Flywheel Gate scene validation passed: six scenes, five captures, approved palette and CTA.");
}

async function main() {
  if (process.argv.includes("--assets")) {
    await validateAssets();
    return;
  }
  if (process.argv.includes("--scenes")) {
    await validateScenes();
    return;
  }
  if (process.argv.includes("--capture-policy")) {
    await validateCapturePolicy();
    return;
  }

  const [script, narrationSource] = await Promise.all([
    readFile(scriptPath, "utf8"),
    readFile(narrationSourcePath, "utf8"),
  ]);

  for (const scene of REQUIRED_SCENES) {
    if (!script.includes(`<!-- scene: ${scene} -->`)) {
      fail(`missing scene marker: ${scene}`);
    }
  }

  for (const copy of REQUIRED_COPY) {
    if (!script.includes(copy)) {
      fail(`missing required copy: ${copy}`);
    }
  }

  if (/vendor-lee/i.test(script)) {
    fail('forbidden pronunciation spelling: "vendor-lee"');
  }

  const sceneMarkers = [...script.matchAll(/<!-- scene: ([a-z-]+) -->/g)];
  if (sceneMarkers.length !== REQUIRED_SCENES.length) {
    fail(`expected exactly ${REQUIRED_SCENES.length} scene entries, found ${sceneMarkers.length}`);
  }

  const durationRows = [...script.matchAll(/^\| `([a-z-]+)` \| (\d+) \|/gm)];
  if (durationRows.length !== REQUIRED_SCENES.length) {
    fail(`expected exactly ${REQUIRED_SCENES.length} timing rows, found ${durationRows.length}`);
  }

  const totalDurationMs = durationRows.reduce((total, row) => total + Number(row[2]), 0);
  if (totalDurationMs !== EXPECTED_DURATION_MS) {
    fail(`expected total duration ${EXPECTED_DURATION_MS}, found ${totalDurationMs}`);
  }

  const narrationByScene = new Map(
    sceneMarkers.map((marker, index) => {
      const start = marker.index + marker[0].length;
      const end = sceneMarkers[index + 1]?.index ?? script.length;
      return [marker[1], script.slice(start, end).trim()];
    }),
  );
  const narration = sceneMarkers
    .map((marker) => {
      return narrationByScene.get(marker[1]);
    })
    .join(" ");
  const wordCount = narration.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
  if (wordCount < 250 || wordCount > 285) {
    fail(`expected narration word count between 250 and 285, found ${wordCount}`);
  }

  if (!narration.endsWith(FINAL_SENTENCE)) {
    fail("final sentence does not match the approved call to action");
  }

  for (const claim of FORBIDDEN_CLAIMS) {
    if (script.toLowerCase().includes(claim)) {
      fail(`forbidden claim: ${claim}`);
    }
  }

  const sourceScenes = [
    ...narrationSource.matchAll(
      /\{\s*id:\s*"([a-z-]+)",\s*voiceover:\s*"([^"]*)",?\s*\}/g,
    ),
  ];
  if (sourceScenes.length !== REQUIRED_SCENES.length) {
    fail(`expected exactly ${REQUIRED_SCENES.length} TypeScript narration scenes, found ${sourceScenes.length}`);
  }

  const sourceNarrationByScene = new Map(sourceScenes.map((scene) => [scene[1], scene[2]]));
  for (const scene of REQUIRED_SCENES) {
    const sourceNarration = sourceNarrationByScene.get(scene);
    if (sourceNarration === undefined) {
      fail(`missing TypeScript narration scene: ${scene}`);
    }
    if (sourceNarration !== narrationByScene.get(scene)) {
      fail(`TypeScript narration does not match Markdown for scene: ${scene}`);
    }
  }

  console.log(`Midcon Flywheel Gate script validation passed: 120 seconds, ${wordCount} words, source in sync.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
