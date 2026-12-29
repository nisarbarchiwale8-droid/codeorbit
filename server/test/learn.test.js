import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { FileStore } from '../src/store/fileStore.js';
import { learnRouter } from '../src/routes/learn.js';
import { signAccess } from '../src/services/tokens.js';
import { validateLesson, unitKey, LESSON_VERSION } from '../src/path/lessons.js';
import {
  parseJsonLoose, cleanVivaSet, cleanVivaFeedback, cleanLongQuestions, cleanLongFeedback, reviewCard, dueCards, BOX_DAYS, AGAIN_MS
} from '../src/learn/tools.js';

// ---- pure helpers ----
test('AI output: loose JSON parsing and strict cleaning', () => {
  assert.deepEqual(parseJsonLoose('```json\n[{"a":1}]\n```'), [{ a: 1 }]);
  assert.equal(parseJsonLoose('no json here'), null);
  assert.equal(cleanVivaSet([{ question: 'Why?', idealAnswer: 'x' }]), null, 'too few / too short');
  const set = cleanVivaSet([1, 2, 3].map((i) => ({ question: `What does step ${i} do?`, idealAnswer: `It does thing number ${i}.` })));
  assert.equal(set.length, 3);
  assert.equal(cleanVivaFeedback({ verdict: 'great', feedback: 'x' }), null);
  assert.deepEqual(cleanVivaFeedback({ verdict: 'partly', feedback: 'Close, add the base case.' }), { verdict: 'partly', feedback: 'Close, add the base case.' });
  assert.equal(cleanLongQuestions([{ question: 'Explain pointers in C with an example.', marks: 50 }, { question: 'Write a program to reverse a string.', marks: 1 }])[0].marks, 10);
  assert.deepEqual(cleanLongFeedback({ estimate: 99, strengths: ['ok'], missing: [], tip: 't' }, 8).estimate, 8, 'never above the question\'s marks');
  assert.equal(cleanLongFeedback({ estimate: 'lots' }, 8), null);
});

test('revision schedule: good moves a card up a box, again brings it back soon', () => {
  const now = 1_000_000;
  let s = reviewCard(null, 'c1', 'good', now);
  assert.equal(s.boxes.c1.box, 1);
  assert.equal(s.boxes.c1.due, now + BOX_DAYS[1] * 86_400_000);
  s = reviewCard(s, 'c1', 'good', now);
  assert.equal(s.boxes.c1.box, 2);
  s = reviewCard(s, 'c1', 'again', now);
  assert.deepEqual([s.boxes.c1.box, s.boxes.c1.due], [1, now + AGAIN_MS]);
  const d = dueCards([{ id: 'c1' }, { id: 'c2' }], s, now);
  assert.deepEqual(d.cards.map((c) => c.id), ['c2'], 'c1 is not due for 10 minutes; a new card is due now');
});

// ---- routes, over real HTTP with a temporary file store ----
let server, base, store, dir, student, other, admin, sTok, oTok, aTok;

const lessonRaw = (tag) => ({
  overview: `Overview of ${tag} pointers and memory addresses.`,
  prerequisites: [],
  topics: [0, 1, 2].map((i) => ({ title: `${tag} topic ${i}`, explanation: `Pointers store memory addresses, part ${i}.`, example: '', keyPoints: [`point ${i}a`, `point ${i}b`] })),
  workedExamples: [{ title: 'Swap', problem: 'Swap a and b.', solution: 'Use pointers.' }, { title: 'Sum', problem: 'Sum array.', solution: 'Walk it.' }],
  commonMistakes: ['Uninitialised pointer.', 'Mixing * and &.'],
  practice: [1, 2, 3].map((i) => ({ problem: `P${i}?`, hint: 'h', solution: 's' })),
  summary: ['A pointer holds an address.', 'Dereference with *.'],
  quiz: [0, 1, 2, 3].map((a, i) => ({ question: `${tag} question ${i}?`, options: ['w', 'x', 'y', 'z'].map((o) => `${o}${i}`), answerIndex: a, topic: i % 3, why: `Because ${tag} ${i}.` }))
});

async function seed(module, unit, tag) {
  const key = unitKey('BPOPS103', module, unit);
  await store.putPathLesson(key, {
    kind: 'unit', courseCode: 'BPOPS103', module, unit, unitTitle: `${tag} lesson`, level: 'core', version: LESSON_VERSION,
    status: 'ai-draft', generatedAt: Date.now(), provider: 'test',
    content: validateLesson(lessonRaw(tag), key, { enforceLength: false, shuffle: false }), quizCheck: { checked: true, dropped: 0 }, reports: []
  });
  return key;
}

