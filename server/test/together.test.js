import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { FileStore } from '../src/store/fileStore.js';
import { togetherRouter } from '../src/routes/together.js';
import { classesRouter } from '../src/routes/classes.js';
import { signAccess } from '../src/services/tokens.js';
import { validateLesson, validateOutline, unitKey, outlineKey, LESSON_VERSION } from '../src/path/lessons.js';

let server, base, store, dir;
const users = {};
const tok = {};

const lesson = {
  overview: 'How pointers hold memory addresses.',
  prerequisites: ['Variables'],
  topics: [0, 1, 2].map((i) => ({ title: `Topic ${i}`, explanation: `Explanation ${i}.`, example: '', keyPoints: [`kp ${i}`] })),
  workedExamples: [{ title: 'Swap', problem: 'Swap two ints.', solution: 'Use pointers.' }, { title: 'Sum', problem: 'Sum.', solution: 'Loop.' }],
  commonMistakes: ['Dangling pointer.', 'Wrong *.'],
  practice: [1, 2, 3].map((i) => ({ problem: `Practice ${i}?`, hint: `hint ${i}`, solution: `SECRET-SOLUTION-${i}` })),
  summary: ['Pointers hold addresses.', 'Dereference with *.'],
  quiz: [0, 1, 2, 3].map((a, i) => ({ question: `QUIZ-QUESTION-${i}?`, options: ['a', 'b', 'c', 'd'], answerIndex: a, topic: i % 3, why: 'w' }))
};

