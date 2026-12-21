// Injects the ElevenLabs-derived per-scene durations + captions into index.html
// producing a self-contained dist/index.html for Playwright to record.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function main() {
  const script = JSON.parse(await readFile(path.join(ROOT, 'script.json'), 'utf8'));
  const durations = JSON.parse(await readFile(path.join(ROOT, 'audio', 'durations.json'), 'utf8'));
  const template = await readFile(path.join(ROOT, 'index.html'), 'utf8');

  const narrated = script.scenes.map((scene) => ({
    id: scene.id,
    durationMs: Math.round(durations[scene.id] * 1000),
    caption: scene.text,
  }));

  const timeline = [];
  if (script.intro) timeline.push({ id: script.intro.id, durationMs: script.intro.durationMs, caption: '' });
  timeline.push(...narrated);
  if (script.outro) {
    // Reuses the last narrated scene's element (same id) so the branded
    // end card just holds an extra beat in silence instead of cutting hard.
    timeline.push({ id: narrated[narrated.length - 1].id, durationMs: script.outro.durationMs, caption: '' });
  }

  const totalMs = timeline.reduce((a, s) => a + s.durationMs, 0);
  console.log('Scene timeline (ms):', timeline.map(t => `${t.id}=${t.durationMs}`).join(', '));
  console.log('Total video duration:', (totalMs / 1000).toFixed(2), 's');

  const out = template.replace('__TIMELINE_JSON__', JSON.stringify(timeline));

  await mkdir(path.join(ROOT, 'dist'), { recursive: true });
  await writeFile(path.join(ROOT, 'dist', 'index.html'), out);
  await writeFile(path.join(ROOT, 'dist', 'timeline.json'), JSON.stringify({ totalMs, timeline }, null, 2));
  console.log('Wrote dist/index.html');
}

main().catch((err) => { console.error(err); process.exit(1); });
