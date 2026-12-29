import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { niceTitle } from './titles.js';

// The study-path catalog: what a first-year VTU student takes, read from the
// official-syllabus dataset in ./data/vtu-2022 (see ./README.md and
// ./data/vtu-2022/COVERAGE.md for where it came from and what is missing).
// Nothing here invents syllabus content — it only arranges what the dataset has.

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'vtu-2022');
const readData = (f) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'));
const year1 = readData('year1.json');

// Semesters 3–8, per branch (2022 scheme). A course listed by both branches has one record here: the
// two PDFs' texts for the same code differ only by a few characters of extraction noise, so CSE's copy is used.
const BRANCH_DATA = { cse: readData('cse.json'), aiml: readData('aiml.json') };
const UPPER = { ...BRANCH_DATA.aiml.courses, ...BRANCH_DATA.cse.courses };
const recordOf = (doc) => year1.courses[doc] || UPPER[doc] || null;

export const BRANCHES = [
  { id: 'cse', label: 'Computer Science & Engineering (CSE)' },
  { id: 'aiml', label: 'Artificial Intelligence & Machine Learning (AI&ML)' }
];
// Open electives are the x54 (semester 6) and x55 (semester 7) groups.
export const OPEN_ELECTIVE_KEYS = new Set(['654', '755']);

export const PROGRAM = {
  id: 'vtu-2022-cse-stream',
  title: 'VTU B.E. — Computer Science & allied branches (2022 scheme)',
  scheme: '2022',
  // Stated by the documents, not assumed: year 1 is "effective from 2022-23".
  note: 'First-year "CSE stream" syllabus as published by VTU. It applies to the 2022 and 2023 admission batches.'
};

export const GROUPS = [
  { id: 'physics', label: 'Physics group', detail: 'Applied Physics in semester 1, Applied Chemistry in semester 2' },
  { id: 'chemistry', label: 'Chemistry group', detail: 'Applied Chemistry in semester 1, Applied Physics in semester 2' }
];

// Semester-2 course codes mostly have no syllabus document of their own — VTU
// prints one document for the twin course ("BCHES102/202"). The dataset's
// `documentOf` lists four explicitly; the rest follow the scheme's naming rule:
// the semester digit in the course number goes 2xx -> 1xx.
export function documentCode(code) {
  if (year1.courses[code]) return code;
  if (UPPER[code]) return code;
  if (year1.documentOf[code]) return year1.documentOf[code];
  // codes end in a digit or a letter: BENGK206, BETCK205A -> BENGK106, BETCK105A
  const twin = code.replace(/2(\d\d)([A-Z]?)$/, '1$1$2');
  return year1.courses[twin] ? twin : null;
}

// A few VTU courses never print a module heading (the module text just starts
// "Python Basics: Entering Expressions..."), so the dataset has title: null.
// The label shown to a student is then built from the topic headings inside the
// module text — the phrases before a colon ("Functions: Introduction ...") — or,
// failing that, the module's first sentence. It only rearranges official text.
const SKIP_HEADING = /^(self[- ]?(study|learning)|applications?|pedagogy|rbt|textbook|reference)/i;

// A title the parser kept is only trusted if it reads like a title. For several elective
// courses it caught leftovers instead — "(10)", "( 8 ours of pedagogy)", "Module 3".
function usableTitle(t) {
  return typeof t === 'string' && /[A-Za-z]{3,}.*[A-Za-z]{3,}/.test(t) && !/\bhours?\b|\bours of\b|^\s*module\s*\d|\bBoS\b/i.test(t);
}

