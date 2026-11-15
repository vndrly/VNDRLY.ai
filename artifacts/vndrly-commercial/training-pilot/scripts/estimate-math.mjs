// Grounds the time/cost estimate in real source-content size (not a guess),
// then applies the pilot's measured production ratios.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve('C:/Users/JohnElerick/DEV/VNDRLY.ai/research/safety-program');
const NON_CONTENT_SUFFIXES = ['_intro', '_final', '_finish', '_scenarios', '_scenario'];
function isContentLessonId(id) {
  return !NON_CONTENT_SUFFIXES.some((s) => id.endsWith(s)) && !/^.+_final\d+$/.test(id) && !/_check\d*$/.test(id);
}
function words(s) { return (s.match(/\S+/g) || []).length; }

function extractLessons(courseObj) {
  const lessons =
    courseObj?.lessons || courseObj?.training?.lessons ||
    courseObj?.content?.training?.lessons || courseObj?.content?.lessons;
  if (!Array.isArray(lessons)) return null;
  const filtered = lessons.filter((l) => isContentLessonId(String(l.id || l.lessonId || '')));
  return (filtered.length ? filtered : lessons).map((l) => ({ body: l.body || '' }));
}

async function fromJsonFile(absPath) {
  const data = JSON.parse(await readFile(absPath, 'utf8'));
  const courses = Array.isArray(data) ? data
    : (data.courses ? (Array.isArray(data.courses) ? data.courses : Object.values(data.courses)) : [data]);
  const out = [];
  for (const course of courses) { const l = extractLessons(course); if (l) out.push(...l); }
  return out;
}
async function fromMjsFile(absPath) {
  const mod = await import(pathToFileURL(absPath).href + `?t=${Date.now()}`);
  const data = mod.default || mod.programs || {};
  const out = [];
  for (const course of Object.values(data)) { const l = extractLessons(course); if (l) out.push(...l); }
  return out;
}
async function fromMdFile(absPath) {
  const raw = await readFile(absPath, 'utf8');
  const lines = raw.split('\n');
  const h2Idx = lines.map((l, i) => ({ l, i })).filter((x) => /^##\s/.test(x.l));
  const pipeHeaders = h2Idx.filter((x) => x.l.includes('|'));
  const genericOpeners = /^##\s*(scored|observed|overview|summary|introduction)/i;
  let boundaries = pipeHeaders.length > 0 ? pipeHeaders : h2Idx.filter((x) => !genericOpeners.test(x.l));
  if (boundaries.length === 0) return [{ body: raw }];
  const out = [];
  for (let i = 0; i < boundaries.length; i++) {
    const start = boundaries[i].i;
    const end = i + 1 < boundaries.length ? boundaries[i + 1].i : lines.length;
    out.push({ body: lines.slice(start, end).join('\n') });
  }
  return out;
}

async function main() {
  const idx = JSON.parse(await readFile(path.join(ROOT, 'qualification-curriculum-index.json'), 'utf8'));
  const materials = new Set();
  for (const q of idx) for (const m of q.materials || []) materials.add(m);

  const wordCounts = [];
  for (const m of materials) {
    const abs = path.join(ROOT, m);
    const ext = path.extname(m);
    let rows = [];
    if (ext === '.json') rows = await fromJsonFile(abs);
    else if (ext === '.mjs') rows = await fromMjsFile(abs);
    else if (ext === '.md') rows = await fromMdFile(abs);
    for (const r of rows) wordCounts.push(words(r.body));
  }

  wordCounts.sort((a, b) => a - b);
  const sum = wordCounts.reduce((a, b) => a + b, 0);
  const mean = sum / wordCounts.length;
  const median = wordCounts[Math.floor(wordCounts.length / 2)];
  const p90 = wordCounts[Math.floor(wordCounts.length * 0.9)];

  console.log('Total lesson source units:', wordCounts.length);
  console.log('Source word count — min/median/mean/p90/max:', wordCounts[0], median, Math.round(mean), p90, wordCounts[wordCounts.length - 1]);
  console.log('Total source words across catalog:', sum);

  // Calibrated from the H15 pilot: 355 narration words / 101.7s audio = ~209 wpm.
  const WPM = 209;
  const CAP_SEC = 300; // user's 5-minute ceiling
  let totalSec = 0;
  const durations = [];
  for (const w of wordCounts) {
    const sec = Math.min((w / WPM) * 60, CAP_SEC);
    totalSec += sec;
    durations.push(sec);
  }
  durations.sort((a, b) => a - b);
  console.log('\n--- Estimated video duration (assumes narration word count == source word count, capped at 5 min) ---');
  console.log('Median/mean video length (s):', durations[Math.floor(durations.length / 2)].toFixed(0), (totalSec / durations.length).toFixed(0));
  console.log('Total narration minutes across catalog:', (totalSec / 60).toFixed(0));
  console.log('Total narration hours across catalog:', (totalSec / 3600).toFixed(1));

  // Pipeline wall time: capture (~1x video length) + encode (~1x video length) + ~30s overhead per video
  const pipelineSec = totalSec * 2 + wordCounts.length * 30;
  console.log('\n--- Mechanical pipeline wall time (capture 1x + encode 1x + 30s overhead/video) ---');
  console.log('Total pipeline hours:', (pipelineSec / 3600).toFixed(1));
  console.log('Total pipeline days (24h/day):', (pipelineSec / 86400).toFixed(2));

  // ElevenLabs cost range: $0.12-$0.30 per 1000 characters (~5.5 chars/word), using actual narration words (capped)
  const cappedWords = durations.map((s) => (s / 60) * WPM);
  const totalChars = cappedWords.reduce((a, b) => a + b, 0) * 5.5;
  console.log('\n--- ElevenLabs TTS cost estimate (rate depends on your plan tier) ---');
  console.log('Total characters (approx):', Math.round(totalChars));
  console.log('At $0.12/1k chars:', '$' + ((totalChars / 1000) * 0.12).toFixed(0));
  console.log('At $0.18/1k chars:', '$' + ((totalChars / 1000) * 0.18).toFixed(0));
  console.log('At $0.30/1k chars:', '$' + ((totalChars / 1000) * 0.30).toFixed(0));
}

main().catch((err) => { console.error(err); process.exit(1); });
