import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore } from '../src/store/fileStore.js';
import { pathRouter } from '../src/routes/path.js';
import { learnRouter } from '../src/routes/learn.js';
import { signAccess } from '../src/services/tokens.js';
import { documentCode, getCourse, getModuleSource, getBranchPlan, validateElectives, branchCourses } from '../src/path/catalog.js';
import { practiceFor } from '../src/path/practice.js';
import { audienceNote } from '../src/services/ai.js';

test('semester 3–8 courses resolve like first-year ones', () => {
  assert.equal(documentCode('BCS304'), 'BCS304');
  const ds = getCourse('BCS304');
  assert.equal(ds.title, 'Data Structures and Applications');
  assert.equal(ds.semester, 3);
  assert.equal(ds.modules.length, 5);
  assert.ok(ds.modules.every((m) => m.lessonAvailable));
  assert.equal(getModuleSource('BCS602', 1).semester, 6);
  assert.equal(getCourse('BPOPS103').title, 'Principles of Programming using C', 'first year still works');
  assert.equal(documentCode('BPLCK205B'), 'BPLCK105B', 'semester-2 twins still resolve');
  assert.equal(documentCode('NOPE123'), null);
});

test('each branch has semesters 3–8 with core courses, elective groups and the rest listed apart', () => {
  for (const b of ['cse', 'aiml']) {
    const plan = getBranchPlan(b);
    assert.deepEqual(plan.semesters.map((s) => s.sem), [3, 4, 5, 6, 7, 8], b);
    const s3 = plan.semesters[0];
    assert.ok(s3.courses.some((c) => c.code === 'BCS304' && c.available));
    assert.ok(s3.other.some((o) => o.kind === 'activity'), 'NSS / PE / Yoga are listed, not taught');
    assert.ok(s3.groups.length >= 2);
    const s8 = plan.semesters[5];
    assert.equal(s8.courses.length, 0);
    assert.match(s8.note, /NPTEL/);
    assert.ok(s8.other.some((o) => o.kind === 'project'), 'the internship is listed');
    assert.equal(plan.semesters.find((s) => s.sem === 6).groups.find((g) => g.key === '654').kind, 'open');
  }
  const aimlPlaceholder = getBranchPlan('aiml').semesters[0].groups.flatMap((g) => g.options).find((o) => o.code === 'BAI306D');
  assert.equal(aimlPlaceholder.available, false, 'an option VTU published no syllabus for is never offered as teachable');
  assert.equal(getBranchPlan('mech'), null);
});

test('elective picks must come from the group\'s own list, and become the student\'s courses', () => {
  assert.equal(validateElectives('cse', { 515: 'BAI515A' }).ok, false, 'an AI&ML-only option is not a CSE choice');
  assert.equal(validateElectives('cse', { 515: 'BCS515B' }).ok, true);
  assert.deepEqual(validateElectives('cse', { 515: '', 999: 'X' }).electives, {}, 'blank picks and unknown groups are ignored');
  const mine = branchCourses('cse', { 515: 'BCS515B' });
  assert.ok(mine.some((c) => c.code === 'BCS515B' && c.sem === 5));
  assert.ok(!mine.some((c) => c.code === 'BCS515A'));
});

test('lessons for semester 3+ are written for that semester; year-1 prompts are unchanged', () => {
  assert.equal(audienceNote(null), '');
  assert.equal(audienceNote(1), '');
  assert.equal(audienceNote(2), '');
  assert.match(audienceNote(5), /semester 5 \(year 3\)/);
  assert.match(audienceNote(5), /semesters 3 to 4/);
});

test('practice links follow what each module actually teaches', () => {
  const dbms3 = practiceFor('BCS403', 3);
  assert.equal(dbms3.language, 'sql');
  assert.ok(dbms3.chapters.some((c) => c.id === 'joins'));
  assert.equal(practiceFor('BCS306A', 1).language, 'java');
  assert.equal(practiceFor('BCS602', 1), null, 'courses Learning Mode does not cover have no practice');
  assert.ok(practiceFor('BPOPS103', 1), 'first-year mapping unchanged');
});

// ---- routes ----
let server, base, store, dir, tok;
async function call(method, url, body) {
  const res = await fetch(`${base}${url}`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeorbit-upper-'));
  store = new FileStore(dir);
  const u = await store.createUser({ email: 'y2@example.test', name: 'Second Year', passwordHash: 'x', color: '#fff' });
  tok = signAccess(u);
  const app = express();
  app.use(express.json());
  app.use('/api/path', pathRouter(store));
  app.use('/api/learn', learnRouter(store));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a student sets branch, year and electives; the path shows semesters 3–8 with hints', async () => {
  assert.equal((await call('PUT', '/api/path/me/branch', { branch: 'mech' })).status, 400);
  assert.equal((await call('PUT', '/api/path/me/branch', { branch: 'cse', year: 7 })).status, 400);
  assert.equal((await call('PUT', '/api/path/me/branch', { branch: 'cse', electives: { 515: 'NOPE' } })).status, 400);
  // A chosen career track makes the fitting options stand out.
  await store.upsertPathProfile((await store.listAllUsers())[0].id, { career: { chosenTrack: 'aiml' } });
  assert.equal((await call('PUT', '/api/path/me/branch', { branch: 'cse', year: 3, electives: { 515: 'BCS515B' } })).status, 200);

  const me = (await call('GET', '/api/path/me')).body;
  assert.equal(me.profile, null, 'year 1 is separate and not required');
  assert.equal(me.upper.branch, 'cse');
  assert.equal(me.upper.year, 3);
  assert.equal(me.upper.semesters.length, 6);
  const g515 = me.upper.semesters.find((s) => s.sem === 5).groups.find((g) => g.key === '515');
  assert.equal(g515.chosen, 'BCS515B');
  assert.equal(g515.course.code, 'BCS515B');
  assert.ok(g515.options.find((o) => o.code === 'BCS515B').recommended, 'AI fits the AI/ML track');
  const open6 = me.upper.semesters.find((s) => s.sem === 6).groups.find((g) => g.key === '654');
  assert.ok(open6.options.find((o) => o.code === 'BCS654A').ownDept);

  // Saving only the year keeps the electives; switching branch drops picks that belong to the other branch.
  await call('PUT', '/api/path/me/branch', { year: 4 });
  assert.equal((await call('GET', '/api/path/me')).body.upper.semesters.find((s) => s.sem === 5).groups[0].chosen, 'BCS515B');
  await call('PUT', '/api/path/me/branch', { branch: 'aiml' });
  const aiml = (await call('GET', '/api/path/me')).body.upper;
  assert.equal(aiml.branch, 'aiml');
  assert.ok(aiml.semesters.every((s) => s.groups.every((g) => g.chosen === null)));
});

test('semester 3+ courses open like first-year ones, and Practice lists them', async () => {
  const course = (await call('GET', '/api/path/courses/BCS304')).body.course;
  assert.equal(course.title, 'Data Structures and Applications');
  assert.equal(course.modules.length, 5);
  const courses = (await call('GET', '/api/learn/courses')).body.courses;
  assert.ok(courses.some((c) => c.code === 'BCS304' && c.sem === 3));
  assert.ok(courses.some((c) => c.code === 'BAI602' && c.sem === 6), 'AI&ML core course for this branch');
});