function moduleTitle(m) {
  if (usableTitle(m.title)) return niceTitle(m.title.replace(/\s+/g, ' ').trim());
  // Some courses put the module's name on its own first line of text.
  const firstLine = (m.text || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^[.,;]+$/.test(l))[0];
  if (firstLine && firstLine.length <= 80 && !/[:.,;]$/.test(firstLine) && !firstLine.includes(':') && /[A-Za-z]{3,}.*[A-Za-z]{3,}/.test(firstLine)) {
    return firstLine;
  }
  const text = (m.text || '').replace(/\s+/g, ' ').trim();
  const sentences = text.split(/(?<=\.)\s+(?=[A-Z])/);
  const headings = [];
  sentences.forEach((sentence, i) => {
    const colon = sentence.indexOf(':');
    let h = colon > 0 && colon <= 60 ? sentence.slice(0, colon) : (i === 0 && colon < 0 && sentence.length <= 70 ? sentence.replace(/\.$/, '') : null);
    h = h?.trim();
    if (!h || SKIP_HEADING.test(h)) return;
    if (headings.some((x) => x.toLowerCase().includes(h.toLowerCase()))) return;
    const idx = headings.findIndex((x) => h.toLowerCase().includes(x.toLowerCase()));
    if (idx >= 0) headings.splice(idx, 1);
    headings.push(h);
  });
  const joined = headings.join(' & ');
  if (!joined) return `Module ${m.n}`;
  return joined.length > 90 ? `${joined.slice(0, 87).trimEnd()}…` : joined;
}

const PRACTICAL_TYPES = /practical|integrated/i;

function summary(code) {
  const doc = documentCode(code);
  const rec = doc && recordOf(doc);
  if (!rec) return { code, title: code, credits: null, available: false, reason: 'no_syllabus' };
  const lessonReady = (rec.modules || []).some((m) => (m.text || '').trim().length >= 40);
  return {
    code, docCode: doc, kind: kindOf(code), title: niceTitle(rec.title), credits: rec.credits, type: rec.type,
    hasLab: PRACTICAL_TYPES.test(rec.type || '') || Boolean(rec.labPrograms?.length),
    moduleCount: rec.modules.length,
    available: lessonReady,
    // Shown to the student so a damaged or thin record is never presented as
    // if it were complete.
    notice: noticeFor(rec)
  };
}

function noticeFor(rec) {
  if (rec.textQuality === 'unreadable') return 'VTU\'s file for this course cannot be read automatically, so lessons are not available yet.';
  if (rec.textQuality === 'transcribed') return 'This syllabus was transcribed by hand from the official PDF and has not been proof-read yet.';
  if (rec.flags?.includes('thin-module')) return 'VTU\'s file for this course has almost no module text, so lessons are not available yet.';
  if (rec.flags?.includes('no-outcomes')) return 'VTU\'s file for this course lists no course outcomes.';
  return null;
}

export function getYear1Plan(groupId) {
  const group = year1.groups[groupId];
  if (!group) return null;
  const semester = (sem, def) => ({
    sem,
    fixed: def.fixed.map(summary),
    choices: def.choices.map((c) => ({ id: c.id, label: c.label, rule: c.rule, options: c.options.map(summary) }))
  });
  return { group: groupId, semesters: [semester(1, group.sem1), semester(2, group.sem2)] };
}

// Full official record for the course page. `code` may be a semester-2 code.
export function getCourse(code) {
  const doc = documentCode(code);
  const rec = doc && recordOf(doc);
  if (!rec) return null;
  return {
    code, docCode: doc, title: niceTitle(rec.title), credits: rec.credits, type: rec.type, semester: rec.semester || null,
    cie: rec.cie, see: rec.see, totalMarks: rec.totalMarks, ltps: rec.ltps, examHours: rec.examHours,
    objectives: rec.objectives || [], outcomes: rec.outcomes || [],
    modules: rec.modules.map((m) => ({
      n: m.n, title: moduleTitle(m), hours: m.hours, syllabus: m.text,
      // Lessons are written only from official module text; with (almost) none there is nothing to ground them on.
      lessonAvailable: (m.text || '').trim().length >= 40
    })),
    labPrograms: rec.labPrograms || [], labGroups: rec.labGroups || null,
    practical: rec.labPrograms?.length ? null : (typeof rec.practical === 'string' ? rec.practical : null),
    textbooks: rec.textbooks || [], references: rec.references || [],
    notice: noticeFor(rec), textQuality: rec.textQuality,
    source: { url: rec.sourceUrl, file: rec.sourceFile }
  };
}

