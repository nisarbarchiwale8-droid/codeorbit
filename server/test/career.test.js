import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore } from '../src/store/fileStore.js';
import { careerRouter } from '../src/routes/career.js';
import { signAccess } from '../src/services/tokens.js';
import { QUESTIONS, TRACKS } from '../src/career/tracks.js';
import { electiveGroups, roadmap, tracksForTitle, niceTitle, nptelFor } from '../src/career/guide.js';
import { suggest, skillStatus, cleanAnswers, interestScores } from '../src/career/score.js';

// Answers that pick, for every question, the option that most favours `track` (ties: first found).
function answersFor(track) {
  const out = {};
  for (const q of QUESTIONS) {
    const best = [...q.options].sort((a, b) => (b.tracks[track] || 0) - (a.tracks[track] || 0))[0];
    out[q.id] = best.id;
  }
  return out;
}

test('every track can come out on top of the quiz', () => {
  for (const t of TRACKS) {
    const ranked = suggest(answersFor(t.id), null, {});
    assert.equal(ranked[0].id, t.id, `answers aimed at ${t.id} should rank it first`);
    assert.ok(ranked[0].reasons.length > 0);
  }
});

test('an incomplete quiz gives no suggestions, and junk answers are dropped', () => {
  assert.deepEqual(suggest({ build: 'a' }, null, {}), []);
  assert.deepEqual(cleanAnswers({ build: 'zz', team: 'a', nope: 'a' }), { team: 'a' });
});

test('interest scores stay between 0 and 1', () => {
  for (const t of TRACKS) {
    const { scores } = interestScores(answersFor(t.id));
    for (const v of Object.values(scores)) assert.ok(v >= 0 && v <= 1);
  }
});

test('real Study Path results and Learning Mode chapters add to a track and show up as reasons', () => {
  const answers = answersFor('web');
  // A strong Python record (Study Path course BPLCK105B + Learning Mode Python) lifts AI/ML and Data.
  const profile = { progress: { BPLCK105B: { 1: { 1: { attempts: 1, bestScore: 6, total: 6, quizPassed: true }, 2: { attempts: 2, bestScore: 5, total: 6, quizPassed: true } } } } };
  const plain = suggest(answers, null, {}).find((s) => s.id === 'aiml').match;
  const withPython = suggest(answers, profile, { python: 4 }).find((s) => s.id === 'aiml');
  assert.ok(withPython.match > plain, 'evidence should raise the AI/ML match');
  assert.ok(withPython.reasons.some((r) => /Python/.test(r)));
});

test('electives come from the real VTU scheme and are matched by title', () => {
  const groups = electiveGroups('cse', 'aiml');
  const sem5 = groups.find((g) => g.sem === 5);
  const ai = sem5.options.find((o) => o.code === 'BCS515B');
  assert.equal(ai.title, 'Artificial Intelligence');
  assert.ok(ai.recommended);
  const sem6 = groups.filter((g) => g.sem === 6).flatMap((g) => g.options);
  assert.ok(sem6.find((o) => o.code === 'BCSL657B').fits.includes('web'), 'React fits web');
  assert.ok(sem6.find((o) => o.code === 'BCSL657D').fits.includes('cloud'), 'DevOps fits cloud');
  // AI&ML branch has its own lists
  const aimlSem4 = electiveGroups('aiml', 'web').filter((g) => g.sem === 4).flatMap((g) => g.options);
  assert.ok(aimlSem4.find((o) => o.code === 'BDSL456C').recommended, 'MERN fits web for AI&ML students');
  // An option VTU published no syllabus for is never presented as a real course
  const unknown = electiveGroups('aiml', 'aiml').flatMap((g) => g.options).find((o) => o.code === 'BAI306D');
  assert.ok(unknown.unknown && !unknown.recommended);
});

test('open electives offered by your own department are never recommended', () => {
  const cseOpen = electiveGroups('cse', 'software').find((g) => g.sem === 6 && g.kind === 'open');
  const ds = cseOpen.options.find((o) => o.code === 'BCS654A');
  assert.ok(ds.ownDept && !ds.recommended, 'a CSE student is not pointed to a CSE open elective');
  // The same course is a fair open elective for an AI&ML student.
  const aimlOpen = electiveGroups('aiml', 'software').find((g) => g.sem === 6 && g.kind === 'open');
  assert.ok(aimlOpen.options.find((o) => o.code === 'BCS654A').recommended);
  assert.ok(aimlOpen.options.find((o) => o.code === 'BAI654D').ownDept);
  assert.equal(electiveGroups('cse', 'software').find((g) => g.sem === 6 && g.key === '613').kind, 'professional');
});

