import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore } from '../src/store/fileStore.js';
import { pathRouter } from '../src/routes/path.js';
import { signAccess } from '../src/services/tokens.js';
import { validateLesson, validateOutline, outlineKey, unitKey, LESSON_VERSION } from '../src/path/lessons.js';

// Real HTTP against the real router and a real (temporary) file store. The AI is never called: the plan and two
// of its lessons are seeded into the store the way a finished generation would have left them.
let server, base, store, dir, student, reviewer, studentToken, reviewerToken;

const lessonRaw = {
  overview: 'Pointers hold addresses.',
  prerequisites: ['What a variable is'],
  topics: [
    { title: 'What is a pointer', explanation: 'A pointer stores an address.', example: '', keyPoints: ['stores address'] },
    { title: 'Dereferencing', explanation: 'Use * to read the value.', example: '', keyPoints: ['* reads value'] },
    { title: 'Pointer arithmetic', explanation: 'Adding one moves by one element.', example: '', keyPoints: ['steps by element size'] }
  ],
  workedExamples: [
    { title: 'Swap', problem: 'Swap a and b.', solution: 'Use a temporary through pointers.' },
    { title: 'Sum', problem: 'Sum an array.', solution: 'Walk the pointer.' }
  ],
  commonMistakes: ['Using an uninitialised pointer.', 'Mixing up * and &.'],
  practice: [
    { problem: 'What does *p mean?', hint: 'An address.', solution: 'The value at that address.' },
    { problem: 'What is p + 1?', hint: 'Element size.', solution: 'The next element.' },
    { problem: 'Why initialise?', hint: 'Garbage.', solution: 'It could point anywhere.' }
  ],
  summary: ['A pointer holds an address.', 'Dereference with *.'],
  quiz: [0, 1, 2, 3].map((a, i) => ({ question: `Question ${i}?`, options: ['a', 'b', 'c', 'd'].map((o) => `${o}${i}`), answerIndex: a, topic: i % 3, why: `Because ${i}.` }))
};

const PLAN = [
  { title: 'Memory and addresses', level: 'foundation', covers: [], goal: 'Know where variables live.' },
  { title: 'Pointer basics', level: 'core', covers: ['Pointers'], goal: 'Declare and use pointers.' },
  { title: 'Pointer puzzles', level: 'advanced', covers: [], goal: 'Solve harder problems.' }
];

