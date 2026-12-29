import { outlineKey, unitKey, moduleSummary } from '../path/lessons.js';

// What a teacher sees about the students in a class: how far each one has got in the Study Path, how
// each assignment stands, and which lessons the class as a whole finds hardest. Everything is read from
// the students' own Study Path progress and mock-test results — nothing is estimated.

export const MOCK_PASS_DEFAULT = 60;

function lessonStats(profile) {
  let passed = 0, attempted = 0, best = 0, total = 0;
  for (const modules of Object.values(profile?.progress || {})) {
    for (const units of Object.values(modules || {})) {
      for (const u of Object.values(units || {})) {
        if (!u?.attempts) continue;
        attempted++;
        if (u.quizPassed) passed++;
        best += u.bestScore || 0;
        total += u.total || 0;
      }
    }
  }
  return { lessonsPassed: passed, lessonsAttempted: attempted, averagePercent: total ? Math.round((best / total) * 100) : null };
}

export async function assignmentStatus(store, assignment, userId, profile, mockTests, now = Date.now()) {
  let status, detail;
  if (assignment.kind === 'module') {
    const outline = await store.getPathLesson(outlineKey(assignment.courseCode, assignment.module));
    const summary = moduleSummary(outline, profile?.progress?.[assignment.courseCode]?.[assignment.module] || {});
    if (summary?.passed) { status = 'done'; detail = 'module passed'; }
    else if (summary && summary.requiredPassed > 0) { status = 'started'; detail = `${summary.requiredPassed}/${summary.requiredTotal} lessons`; }
    else { status = 'not_started'; detail = summary ? `0/${summary.requiredTotal} lessons` : 'not opened yet'; }
  } else {
    const mine = mockTests.filter((t) => t.userId === userId && t.courseCode === assignment.courseCode && t.submittedAt && t.submittedAt >= assignment.createdAt);
    const best = mine.reduce((m, t) => Math.max(m, t.percent || 0), -1);
    const need = assignment.minPercent ?? MOCK_PASS_DEFAULT;
    if (best >= need) { status = 'done'; detail = `best ${best}%`; }
    else if (best >= 0) { status = 'started'; detail = `best ${best}% (needs ${need}%)`; }
    else { status = 'not_started'; detail = 'not taken'; }
  }
  return { status, detail, overdue: status !== 'done' && now > assignment.due };
}

// The class's hardest lessons: lowest average best-quiz score among students who tried them.
export async function weakLessons(store, profiles, limit = 6) {
  const agg = new Map();
  for (const profile of profiles) {
    for (const [code, modules] of Object.entries(profile?.progress || {})) {
      for (const [n, units] of Object.entries(modules || {})) {
        for (const [u, p] of Object.entries(units || {})) {
          if (!p?.attempts || !p.total) continue;
          const key = unitKey(code, Number(n), Number(u));
          const a = agg.get(key) || { key, code, module: Number(n), unit: Number(u), students: 0, sumPercent: 0, notPassed: 0 };
          a.students++;
          a.sumPercent += (p.bestScore / p.total) * 100;
          if (!p.quizPassed) a.notPassed++;
          agg.set(key, a);
        }
      }
    }
  }
  const rows = [...agg.values()].map((a) => ({ ...a, averagePercent: Math.round(a.sumPercent / a.students) }))
    .sort((x, y) => x.averagePercent - y.averagePercent || y.notPassed - x.notPassed).slice(0, limit);
  for (const r of rows) {
    const doc = await store.getPathLesson(r.key);
    r.title = doc?.unitTitle || `Module ${r.module}, lesson ${r.unit}`;
    delete r.sumPercent;
  }
  return rows;
}

export async function classDashboard(store, cls, now = Date.now()) {
  const mockTests = (await store.listDocs('mockTests')).filter((t) => cls.members.some((m) => m.userId === t.userId));
  const profiles = [];
  const members = [];
  for (const m of cls.members) {
    const profile = await store.getPathProfile(m.userId);
    profiles.push(profile);
    const stats = lessonStats(profile);
    const assignments = {};
    for (const a of cls.assignments) assignments[a.id] = await assignmentStatus(store, a, m.userId, profile, mockTests, now);
    members.push({ userId: m.userId, name: m.name, joinedAt: m.joinedAt, lastActive: profile?.updatedAt || null, ...stats, assignments });
  }
  const assignments = cls.assignments.map((a) => ({
    ...a, done: members.filter((m) => m.assignments[a.id]?.status === 'done').length, total: members.length
  }));
  return { members, assignments, weakLessons: await weakLessons(store, profiles) };
}

export function joinCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}
