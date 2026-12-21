// Quick visual sanity check: grabs a handful of screenshots without doing a full render.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dist', 'quick-preview');

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(pathToFileURL(path.join(ROOT, 'dist', 'index.html')).href);

  const shots = [
    { t: 1200, name: 's0-open.png' },
    { t: 4500, name: 's1-hook.png' },
    { t: 51000, name: 's4-steps.png' },
    { t: 104500, name: 's6-endcard.png' },
  ];
  let last = 0;
  for (const s of shots) {
    await page.waitForTimeout(s.t - last);
    last = s.t;
    await page.screenshot({ path: path.join(OUT, s.name) });
    console.log('Captured', s.name);
  }
  await browser.close();
}

main().catch((err) => { console.error(err); process.exit(1); });
