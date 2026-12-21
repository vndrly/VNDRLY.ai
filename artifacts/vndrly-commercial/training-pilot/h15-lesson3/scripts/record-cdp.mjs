// Frame-accurate capture that avoids Playwright's bundled recordVideo/ffmpeg
// entirely: drives Chrome via CDP Page.startScreencast, saves timestamped
// PNG frames, and writes an ffmpeg concat manifest with real per-frame
// durations so the final encode (done separately with system ffmpeg) has
// correct pacing regardless of how fast/slow capture ran.
import { chromium } from 'playwright';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const FRAMES_DIR = path.join(DIST, 'frames');

async function main() {
  const { totalMs } = JSON.parse(await readFile(path.join(DIST, 'timeline.json'), 'utf8'));

  await rm(FRAMES_DIR, { recursive: true, force: true });
  await mkdir(FRAMES_DIR, { recursive: true });

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });

  const url = pathToFileURL(path.join(DIST, 'index.html')).href;
  await page.goto(url);

  const cdp = await page.context().newCDPSession(page);

  const frames = []; // { file, tMs }
  let frameIdx = 0;
  const startTime = Date.now();

  cdp.on('Page.screencastFrame', async (params) => {
    const tMs = Date.now() - startTime;
    const file = `frame_${String(frameIdx).padStart(6, '0')}.png`;
    frameIdx += 1;
    await writeFile(path.join(FRAMES_DIR, file), Buffer.from(params.data, 'base64'));
    frames.push({ file, tMs });
    try {
      await cdp.send('Page.screencastFrameAck', { sessionId: params.sessionId });
    } catch { /* session may already be closing */ }
  });

  await cdp.send('Page.startScreencast', {
    format: 'png',
    everyNthFrame: 1,
    maxWidth: 1920,
    maxHeight: 1080,
  });

  const waitMs = totalMs + 500;
  console.log(`Capturing screencast for ${waitMs}ms...`);
  await page.waitForTimeout(waitMs);

  await cdp.send('Page.stopScreencast');
  await page.waitForTimeout(200); // let any in-flight frame writes settle

  await browser.close();

  if (frames.length < 2) throw new Error(`Only captured ${frames.length} frames — something is wrong`);

  // Build ffmpeg concat manifest with real per-frame durations (clamped to >=1ms).
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const cur = frames[i];
    const next = frames[i + 1];
    const durMs = next ? Math.max(1, next.tMs - cur.tMs) : Math.max(1, totalMs - cur.tMs);
    lines.push(`file '${cur.file}'`);
    lines.push(`duration ${(durMs / 1000).toFixed(3)}`);
  }
  // ffmpeg concat quirk: last file must be repeated without a duration line.
  lines.push(`file '${frames[frames.length - 1].file}'`);

  await writeFile(path.join(FRAMES_DIR, 'concat.txt'), lines.join('\n'));
  console.log(`Captured ${frames.length} frames over ${frames[frames.length - 1].tMs}ms. Wrote frames/concat.txt`);
}

main().catch((err) => { console.error(err); process.exit(1); });