async function call(method, url, { token, body } = {}) {
  const res = await fetch(`${base}${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const MOD = '/api/path/courses/BPOPS103/modules/4';
const KEY1 = unitKey('BPOPS103', 4, 1);
const KEY2 = unitKey('BPOPS103', 4, 2);

async function seedUnit(u) {
  const key = unitKey('BPOPS103', 4, u);
  await store.putPathLesson(key, {
    kind: 'unit', courseCode: 'BPOPS103', module: 4, unit: u, unitTitle: PLAN[u - 1].title, level: PLAN[u - 1].level,
    version: LESSON_VERSION, status: 'ai-draft', generatedAt: Date.now(), provider: 'test',
    content: validateLesson(lessonRaw, key, { enforceLength: false }), quizCheck: { checked: true, dropped: 0 }, reports: []
  });
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeorbit-path-'));
  store = new FileStore(dir);
  student = await store.createUser({ email: 's@example.test', name: 'Student', passwordHash: 'x', color: '#fff' });
  reviewer = await store.createUser({ email: 'r@example.test', name: 'Reviewer', passwordHash: 'x', color: '#fff' });
  await store.setPlatformRole(reviewer.id, 'super_admin');
  studentToken = signAccess(student);
  reviewerToken = signAccess(reviewer);

  await store.putPathLesson(outlineKey('BPOPS103', 4), {
    kind: 'outline', courseCode: 'BPOPS103', module: 4, version: LESSON_VERSION, generatedAt: Date.now(), provider: 'test',
    content: validateOutline({ units: [...PLAN, { title: 'Spare', level: 'advanced', covers: [], goal: 'x' }] })
  });
  await seedUnit(1);
  await seedUnit(2);

  const app = express();
  app.use(express.json());
  app.use('/api/path', pathRouter(store));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('every study-path route needs a signed-in user', async () => {
  for (const [m, u] of [
    ['GET', '/api/path/me'], ['GET', '/api/path/courses/BPOPS103'], ['GET', `${MOD}`], ['GET', `${MOD}/units/1`],
    ['POST', `${MOD}/units/1/quiz`], ['POST', '/api/path/practice'], ['GET', '/api/path/review/lessons']
  ]) {
    assert.equal((await call(m, u)).status, 401, `${m} ${u}`);
  }
});

test('onboarding: saving a valid group and electives, rejecting an invalid set', async () => {
  assert.deepEqual((await call('GET', '/api/path/me', { token: studentToken })).body, { profile: null, upper: null });
  const plan = (await call('GET', '/api/path/plan/physics', { token: studentToken })).body.plan;
  const sel = { sem1: {}, sem2: {} };
  const pickFor = (semIdx, i, code) => { sel[semIdx === 0 ? 'sem1' : 'sem2'][plan.semesters[semIdx].choices[i].id] = code; };
  pickFor(0, 0, 'BESCK104A'); pickFor(1, 0, 'BESCK204B');
  pickFor(0, 1, 'BETCK105H'); pickFor(1, 1, 'BETCK205A'); // ETC both semesters: not allowed
  pickFor(0, 2, 'BENGK106'); pickFor(1, 2, 'BPWSK206');
  pickFor(0, 3, 'BKSKK107'); pickFor(1, 3, 'BICOK207');
  pickFor(0, 4, 'BIDTK158'); pickFor(1, 4, 'BSFHK258');
  const bad = await call('PUT', '/api/path/me', { token: studentToken, body: { group: 'physics', selections: sel } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'pair_rule');

  pickFor(1, 1, 'BPLCK205B');
  assert.equal((await call('PUT', '/api/path/me', { token: studentToken, body: { group: 'physics', selections: sel } })).status, 200);
  const me = (await call('GET', '/api/path/me', { token: studentToken })).body.profile;
  assert.equal(me.group, 'physics');
  assert.equal(me.courses.length, 16);
  assert.ok(me.courses.some((c) => c.code === 'BPOPS103'));
});

test('a course page returns the official record; a module without a plan yet reports none', async () => {
  const { status, body } = await call('GET', '/api/path/courses/BPOPS103', { token: studentToken });
  assert.equal(status, 200);
  assert.equal(body.course.outcomes.length, 5);
  assert.equal(body.course.modules.length, 5);
  assert.equal(body.course.modules[0].lessons, null, 'module 1 has not been opened by anyone, so it has no plan');
  assert.equal(body.course.modules[3].lessons.unitsTotal, 4, 'module 4 has the seeded plan');
  assert.equal(body.course.modules[3].passed, false);
  assert.equal((await call('GET', '/api/path/courses/NOTACODE1', { token: studentToken })).status, 404);
  assert.equal((await call('GET', '/api/path/courses/..%2Fetc', { token: studentToken })).status, 404);
});

test('a module with no readable syllabus text is refused, not invented', async () => {
  const r = await call('GET', '/api/path/courses/BPLCK105A/modules/1', { token: studentToken });
  assert.equal(r.status, 422);
  assert.equal(r.body.error, 'no_syllabus_text');
});

test('a module shows its plan: lessons in order, with which are written and which are passed', async () => {
  const r = await call('GET', MOD, { token: studentToken });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.units.map((u) => u.level), ['foundation', 'core', 'advanced', 'advanced']);
  assert.deepEqual(r.body.units.map((u) => u.written), [true, true, false, false]);
  assert.equal(r.body.units[0].title, 'Memory and addresses');
  assert.equal(r.body.summary.requiredTotal, 2, 'advanced lessons are not required');
  assert.equal(r.body.practice, null, 'strings and pointers has no graded practice yet');
});

test('students get a lesson with its practice and quiz, but never the quiz answers', async () => {
  const r = await call('GET', `${MOD}/units/1`, { token: studentToken });
  assert.equal(r.status, 200);
  assert.equal(r.body.unit.total, 4);
  assert.equal(r.body.plan.length, 4);
  assert.equal(r.body.lesson.quiz.length, 4);
  assert.equal(r.body.lesson.practice.length, 3);
  assert.equal(r.body.lesson.workedExamples.length, 2);
  assert.ok(!/answerIndex|Because \d/.test(JSON.stringify(r.body)), 'no answer key or quiz explanation in the response');
  assert.equal(r.body.lesson.reviewed, false);
  assert.equal((await call('GET', `${MOD}/units/99`, { token: studentToken })).status, 404);
  assert.equal((await call('GET', `${MOD}/units/0`, { token: studentToken })).status, 404);
});

test('quiz: a failing attempt hides the right options; passing a lesson is remembered', async () => {
  const doc = await store.getPathLesson(KEY1);
  const key = doc.content.quiz.map((q) => q.answerIndex);
  const wrong = key.map((a) => (a + 1) % 4);

  const fail = await call('POST', `${MOD}/units/1/quiz`, { token: studentToken, body: { answers: wrong } });
  assert.equal(fail.body.passed, false);
  assert.ok(fail.body.results.every((x) => x.answerIndex === undefined && x.why === null), 'nothing revealed on a failed attempt');

  const pass = await call('POST', `${MOD}/units/1/quiz`, { token: studentToken, body: { answers: key } });
  assert.equal(pass.body.passed, true);
  assert.equal(pass.body.unit.attempts, 2);

  // a later bad attempt does not un-pass the lesson
  await call('POST', `${MOD}/units/1/quiz`, { token: studentToken, body: { answers: wrong } });
  const plan = (await call('GET', MOD, { token: studentToken })).body;
  assert.equal(plan.units[0].passed, true);
  assert.equal(plan.units[1].passed, false, 'progress is per lesson');
  assert.equal(plan.summary.requiredPassed, 1);
  assert.equal(plan.summary.passed, false, 'one of two required lessons is not enough');

  assert.equal((await call('POST', `${MOD}/units/1/quiz`, { token: studentToken, body: { answers: [0] } })).status, 409, 'wrong number of answers');
});

test('a module is passed once every foundation and core lesson is passed — the advanced ones are optional', async () => {
  const doc = await store.getPathLesson(KEY2);
  const key = doc.content.quiz.map((q) => q.answerIndex);
  const r = await call('POST', `${MOD}/units/2/quiz`, { token: studentToken, body: { answers: key } });
  assert.equal(r.body.passed, true);
  assert.equal(r.body.summary.passed, true, 'both required lessons passed; the two advanced ones were never opened');

  const course = (await call('GET', '/api/path/courses/BPOPS103', { token: studentToken })).body.course;
  assert.equal(course.modules[3].passed, true);
  assert.equal(course.modules[3].lessons.requiredPassed, 2);
  const me = (await call('GET', '/api/path/me', { token: studentToken })).body.profile;
  assert.equal(me.courses.find((c) => c.code === 'BPOPS103').modulesPassed, 1);
});

test('another student never sees this student\'s progress', async () => {
  const other = await store.createUser({ email: 'o@example.test', name: 'Other', passwordHash: 'x', color: '#fff' });
  const plan = (await call('GET', MOD, { token: signAccess(other) })).body;
  assert.ok(plan.units.every((u) => u.passed === false));
  assert.equal(plan.summary.passed, false);
});

test('practice: only programming courses have it, and it opens a Learning Mode room', async () => {
  assert.equal((await call('POST', '/api/path/practice', { token: studentToken, body: { code: 'BMATS101' } })).status, 400);
  const r = await call('POST', '/api/path/practice', { token: studentToken, body: { code: 'BPOPS103' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.language, 'c');
  const room = await store.findRoomById(r.body.roomId);
  assert.deepEqual(room.learningMode, { enabled: true, language: 'c' });
  assert.equal(room.members[student.id].role, 'admin');
  // asking again reuses the same room
  assert.equal((await call('POST', '/api/path/practice', { token: studentToken, body: { code: 'BPOPS103' } })).body.roomId, r.body.roomId);
});

test('reviewing is for super admins only', async () => {
  const enc = encodeURIComponent(KEY1);
  for (const [m, u, body] of [
    ['GET', '/api/path/review/lessons'], ['GET', `/api/path/review/lessons/${enc}`],
    ['PUT', `/api/path/review/lessons/${enc}`, { content: lessonRaw, approve: true }],
    ['POST', `/api/path/review/lessons/${enc}/regenerate`, {}]
  ]) {
    assert.equal((await call(m, u, { token: studentToken, body })).status, 403, `${m} ${u}`);
  }
});

test('the review list shows lessons (not plans), with their module and lesson names', async () => {
  const list = (await call('GET', '/api/path/review/lessons', { token: reviewerToken })).body.lessons;
  assert.equal(list.length, 2, 'two written lessons; the plan itself is not listed');
  const row = list.find((l) => l.key === KEY1);
  assert.equal(row.status, 'ai-draft');
  assert.equal(row.moduleTitle, 'Strings and Pointers');
  assert.equal(row.unitTitle, 'Memory and addresses');
  assert.equal(row.level, 'foundation');
  assert.equal((await call('GET', `/api/path/review/lessons/${encodeURIComponent(outlineKey('BPOPS103', 4))}`, { token: reviewerToken })).status, 404, 'a plan is not a reviewable lesson');
});

test('a reviewer can read the answer key, correct the lesson and approve it', async () => {
  const enc = encodeURIComponent(KEY1);
  const detail = (await call('GET', `/api/path/review/lessons/${enc}`, { token: reviewerToken })).body;
  assert.ok(detail.content.quiz.every((q) => Number.isInteger(q.answerIndex)), 'reviewer sees the key');
  assert.match(detail.syllabus, /Pointers/);

  // fix a mistake in the lesson text and approve (a short lesson is allowed in a reviewer's edit)
  const edited = JSON.parse(JSON.stringify(detail.content));
  edited.topics[0].explanation = 'A pointer stores the memory address of another variable.';
  const put = await call('PUT', `/api/path/review/lessons/${enc}`, { token: reviewerToken, body: { content: edited, approve: true, note: 'Clarified wording' } });
  assert.equal(put.body.status, 'reviewed');

  const lesson = (await call('GET', `${MOD}/units/1`, { token: studentToken })).body.lesson;
  assert.equal(lesson.reviewed, true);
  assert.equal(lesson.reviewerName, 'Reviewer');
  assert.match(lesson.topics[0].explanation, /memory address/);
  assert.equal((await call('GET', MOD, { token: studentToken })).body.units[0].reviewed, true);

  // the edited quiz keeps the order and key the reviewer wrote (no reshuffle)
  const after = await store.getPathLesson(KEY1);
  assert.deepEqual(after.content.quiz.map((q) => q.answerIndex), edited.quiz.map((q) => q.answerIndex));
});

test('a reviewer cannot save a broken lesson', async () => {
  const r = await call('PUT', `/api/path/review/lessons/${encodeURIComponent(KEY1)}`, {
    token: reviewerToken, body: { content: { overview: 'x', topics: [], quiz: [] }, approve: true }
  });
  assert.equal(r.status, 400);
  assert.equal((await store.getPathLesson(KEY1)).status, 'reviewed', 'the good lesson is untouched');
});

test('reports are saved with the lesson and shown to the reviewer', async () => {
  assert.equal((await call('POST', `${MOD}/units/1/report`, { token: studentToken, body: { note: 'The second example looks wrong' } })).status, 200);
  const detail = (await call('GET', `/api/path/review/lessons/${encodeURIComponent(KEY1)}`, { token: reviewerToken })).body;
  assert.equal(detail.reports.length, 1);
  assert.equal(detail.reports[0].note, 'The second example looks wrong');
  const list = (await call('GET', '/api/path/review/lessons', { token: reviewerToken })).body.lessons;
  assert.equal(list[0].key, KEY1, 'reported lessons are listed first');
});

test('regenerate empties one lesson so it is written again next time; the rest of the module is untouched', async () => {
  assert.equal((await call('POST', `/api/path/review/lessons/${encodeURIComponent(KEY1)}/regenerate`, { token: reviewerToken, body: {} })).status, 200);
  const doc = await store.getPathLesson(KEY1);
  assert.equal(doc.content, null);
  assert.equal(doc.status, 'ai-draft');
  assert.ok((await store.getPathLesson(KEY2)).content, 'lesson 2 is still there');
  const plan = (await call('GET', MOD, { token: studentToken })).body;
  assert.deepEqual(plan.units.map((u) => u.written), [false, true, false, false]);
});
