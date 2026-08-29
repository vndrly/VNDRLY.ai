#!/usr/bin/env node
/**
 * Export the VNDRLY commercial to an MP4 file via CHUNKED capture.
 *
 * Why chunked? Long-running detached export processes can be killed by
 * shortly after the parent shell exits, and its max foreground timeout is
 * 120 s. The full 240 s commercial cannot be captured in a single bash call.
 *
 * Workaround: split the timeline into 3 scene-aligned chunks of <=95 s each.
 * Every chunk is a self-contained Playwright session that:
 *   1. Loads the dev server with a paused capture handshake at startScene=N
 *   2. Starts on an explicit scene-boundary marker and records the exact duration
 *   3. Cleanly closes the context so the .webm is finalized
 *   4. Returns within ~110 s, well under the bash limit
 *
 * Modes:
 *   node scripts/export-video.mjs chunk <chunkId>     # 1, 2, or 3
 *   node scripts/export-video.mjs finalize            # concat+mux to mp4
 *   node scripts/export-video.mjs all                 # legacy single-shot
 *
 * Output: artifacts/vndrly-commercial/dist/video/vndrly-commercial.mp4
 */
import { spawn } from 'node:child_process';
import { mkdir, rm, readdir, stat, writeFile, rename, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const VIDEO_OUT_DIR = path.join(DIST_DIR, 'video');
const DEFAULT_RAW_DIR = path.join(VIDEO_OUT_DIR, 'raw');
const BASE_PATH = '/vndrly-commercial/';

// Must match SCENE_DURATIONS in src/components/video/VideoTemplate.tsx (ms).
const DEFAULT_DURATIONS = [
  12000, // 0  hook
  20000, // 1  pain
  10000, // 2  enter
  17000, // 3  principals
  15000, // 4  sites
  15000, // 5  catalog
  22000, // 6  hotlist
  15000, // 7  onboarding
  10000, // 8  dispatch
  27000, // 9  execution
  16000, // 10 crew
  10000, // 11 parts
  12000, // 12 visitors
  11000, // 13 accounting
  14000, // 14 analytics
  14000, // 15 trust
];
// Scene-aligned chunks (each <=95 s of recording so we fit in bash's 120 s
// foreground timeout). { startScene inclusive, endScene exclusive }
const DEFAULT_CHUNKS = [
  { id: 1, startScene: 0, endScene: 6 },   // 89 s
  { id: 2, startScene: 6, endScene: 10 },  // 74 s
  { id: 3, startScene: 10, endScene: 16 }, // 77 s
];

const EXPORT_CAMPAIGNS = {
  default: {
    query: '',
    durations: DEFAULT_DURATIONS,
    output: 'vndrly-commercial.mp4',
    chunks: DEFAULT_CHUNKS,
  },
  'midcon-flywheel-gate': {
    query: 'campaign=midcon-flywheel-gate',
    durations: [15_000, 17_000, 26_000, 20_000, 24_000, 18_000],
    output: 'midcon-flywheel-vndrly-ai-gate-final-candidate.mp4',
    chunks: [
      { id: 1, startScene: 0, endScene: 3 },
      { id: 2, startScene: 3, endScene: 6 },
    ],
  },
};

// A short encoded tail protects the last boundary frame; finalize discards it.
const CAPTURE_TAIL_MS = 500;

function log(msg) {
  process.stdout.write(`[export-video] ${msg}\n`);
}

process.on('uncaughtException', (err) => {
  process.stderr.write(`[export-video] UNCAUGHT: ${err?.stack || err}\n`);
  process.exit(2);
});
process.on('unhandledRejection', (err) => {
  process.stderr.write(`[export-video] UNHANDLED: ${err?.stack || err}\n`);
  process.exit(2);
});

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`));
    });
  });
}

async function findLatestWebm(dir) {
  const files = await readdir(dir);
  const webms = [];
  for (const f of files) {
    if (f.endsWith('.webm')) {
      const p = path.join(dir, f);
      const s = await stat(p);
      webms.push({ path: p, mtime: s.mtimeMs, size: s.size });
    }
  }
  webms.sort((a, b) => b.mtime - a.mtime);
  return webms[0] ?? null;
}

function chunkDurationMs(chunk, durations) {
  let ms = 0;
  for (let i = chunk.startScene; i < chunk.endScene; i++) ms += durations[i];
  return ms;
}

function resolveExportConfiguration(campaign = 'default') {
  const definition = EXPORT_CAMPAIGNS[campaign];
  if (!definition) {
    throw new Error(`unknown campaign: ${campaign} (use default | midcon-flywheel-gate)`);
  }
  const durations = [...definition.durations];
  const chunks = definition.chunks.map((chunk) => ({
    ...chunk,
    durationMs: chunkDurationMs(chunk, durations),
  }));
  return {
    campaign,
    query: definition.query,
    durations,
    output: definition.output,
    chunks,
    totalMs: durations.reduce((sum, duration) => sum + duration, 0),
  };
}

function buildCaptureUrl(baseUrl, config, startScene) {
  const url = new URL(baseUrl);
  const campaignParams = new URLSearchParams(config.query);
  for (const [key, value] of campaignParams) url.searchParams.set(key, value);
  url.searchParams.set('capture', '1');
  url.searchParams.set('captureHandshake', '1');
  url.searchParams.set('startScene', String(startScene));
  return url.toString();
}

function rawDirectoryFor(config) {
  return config.campaign === 'default'
    ? DEFAULT_RAW_DIR
    : path.join(DEFAULT_RAW_DIR, config.campaign);
}

async function captureChunk(chunkId, config) {
  const chunk = config.chunks.find((candidate) => candidate.id === chunkId);
  if (!chunk) throw new Error(`unknown chunk id ${chunkId} (use ${config.chunks.map((candidate) => candidate.id).join(', ')})`);

  const baseUrl = process.env.EXPORT_BASE_URL || `http://127.0.0.1:80${BASE_PATH}`;
  const probe = await fetch(baseUrl, { method: 'GET' }).catch(() => null);
  if (!probe?.ok) {
    throw new Error(`expected 200 from ${baseUrl} — is the vndrly-commercial workflow running?`);
  }

  const rawDir = rawDirectoryFor(config);
  await mkdir(rawDir, { recursive: true });
  // A newly captured chunk invalidates any previous completed output. Finalize
  // publishes atomically from a .partial file only after every stage succeeds.
  await rm(path.join(VIDEO_OUT_DIR, config.output), { force: true });
  const chunkDir = path.join(rawDir, `chunk-${chunk.id}`);
  await rm(chunkDir, { recursive: true, force: true });
  await mkdir(chunkDir, { recursive: true });

  const recordMs = chunk.durationMs;
  log(`chunk ${chunk.id}: scenes [${chunk.startScene}..${chunk.endScene}) → ${(recordMs / 1000).toFixed(1)}s`);

  const { execSync } = await import('node:child_process');
  let executablePath;
  try {
    executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || execSync('command -v chromium', { encoding: 'utf8' }).trim();
  } catch {
    executablePath = undefined;
  }
  log(`launching chromium @ 1280x720 ${executablePath ? `(${executablePath})` : '(playwright bundled)'} ...`);
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      '--disable-gpu-sandbox',
    ],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
      recordVideo: { dir: chunkDir, size: { width: 1280, height: 720 } },
    });
    const page = await context.newPage();
    const videoEpochMs = await page.evaluate(() => performance.timeOrigin);
    page.on('pageerror', (e) => log(`PAGE ERROR: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') log(`PAGE CONSOLE ERR: ${m.text()}`);
    });
    const targetUrl = buildCaptureUrl(baseUrl, config, chunk.startScene);
    log(`opening ${targetUrl}`);
    await page.goto(targetUrl, { waitUntil: 'load', timeout: 60_000 });
    const markerEpochMs = await startCaptureTimeline(page);
    const trimLeadMs = Math.max(0, markerEpochMs - videoEpochMs);

    log(`recording ${(recordMs / 1000).toFixed(1)}s after measured ${(trimLeadMs / 1000).toFixed(3)}s lead ...`);
    const t0 = Date.now();
    const tick = setInterval(() => {
      const elapsed = Math.round((Date.now() - t0) / 1000);
      log(`  ${elapsed}s / ${Math.round(recordMs / 1000)}s`);
    }, 5000);
    try {
      await page.waitForTimeout(recordMs + CAPTURE_TAIL_MS);
    } finally {
      clearInterval(tick);
    }

    log('closing context to flush webm ...');
    await context.close();
    await writeFile(path.join(rawDir, `chunk-${chunk.id}.json`), `${JSON.stringify({
      campaign: config.campaign,
      chunkId: chunk.id,
      startScene: chunk.startScene,
      endScene: chunk.endScene,
      durationMs: recordMs,
      trimLeadMs,
    }, null, 2)}\n`);
  } finally {
    await browser.close().catch(() => {});
  }

  const recorded = await findLatestWebm(chunkDir);
  if (!recorded) throw new Error(`no .webm produced for chunk ${chunk.id}`);
  const finalPath = path.join(rawDir, `chunk-${chunk.id}.webm`);
  await rm(finalPath, { force: true });
  await rename(recorded.path, finalPath);
  await rm(chunkDir, { recursive: true, force: true });
  log(`✓ chunk ${chunk.id} → ${finalPath} (${(recorded.size / 1024 / 1024).toFixed(2)} MB)`);
}

async function startCaptureTimeline(page) {
  await page.waitForFunction(() => typeof window.__VNDRLY_CAPTURE_START__ === 'function', null, { timeout: 30_000 });
  const markerEpochMs = await page.evaluate(() => window.__VNDRLY_CAPTURE_START__());
  if (!Number.isFinite(markerEpochMs)) throw new Error('capture-start handshake returned an invalid timing marker');
  return markerEpochMs;
}

function ffmpegConcatPath(filePath) {
  return filePath.replaceAll('\\', '/').replaceAll("'", "'\\''");
}

function resolveAudioInputs(config) {
  if (config.campaign === 'midcon-flywheel-gate') {
    const campaignAudio = path.join(ROOT, 'public', 'campaigns', config.campaign, 'audio');
    return {
      mode: 'wav',
      music: path.join(campaignAudio, 'music.wav'),
      voiceover: path.join(campaignAudio, 'voiceover.wav'),
    };
  }
  return { mode: 'legacy', muxScript: path.join(__dirname, 'mux-final.sh') };
}

async function invalidateOfficialOutput(config, directories = {}) {
  const videoOutDir = directories.videoOutDir ?? VIDEO_OUT_DIR;
  const rawDir = directories.rawDir ?? rawDirectoryFor(config);
  const finalMp4 = path.join(videoOutDir, config.output);
  const partialMp4 = path.join(rawDir, `${config.output}.partial.mp4`);
  await mkdir(rawDir, { recursive: true });
  await Promise.all([rm(finalMp4, { force: true }), rm(partialMp4, { force: true })]);
  return { finalMp4, partialMp4 };
}

async function finalize(config, directories = {}) {
  const rawDir = directories.rawDir ?? rawDirectoryFor(config);
  const videoOutDir = directories.videoOutDir ?? VIDEO_OUT_DIR;
  const { finalMp4, partialMp4 } = await invalidateOfficialOutput(config, { rawDir, videoOutDir });
  // Verify all chunks present
  for (const c of config.chunks) {
    const p = path.join(rawDir, `chunk-${c.id}.webm`);
    if (!existsSync(p)) throw new Error(`missing chunk file: ${p}`);
    const metadata = JSON.parse(await readFile(path.join(rawDir, `chunk-${c.id}.json`), 'utf8'));
    if (metadata.campaign !== config.campaign || metadata.chunkId !== c.id || metadata.durationMs !== c.durationMs || metadata.startScene !== c.startScene || metadata.endScene !== c.endScene || !Number.isFinite(metadata.trimLeadMs) || metadata.trimLeadMs < 0) {
      throw new Error(`chunk timing metadata does not match export configuration: chunk ${c.id}`);
    }
    c.trimLeadMs = metadata.trimLeadMs;
  }

  // Step 1: each chunk webm → silent mp4, trimmed to its measured handshake marker.
  const partMp4s = [];
  for (const c of config.chunks) {
    const inWebm = path.join(rawDir, `chunk-${c.id}.webm`);
    const outMp4 = path.join(rawDir, `chunk-${c.id}.mp4`);
    const dur = c.durationMs / 1000;
    log(`transcoding chunk ${c.id} → ${outMp4} (trim ${c.trimLeadMs.toFixed(1)}ms, ${dur}s)`);
    await run('ffmpeg', [
      '-y',
      '-ss', (c.trimLeadMs / 1000).toFixed(6),
      '-i', inWebm,
      '-t', dur.toFixed(3),
      '-vf', 'scale=1920:1080:flags=lanczos,fps=30',
      '-c:v', 'libx264',
      '-preset', 'medium',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-an',
      outMp4,
    ]);
    partMp4s.push(outMp4);
  }

  // Step 2: concat the part mp4s into one silent mp4
  const concatList = path.join(rawDir, 'concat.txt');
  await writeFile(concatList, partMp4s.map((partPath) => `file '${ffmpegConcatPath(partPath)}'`).join('\n'));
  const silentMp4 = path.join(rawDir, 'silent.mp4');
  log(`concatenating ${partMp4s.length} parts → ${silentMp4}`);
  await run('ffmpeg', [
    '-y',
    '-f', 'concat',
    '-safe', '0',
    '-i', concatList,
    '-c', 'copy',
    silentMp4,
  ]);

  // Step 3: mux voiceover + ducked music
  log('muxing voiceover + ducked music ...');
  const audio = resolveAudioInputs(config);
  if (audio.mode === 'wav') {
    await run('ffmpeg', [
      '-y', '-i', silentMp4,
      '-i', audio.music,
      '-i', audio.voiceover,
      '-filter_complex', '[1:a]volume=0.55[music];[2:a]volume=1.0,asplit=2[vo1][vo2];[music][vo1]sidechaincompress=threshold=0.05:ratio=8:attack=20:release=600[ducked];[ducked][vo2]amix=inputs=2:duration=first:dropout_transition=0,alimiter=limit=0.95[outa]',
      '-map', '0:v:0', '-map', '[outa]',
      '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
      '-shortest', partialMp4,
    ]);
  } else {
    await run('bash', [audio.muxScript, silentMp4, partialMp4]);
  }
  await rm(finalMp4, { force: true });
  await rename(partialMp4, finalMp4);

  const sz = (await stat(finalMp4)).size;
  log(`✓ wrote ${finalMp4} (${(sz / 1024 / 1024).toFixed(1)} MB)`);
}

function parseArguments(argv) {
  const args = [...argv];
  let campaign = 'default';
  const campaignIndex = args.indexOf('--campaign');
  if (campaignIndex !== -1) {
    if (!args[campaignIndex + 1]) throw new Error('--campaign requires a value');
    campaign = args[campaignIndex + 1];
    args.splice(campaignIndex, 2);
  }
  return { config: resolveExportConfiguration(campaign), mode: args[0], modeArgs: args.slice(1) };
}

async function main(argv = process.argv.slice(2)) {
  const { config, mode, modeArgs } = parseArguments(argv);
  if (mode === 'chunk') {
    const id = parseInt(modeArgs[0], 10);
    await captureChunk(id, config);
    return;
  }
  if (mode === 'finalize') {
    await finalize(config);
    return;
  }
  if (mode === 'reset') {
    const rawDir = rawDirectoryFor(config);
    await rm(rawDir, { recursive: true, force: true });
    await rm(path.join(VIDEO_OUT_DIR, config.output), { force: true });
    await mkdir(rawDir, { recursive: true });
    log(`reset ${path.relative(ROOT, rawDir)}/ and ${config.output}`);
    return;
  }
  if (mode === 'all' || !mode) {
    const rawDir = rawDirectoryFor(config);
    await rm(rawDir, { recursive: true, force: true });
    await rm(path.join(VIDEO_OUT_DIR, config.output), { force: true });
    await mkdir(rawDir, { recursive: true });
    for (const c of config.chunks) await captureChunk(c.id, config);
    await finalize(config);
    return;
  }
  throw new Error(`unknown mode: ${mode} (use chunk <id> | finalize | reset | all)`);
}

export {
  buildCaptureUrl,
  ffmpegConcatPath,
  finalize,
  invalidateOfficialOutput,
  parseArguments,
  resolveAudioInputs,
  resolveExportConfiguration,
  startCaptureTimeline,
};

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((err) => {
    console.error('[export-video] FAILED:', err);
    process.exit(1);
  });
}