test('title matching and tidy titles', () => {
  assert.ok(tracksForTitle('MICROCONTROLLERS').includes('systems'));
  assert.ok(tracksForTitle('INFORMATION SECURITY').includes('security'));
  assert.ok(!tracksForTitle('Yoga').length);
  assert.equal(niceTitle('ANALYSIS AND DESIGN OF ALGORITHMS'), 'Analysis and Design of Algorithms');
  assert.equal(niceTitle('Analysis & Design of Algorithms'), 'Analysis & Design of Algorithms');
  assert.equal(niceTitle('OBJECT ORIENTED PROGRAMMING with C++'), 'Object Oriented Programming with C++');
  assert.equal(niceTitle('Object Oriented Programming with JAVA'), 'Object Oriented Programming with Java');
  assert.equal(niceTitle('Introduction to Internet of Things (IOT)'), 'Introduction to Internet of Things (IoT)');
  assert.ok(!tracksForTitle('R Programming').includes('software'));
});

test('roadmap covers four years with real courses, and semester 8 is NPTEL + internship', () => {
  const r = roadmap('cse', 'web');
  assert.equal(r.length, 4);
  assert.ok(r[0].vtu.some((c) => /Web Programming/.test(c.title) && c.choice), 'year 1 suggests choosing Web Programming');
  assert.ok(r.every((y) => y.own.length));
  assert.equal(r[3].sem8.internship.code, 'BCS803');
  const n = nptelFor('aiml', 'aiml');
  assert.match(n.note, /NPTEL/);
  assert.equal(n.internship.code, 'BAI803');
});

test('skills: verified from real progress, otherwise self-marked or to-do', () => {
  const profile = { progress: { BPLCK105B: { 1: { 1: { attempts: 1, quizPassed: true }, 2: { attempts: 1, quizPassed: true }, 3: { attempts: 1, quizPassed: true } } } } };
  const s = skillStatus('aiml', profile, {}, ['dl']);
  assert.equal(s.find((x) => x.id === 'python').status, 'verified');
  assert.match(s.find((x) => x.id === 'python').evidence, /3 Study Path lessons passed/);
  assert.equal(s.find((x) => x.id === 'dl').status, 'self');
  assert.equal(s.find((x) => x.id === 'ml').status, 'todo');
  assert.equal(skillStatus('aiml', null, { python: 3 }, []).find((x) => x.id === 'python').status, 'verified');
});

// ---- routes, over real HTTP with a temporary file store ----
let server, base, store, dir, studentToken, adminToken;

