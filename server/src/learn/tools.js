import * as Y from 'yjs';
import { LESSON_VERSION, unitKey } from '../path/lessons.js';
import { getCourse, documentCode } from '../path/catalog.js';

// Study tools built on the Study Path: module-wise mock tests and spaced-repetition revision cards
// (both made only from lessons that already exist — nothing is generated for them), the official
// lab-program lists, and the small helpers that validate what the AI returns for viva and
// long-answer practice.

// ---- AI output --------------------------------------------------------------------------------------

export function parseJsonLoose(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.search(/[[{]/);
  if (start < 0) return null;
  const open = cleaned[start];
  const end = cleaned.lastIndexOf(open === '[' ? ']' : '}');
  if (end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function cleanVivaSet(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const out = arr.map((q) => ({ question: str(q?.question, 400), idealAnswer: str(q?.idealAnswer, 900) }))
    .filter((q) => q.question.length >= 8 && q.idealAnswer.length >= 8).slice(0, 6);
  return out.length >= 3 ? out : null;
}

export function cleanVivaFeedback(raw) {
  const verdict = ['good', 'partly', 'missing'].includes(raw?.verdict) ? raw.verdict : null;
  const feedback = str(raw?.feedback, 600);
  return verdict && feedback ? { verdict, feedback } : null;
}

export function cleanLongQuestions(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const out = arr.map((q) => ({ question: str(q?.question, 600), marks: Math.min(10, Math.max(5, Math.round(Number(q?.marks) || 8))) }))
    .filter((q) => q.question.length >= 15).slice(0, 6);
  return out.length >= 2 ? out : null;
}

export function cleanLongFeedback(raw, marks) {
  if (!raw || typeof raw !== 'object') return null;
  const estimate = Math.round(Number(raw.estimate));
  if (!Number.isFinite(estimate)) return null;
  const list = (v) => (Array.isArray(v) ? v.map((x) => str(x, 300)).filter(Boolean).slice(0, 6) : []);
  return {
    estimate: Math.min(marks, Math.max(0, estimate)), outOf: marks,
    strengths: list(raw.strengths), missing: list(raw.missing), tip: str(raw.tip, 300)
  };
}

// ---- mock tests -----------------------------------------------------------------------------------

// About 20 questions, spread evenly over the modules that have lessons: at least 4 and at most 10 from each,
// so a course with one finished module still gets a real test and a full course gets every module covered.
export const MOCK_TARGET = 20;
export const MOCK_PER_MODULE_MIN = 4;
export const MOCK_PER_MODULE_MAX = 10;
export const MOCK_MIN_QUESTIONS = 5;

export function mockPlan(bank) {
  const modules = [...bank.keys()].filter((m) => bank.get(m).length).sort((a, b) => a - b);
  const per = Math.min(MOCK_PER_MODULE_MAX, Math.max(MOCK_PER_MODULE_MIN, Math.ceil(MOCK_TARGET / Math.max(1, modules.length))));
  return new Map(modules.map((m) => [m, Math.min(per, bank.get(m).length)]));
}
export const MOCK_SECONDS_PER_QUESTION = 90;
export const MOCK_GRACE_MS = 60_000;

// A small seeded shuffle so a test is random but reproducible in tests.
function shuffled(arr, seed) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Every quiz question that exists for a course, grouped by module.
export async function questionBank(store, docCode) {
  const docs = (await store.listPathLessons()).filter((d) => d.kind === 'unit' && d.courseCode === docCode && d.version === LESSON_VERSION && d.content?.quiz?.length);
  const byModule = new Map();
  for (const d of docs) {
    const items = d.content.quiz.map((q, i) => ({ key: d.key, q: i, module: d.module, unit: d.unit, unitTitle: d.unitTitle, question: q.question }));
    byModule.set(d.module, [...(byModule.get(d.module) || []), ...items]);
  }
  return byModule;
}

export async function buildMockTest(store, docCode, seed) {
  const bank = await questionBank(store, docCode);
  const items = [];
  for (const [module, count] of mockPlan(bank)) {
    items.push(...shuffled(bank.get(module), `${seed}:${module}`).slice(0, count));
  }
  return items;
}

export async function publicMockQuestions(store, items) {
  const out = [];
  for (const [i, it] of items.entries()) {
    const doc = await store.getPathLesson(it.key);
    const q = doc?.content?.quiz?.[it.q];
    out.push({ i, module: it.module, unitTitle: it.unitTitle, question: q?.question || it.question, options: q?.options || [] });
  }
  return out;
}

// Grades a submitted test. The right option and explanation are revealed only for lessons the
// student has already passed — the same rule as the lesson quiz itself, so a mock test can never be
// used to collect answers to a lesson quiz the student hasn't passed yet.
export async function gradeMockTest(store, test, answers, profile) {
  const rows = [];
  for (const [i, it] of test.items.entries()) {
    const doc = await store.getPathLesson(it.key);
    const q = doc?.content?.quiz?.[it.q];
    if (!q || q.question !== it.question) {
      rows.push({ i, module: it.module, status: 'changed' });
      continue;
    }
    const picked = answers?.[i];
    const correct = Number.isInteger(picked) && picked === q.answerIndex;
    const passedLesson = Boolean(profile?.progress?.[doc.courseCode]?.[doc.module]?.[doc.unit]?.quizPassed);
    rows.push({
      i, module: it.module, status: correct ? 'correct' : (picked === null || picked === undefined ? 'blank' : 'wrong'),
      answerIndex: passedLesson ? q.answerIndex : undefined,
      why: passedLesson || correct ? q.why : undefined,
      revisit: !correct ? { title: it.unitTitle, module: it.module, unit: it.unit } : undefined
    });
  }
  const graded = rows.filter((r) => r.status !== 'changed');
  const score = graded.filter((r) => r.status === 'correct').length;
  const byModule = {};
  for (const r of graded) {
    byModule[r.module] ||= { module: r.module, score: 0, total: 0 };
    byModule[r.module].total++;
    if (r.status === 'correct') byModule[r.module].score++;
  }
  return { score, total: graded.length, percent: graded.length ? Math.round((score / graded.length) * 100) : 0, byModule: Object.values(byModule), rows };
}

// ---- revision cards (Leitner boxes) ------------------------------------------------------------------

export const BOX_DAYS = [0, 1, 3, 7, 14, 30];
const DAY = 24 * 60 * 60 * 1000;
export const AGAIN_MS = 10 * 60 * 1000;

// Cards come only from lessons the student has passed, so they never reveal an answer the student
// hasn't earned: each quiz question (with its answer) and each topic's key points.
export async function revisionCards(store, profile) {
  const cards = [];
  for (const [docCode, modules] of Object.entries(profile?.progress || {})) {
    for (const [n, units] of Object.entries(modules || {})) {
      for (const [u, p] of Object.entries(units || {})) {
        if (!p?.quizPassed) continue;
        const key = unitKey(docCode, Number(n), Number(u));
        const doc = await store.getPathLesson(key);
        if (!doc?.content) continue;
        const where = { code: docCode, module: Number(n), unit: Number(u), lesson: doc.unitTitle };
        doc.content.quiz.forEach((q, i) => cards.push({
          id: `${key}#q${i}`, ...where, kind: 'question', front: q.question, back: `${q.options[q.answerIndex]}${q.why ? ` — ${q.why}` : ''}`
        }));
        doc.content.topics.forEach((t, i) => cards.push({
          id: `${key}#t${i}`, ...where, kind: 'keypoints', front: `Key points of “${t.title}”`, back: (t.keyPoints || []).join('\n')
        }));
      }
    }
  }
  return cards;
}

export function dueCards(cards, state, now = Date.now(), limit = 20) {
  const boxes = state?.boxes || {};
  const withState = cards.map((c) => ({ ...c, box: boxes[c.id]?.box || 0, due: boxes[c.id]?.due ?? 0 }));
  const due = withState.filter((c) => c.due <= now).sort((a, b) => a.box - b.box || a.due - b.due);
  return {
    cards: due.slice(0, limit),
    stats: {
      total: cards.length, due: due.length,
      learned: withState.filter((c) => c.box >= 4).length,
      nextDue: withState.filter((c) => c.due > now).sort((a, b) => a.due - b.due)[0]?.due || null
    }
  };
}

export function reviewCard(state, cardId, result, now = Date.now()) {
  const boxes = { ...(state?.boxes || {}) };
  const current = boxes[cardId]?.box || 0;
  if (result === 'good') {
    const box = Math.min(BOX_DAYS.length - 1, current + 1);
    boxes[cardId] = { box, due: now + BOX_DAYS[box] * DAY, reviewedAt: now };
  } else {
    boxes[cardId] = { box: 1, due: now + AGAIN_MS, reviewedAt: now };
  }
  return { ...(state || {}), boxes };
}

// ---- official lab programs -----------------------------------------------------------------------

// The language a first-year lab is written in, for "open in editor". Other labs (Physics, Chemistry)
// are listed and can be practised in a viva, but have no code to write.
// Semester 3–8 labs are mapped only where VTU's own lab text names the language; the rest (NS2, OpenMP,
// React, DevOps, Flutter, …) cannot run in the code runner and are practised with a viva.
export const LAB_LANGUAGE = {
  BPOPS103: 'c', BESCK104E: 'c', BPLCK105B: 'python', BPLCK105C: 'java', BPLCK105D: 'cpp', BPLCK105A: 'html',
  BCSL305: 'c', BCS303: 'c', BCSL404: 'cpp', BAI601: 'python', BDS306B: 'python', BAI701: 'python', BAD402: 'python',
  BCS403: 'sql', BAI358D: 'php', BCSL504: 'html'
};
const EXT = { c: 'c', python: 'py', java: 'java', cpp: 'cpp', html: 'html', sql: 'sql', php: 'php' };
const COMMENT = {
  c: ['/*', ' *', ' */'], cpp: ['/*', ' *', ' */'], java: ['/*', ' *', ' */'], python: ['"""', '', '"""'], html: ['<!--', '', '-->'],
  sql: ['/*', ' *', ' */'], php: ['/*', ' *', ' */']
};

export function labsFor(code) {
  const course = getCourse(code);
  if (!course) return null;
  const language = LAB_LANGUAGE[course.docCode] || null;
  return {
    code, docCode: course.docCode, title: course.title, language,
    programs: (course.labPrograms || []).map((p, i) => ({ i, text: typeof p === 'string' ? p : (p?.text || String(p)) })).filter((p) => p.text.trim())
  };
}

function wrapComment(language, lines) {
  const [open, mid, close] = COMMENT[language];
  return [open, ...lines.map((l) => (mid ? `${mid} ${l}` : l)), close].join('\n');
}

export function labStarterFiles(labs, program) {
  const lang = labs.language;
  const statement = program.text.replace(/\s+/g, ' ').trim();
  const wrapped = statement.match(/.{1,90}(\s|$)/g)?.map((s) => s.trim()) || [statement];
  const header = [`${labs.title} — lab program ${program.i + 1}`, '', ...wrapped, '', 'Write your solution below, then press Run.'];
  const name = lang === 'java' ? 'Main.java' : lang === 'html' ? 'index.html' : `main.${EXT[lang]}`;
  const body = {
    c: '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
    cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n',
    java: 'public class Main {\n    public static void main(String[] args) {\n        \n    }\n}\n',
    python: '\n',
    html: '<!DOCTYPE html>\n<html>\n<head>\n  <title>Lab</title>\n</head>\n<body>\n\n</body>\n</html>\n',
    sql: '-- write your SQL statements below\n\n',
    php: '\n'
  }[lang];
  const content = lang === 'php' ? `<?php\n${wrapComment(lang, header)}\n${body}` : `${wrapComment(lang, header)}\n${body}`;
  return [{ path: name, content }];
}

// Writes the files into a brand-new room's shared document before anyone has opened it.
export async function seedRoomFiles(store, roomId, files) {
  const doc = new Y.Doc();
  doc.transact(() => {
    const map = doc.getMap('files');
    const order = doc.getArray('fileOrder');
    for (const f of files) {
      map.set(f.path, new Y.Text(f.content));
      order.push([f.path]);
    }
  });
  await store.saveDocState(roomId, Y.encodeStateAsUpdate(doc));
  doc.destroy();
}

export { documentCode };
