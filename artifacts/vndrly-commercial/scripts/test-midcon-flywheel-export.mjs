#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const exportScriptUrl = new URL("./export-video.mjs", import.meta.url);
const source = await readFile(exportScriptUrl, "utf8");

assert.match(source, /export\s*\{[^}]*resolveExportConfiguration/s, "exporter must expose its deterministic configuration contract");

const {
  buildCaptureUrl,
  parseArguments,
  resolveExportConfiguration,
} = await import(exportScriptUrl.href);

const campaign = resolveExportConfiguration("midcon-flywheel-gate");
assert.equal(campaign.campaign, "midcon-flywheel-gate");
assert.deepEqual(campaign.durations, [15_000, 17_000, 26_000, 20_000, 24_000, 18_000]);
assert.equal(campaign.totalMs, 120_000);
assert.equal(campaign.output, "midcon-flywheel-vendorly-gate.mp4");
assert.equal(campaign.chunks.length, 2);
assert.deepEqual(campaign.chunks.map(({ startScene, endScene }) => [startScene, endScene]), [[0, 3], [3, 6]]);
assert.ok(campaign.chunks.every((chunk) => chunk.durationMs <= 70_000), "campaign chunks must not exceed 70 seconds");

const captureUrl = new URL(buildCaptureUrl("http://127.0.0.1:80/vndrly-commercial/", campaign, 3));
assert.equal(captureUrl.searchParams.get("campaign"), "midcon-flywheel-gate");
assert.equal(captureUrl.searchParams.get("capture"), "1");
assert.equal(captureUrl.searchParams.get("startScene"), "3");
assert.equal(parseArguments(["--campaign", "midcon-flywheel-gate", "all"]).mode, "all");
assert.equal(parseArguments(["--campaign", "midcon-flywheel-gate", "all"]).config.output, "midcon-flywheel-vendorly-gate.mp4");

const defaults = resolveExportConfiguration();
assert.equal(defaults.campaign, "default");
assert.equal(defaults.query, "");
assert.deepEqual(defaults.durations, [12_000, 20_000, 10_000, 17_000, 15_000, 15_000, 22_000, 15_000, 10_000, 27_000, 16_000, 10_000, 12_000, 11_000, 14_000, 14_000]);
assert.equal(defaults.totalMs, 240_000);
assert.equal(defaults.output, "vndrly-commercial.mp4");
assert.deepEqual(defaults.chunks.map(({ startScene, endScene }) => [startScene, endScene]), [[0, 6], [6, 10], [10, 16]]);
assert.match(source, /\.partial\.mp4/, "final output must be published from a partial file only after muxing succeeds");

console.log("Midcon Flywheel Gate export contract passed.");
