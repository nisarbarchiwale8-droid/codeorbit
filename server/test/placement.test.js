import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { FileStore } from '../src/store/fileStore.js';
import { placementRouter, publicPortfolioRouter } from '../src/routes/placement.js';
import { signAccess } from '../src/services/tokens.js';
import { PROBLEMS, CODING_LANGUAGES, problemFiles, problemTestCases } from '../src/placement/problems.js';
import { DSA_SHEET } from '../src/placement/sheet.js';
import { cleanAptitude, gradeAptitude, APTITUDE_TOPICS } from '../src/placement/aptitude.js';

// Reference solutions: every expected output in PROBLEMS must be what a correct program prints.
const words = (s) => s.trim().split(/\s+/).filter(Boolean);
const nums = (s) => words(s).map(Number);
const REF = {
  'reverse-words': (i) => words(i).reverse().join(' '),
  palindrome: (i) => { const s = i.split('\n')[0].toLowerCase().replace(/[^a-z0-9]/g, ''); return s === [...s].reverse().join('') ? 'YES' : 'NO'; },
  'second-largest': (i) => { const [, line] = i.split('\n'); const d = [...new Set(nums(line))].sort((a, b) => b - a); return String(d.length > 1 ? d[1] : -1); },
  'missing-number': (i) => { const [n, line = ''] = i.split('\n'); const N = Number(n); return String((N * (N + 1)) / 2 - nums(line).reduce((a, b) => a + b, 0)); },
  brackets: (i) => { const st = []; const pair = { ')': '(', ']': '[', '}': '{' }; for (const ch of i.split('\n')[0]) { if ('([{'.includes(ch)) st.push(ch); else if (st.pop() !== pair[ch]) return 'NO'; } return st.length ? 'NO' : 'YES'; },
  anagram: (i) => { const [a, b] = i.split('\n'); const k = (s) => [...s.toLowerCase().replace(/\s/g, '')].sort().join(''); return k(a) === k(b) ? 'YES' : 'NO'; },
  'char-count': (i) => { const m = {}; for (const ch of i.trim()) m[ch] = (m[ch] || 0) + 1; return Object.keys(m).sort().map((c) => `${c}:${m[c]}`).join(' '); },
  fizzbuzz: (i) => Array.from({ length: Number(i) }, (_, k) => { const n = k + 1; return n % 15 === 0 ? 'FizzBuzz' : n % 3 === 0 ? 'Fizz' : n % 5 === 0 ? 'Buzz' : String(n); }).join('\n'),
  transpose: (i) => { const lines = i.trim().split('\n'); const [r, c] = nums(lines[0]); const m = lines.slice(1, r + 1).map(nums); return Array.from({ length: c }, (_, j) => m.map((row) => row[j]).join(' ')).join('\n'); },
  'merge-sorted': (i) => { const l = i.trim().split('\n'); return [...nums(l[1]), ...nums(l[3])].sort((a, b) => a - b).join(' '); },
  'max-subarray': (i) => { const a = nums(i.split('\n')[1]); let best = a[0], cur = a[0]; for (const x of a.slice(1)) { cur = Math.max(x, cur + x); best = Math.max(best, cur); } return String(best); },
  'binary-search': (i) => { const l = i.trim().split('\n'); return String(nums(l[1]).indexOf(Number(l[2]))); }
};

test('every coding-round test case is what a correct program prints', () => {
  assert.equal(Object.keys(REF).length, PROBLEMS.length, 'one reference solution per problem');
  for (const p of PROBLEMS) {
    assert.ok(p.tests.length >= 3, p.id);
    for (const t of p.tests) assert.equal(REF[p.id](t.input), t.expected, `${p.id}: ${JSON.stringify(t.input)}`);
  }
});

test('coding-round files: problem with two examples, and a starter for every language', () => {
  for (const lang of CODING_LANGUAGES) {
    const files = problemFiles(PROBLEMS[0], lang);
    const md = files.find((f) => f.path === 'PROBLEM.md').content;
    assert.match(md, /Example 1 input/);
    assert.match(md, /Example 2 output/);
    assert.ok(!md.includes(PROBLEMS[0].tests[2].input.trim()), 'only the first two tests are shown as examples');
    assert.ok(files.some((f) => f.path !== 'PROBLEM.md'));
  }
  assert.equal(problemTestCases(PROBLEMS[0]).length, PROBLEMS[0].tests.length);
});