async function call(method, url, { token, body } = {}) {
  const res = await fetch(`${base}${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeorbit-career-'));
  store = new FileStore(dir);
  const student = await store.createUser({ email: 'c@example.test', name: 'Student', passwordHash: 'x', color: '#fff' });
  const admin = await store.createUser({ email: 'a@example.test', name: 'Admin', passwordHash: 'x', color: '#fff' });
  await store.setPlatformRole(admin.id, 'super_admin');
  studentToken = signAccess(student);
  adminToken = signAccess(await store.findUserById(admin.id));
  const app = express();
  app.use(express.json());
  app.use('/api/career', careerRouter(store));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('career routes need a signed-in user', async () => {
  for (const [m, u] of [['GET', '/api/career/meta'], ['GET', '/api/career/me'], ['PUT', '/api/career/me'], ['GET', '/api/career/tracks/web'], ['POST', '/api/career/facts']]) {
    assert.equal((await call(m, u)).status, 401, `${m} ${u}`);
  }
});

test('quiz flow: meta, saving answers, suggestions, choosing a track', async () => {
  const meta = (await call('GET', '/api/career/meta', { token: studentToken })).body;
  assert.equal(meta.questions.length, QUESTIONS.length);
  assert.ok(!JSON.stringify(meta.questions).includes('tracks'), 'option weights are not sent to the browser');

  assert.deepEqual((await call('GET', '/api/career/me', { token: studentToken })).body, { career: null, suggestions: [] });
  assert.equal((await call('PUT', '/api/career/me', { token: studentToken, body: { branch: 'mech' } })).status, 400);
  assert.equal((await call('PUT', '/api/career/me', { token: studentToken, body: { answers: { build: 'a' } } })).status, 400);
  assert.equal((await call('PUT', '/api/career/me', { token: studentToken, body: { branch: 'cse', answers: answersFor('security') } })).status, 200);

  const me = (await call('GET', '/api/career/me', { token: studentToken })).body;
  assert.equal(me.career.branch, 'cse');
  assert.equal(me.suggestions[0].id, 'security');

  assert.equal((await call('PUT', '/api/career/me', { token: studentToken, body: { chosenTrack: 'nope' } })).status, 400);
  assert.equal((await call('PUT', '/api/career/me', { token: studentToken, body: { chosenTrack: 'cloud', selfSkills: ['docker', 'not-a-skill'] } })).status, 200);
  const after = (await call('GET', '/api/career/me', { token: studentToken })).body.career;
  assert.equal(after.chosenTrack, 'cloud');
  assert.deepEqual(after.selfSkills, ['docker']);
  assert.equal(after.answers.build, answersFor('security').build, 'answers survive a partial update');
});

test('track page: roadmap, electives, NPTEL, skills for the saved branch', async () => {
  const r = await call('GET', '/api/career/tracks/cloud', { token: studentToken });
  assert.equal(r.status, 200);
  assert.equal(r.body.branch, 'cse');
  assert.equal(r.body.roadmap.length, 4);
  assert.ok(r.body.electives.length >= 5);
  assert.equal(r.body.skills.find((s) => s.id === 'docker').status, 'self');
  assert.equal(r.body.canEditFacts, false);
  assert.equal((await call('GET', '/api/career/tracks/aiml?branch=aiml', { token: studentToken })).body.branch, 'aiml');
  assert.equal((await call('GET', '/api/career/tracks/nope', { token: studentToken })).status, 404);
});

test('job facts: only super admins add them, every fact needs a source, link and date', async () => {
  const fact = { trackId: 'web', statement: 'Example statement about web roles from a report.', source: 'Example Report', url: 'https://example.org/report', asOf: '2026-05' };
  assert.equal((await call('POST', '/api/career/facts', { token: studentToken, body: fact })).status, 403);
  assert.equal((await call('POST', '/api/career/facts', { token: adminToken, body: { ...fact, url: 'javascript:alert(1)' } })).status, 400);
  assert.equal((await call('POST', '/api/career/facts', { token: adminToken, body: { ...fact, asOf: 'last year' } })).status, 400);
  assert.equal((await call('POST', '/api/career/facts', { token: adminToken, body: { ...fact, source: '' } })).status, 400);
  const created = await call('POST', '/api/career/facts', { token: adminToken, body: fact });
  assert.equal(created.status, 201);

  const page = (await call('GET', '/api/career/tracks/web', { token: adminToken })).body;
  assert.equal(page.canEditFacts, true);
  assert.equal(page.facts.length, 1);
  assert.equal(page.facts[0].source, 'Example Report');
  assert.equal((await call('GET', '/api/career/tracks/data', { token: adminToken })).body.facts.length, 0, 'facts stay with their track');

  assert.equal((await call('DELETE', `/api/career/facts/${created.body.fact.id}`, { token: studentToken })).status, 403);
  assert.equal((await call('DELETE', `/api/career/facts/${created.body.fact.id}`, { token: adminToken })).status, 200);
  assert.equal((await call('GET', '/api/career/tracks/web', { token: adminToken })).body.facts.length, 0);
});

test('file store: generic documents survive a reload', async () => {
  await store.putDoc('things', 't1', { a: 1 });
  store.flush();
  const again = new FileStore(dir);
  assert.equal((await again.getDoc('things', 't1')).a, 1);
  assert.equal((await again.listDocs('things')).length, 1);
  assert.equal(await again.deleteDoc('things', 't1'), true);
  assert.equal(await again.deleteDoc('things', 't1'), false);
});
