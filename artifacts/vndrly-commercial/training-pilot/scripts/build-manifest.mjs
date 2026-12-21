// Builds the persistent production manifest: one row per candidate video
// (lesson), with a content hash for change detection, source material, and
// which of the 115 qualifications depend on it. Re-run any time to pick up
// new/changed course content without redoing finished videos.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../../research/safety-program', import.meta.url));
const MANIFEST_PATH = fileURLToPath(new URL('../manifest.json', import.meta.url));

const NON_CONTENT_SUFFIXES = ['_intro', '_final', '_finish', '_scenarios', '_scenario'];
function isContentLessonId(id) {
  return !NON_CONTENT_SUFFIXES.some((s) => id.endsWith(s)) && !/^.+_final\d+$/.test(id) && !/_check\d*$/.test(id);
}
function hash(text) { return crypto.createHash('sha256').update(text || '').digest('hex').slice(0, 16); }

function extractLessons(courseObj) {
  const lessons =
    courseObj?.lessons ||
    courseObj?.training?.lessons ||
    courseObj?.content?.training?.lessons ||
    courseObj?.content?.lessons;
  if (!Array.isArray(lessons)) return null;
  const filtered = lessons.filter((l) => isContentLessonId(String(l.id || l.lessonId || '')));
  return (filtered.length ? filtered : lessons).map((l) => ({
    lessonId: l.id || l.lessonId,
    title: l.title || l.id,
    body: l.body || '',
  }));
}

async function fromJsonFile(absPath) {
  const data = JSON.parse(await readFile(absPath, 'utf8'));
  const courses = Array.isArray(data) ? data
    : (data.courses ? (Array.isArray(data.courses) ? data.courses : Object.values(data.courses)) : [data]);
  const out = [];
  for (const course of courses) {
    const lessons = extractLessons(course);
    if (!lessons) continue;
    const courseId = course.id || course.familyId || course.title || '?';
    for (const l of lessons) out.push({ courseId, courseTitle: course.title, ...l });
  }
  return out;
}

async function fromMjsFile(absPath) {
  const mod = await import(pathToFileURL(absPath).href + `?t=${Date.now()}`);
  const data = mod.default || mod.programs || {};
  const out = [];
  for (const [courseId, course] of Object.entries(data)) {
    const lessons = extractLessons(course);
    if (!lessons) continue;
    for (const l of lessons) out.push({ courseId, courseTitle: courseId, ...l });
  }
  return out;
}

async function fromMdFile(absPath, materialRel) {
  const raw = await readFile(absPath, 'utf8');
  const lines = raw.split('\n');
  const h2Idx = lines.map((l, i) => ({ l, i })).filter((x) => /^##\s/.test(x.l));
  const pipeHeaders = h2Idx.filter((x) => x.l.includes('|'));
  const genericOpeners = /^##\s*(scored|observed|overview|summary|introduction)/i;
  let boundaries = pipeHeaders.length > 0 ? pipeHeaders : h2Idx.filter((x) => !genericOpeners.test(x.l));
  const courseId = path.basename(materialRel, '.md');
  if (boundaries.length === 0) {
    return [{ courseId, courseTitle: courseId, lessonId: `${courseId}_full`, title: courseId, body: raw }];
  }
  const out = [];
  for (let i = 0; i < boundaries.length; i++) {
    const start = boundaries[i].i;
    const end = i + 1 < boundaries.length ? boundaries[i + 1].i : lines.length;
    const title = boundaries[i].l.replace(/^##\s*/, '').split('|')[0].trim();
    const body = lines.slice(start, end).join('\n');
    out.push({ courseId, courseTitle: courseId, lessonId: `${courseId}_${i + 1}`, title, body });
  }
  return out;
}

async function main() {
  const idx = JSON.parse(await readFile(path.join(ROOT, 'qualification-curriculum-index.json'), 'utf8'));

  const qualsByMaterial = new Map();
  for (const q of idx) {
    for (const m of q.materials || []) {
      if (!qualsByMaterial.has(m)) qualsByMaterial.set(m, []);
      qualsByMaterial.get(m).push(q.name);
    }
  }

  let existing = {};
  try {
    const prior = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
    for (const row of prior.videos) existing[row.id] = row;
  } catch { /* first run */ }

  const videos = [];
  for (const [material] of qualsByMaterial) {
    const abs = path.join(ROOT, material);
    const ext = path.extname(material);
    let rows = [];
    if (ext === '.json') rows = await fromJsonFile(abs);
    else if (ext === '.mjs') rows = await fromMjsFile(abs);
    else if (ext === '.md') rows = await fromMdFile(abs, material);

    for (const r of rows) {
      const id = `${r.courseId}::${r.lessonId}`;
      const contentHash = hash(r.body);
      const prior = existing[id];
      const status = !prior ? 'pending'
        : prior.contentHash !== contentHash ? 'stale'
        : prior.status;
      videos.push({
        id,
        material,
        courseId: r.courseId,
        courseTitle: r.courseTitle,
        lessonId: r.lessonId,
        title: r.title,
        contentHash,
        status,
        qualifications: qualsByMaterial.get(material),
        videoPath: prior?.videoPath || null,
        builtAt: prior?.status === status ? prior?.builtAt : null,
      });
    }
  }

  const summary = {
    totalQualifications: idx.length,
    totalMaterials: qualsByMaterial.size,
    totalVideos: videos.length,
    byStatus: videos.reduce((acc, v) => { acc[v.status] = (acc[v.status] || 0) + 1; return acc; }, {}),
    generatedAt: new Date().toISOString(),
  };

  await writeFile(MANIFEST_PATH, JSON.stringify({ summary, videos }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => { console.error(err); process.exit(1); });