async function call(method, url, who, body) {
  const res = await fetch(`${base}${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeorbit-together-'));
  store = new FileStore(dir);
  for (const name of ['teacher', 'asha', 'ravi', 'outsider']) {
    users[name] = await store.createUser({ email: `${name}@example.test`, name, passwordHash: 'x', color: '#fff' });
    tok[name] = signAccess(users[name]);
  }
  // Module 4 of C has a plan of two required lessons and one advanced.
  await store.putPathLesson(outlineKey('BPOPS103', 4), {
    kind: 'outline', courseCode: 'BPOPS103', module: 4, version: LESSON_VERSION, generatedAt: Date.now(), provider: 'test',
    content: validateOutline({ units: [
      { title: 'Memory', level: 'foundation', covers: [], goal: 'g' }, { title: 'Pointers', level: 'core', covers: [], goal: 'g' },
      { title: 'Puzzles', level: 'advanced', covers: [], goal: 'g' }, { title: 'Spare', level: 'advanced', covers: [], goal: 'g' }
    ] })
  });
  for (const u of [1, 2]) {
    const key = unitKey('BPOPS103', 4, u);
    await store.putPathLesson(key, {
      kind: 'unit', courseCode: 'BPOPS103', module: 4, unit: u, unitTitle: u === 1 ? 'Memory' : 'Pointers', level: 'core', version: LESSON_VERSION,
      status: 'ai-draft', generatedAt: Date.now(), provider: 'test', content: validateLesson(lesson, key, { enforceLength: false, shuffle: false }), quizCheck: { checked: true, dropped: 0 }, reports: []
    });
  }
  const app = express();
  app.use(express.json());
  app.use('/api/together', togetherRouter(store));
  app.use('/api/classes', classesRouter(store));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('study room: the lesson as notes, without the quiz or practice solutions', async () => {
  const r = await call('POST', '/api/together/study-room', 'asha', { code: 'BPOPS103', n: 4, u: 2 });
  assert.equal(r.status, 201);
  const doc = new Y.Doc();
  Y.applyUpdate(doc, await store.getDocState(r.body.roomId));
  const notes = doc.getMap('files').get('lesson.md').toString();
  assert.match(notes, /# Pointers/);
  assert.match(notes, /hint 1/);
  assert.ok(!notes.includes('QUIZ-QUESTION') && !notes.includes('SECRET-SOLUTION'), 'the quiz and solutions stay out of the shared room');
  assert.ok(doc.getMap('files').has('our-notes.md'));
  assert.equal((await call('POST', '/api/together/study-room', 'asha', { code: 'BPOPS103', n: 4, u: 2 })).body.roomId, r.body.roomId, 'reused');
  assert.equal((await call('POST', '/api/together/study-room', 'asha', { code: 'BPOPS103', n: 4, u: 9 })).status, 404);
});

test('doubt forum: ask, answer, vote, and only a teacher marks the right answer', async () => {
  const F = '/api/together/forum/lesson/BPOPS103/4/2';
  assert.equal((await call('POST', F, 'asha', { text: 'why?' })).status, 400, 'too short');
  const post = (await call('POST', F, 'asha', { text: 'Why does *p give the value and not the address?' })).body.post;
  const ans = (await call('POST', `/api/together/forum/posts/${post.id}/answers`, 'ravi', { text: 'Because * dereferences: it reads what is at the address.' })).body.post.answers[0];
  assert.equal((await call('POST', `/api/together/forum/posts/${post.id}/answers/${ans.id}/vote`, 'ravi')).status, 400, 'no voting for yourself');
  const voted = (await call('POST', `/api/together/forum/posts/${post.id}/answers/${ans.id}/vote`, 'asha')).body.post.answers[0];
  assert.deepEqual([voted.votes, voted.voted], [1, true]);
  const unvoted = (await call('POST', `/api/together/forum/posts/${post.id}/answers/${ans.id}/vote`, 'asha')).body.post.answers[0];
  assert.equal(unvoted.votes, 0, 'voting again takes the vote back');

  assert.equal((await call('POST', `/api/together/forum/posts/${post.id}/answers/${ans.id}/accept`, 'asha')).status, 403);
  assert.equal((await call('GET', F, 'teacher')).body.canAccept, false, 'not a teacher until they run a class');
  await call('POST', '/api/classes', 'teacher', { name: 'CSE Section A' });
  const accepted = await call('POST', `/api/together/forum/posts/${post.id}/answers/${ans.id}/accept`, 'teacher');
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.post.answers[0].accepted, true);
  assert.equal(accepted.body.post.answers[0].acceptedBy, 'teacher');

  const list = (await call('GET', F, 'outsider')).body;
  assert.equal(list.posts.length, 1);
  assert.equal(list.posts[0].mine, false);
  assert.equal((await call('GET', '/api/together/forum/lesson/BPOPS103/4/1', 'asha')).body.posts.length, 0, 'threads belong to one lesson');
  assert.equal((await call('DELETE', `/api/together/forum/posts/${post.id}`, 'outsider')).status, 403);
  assert.equal((await call('DELETE', `/api/together/forum/posts/${post.id}`, 'asha')).status, 200);
});

test('classes: join by code, assignments with deadlines, progress the teacher can see', async () => {
  assert.equal((await call('POST', '/api/classes', 'teacher', { name: 'x' })).status, 400);
  const created = (await call('POST', '/api/classes', 'teacher', { name: 'CSE 1st sem — B' })).body.class;
  assert.match(created.code, /^[A-Z2-9]{6}$/);
  assert.equal((await call('POST', '/api/classes/join', 'asha', { code: 'NOPE00' })).status, 404);
  assert.equal((await call('POST', '/api/classes/join', 'teacher', { code: created.code })).status, 400);
  assert.equal((await call('POST', '/api/classes/join', 'asha', { code: created.code.toLowerCase() })).status, 200, 'codes are not case sensitive');
  await call('POST', '/api/classes/join', 'ravi', { code: created.code });
  await call('POST', '/api/classes/join', 'ravi', { code: created.code }); // twice is fine
  const C = `/api/classes/${created.id}`;

  const due = Date.now() + 3 * 86_400_000;
  assert.equal((await call('POST', `${C}/assignments`, 'asha', { kind: 'module', code: 'BPOPS103', n: 4, due })).status, 403, 'students cannot set work');
  assert.equal((await call('POST', `${C}/assignments`, 'teacher', { kind: 'module', code: 'BPOPS103', n: 4, due: Date.now() + 900 * 86_400_000 })).status, 400);
  const modA = (await call('POST', `${C}/assignments`, 'teacher', { kind: 'module', code: 'BPOPS103', n: 4, due })).body.assignment;
  const mockA = (await call('POST', `${C}/assignments`, 'teacher', { kind: 'mock', code: 'BPOPS103', due, minPercent: 70 })).body.assignment;

  // Asha passes both required lessons of module 4 and a mock test at 80%; Ravi passes one lesson and fails the mock.
  await store.upsertPathProfile(users.asha.id, { progress: { BPOPS103: { 4: { 1: { attempts: 1, bestScore: 4, total: 4, quizPassed: true }, 2: { attempts: 1, bestScore: 4, total: 4, quizPassed: true } } } } });
  await store.upsertPathProfile(users.ravi.id, { progress: { BPOPS103: { 4: { 1: { attempts: 2, bestScore: 3, total: 4, quizPassed: true }, 2: { attempts: 3, bestScore: 1, total: 4, quizPassed: false } } } } });
  const later = Date.now() + 1000;
  await store.putDoc('mockTests', 'm1', { userId: users.asha.id, courseCode: 'BPOPS103', submittedAt: later, percent: 80 });
  await store.putDoc('mockTests', 'm2', { userId: users.ravi.id, courseCode: 'BPOPS103', submittedAt: later, percent: 40 });

  const dash = (await call('GET', C, 'teacher')).body;
  assert.equal(dash.role, 'teacher');
  const asha = dash.members.find((m) => m.name === 'asha');
  const ravi = dash.members.find((m) => m.name === 'ravi');
  assert.equal(asha.assignments[modA.id].status, 'done');
  assert.equal(asha.assignments[mockA.id].status, 'done');
  assert.equal(ravi.assignments[modA.id].status, 'started');
  assert.equal(ravi.assignments[modA.id].detail, '1/2 lessons');
  assert.equal(ravi.assignments[mockA.id].status, 'started');
  assert.equal(dash.assignments.find((a) => a.id === modA.id).done, 1);
  assert.equal(dash.weakLessons[0].title, 'Pointers', 'the lesson the class finds hardest comes first');
  assert.equal(dash.weakLessons[0].notPassed, 1);

  const mine = (await call('GET', C, 'ravi')).body;
  assert.equal(mine.role, 'student');
  assert.equal(mine.members, undefined, 'a student never sees classmates\' progress');
  assert.equal(mine.assignments.length, 2);
  assert.equal((await call('GET', C, 'outsider')).status, 404);

  const list = (await call('GET', '/api/classes', 'asha')).body;
  assert.equal(list.enrolled.length, 1);
  assert.equal(list.enrolled[0].upcoming, 2);

  assert.equal((await call('DELETE', `${C}/members/${users.asha.id}`, 'ravi')).status, 403);
  assert.equal((await call('DELETE', `${C}/members/${users.ravi.id}`, 'ravi')).status, 200, 'a student can leave');
  assert.equal((await call('GET', C, 'ravi')).status, 404);
  assert.equal((await call('DELETE', `${C}/assignments/${mockA.id}`, 'teacher')).status, 200);
  assert.equal((await call('GET', C, 'teacher')).body.assignments.length, 1);
});

test('the course catalog for assignments lists only modules that have lessons', async () => {
  const { courses } = (await call('GET', '/api/classes/catalog', 'teacher')).body;
  const c = courses.find((x) => x.code === 'BPOPS103');
  assert.ok(c && c.modules.length >= 4);
  assert.ok(courses.every((x) => x.modules.length > 0));
});