export function getModuleSource(code, n) {
  const doc = documentCode(code);
  const rec = doc && recordOf(doc);
  const m = rec?.modules.find((x) => x.n === Number(n));
  if (!m) return null;
  return {
    docCode: doc, courseTitle: niceTitle(rec.title), semester: rec.semester || null, n: m.n, title: moduleTitle(m), hours: m.hours,
    syllabus: m.text || '', outcomes: rec.outcomes || [], textbooks: rec.textbooks || []
  };
}

// ---- choosing electives -----------------------------------------------------
// A student's first year is not a fixed list: the scheme makes them choose, and
// the choices in semester 1 constrain semester 2 ("one now, the other next
// semester"). These rules come from the `rule` text VTU printed in the scheme.

function kindOf(code) {
  if (/^BETCK|^22ETC/.test(code)) return 'ETC';
  if (/^BPLCK/.test(code)) return 'PLC';
  if (/^BENGK/.test(code)) return 'EN-COMM';
  if (/^BPWSK/.test(code)) return 'EN-WRITE';
  if (/^BKSKK|^BKBKK/.test(code)) return 'KANNADA';
  if (/^BICOK/.test(code)) return 'CONSTITUTION';
  if (/^BIDTK/.test(code)) return 'DESIGN';
  if (/^BSFHK/.test(code)) return 'HEALTH';
  return code;
}

// Pairs that must be taken one in each semester.
export const COMPLEMENTS = [
  ['ETC', 'PLC'],
  ['EN-COMM', 'EN-WRITE'],
  ['KANNADA', 'CONSTITUTION'],
  ['DESIGN', 'HEALTH']
];

function slotKey(choiceId) {
  // The choice ids differ between semesters ("ETC-I|PLC-I" vs "PLC-II|ETC-II"),
  // so slots are matched by position, not by id.
  return choiceId;
}

export function validateSelections(groupId, selections) {
  const group = year1.groups[groupId];
  if (!group) return { ok: false, error: 'unknown_group' };
  if (!selections || typeof selections !== 'object') return { ok: false, error: 'invalid_selections' };

  const clean = { sem1: {}, sem2: {} };
  for (const semKey of ['sem1', 'sem2']) {
    const def = group[semKey];
    for (const choice of def.choices) {
      const picked = selections[semKey]?.[slotKey(choice.id)];
      if (typeof picked !== 'string' || !choice.options.includes(picked)) {
        return { ok: false, error: 'missing_choice', message: `Choose one option for "${choice.label}" in semester ${semKey === 'sem1' ? 1 : 2}.` };
      }
      clean[semKey][choice.id] = picked;
    }
  }

  // Position-matched pairs across semesters.
  const s1 = group.sem1.choices;
  const s2 = group.sem2.choices;
  for (let i = 0; i < s1.length; i++) {
    const a = clean.sem1[s1[i].id];
    const b = clean.sem2[s2[i].id];
    if (i === 0) {
      // Engineering Science: a different course each semester.
      if (a.slice(-1) === b.slice(-1)) {
        return { ok: false, error: 'repeated_course', message: 'Pick a different Engineering Science course in semester 2 than in semester 1.' };
      }
      continue;
    }
    const ka = kindOf(a), kb = kindOf(b);
    const ok = COMPLEMENTS.some(([x, y]) => (ka === x && kb === y) || (ka === y && kb === x));
    if (!ok) {
      return { ok: false, error: 'pair_rule', message: `${s1[i].label}: take one in semester 1 and the other in semester 2.` };
    }
  }
  return { ok: true, selections: clean };
}

// Every course the student takes, in order, for progress summaries.
export function selectedCourses(groupId, selections) {
  const group = year1.groups[groupId];
  if (!group) return [];
  const out = [];
  for (const [semKey, sem] of [['sem1', 1], ['sem2', 2]]) {
    const codes = [...group[semKey].fixed, ...group[semKey].choices.map((c) => selections?.[semKey]?.[c.id]).filter(Boolean)];
    for (const code of codes) out.push({ sem, ...summary(code) });
  }
  return out;
}

