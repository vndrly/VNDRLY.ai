// Full-catalog inventory: resolves every material referenced by the 115
// qualifications into countable "lessons" (= candidate videos), deduped by
// source file so shared base courses aren't multiply counted.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve('C:/Users/JohnElerick/DEV/VNDRLY.ai/research/safety-program');

const NON_CONTENT_SUFFIXES = ['_intro', '_final', '_finish', '_scenarios', '_scenario'];

function isContentLessonId(id) {
  return !NON_CONTENT_SUFFIXES.some((s) => id.endsWith(s)) && !/^.+_final\d+$/.test(id) && !/_check\d*$/.test(id);
}

function countLessonsInCourseObj(courseObj) {
  // Shapes seen: { lessons: [...] }, { training: { lessons: [...] } },
  // or { content: { training: { lessons: [...] } } }.
  const lessons =
    courseObj?.lessons ||
    courseObj?.training?.lessons ||
    courseObj?.content?.training?.lessons ||
    courseObj?.content?.lessons;
  if (!Array.isArray(lessons)) return null;
  const filtered = lessons.filter((l) => isContentLessonId(String(l.id || l.lessonId || '')));
  return filtered.length || lessons.length;
}

async function countJsonFile(absPath) {
  const raw = await readFile(absPath, 'utf8');
  const data = JSON.parse(raw);
  const results = [];
  if (Array.isArray(data)) {
    for (const course of data) {
      const n = countLessonsInCourseObj(course);
      if (n != null) results.push({ id: course.id || course.familyId || course.title || '?', lessons: n });
    }
  } else if (data && typeof data === 'object') {
    if (data.courses && (Array.isArray(data.courses) || typeof data.courses === 'object')) {
      const list = Array.isArray(data.courses) ? data.courses : Object.values(data.courses);
      for (const course of list) {
        const n = countLessonsInCourseObj(course);
        if (n != null) results.push({ id: course.id || course.familyId || course.title || '?', lessons: n });
      }
    } else {
      const n = countLessonsInCourseObj(data);
      if (n != null) results.push({ id: data.id || data.familyId || data.title || path.basename(absPath), lessons: n });
    }
  }
  return results;
}

async function countMjsFile(absPath) {
  const mod = await import(pathToFileURL(absPath).href + `?t=${Date.now()}`);
  const data = mod.default || mod.programs || mod.workplaceCurricula || mod.operationalCurricula || mod.specialistCurricula || mod.foundationCurricula;
  const results = [];
  if (data && typeof data === 'object') {
    for (const [id, course] of Object.entries(data)) {
      const n = countLessonsInCourseObj(course);
      if (n != null) results.push({ id, lessons: n });
    }
  }
  return results;
}

async function countMdFile(absPath) {
  const raw = await readFile(absPath, 'utf8');
  const h2Lines = raw.split('\n').filter((l) => /^##\s/.test(l));
  // Primary convention: "## Topic Name | Subtitle" marks a distinct lesson;
  // nested "### ..." sub-sections are assessment detail, not separate videos.
  const pipeHeaders = h2Lines.filter((l) => l.includes('|'));
  if (pipeHeaders.length > 0) return pipeHeaders.length;
  // Fallback: no pipe convention in this file — count h2 sections minus the
  // generic opening/overview ones that aren't distinct instructional topics.
  const genericOpeners = /^##\s*(scored|observed|overview|summary|introduction)/i;
  const topicHeaders = h2Lines.filter((l) => !genericOpeners.test(l));
  if (topicHeaders.length > 0) return topicHeaders.length;
  // No structure at all: treat the whole document as one topic/video.
  return 1;
}

async function main() {
  const idx = JSON.parse(await readFile(path.join(ROOT, 'qualification-curriculum-index.json'), 'utf8'));
  const materials = new Set();
  for (const q of idx) for (const m of q.materials || []) materials.add(m);

  const report = [];
  let totalLessons = 0;
  const errors = [];

  for (const m of [...materials].sort()) {
    const abs = path.join(ROOT, m);
    const ext = path.extname(m);
    try {
      let entries = [];
      if (ext === '.json') entries = await countJsonFile(abs);
      else if (ext === '.mjs') entries = await countMjsFile(abs);
      else if (ext === '.md') entries = [{ id: path.basename(m, '.md'), lessons: await countMdFile(abs) }];
      else entries = [{ id: m, lessons: 0 }];

      const sum = entries.reduce((a, e) => a + (e.lessons || 0), 0);
      totalLessons += sum;
      report.push({ material: m, sum, entries });
    } catch (err) {
      errors.push({ material: m, error: err.message });
    }
  }

  console.log('=== Per-material lesson counts ===');
  for (const r of report) {
    console.log(`${r.material}  ->  ${r.sum} lesson(s)` + (r.entries.length > 1 ? ` across ${r.entries.length} course(s)` : ''));
  }

  if (errors.length) {
    console.log('\n=== ERRORS (could not parse) ===');
    for (const e of errors) console.log(`${e.material}: ${e.error}`);
  }

  console.log(`\n=== TOTAL distinct candidate videos (deduped across all 115 qualifications): ${totalLessons} ===`);
  console.log(`Materials parsed: ${report.length} / ${materials.size}, errors: ${errors.length}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
