#!/usr/bin/env node
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const exportScriptUrl = new URL("./export-video.mjs", import.meta.url);
const source = await readFile(exportScriptUrl, "utf8");
const captureHooks = await readFile(new URL("../src/lib/video/hooks.ts", import.meta.url), "utf8");

assert.match(source, /export\s*\{[^}]*resolveExportConfiguration/s, "exporter must expose its deterministic configuration contract");

const {
  buildCaptureUrl,
  ffmpegConcatPath,
  finalize,
  invalidateOfficialOutput,
  parseArguments,
  resolveAudioInputs,
  resolveExportConfiguration,
  startCaptureTimeline,
} = await import(exportScriptUrl.href);

const campaign = resolveExportConfiguration("midcon-flywheel-gate");
assert.equal(campaign.campaign, "midcon-flywheel-gate");
assert.deepEqual(campaign.durations, [15_000, 17_000, 26_000, 20_000, 24_000, 18_000]);
assert.equal(campaign.totalMs, 120_000);
assert.equal(campaign.output, "midcon-flywheel-vndrly-ai-gate-final-candidate.mp4");
assert.equal(campaign.chunks.length, 2);
assert.deepEqual(campaign.chunks.map(({ startScene, endScene }) => [startScene, endScene]), [[0, 3], [3, 6]]);
assert.deepEqual(campaign.chunks.map(({ durationMs }) => durationMs), [58_000, 62_000]);
assert.ok(campaign.chunks.every((chunk) => chunk.durationMs <= 70_000), "campaign chunks must not exceed 70 seconds");

const captureUrl = new URL(buildCaptureUrl("http://127.0.0.1:80/vndrly-commercial/", campaign, 3));
assert.equal(captureUrl.searchParams.get("campaign"), "midcon-flywheel-gate");
assert.equal(captureUrl.searchParams.get("capture"), "1");
assert.equal(captureUrl.searchParams.get("captureHandshake"), "1");
assert.equal(captureUrl.searchParams.get("startScene"), "3");
assert.equal(parseArguments(["--campaign", "midcon-flywheel-gate", "all"]).mode, "all");
assert.equal(parseArguments(["--campaign", "midcon-flywheel-gate", "all"]).config.output, "midcon-flywheel-vndrly-ai-gate-final-candidate.mp4");

const defaults = resolveExportConfiguration();
assert.equal(defaults.campaign, "default");
assert.equal(defaults.query, "");
assert.deepEqual(defaults.durations, [12_000, 20_000, 10_000, 17_000, 15_000, 15_000, 22_000, 15_000, 10_000, 27_000, 16_000, 10_000, 12_000, 11_000, 14_000, 14_000]);
assert.equal(defaults.totalMs, 240_000);
assert.equal(defaults.output, "vndrly-commercial.mp4");
assert.deepEqual(defaults.chunks.map(({ startScene, endScene }) => [startScene, endScene]), [[0, 6], [6, 10], [10, 16]]);

const audio = resolveAudioInputs(campaign);
assert.equal(audio.mode, "wav");
assert.ok(audio.music.endsWith(path.join("midcon-flywheel-gate", "audio", "music.wav")));
assert.ok(audio.voiceover.endsWith(path.join("midcon-flywheel-gate", "audio", "voiceover.wav")));
assert.equal(resolveAudioInputs(defaults).mode, "legacy");

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
assert.equal(packageJson.scripts["export:video"], "node scripts/export-video.mjs");
assert.equal(packageJson.scripts["export:midcon-flywheel-gate"], "node scripts/export-video.mjs --campaign midcon-flywheel-gate all");

const handshakeEvents = [];
const marker = await startCaptureTimeline({
  async waitForFunction(_predicate, argument, options) {
    handshakeEvents.push(["ready", argument, options.timeout]);
  },
  async evaluate(_start) {
    handshakeEvents.push(["start"]);
    return 1_725_000_123.5;
  },
});
assert.equal(marker, 1_725_000_123.5);
assert.deepEqual(handshakeEvents, [["ready", null, 30_000], ["start"]]);

assert.equal(ffmpegConcatPath("C:\\Render Jobs\\O'Brien\\chunk-1.mp4"), "C:/Render Jobs/O'\\''Brien/chunk-1.mp4");

const tempRoot = await mkdtemp(path.join(os.tmpdir(), "vndrly-export-contract-"));
try {
  const videoOutDir = path.join(tempRoot, "video");
  const rawDir = path.join(videoOutDir, "raw", campaign.campaign);
  const official = path.join(videoOutDir, campaign.output);
  const partial = path.join(rawDir, `${campaign.output}.partial.mp4`);
  await mkdir(rawDir, { recursive: true });
  await Promise.all([writeFile(official, "stale"), writeFile(partial, "partial")]);
  const invalidated = await invalidateOfficialOutput(campaign, { videoOutDir, rawDir });
  assert.deepEqual(invalidated, { finalMp4: official, partialMp4: partial });
  await assert.rejects(access(official));
  await assert.rejects(access(partial));

  await Promise.all([writeFile(official, "stale-again"), writeFile(partial, "partial-again")]);
  await assert.rejects(finalize(campaign, { videoOutDir, rawDir }), /missing chunk file/);
  await assert.rejects(access(official));
  await assert.rejects(access(partial));
} finally {
  await rm(tempRoot, { recursive: true, force: true });
}

assert.match(source, /rename\(partialMp4, finalMp4\)/, "only a completed partial file may become official output");
assert.match(captureHooks, /requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => \{/,
  "capture handshake must resolve from a committed browser paint");
assert.match(captureHooks, /window\.__VNDRLY_CAPTURE_MARK_STARTED__\?\.\(\)/,
  "paint fallback must complete the existing measured capture marker");
assert.match(captureHooks, /\[autoStart, currentScene, totalScenes, durationsArray, hasEnded, loop, onVideoEnd\]/,
  "scene advancement must begin when capture autoStart changes");

console.log("Midcon Flywheel Gate export contract passed.");