test('DSA sheet links are unique LeetCode problem pages', () => {
  const ids = DSA_SHEET.flatMap((t) => t.problems.map((p) => p.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const t of DSA_SHEET) for (const p of t.problems) assert.match(p.url, /^https:\/\/leetcode\.com\/problems\/[a-z0-9-]+\/$/);
});

test('aptitude: only well-formed questions survive, options are shuffled with the key kept', () => {
  const raw = [
    { question: 'What is 20% of 50?', options: ['10', '20', '5', '25'], answerIndex: 0, why: '0.2 × 50 = 10' },
    { question: 'Bad: three options', options: ['1', '2', '3'], answerIndex: 0 },
    { question: 'Bad: duplicate options here', options: ['1', '1', '2', '3'], answerIndex: 0 },
    { question: 'Bad: key out of range', options: ['1', '2', '3', '4'], answerIndex: 7 }
  ];
  const out = cleanAptitude(raw, 'seed');
  assert.equal(out.length, 1);
  assert.equal(out[0].options[out[0].answerIndex], '10', 'the right answer stays right after shuffling');
  assert.equal(gradeAptitude(out, [out[0].answerIndex]).score, 1);
  assert.equal(gradeAptitude(out, []), null);
  assert.ok(APTITUDE_TOPICS.size >= 15);
});

// ---- routes ----
let server, base, store, dir, me, other, meTok, otherTok;
async function call(method, url, token, body) {
  const res = await fetch(`${base}${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeorbit-placement-'));
  store = new FileStore(dir);
  me = await store.createUser({ email: 'p@example.test', name: 'Priya', passwordHash: 'x', color: '#fff' });
  other = await store.createUser({ email: 'q@example.test', name: 'Other', passwordHash: 'x', color: '#fff' });
  meTok = signAccess(me); otherTok = signAccess(other);
  const app = express();
  app.use(express.json());
  app.use('/api/placement', placementRouter(store));
  app.use('/api/public', publicPortfolioRouter(store));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('placement routes need a signed-in user (except public portfolios)', async () => {
  for (const [m, u] of [['GET', '/api/placement/aptitude'], ['GET', '/api/placement/dsa'], ['POST', '/api/placement/coding/start'], ['GET', '/api/placement/portfolio/me']]) {
    assert.equal((await call(m, u)).status, 401, `${m} ${u}`);
  }
  assert.equal((await call('GET', '/api/public/portfolio/nobody')).status, 404);
});

test('mock coding round: a room with the problem, a starter file and the test cases', async () => {
  assert.equal((await call('POST', '/api/placement/coding/start', meTok, { language: 'cobol' })).status, 400);
  const r = await call('POST', '/api/placement/coding/start', meTok, { language: 'python', problemId: 'brackets' });
  assert.equal(r.status, 201);
  const room = await store.findRoomById(r.body.roomId);
  assert.equal(room.language, 'python');
  assert.equal(room.aiPolicy.enabled, false, 'no AI help during a coding round');
  assert.equal(room.testCases.length, PROBLEMS.find((p) => p.id === 'brackets').tests.length);
  const doc = new Y.Doc();
  Y.applyUpdate(doc, await store.getDocState(room.id));
  assert.deepEqual([...doc.getMap('files').keys()].sort(), ['PROBLEM.md', 'main.py']);
  const list = (await call('GET', '/api/placement/coding', meTok)).body;
  assert.equal(list.rounds.length, 1);
  assert.equal(list.rounds[0].title, 'Balanced brackets');
});

test('DSA sheet: mark problems solved', async () => {
  assert.equal((await call('PUT', '/api/placement/dsa/not-a-problem', meTok, { solved: true })).status, 404);
  assert.equal((await call('PUT', '/api/placement/dsa/two-sum', meTok, { solved: true })).body.solved, 1);
  const t = (await call('GET', '/api/placement/dsa', meTok)).body.topics;
  assert.equal(t[0].problems.find((p) => p.id === 'two-sum').solved, true);
  assert.equal((await call('GET', '/api/placement/dsa', otherTok)).body.topics[0].problems[0].solved, false);
});

test('aptitude: a ready set is served without answers and graded with explanations', async () => {
  const questions = cleanAptitude([0, 1, 2, 3, 4].map((i) => ({ question: `What is ${i} + 1?`, options: [`${i + 1}`, `${i + 2}`, `${i + 3}`, `${i + 4}`], answerIndex: 0, why: `${i} + 1 = ${i + 1}` })), 'percentages');
  await store.putDoc('aptitudeSets', 'percentages', { questions });
  const set = (await call('POST', '/api/placement/aptitude/percentages/set', meTok)).body;
  assert.equal(set.questions.length, 5);
  assert.ok(!JSON.stringify(set).includes('answerIndex'));
  const right = questions.map((q) => q.answerIndex);
  right[0] = (right[0] + 1) % 4;
  const graded = (await call('POST', '/api/placement/aptitude/percentages/submit', meTok, { answers: right })).body;
  assert.equal(graded.score, 4);
  assert.match(graded.results[1].why, /=/);
  const list = (await call('GET', '/api/placement/aptitude', meTok)).body;
  assert.equal(list.groups[0].topics.find((t) => t.id === 'percentages').best, 80);
  assert.equal((await call('POST', '/api/placement/aptitude/nope/set', meTok)).status, 404);
});

test('mock interview: answers go to your own session only, and it ends after the last question', async () => {
  await store.putDoc('interviews', 'iv1', { userId: me.id, kind: 'hr', questions: [{ question: 'Tell me about yourself.', idealAnswer: 'Short, relevant.' }], answers: [{ answer: 'x', verdict: 'good', feedback: 'ok' }], startedAt: Date.now() });
  assert.equal((await call('POST', '/api/placement/interview/iv1/answer', otherTok, { answer: 'hi' })).status, 404);
  assert.equal((await call('POST', '/api/placement/interview/iv1/answer', meTok, { answer: 'hi' })).status, 409);
  assert.equal((await call('POST', '/api/placement/interview/start', meTok, { kind: 'technical', track: 'nope' })).status, 400);
});

test('portfolio: opt-in, unique link, only your own rooms, and no code in public', async () => {
  const mine = await store.createRoom({ code: 'AAA-BBB-CCC', title: 'Library app', language: 'javascript', ownerId: me.id, maxParticipants: 5 });
  const theirs = await store.createRoom({ code: 'DDD-EEE-FFF', title: 'Not mine', language: 'python', ownerId: other.id, maxParticipants: 5 });
  await store.setMember(mine.id, other.id, { role: 'editor' });
  await store.bumpContribution(mine.id, me.id, 'app.js', 300, 0);
  await store.bumpContribution(mine.id, other.id, 'app.js', 100, 0);

  assert.equal((await call('PUT', '/api/placement/portfolio/me', meTok, { enabled: true, slug: 'X!' })).status, 400);
  assert.equal((await call('PUT', '/api/placement/portfolio/me', meTok, { enabled: true, slug: 'priya-cse', github: 'javascript:alert(1)' })).status, 400);
  const saved = await call('PUT', '/api/placement/portfolio/me', meTok, {
    enabled: true, slug: 'priya-cse', headline: 'CSE student', github: 'https://github.com/example',
    projects: [{ roomId: mine.id, note: 'Built with my team' }, { roomId: theirs.id }]
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.settings.projects.length, 1, 'a room you do not own is dropped');
  assert.equal((await call('PUT', '/api/placement/portfolio/me', otherTok, { enabled: true, slug: 'priya-cse' })).status, 409);

  const pub = await call('GET', '/api/public/portfolio/PRIYA-CSE');
  assert.equal(pub.status, 200);
  assert.equal(pub.body.name, 'Priya');
  assert.equal(pub.body.projects[0].title, 'Library app');
  assert.equal(pub.body.projects[0].sharePercent, 75);
  assert.equal(pub.body.projects[0].collaborators, 1);
  assert.ok(!JSON.stringify(pub.body).includes('Other'), 'collaborators are counted, never named');
  assert.ok(!JSON.stringify(pub.body).includes('passwordHash') && !JSON.stringify(pub.body).includes('email'));

  await call('PUT', '/api/placement/portfolio/me', meTok, { enabled: false, slug: 'priya-cse' });
  assert.equal((await call('GET', '/api/public/portfolio/priya-cse')).status, 404, 'switched off means gone');
});
