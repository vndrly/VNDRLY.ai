import { access, readdir, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const REQUIRED_SCENES = [
  "problem",
  "answer",
  "verified-entry",
  "live-awareness",
  "intelligence",
  "pilot-close",
];
const REQUIRED_COPY = ["Mid Consolutions", "Flywheel Energy", "Flywheel Energy Spur", "VNDRLY.ai"];
const EXPECTED_DURATION_MS = 120_000;
const FINAL_SENTENCE =
  "Let Mid Consolutions launch VNDRLY.ai Gate at Flywheel Energy Spur—and measure what a smarter gate can do.";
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
const mediaMetadataPath = resolve(commercialPublicRoot, "footage", "media-metadata.json");
const audioRootPath = resolve(commercialPublicRoot, "audio");
const audioMetadataPath = resolve(audioRootPath, "audio-metadata.json");
const captionsPath = resolve(commercialPublicRoot, "captions.vtt");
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
const USER_LOGO_HASHES = new Map([
  ["brand-vndrly-logo", "c22845a3d7c1d913e4393473efccdbf61c0b2ec3ed22efe37a867b3e8d59ca4e"],
  ["brand-midcon-logo", "0b7e2cbfdbce76882f5a1fcac318155cada18cb7bcde21d6d5825b8c4fad0de9"],
  ["brand-flywheel-logo", "f9e50431e13ea737951d45690dd31d2c5208512688e493287e508aa7d1cd9154"],
]);
const REQUIRED_PALETTE = ["#005DAA", "#0B4F7C", "#F5A623"];
const PILOT_CTA = "APPROVE THE VNDRLY.ai GATE PILOT AT FLYWHEEL ENERGY SPUR.";
const CAPTURE_POLICY_FORBIDDEN = [
  "vndrly.ai",
  "DATABASE_URL",
  "SUPABASE_SERVER_KEY",
  "storageState",
];
const REVIEW_AUDIO = new Map([
  ["audio-scratch-voiceover", {
    path: "artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/audio/voiceover.wav",
    sourceUrl: "repository://windows-offline-mark-review-voice",
    license: "Local Microsoft Mark review synthesis; not approved for final delivery",
  }],
  ["audio-original-music", {
    path: "artifacts/vndrly-commercial/public/campaigns/midcon-flywheel-gate/audio/music.wav",
    sourceUrl: "repository://original-synthesized-music",
    license: "Repository-created original instrumental",
  }],
]);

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
  const seenReviewAudio = new Set();
  const sceneSources = new Map();
  for (const component of REQUIRED_SCENE_COMPONENTS) {
    const sceneId = component.replace(/Scene$/, "").replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
    sceneSources.set(sceneId, await readFile(resolve(campaignRootPath, "scenes", `${component}.tsx`), "utf8"));
  }
  const commercialSource = await readFile(resolve(campaignRootPath, "MidconFlywheelGateCommercial.tsx"), "utf8");
  for (const asset of manifest) {
    for (const field of requiredFields) if (!(field in asset)) fail(`asset record is missing ${field}: ${asset.id ?? "unknown"}`);
    if (typeof asset.id !== "string" || !asset.id) fail("asset id must be a non-empty string");
    if (ids.has(asset.id)) fail(`duplicate asset id: ${asset.id}`);
    if (paths.has(asset.path)) fail(`duplicate asset path: ${asset.path}`);
    ids.add(asset.id);
    paths.add(asset.path);
    const expectedReviewAudio = REVIEW_AUDIO.get(asset.id);
    const isReviewAudio = asset.kind === "audio" && asset.approved === false &&
      expectedReviewAudio?.path === asset.path &&
      expectedReviewAudio?.sourceUrl === asset.sourceUrl &&
      expectedReviewAudio?.license === asset.license;
    if (expectedReviewAudio && !isReviewAudio) fail(`review audio provenance/status is invalid: ${asset.id}`);
    if (isReviewAudio) seenReviewAudio.add(asset.id);
    if (asset.approved !== true && !isReviewAudio) fail(`asset is not approved: ${asset.id}`);
    if (!Array.isArray(asset.usedInScenes)) fail(`usedInScenes must be an array: ${asset.id}`);
    const isRepositoryAsset = asset.sourceUrl.startsWith("repository://");
    if (!isRepositoryAsset && asset.usedInScenes.length === 0) fail(`external asset must be assigned to at least one scene: ${asset.id}`);
    for (const sceneId of asset.usedInScenes) {
      if (!REQUIRED_SCENES.includes(sceneId)) fail(`asset uses unknown scene ${sceneId}: ${asset.id}`);
      const sceneSource = sceneSources.get(sceneId);
      if (asset.kind === "footage" && !sceneSource.includes(JSON.stringify(asset.id))) fail(`declared footage use is not rendered in ${sceneId}: ${asset.id}`);
      if (asset.kind === "capture") {
        const alias = commercialSource.match(new RegExp(`(\\w+):\\s*resolveCampaignAsset\\(${JSON.stringify(asset.id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`))?.[1];
        if (!alias || !sceneSource.includes(`captures.${alias}`)) fail(`declared capture use is not rendered in ${sceneId}: ${asset.id}`);
      }
    }
    if (!isRepositoryAsset && !/^https:\/\//.test(asset.sourceUrl)) fail(`external asset needs an HTTPS source URL: ${asset.id}`);
    if (typeof asset.license !== "string" || !asset.license.trim()) fail(`asset needs a named license: ${asset.id}`);
    const evidencePath = resolve(repoRoot, asset.licenseEvidence);
    await access(evidencePath).catch(() => fail(`license evidence does not resolve: ${asset.id}`));
    await access(resolve(repoRoot, asset.path)).catch(() => fail(`approved asset does not resolve: ${asset.id}`));
    if (!isRepositoryAsset) {
      const evidence = await readFile(evidencePath, "utf8").catch(() => fail(`external license evidence must be readable text: ${asset.id}`));
      if (!evidence.includes(asset.sourceUrl)) fail(`license evidence does not include source URL: ${asset.id}`);
      const licenseToken = asset.license.toLowerCase().match(/(?:public domain|cc0|creative commons)/)?.[0];
      if (!licenseToken || !evidence.toLowerCase().includes(licenseToken)) fail(`license evidence does not name the recorded license: ${asset.id}`);
    }
  }
  for (const id of REVIEW_AUDIO.keys()) {
    if (!seenReviewAudio.has(id)) fail(`required review audio provenance is missing: ${id}`);
  }
  for (const [id, expectedHash] of USER_LOGO_HASHES) {
    const asset = manifest.find((entry) => entry.id === id);
    if (!asset || asset.kind !== "brand" || asset.approved !== true) fail(`user-approved logo is missing: ${id}`);
    const actualHash = createHash("sha256").update(await readFile(resolve(repoRoot, asset.path))).digest("hex");
    if (asset.sha256 !== expectedHash || actualHash !== expectedHash) fail(`user-approved logo exact-byte checksum mismatch: ${id}`);
    if (!asset.usedInScenes.includes("problem") || !asset.usedInScenes.includes("answer") || !asset.usedInScenes.includes("pilot-close")) {
      fail(`user-approved logo is not assigned to opening, product answer, and close: ${id}`);
    }
  }
  const footage = manifest.filter((asset) => asset.kind === "footage");
  if (footage.length !== 4) fail(`expected exactly four footage records, found ${footage.length}`);
  for (const filename of REQUIRED_FOOTAGE) {
    if (!footage.some((asset) => asset.path.endsWith(`/footage/${filename}`))) fail(`missing required footage: ${filename}`);
  }
  const publicFiles = [];
  async function collectMedia(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const entryPath = resolve(folder, entry.name);
      if (entry.isDirectory()) await collectMedia(entryPath);
      else if (/\.(?:png|jpe?g|webp|gif|mp4|mov|webm|m4v|wav|mp3|m4a|aac)$/i.test(entry.name)) publicFiles.push(relative(repoRoot, entryPath).replaceAll("\\", "/"));
    }
  }
  await collectMedia(commercialPublicRoot);
  for (const file of publicFiles) if (!paths.has(file)) fail(`campaign media has no provenance record: ${file}`);
  const assetResolver = await readFile(assetResolverPath, "utf8");
  for (const asset of manifest) {
    const publicPath = asset.path.replace(/^artifacts\/vndrly-commercial\/public\//, "");
    if (!assetResolver.includes(JSON.stringify(asset.id)) || !assetResolver.includes(JSON.stringify(publicPath))) fail(`asset resolver is not synchronized with manifest: ${asset.id}`);
  }
  const metadata = JSON.parse(await readFile(mediaMetadataPath, "utf8"));
  const metadataByFile = new Map(metadata.map((entry) => [entry.file, entry]));
  const ffprobePath = process.env.FFPROBE_PATH || "ffprobe";
  for (const asset of footage) {
    const filePath = resolve(repoRoot, asset.path);
    const filename = asset.path.split("/").at(-1);
    const expected = metadataByFile.get(filename);
    if (!expected) fail(`durable ffprobe metadata is missing: ${filename}`);
    let probe;
    try {
      const { stdout } = await execFileAsync(ffprobePath, ["-v", "error", "-show_entries", "format=duration:stream=codec_name,width,height,r_frame_rate,pix_fmt,codec_type", "-of", "json", filePath]);
      probe = JSON.parse(stdout);
    } catch {
      fail(`ffprobe is required for --assets; set FFPROBE_PATH to a working executable (${ffprobePath})`);
    }
    const video = probe.streams.find((stream) => stream.codec_type === "video");
    const audioStreams = probe.streams.filter((stream) => stream.codec_type === "audio").length;
    const actual = { duration: Number(Number(probe.format.duration).toFixed(3)), codec: video?.codec_name, width: video?.width, height: video?.height, fps: video?.r_frame_rate, pixelFormat: video?.pix_fmt, audioStreams };
    for (const [field, value] of Object.entries({ duration: 8, codec: "h264", width: 1920, height: 1080, fps: "30/1", pixelFormat: "yuv420p", audioStreams: 0 })) {
      if (actual[field] !== value || expected[field] !== value) fail(`footage ${filename} has invalid ${field}: ${actual[field]}`);
    }
    const sha256 = createHash("sha256").update(await readFile(filePath)).digest("hex");
    if (sha256 !== expected.sha256) fail(`footage checksum does not match durable metadata: ${filename}`);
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
  const fixturePlateRows = [...fixture.matchAll(/"(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY) • [A-Z0-9]+"/g)];
  if (fixturePlateRows.length < 12) fail(`controlled activity fixture must include at least twelve state-and-plate rows, found ${fixturePlateRows.length}`);
  if (!fixture.includes("DEMO_VEHICLE_ACTIVITY") || !captureScript.includes("DEMO_VEHICLE_ACTIVITY.length < 12")) {
    fail("capture path must enforce the twelve-vehicle fictional activity fixture");
  }
  if (!captureScript.includes('getByTestId("button-gate-voice")') || !captureScript.includes('locator("svg").isVisible()')) {
    fail("capture path must prove the current Gate microphone graphic is rendered");
  }
  for (const representative of ["Jordan Reed", "Dakota Shaw"]) {
    if (!captureScript.includes(representative)) fail(`capture path must verify representative activity row: ${representative}`);
  }

  console.log("Midcon Flywheel Gate capture policy validation passed.");
}

function countWords(value) {
  return value.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
}

function parseVttTimestamp(value) {
  const match = value.match(/^(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/);
  if (!match) fail(`invalid WebVTT timestamp: ${value}`);
  return ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1_000 + Number(match[4]);
}

async function probeAudio(filePath) {
  const ffprobePath = process.env.FFPROBE_PATH || "ffprobe";
  try {
    const { stdout } = await execFileAsync(ffprobePath, [
      "-v", "error", "-show_entries", "format=duration:stream=codec_name,codec_type,sample_rate,channels",
      "-of", "json", filePath,
    ]);
    return JSON.parse(stdout);
  } catch {
    fail(`ffprobe is required for --audio; set FFPROBE_PATH to a working executable (${ffprobePath})`);
  }
}

function inspectPcmTimeline(buffer, expectedSceneDurations, cueRanges) {
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    fail("voiceover must be a RIFF/WAVE file");
  }
  let offset = 12;
  let dataOffset = -1;
  let dataLength = -1;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkLength = buffer.readUInt32LE(offset + 4);
    if (chunkId === "data") {
      dataOffset = offset + 8;
      dataLength = chunkLength;
      break;
    }
    offset += 8 + chunkLength + (chunkLength % 2);
  }
  if (dataOffset < 0 || dataLength < 0) fail("voiceover WAV has no data chunk");
  const bytesPerFrame = 4;
  const expectedFrames = EXPECTED_DURATION_MS / 1_000 * 48_000;
  if (dataLength !== expectedFrames * bytesPerFrame) {
    fail(`voiceover timeline must contain exactly ${expectedFrames} frames, found ${dataLength / bytesPerFrame}`);
  }
  let sceneEndFrame = 0;
  function peakBetween(startFrame, endFrame) {
    let peak = 0;
    for (let frame = Math.max(0, startFrame); frame < Math.min(expectedFrames, endFrame); frame += 1) {
      const frameOffset = dataOffset + frame * bytesPerFrame;
      peak = Math.max(peak, Math.abs(buffer.readInt16LE(frameOffset)), Math.abs(buffer.readInt16LE(frameOffset + 2)));
    }
    return peak;
  }
  for (const scene of expectedSceneDurations) {
    sceneEndFrame += scene.durationMs / 1_000 * 48_000;
    const breathingStartFrame = sceneEndFrame - 24_000;
    const peak = peakBetween(breathingStartFrame, sceneEndFrame);
    if (peak > 64) fail(`${scene.id} does not preserve 500 ms of silent breathing room (peak sample ${peak})`);
  }

  const timestampRoundingFrames = Math.round(0.005 * 48_000);
  let previousEndFrame = 0;
  for (let index = 0; index < cueRanges.length; index += 1) {
    const cue = cueRanges[index];
    const startFrame = Math.round(cue.startMs / 1_000 * 48_000);
    const endFrame = Math.round(cue.endMs / 1_000 * 48_000);
    // Multi-line presentation cues are retimed proportionally inside each
    // validated scene. Sentence pauses may fall at a cue boundary, so the
    // authoritative guarantees here are no overlaps, exact copy, scene
    // containment, and no speech in uncovered timeline gaps.
    if (startFrame - previousEndFrame > timestampRoundingFrames * 2 && peakBetween(previousEndFrame + timestampRoundingFrames, startFrame - timestampRoundingFrames) > 256) {
      fail(`uncaptioned speech detected before cue ${index + 1}`);
    }
    previousEndFrame = endFrame;
  }
  if (peakBetween(previousEndFrame + timestampRoundingFrames, expectedFrames) > 256) {
    fail("uncaptioned speech detected after the final cue");
  }
}

async function validateAudio() {
  const voiceoverPath = resolve(audioRootPath, "voiceover.wav");
  const musicPath = resolve(audioRootPath, "music.wav");
  const creditsPath = resolve(audioRootPath, "CREDITS.md");
  const [voiceover, music, captions, credits, manifest, audioMetadata] = await Promise.all([
    probeAudio(voiceoverPath),
    probeAudio(musicPath),
    readFile(captionsPath, "utf8").catch(() => fail(`captions are missing: ${captionsPath}`)),
    readFile(creditsPath, "utf8").catch(() => fail(`audio credits are missing: ${creditsPath}`)),
    readFile(assetManifestPath, "utf8").then(JSON.parse).catch(() => fail("asset manifest is absent or invalid")),
    readFile(audioMetadataPath, "utf8").then(JSON.parse).catch(() => fail("audio metadata is absent or invalid")),
  ]);

  for (const [label, probe] of [["voiceover", voiceover], ["music", music]]) {
    const stream = probe.streams?.find((entry) => entry.codec_type === "audio");
    if (!stream) fail(`${label} has no audio stream`);
    if (stream.codec_name !== "pcm_s16le") fail(`${label} must be 16-bit PCM WAV, found ${stream.codec_name}`);
    if (Number(stream.sample_rate) !== 48_000) fail(`${label} must be 48 kHz, found ${stream.sample_rate}`);
    if (Number(stream.channels) !== 2) fail(`${label} must be stereo, found ${stream.channels} channels`);
  }
  const voiceDuration = Number(voiceover.format?.duration);
  const musicDuration = Number(music.format?.duration);
  if (Math.abs(voiceDuration - 120) > 1 / 48_000) fail(`voiceover duration must be exactly 120 seconds, found ${voiceDuration}`);
  if (musicDuration < voiceDuration) fail(`music must cover the voiceover (${musicDuration}s < ${voiceDuration}s)`);

  if (!captions.startsWith("WEBVTT")) fail("captions must begin with WEBVTT");
  const cues = [...captions.matchAll(/(\d{2}:\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}:\d{2}\.\d{3})\r?\n([\s\S]*?)(?=\r?\n\r?\n\d{2}:|$)/g)];
  if (cues.length === 0) fail("captions contain no valid cues");
  let previousEnd = -1;
  for (const cue of cues) {
    const start = parseVttTimestamp(cue[1]);
    const end = parseVttTimestamp(cue[2]);
    if (start < previousEnd) fail(`caption cue overlaps or moves backward at ${cue[1]}`);
    if (end <= start) fail(`caption cue has a non-positive duration at ${cue[1]}`);
    previousEnd = end;
  }
  if (previousEnd > EXPECTED_DURATION_MS) fail(`final caption ends after 120 seconds: ${previousEnd}ms`);

  const sceneDurationsMs = [15_000, 17_000, 26_000, 20_000, 24_000, 18_000];
  const sceneRanges = [];
  let sceneStartMs = 0;
  for (let sceneIndex = 0; sceneIndex < sceneDurationsMs.length; sceneIndex += 1) {
    sceneRanges.push({ start: sceneStartMs, end: sceneStartMs + sceneDurationsMs[sceneIndex] - 500, id: REQUIRED_SCENES[sceneIndex] });
    sceneStartMs += sceneDurationsMs[sceneIndex];
  }
  for (let cueIndex = 0; cueIndex < cues.length; cueIndex += 1) {
    const start = parseVttTimestamp(cues[cueIndex][1]);
    const end = parseVttTimestamp(cues[cueIndex][2]);
    const scene = sceneRanges.find((range) => start >= range.start && end <= range.end);
    if (!scene) fail(`caption cue ${cueIndex + 1} drifts outside its scene or breathing room`);
    const cueText = cues[cueIndex][3].replace(/\s+/g, " ").trim();
    if (cueText.length > 72) fail(`caption cue ${cueIndex + 1} exceeds 72 presentation-safe characters`);
  }

  const normalizedCaptionText = cues.map((cue) => cue[3].replace(/\s+/g, " ").trim()).join(" ").replace(/[\u2018\u2019]/g, "'").replace(/\u2014/g, "—");
  const source = await readFile(narrationSourcePath, "utf8");
  const sourceNarration = [...source.matchAll(/voiceover:\s*\n?\s*"([^"]*)"/g)].map((match) => match[1]).join(" ");
  if (normalizedCaptionText !== sourceNarration) fail("captions do not exactly match the approved narration source");

  const requiredAudioAssets = new Map([
    ["audio-scratch-voiceover", "audio/voiceover.wav"],
    ["audio-original-music", "audio/music.wav"],
  ]);
  for (const [id, suffix] of requiredAudioAssets) {
    const asset = manifest.find((entry) => entry.id === id);
    if (!asset || !asset.path.endsWith(suffix)) fail(`missing audio provenance record: ${id}`);
    if (asset.approved !== false) fail(`${id} must remain unapproved until user listening review`);
    const filename = suffix.split("/").at(-1);
    const metadata = audioMetadata.files?.find((entry) => entry.file === filename);
    if (!metadata) fail(`audio metadata is missing: ${filename}`);
    const sha256 = createHash("sha256").update(await readFile(resolve(audioRootPath, filename))).digest("hex");
    if (metadata.sha256 !== sha256) fail(`audio checksum does not match durable metadata: ${filename}`);
    if (metadata.sampleRate !== 48_000 || metadata.channels !== 2 || metadata.codec !== "pcm_s16le") {
      fail(`audio metadata is invalid: ${filename}`);
    }
  }
  const expectedSceneDurations = [
    { id: "problem", durationMs: 15_000 },
    { id: "answer", durationMs: 17_000 },
    { id: "verified-entry", durationMs: 26_000 },
    { id: "live-awareness", durationMs: 20_000 },
    { id: "intelligence", durationMs: 24_000 },
    { id: "pilot-close", durationMs: 18_000 },
  ];
  if (audioMetadata.timelineSampleCount !== 5_760_000 || audioMetadata.scenes?.length !== expectedSceneDurations.length) {
    fail("audio metadata does not describe the exact 120-second scene timeline");
  }
  let expectedStartSample = 0;
  for (const expected of expectedSceneDurations) {
    const scene = audioMetadata.scenes.find((entry) => entry.id === expected.id);
    const expectedSamples = expected.durationMs / 1_000 * 48_000;
    if (!scene || scene.sampleCount !== expectedSamples || scene.startSample !== expectedStartSample || scene.endSample !== expectedStartSample + expectedSamples || scene.duration !== expected.durationMs / 1_000) {
      fail(`audio metadata has timeline drift for scene: ${expected.id}`);
    }
    expectedStartSample += expectedSamples;
  }
  inspectPcmTimeline(
    await readFile(voiceoverPath),
    expectedSceneDurations,
    cues.map((cue) => ({ startMs: parseVttTimestamp(cue[1]), endMs: parseVttTimestamp(cue[2]) })),
  );
  for (const phrase of ["scratch", "not final", "user listening approval required", "repository-created"]) {
    if (!credits.toLowerCase().includes(phrase)) fail(`audio credits must disclose: ${phrase}`);
  }
  console.log(`Midcon Flywheel Gate audio validation passed: ${voiceDuration.toFixed(3)}s scratch voice, ${musicDuration.toFixed(3)}s music, ${cues.length} exact caption cues.`);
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
  if (/(?:>|alt="|aria-label=")[^<"\n]*Vendorly/i.test(allSceneSource) || /title:\s*"[^"]*Vendorly/i.test(campaign)) {
    fail("visible campaign copy must use the exact VNDRLY.ai spelling");
  }
  for (const label of ["VNDRLY.ai", "Mid Consolutions", "Flywheel Energy"]) {
    if (!allSceneSource.includes(label)) fail(`opening/product/close brand lockup is missing: ${label}`);
  }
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
  if (process.argv.includes("--audio")) {
    await validateAudio();
    return;
  }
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
  if (wordCount < 250 || wordCount > 290) {
    fail(`expected narration word count between 250 and 290, found ${wordCount}`);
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