// Used by the self-check test: every course the dataset can ever show resolves.
export function allReferencedCodes() {
  const codes = new Set();
  for (const g of Object.values(year1.groups)) {
    for (const sem of [g.sem1, g.sem2]) {
      sem.fixed.forEach((c) => codes.add(c));
      sem.choices.forEach((ch) => ch.options.forEach((c) => codes.add(c)));
    }
  }
  return [...codes];
}

// ---- years 2 to 4 (semesters 3–8) ----------------------------------------------
// The branch's courses per semester: the ones every student takes, the elective groups (pick one in each),
// and the rest — NSS / Physical Education / Yoga (one of them) and projects / the internship — which are
// listed but have no syllabus to teach. Semester 8 is NPTEL electives plus an internship.

const ACTIVITY = /national service scheme|physical education|\byoga\b/i;
const PROJECT = /project|internship/i;
const placeholderTitle = (t) => /^\(/.test(t || '');

function upperSummary(listing, sem) {
  if (!UPPER[listing.code]) {
    return {
      code: listing.code, docCode: null, sem, title: placeholderTitle(listing.title) ? 'Syllabus not published in VTU\'s files' : niceTitle(listing.title),
      credits: listing.credits ?? null, available: false, moduleCount: 0, notice: 'VTU has not published a syllabus for this course in the files CodeOrbit has.'
    };
  }
  return { ...summary(listing.code), sem };
}

export function getBranchPlan(branchId) {
  const data = BRANCH_DATA[branchId];
  if (!data) return null;
  const semesters = [];
  for (let sem = 3; sem <= 8; sem++) {
    const s = data.semesters[String(sem)];
    if (!s) continue;
    const electiveCodes = new Set((s.electiveGroups || []).flatMap((g) => g.options));
    const listed = s.courses.filter((c) => !electiveCodes.has(c.code));
    const teachable = (c) => !ACTIVITY.test(c.title) && !(PROJECT.test(c.title) && !(UPPER[c.code]?.modules || []).some((m) => (m.text || '').trim()));
    semesters.push({
      sem,
      courses: listed.filter(teachable).map((c) => upperSummary(c, sem)),
      groups: (s.electiveGroups || []).map((g) => ({
        key: g.key, sem, kind: OPEN_ELECTIVE_KEYS.has(g.key) ? 'open' : 'professional',
        options: g.options.map((code) => upperSummary(s.courses.find((c) => c.code === code) || { code, title: code }, sem))
      })),
      other: listed.filter((c) => !teachable(c)).map((c) => ({ code: c.code, title: niceTitle(c.title), kind: ACTIVITY.test(c.title) ? 'activity' : 'project' })),
      note: s.notes?.[0] || null
    });
  }
  return { branch: branchId, semesters };
}

// Elective choices are optional (a second-year student has not picked semester-7 electives yet), but every
// pick must be one of the options VTU lists for that group.
export function validateElectives(branchId, electives) {
  const plan = getBranchPlan(branchId);
  if (!plan) return { ok: false, error: 'unknown_branch', message: 'Choose CSE or AI&ML.' };
  const clean = {};
  for (const g of plan.semesters.flatMap((s) => s.groups)) {
    const pick = electives?.[g.key];
    if (pick === undefined || pick === null || pick === '') continue;
    // An option VTU published no syllabus for (a placeholder in the dataset) cannot be chosen.
    if (!g.options.some((o) => o.code === pick && o.docCode)) {
      return { ok: false, error: 'bad_elective', message: `Pick one of the listed options for the semester ${g.sem} elective.` };
    }
    clean[g.key] = pick;
  }
  return { ok: true, electives: clean };
}

// The student's own courses for semesters 3–8: everything everyone takes plus the electives they picked.
export function branchCourses(branchId, electives = {}) {
  const plan = getBranchPlan(branchId);
  if (!plan) return [];
  const out = [];
  for (const s of plan.semesters) {
    out.push(...s.courses);
    for (const g of s.groups) {
      const pick = g.options.find((o) => o.code === electives?.[g.key]);
      if (pick) out.push(pick);
    }
  }
  return out;
}

// Every semester 3–8 course code with a syllabus, both branches — for teachers setting work.
export function allUpperCodes() {
  return Object.keys(UPPER);
}
