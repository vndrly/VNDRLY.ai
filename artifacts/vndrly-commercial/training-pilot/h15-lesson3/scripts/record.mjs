// Records dist/index.html with Playwright/Chromium at 1920x1080 for the
// exact timeline duration computed by build.mjs.
import { chromium } from 'playwright';
import { readFile, mkdir, rename, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const RAW_DIR = path.join(DIST, 'raw');

async function main() {
  const { totalMs } = JSON.parse(await readFile(path.join(DIST, 'timeline.json'), 'utf8'));
  await mkdir(RAW_DIR, { recursive: true });

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: RAW_DIR, size: { width: 1920, height: 1080 } },
  });
  const page = await context.newPage();

  const url = pathToFileURL(path.join(DIST, 'index.html')).href;
  console.log('Loading', url);
  await page.goto(url);

  const waitMs = totalMs + 800; // small tail buffer
  console.log(`Recording for ${waitMs}ms...`);
  await page.waitForTimeout(waitMs);

  await context.close();
  await browser.close();

  const files = await readdir(RAW_DIR);
  const webm = files.find(f => f.endsWith('.webm'));
  if (!webm) throw new Error('No .webm produced by Playwright recording');

  const finalPath = path.join(DIST, 'scene-silent.webm');
  await rename(path.join(RAW_DIR, webm), finalPath);
  console.log('Wrote', finalPath);
}

main().catch((err) => { console.error(err); process.exit(1); });