async function call(method, url, { token, body } = {}) {
  const res = await fetch(`${base}${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeorbit-learn-'));
  store = new FileStore(dir);
  student = await store.createUser({ email: 'l@example.test', name: 'Learner', passwordHash: 'x', color: '#fff' });
  other = await store.createUser({ email: 'o@example.test', name: 'Other', passwordHash: 'x', color: '#fff' });
  admin = await store.createUser({ email: 'ad@example.test', name: 'Teacher', passwordHash: 'x', color: '#fff' });
  await store.setPlatformRole(admin.id, 'super_admin');
  sTok = signAccess(student); oTok = signAccess(other); aTok = signAccess(await store.findUserById(admin.id));
  const app = express();
  app.use(express.json());
  app.use('/api/learn', learnRouter(store));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('learn routes need a signed-in user', async () => {
  for (const [m, u] of [['GET', '/api/learn/courses'], ['GET', '/api/learn/revision'], ['POST', '/api/learn/mock/BPOPS103/start'], ['GET', '/api/learn/labs/BPOPS103'], ['POST', '/api/learn/translate']]) {
    assert.equal((await call(m, u)).status, 401, `${m} ${u}`);
  }
});

test('mock test: needs enough existing lessons, grades on the server, never leaks unpassed answers', async () => {
  assert.equal((await call('POST', '/api/learn/mock/BPOPS103/start', { token: sTok })).status, 422);
  const k4 = await seed(4, 1, 'Alpha');
  await seed(5, 1, 'Beta');
  const info = (await call('GET', '/api/learn/mock/BPOPS103', { token: sTok })).body;
  assert.equal(info.total, 8);

  const started = await call('POST', '/api/learn/mock/BPOPS103/start', { token: sTok });
  assert.equal(started.status, 201);
  const qs = started.body.questions;
  assert.equal(qs.length, 8);
  assert.ok(!JSON.stringify(qs).includes('answerIndex') && !JSON.stringify(qs).includes('Because'), 'no answers sent before submitting');

  // The student has passed the Alpha lesson (module 4) but not Beta (module 5).
  await store.upsertPathProfile(student.id, { progress: { BPOPS103: { 4: { 1: { attempts: 1, bestScore: 4, total: 4, quizPassed: true } } } } });
  // Answer everything with the right option (read from the store, as a perfect student would).
  const test = await store.getDoc('mockTests', started.body.testId);
  const answers = await Promise.all(test.items.map(async (it) => (await store.getPathLesson(it.key)).content.quiz[it.q].answerIndex));
  answers[0] = (answers[0] + 1) % 4; // one wrong

  assert.equal((await call('POST', `/api/learn/mock/tests/${started.body.testId}/submit`, { token: oTok, body: { answers } })).status, 404, 'another student cannot submit it');
  const graded = await call('POST', `/api/learn/mock/tests/${started.body.testId}/submit`, { token: sTok, body: { answers } });
  assert.equal(graded.status, 200);
  assert.equal(graded.body.score, 7);
  assert.equal(graded.body.total, 8);
  assert.equal(graded.body.byModule.length, 2);
  for (const r of graded.body.rows) {
    const it = test.items[r.i];
    if (it.key === k4) assert.equal(typeof r.answerIndex, 'number', 'answers shown for the passed lesson');
    else assert.equal(r.answerIndex, undefined, 'answers hidden for the unpassed lesson');
  }
  assert.equal((await call('POST', `/api/learn/mock/tests/${started.body.testId}/submit`, { token: sTok, body: { answers } })).status, 409);
  const hist = (await call('GET', '/api/learn/mock-history', { token: sTok })).body.tests;
  assert.equal(hist.length, 1);
  assert.equal(hist[0].percent, 88);
});

test('revision cards come only from passed lessons and follow the schedule', async () => {
  const r = (await call('GET', '/api/learn/revision', { token: sTok })).body;
  // Passed: module 4 lesson 1 → 4 quiz cards + 3 key-point cards. Module 5 is not passed → no cards.
  assert.equal(r.stats.total, 7);
  assert.ok(r.cards.every((c) => c.module === 4));
  const card = r.cards[0];
  assert.equal((await call('POST', '/api/learn/revision/review', { token: sTok, body: { cardId: card.id, result: 'good' } })).status, 200);
  const again = (await call('GET', '/api/learn/revision', { token: sTok })).body;
  assert.equal(again.stats.due, 6, 'a reviewed card waits until tomorrow');
  assert.equal((await call('POST', '/api/learn/revision/review', { token: sTok, body: { cardId: 'made-up', result: 'good' } })).status, 404);
  assert.equal((await call('GET', '/api/learn/revision', { token: oTok })).body.stats.total, 0, 'another student has no cards');
});

test('lab programs: the official list, and a practice room with the task already in the file', async () => {
  const labs = (await call('GET', '/api/learn/labs/BPOPS103', { token: sTok })).body;
  assert.equal(labs.language, 'c');
  assert.ok(labs.programs.length >= 10);
  assert.match(labs.programs[0].text, /Calculator/i);

  const opened = await call('POST', '/api/learn/labs/BPOPS103/0/open', { token: sTok });
  assert.equal(opened.status, 201);
  const doc = new Y.Doc();
  Y.applyUpdate(doc, await store.getDocState(opened.body.roomId));
  const file = doc.getMap('files').get('main.c').toString();
  assert.match(file, /Calculator/i);
  assert.match(file, /int main/);
  const room = await store.findRoomById(opened.body.roomId);
  assert.equal(room.members[student.id].role, 'admin');
  const reopened = await call('POST', '/api/learn/labs/BPOPS103/0/open', { token: sTok });
  assert.equal(reopened.body.roomId, opened.body.roomId, 'the same room is reused');

  // Physics labs are experiments: listed, but there is no code to write.
  const phys = (await call('GET', '/api/learn/labs/BPHYS102', { token: sTok })).body;
  assert.equal(phys.language, null);
  assert.equal((await call('POST', '/api/learn/labs/BPHYS102/0/open', { token: sTok })).status, 400);
});

test('translation: only lesson text, cached results reused without calling the AI', async () => {
  const body = { code: 'BPOPS103', n: 4, u: 1, lang: 'kn' };
  assert.equal((await call('POST', '/api/learn/translate', { token: sTok, body: { ...body, lang: 'fr', text: 'Pointers store memory addresses' } })).status, 400);
  assert.equal((await call('POST', '/api/learn/translate', { token: sTok, body: { ...body, text: 'Write me a poem about the weather in Paris tonight' } })).status, 400, 'not a general translator');
  const text = 'Pointers store memory addresses, part 1.';
  const id = crypto.createHash('sha1').update(`kn\n${text}`).digest('hex');
  await store.putDoc('translations', id, { text: 'ಪಾಯಿಂಟರ್‌ಗಳು (pointers) ಮೆಮೊರಿ ವಿಳಾಸಗಳನ್ನು ಸಂಗ್ರಹಿಸುತ್ತವೆ.', lang: 'kn' });
  const r = await call('POST', '/api/learn/translate', { token: sTok, body: { ...body, text } });
  assert.equal(r.status, 200);
  assert.equal(r.body.cached, true);
  assert.equal(r.body.language, 'Kannada');
});

test('viva and long answers reject bad input before any AI call', async () => {
  assert.equal((await call('POST', '/api/learn/viva/answer', { token: sTok, body: { setId: 'nope', i: 0, answer: 'x' } })).status, 404);
  await store.putDoc('vivaSets', 'BPOPS103:lab0', { title: 'Lab program 1', questions: [{ question: 'What is a switch statement?', idealAnswer: 'It picks a branch by value.' }] });
  assert.equal((await call('POST', '/api/learn/viva/answer', { token: sTok, body: { setId: 'BPOPS103:lab0', i: 0, answer: '' } })).status, 400);
  const set = await call('POST', '/api/learn/viva/set', { token: sTok, body: { code: 'BPOPS103', source: 'lab', index: 0 } });
  assert.equal(set.status, 200, 'a cached set is served without the AI');
  assert.deepEqual(set.body.questions, [{ i: 0, question: 'What is a switch statement?' }], 'ideal answers are not sent with the questions');

  const fb = await call('POST', '/api/learn/long/BPOPS103/4/feedback', { token: sTok, body: { question: 'Explain pointers with an example.', marks: 8, answer: 'Too short.' } });
  assert.equal(fb.status, 400);
  assert.equal((await call('GET', '/api/learn/long/BPOPS103/9', { token: sTok })).status, 404);
});

test('previous-year questions: teachers add them, everyone reads them per module', async () => {
  const q = { code: 'BPOPS103', n: 4, year: 'Jan/Feb 2024', question: 'Explain pointer arithmetic with an example.', marks: 8 };
  assert.equal((await call('POST', '/api/learn/pyq', { token: sTok, body: q })).status, 403);
  assert.equal((await call('POST', '/api/learn/pyq', { token: aTok, body: { ...q, year: 'recent' } })).status, 400);
  assert.equal((await call('POST', '/api/learn/pyq', { token: aTok, body: { ...q, marks: 50 } })).status, 400);
  const created = await call('POST', '/api/learn/pyq', { token: aTok, body: q });
  assert.equal(created.status, 201);
  const list = (await call('GET', '/api/learn/pyq/BPOPS103/4', { token: sTok })).body.pyq;
  assert.equal(list.length, 1);
  assert.equal(list[0].year, 'Jan/Feb 2024');
  assert.equal((await call('GET', '/api/learn/pyq/BPOPS103/5', { token: sTok })).body.pyq.length, 0);
  assert.equal((await call('GET', '/api/learn/long/BPOPS103/4', { token: sTok })).body.pyq.length, 1, 'shown alongside long-answer practice');
  assert.equal((await call('DELETE', `/api/learn/pyq/${created.body.pyq.id}`, { token: aTok })).status, 200);
});
