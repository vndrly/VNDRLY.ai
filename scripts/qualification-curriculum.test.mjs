import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { EXTERNAL_CERTIFICATION_CATALOG } from '../lib/api-zod/src/external-certification-catalog.ts';

const root = new URL('../research/safety-program/', import.meta.url);
const packages = JSON.parse(readFileSync(new URL('qualification-curriculum-index.json', root), 'utf8'));

test('the qualification roster covers the shared catalog and standalone flagship exactly', () => {
  const expected = [...EXTERNAL_CERTIFICATION_CATALOG.map(({ name }) => name), 'VNDRLY/U flagship'];
  assert.equal(expected.length, 115);
  assert.deepEqual(packages.map(({ name }) => name).sort(), expected.sort());
});

for (const { name, source, materials, sequence } of packages) {
  test(`${name} resolves all required curriculum materials`, () => {
    assert.equal(new URL(source).protocol, 'https:', name);
    assert.ok(materials.length > 0);
    assert.equal(new Set(materials).size, materials.length, name);
    assert.ok(sequence.length > 0 && sequence.every(step => step.trim()));
    for (const material of materials) {
      let directory = root;
      const segments = material.split('/');
      for (const [index, segment] of segments.entries()) {
        assert.match(segment, /^[\w.-]+$/, `Invalid path segment in ${material}`);
        assert.ok(segment !== '.' && segment !== '..', `Nonportable path in ${material}`);
        assert.ok(readdirSync(directory).includes(segment), `Missing path segment in ${material}`);
        directory = new URL(segment + (index === segments.length - 1 ? '' : '/'), directory);
      }
      assert.ok(readFileSync(directory, 'utf8').trim(), `Empty curriculum material ${material}`);
    }
  });
}

test('structured course IDs referenced by package sequences resolve in assigned materials', async () => {
  for (const { name, materials, sequence } of packages) {
    const courseIds = new Set();
    for (const material of materials.filter(path => /\/(?:course|prepared-course-publication|supplemental-courses)\.json$/.test(path))) {
      const data = JSON.parse(readFileSync(new URL(material, root), 'utf8'));
      for (const { id } of data.courses ?? [data]) {
        assert.ok(id && !courseIds.has(id), `${name}: missing or repeated course ID in ${material}: ${id}`);
        courseIds.add(id);
      }
    }
    for (const material of materials.filter(path => path.endsWith('-curricula.mjs'))) {
      const { programs } = await import(new URL(material, root).href);
      for (const [id, program] of Object.entries(programs)) {
        assert.ok(program.lessons.length && program.checks.length, `${id}: missing teaching or assessment`);
        const lessonIds = new Set(program.lessons.map(lesson => lesson.id));
        assert.equal(lessonIds.size, program.lessons.length, `${id}: repeated lesson ID`);
        assert.equal(new Set(program.checks.map(check => check.id)).size, program.checks.length, `${id}: repeated assessment ID`);
        for (const { lessonId, prompt, answer, explanation, distractors } of program.checks) {
          assert.ok(lessonIds.has(lessonId), `${id}: assessment with unassigned lesson ${lessonId}`);
          assert.ok([prompt, answer, explanation, ...distractors].every(value => value.trim()), `${id}: empty assessment content`);
        }
        const assessedLessons = new Set(program.checks.map(check => check.lessonId));
        assert.deepEqual(assessedLessons, lessonIds, `${id}: lesson missing an assessment`);
        courseIds.add(id);
      }
    }
    for (const match of sequence.join(' ').matchAll(/\b(?:OG|[CGHR])\d{2}\b/g)) {
      assert.ok(courseIds.has(match[0]), `${name}: missing structured course ${match[0]}`);
    }
  }
});

test('packages include the assigned Markdown materials referenced by their lessons', () => {
  for (const { name, materials } of packages) {
    const assigned = new Set(materials.map(path => path.split('/').at(-1)));
    for (const material of materials.filter(path => path.endsWith('.md'))) {
      const body = readFileSync(new URL(material, root), 'utf8');
      for (const [, reference] of body.matchAll(/\]\(([^\s)#]+\.md)(?:#[^\s)]*)?\)/g)) {
        if (/^[a-z]+:/i.test(reference)) continue;
        const target = new URL(reference, new URL(material, root));
        assert.ok(target.href.startsWith(root.href), `${name}: ${material} links outside the curriculum`);
        assert.ok(materials.includes(decodeURIComponent(target.href.slice(root.href.length))), `${name}: ${material} links to unassigned material ${reference}`);
      }
      for (const [, reference] of body.matchAll(/\x60([\w/-]+\.md)\x60/g)) {
        assert.ok(reference.includes('/') ? materials.includes(reference) : assigned.has(reference), `${name}: ${material} references unassigned lesson ${reference}`);
      }
    }
  }
});

test('structured courses have scored final exams with valid answer keys', () => {
  const flagship = JSON.parse(readFileSync(new URL('energy-safety-core/course.json', root), 'utf8'));
  const { courses } = JSON.parse(readFileSync(new URL('2026-11-02/prepared-course-publication.json', root), 'utf8'));
  const { courses: supplementalCourses } = JSON.parse(readFileSync(new URL('certifications-50/supplemental-courses.json', root), 'utf8'));
  assert.equal(flagship.id, 'G99');
  for (const course of [flagship, ...courses, ...supplementalCourses]) {
    const { completionMode, questions, passingPercent, lessons } = course.content.training;
    assert.equal(completionMode, 'both', course.id);
    assert.ok(lessons.length > 0 && questions.length > 0, course.id);
    assert.ok(passingPercent > 0 && passingPercent <= 100, course.id);
    assert.equal(new Set(questions.map(question => question.id)).size, questions.length, course.id);
    for (const { id, options, correctOptionIds, multiple } of questions) {
      const optionIds = new Set(options.map(option => option.id));
      const location = `${course.id}/${id}`;
      assert.equal(optionIds.size, options.length, location);
      assert.ok(correctOptionIds.length > 0 && correctOptionIds.every(answer => optionIds.has(answer)), location);
      assert.ok(multiple || correctOptionIds.length === 1, location);
    }
  }
});

test('each qualification sequence identifies evaluator evidence', () => {
  for (const { name, sequence } of packages) {
    assert.match(sequence.join(' '), /\b(?:retain|record|document|evidence|capture|preserve)\w*\b/i, name);
  }
});

test('flagship assigns the separate exam contract and its evaluator record agrees', () => {
  const contractPath = 'energy-safety-core/assessment-contract.json';
  const recordPath = 'energy-safety-core/field-qualification.md';
  const flagship = packages.find(({ name }) => name === 'VNDRLY/U flagship');
  assert.ok(flagship.materials.includes(contractPath));
  assert.ok(flagship.materials.includes(recordPath));
  const contract = JSON.parse(readFileSync(new URL(contractPath, root), 'utf8'));
  const record = readFileSync(new URL(recordPath, root), 'utf8');
  const examRow = record.split('\n').find(line => line.startsWith('| G99 examination |'));
  assert.ok(examRow?.includes(contractPath.split('/').at(-1)));
  assert.ok(examRow.includes(`${contract.passingPercent}% on the ${contract.questionCount}-question form`));
  assert.equal(contract.questionCount, contract.questionsPerDomain * contract.domains);
});
