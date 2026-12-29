import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRACKS, trackById } from './tracks.js';
import { documentCode, OPEN_ELECTIVE_KEYS as OPEN_KEYS } from '../path/catalog.js';
import { niceTitle } from '../path/titles.js';

export { niceTitle };

// Connects the career tracks to the real VTU 2022-scheme course lists (data/vtu-2022): which
// courses and electives in each semester fit a track, what semester 8 holds, and a year-by-year
// roadmap. Course data is only read and arranged here — never invented. A course "fits" a track
// when its official title matches the track's `match` pattern; that rule is shown to students.

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'path', 'data', 'vtu-2022');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'));
const year1 = read('year1.json');
const BRANCH_DATA = { cse: read('cse.json'), aiml: read('aiml.json') };

export const NPTEL_CATALOGUE = 'https://nptel.ac.in/courses';

// Open electives (course numbers x54 in semester 6, x55 in semester 7). VTU's scheme generally does not let
// students take an open elective offered by their own department, so those are never recommended.
const OWN_DEPT = { cse: ['BCS', 'BCSL'], aiml: ['BAI', 'BAIL', 'BAD', 'BADL'] };
const deptOf = (code) => (code.match(/^[A-Z]+?(?=\d)/) || [''])[0];

export function tracksForTitle(title) {
  return TRACKS.filter((t) => t.match.test(title || '')).map((t) => t.id);
}

// The year-1 course a first-year Study Path course code belongs to, for performance signals.
export function year1Title(docCode) {
  return year1.courses[docCode]?.title || null;
}

// Which first-year courses a CS-stream student actually takes (by syllabus document code), and which
// of those are options they choose rather than courses everyone takes. The dataset also holds a few
// parsed syllabi that are not in the CS-stream plan; those are never suggested.
const YEAR1_CHOICE = new Set();
const YEAR1_FIXED = new Set();
for (const g of Object.values(year1.groups)) {
  for (const sem of [g.sem1, g.sem2]) {
    sem.fixed.forEach((c) => YEAR1_FIXED.add(documentCode(c) || c));
    sem.choices.forEach((ch) => ch.options.forEach((c) => YEAR1_CHOICE.add(documentCode(c) || c)));
  }
}

function year1Courses(trackId) {
  const t = trackById(trackId);
  const out = [];
  const seen = new Set();
  for (const [code, rec] of Object.entries(year1.courses)) {
    if (!YEAR1_FIXED.has(code) && !YEAR1_CHOICE.has(code)) continue;
    if (!t.match.test(rec.title) || seen.has(rec.title)) continue;
    seen.add(rec.title);
    out.push({ code, title: niceTitle(rec.title), choice: YEAR1_CHOICE.has(code) && !YEAR1_FIXED.has(code) });
  }
  return out;
}

function semester(branch, sem) {
  return BRANCH_DATA[branch]?.semesters?.[String(sem)] || null;
}

// Courses whose syllabus VTU did not publish are listed with a placeholder title starting "(".
const isPlaceholder = (c) => /^\(/.test(c.title || '');

// Every elective choice in semesters 3–7 for the branch, with each option marked by the tracks it fits.
export function electiveGroups(branch, trackId) {
  const out = [];
  for (let sem = 3; sem <= 7; sem++) {
    const s = semester(branch, sem);
    if (!s) continue;
    const byCode = new Map(s.courses.map((c) => [c.code, c]));
    for (const g of s.electiveGroups || []) {
      const open = OPEN_KEYS.has(g.key);
      const options = g.options.map((code) => {
        const c = byCode.get(code) || { code, title: code };
        const fits = isPlaceholder(c) ? [] : tracksForTitle(c.title);
        const ownDept = open && (OWN_DEPT[branch] || []).includes(deptOf(code));
        return {
          code, title: isPlaceholder(c) ? 'Syllabus not published in the files we have' : niceTitle(c.title),
          fits, recommended: Boolean(trackId) && fits.includes(trackId) && !ownDept && !isPlaceholder(c),
          unknown: isPlaceholder(c), ownDept
        };
      });
      out.push({ sem, key: g.key, kind: open ? 'open' : 'professional', options, anyRecommended: options.some((o) => o.recommended) });
    }
  }
  return out;
}

// Required (non-elective) courses in a semester that matter most for the track.
function coreCourses(branch, sem, trackId) {
  const s = semester(branch, sem);
  if (!s) return [];
  const t = trackById(trackId);
  return s.courses
    .filter((c) => !c.elective && !isPlaceholder(c) && t.match.test(c.title))
    .map((c) => ({ code: c.code, title: niceTitle(c.title), sem }));
}

export function semester8(branch) {
  const s = semester(branch, 8);
  const internship = s?.courses?.find((c) => /internship/i.test(c.title));
  return {
    note: s?.notes?.[0] || 'Semester 8 is NPTEL-based electives plus an internship.',
    internship: internship ? { code: internship.code, title: niceTitle(internship.title) } : null
  };
}

export function nptelFor(branch, trackId) {
  const t = trackById(trackId);
  return {
    ...semester8(branch),
    searchTopics: t.nptel,
    catalogue: NPTEL_CATALOGUE,
    caution: 'VTU\'s Board of Studies publishes the approved NPTEL list each semester. These are topics to look for, not a list of approved courses — confirm with your department before registering.'
  };
}

// Year-by-year roadmap: VTU courses that matter for the track (from the real scheme) plus what to
// learn on your own (the track's guidance).
export function roadmap(branch, trackId) {
  const t = trackById(trackId);
  const years = [];
  years.push({
    year: 1, semesters: [1, 2],
    vtu: year1Courses(trackId).map((c) => ({ ...c, sem: null, note: c.choice ? 'You can choose this one in year 1' : null })),
    electives: [],
    own: t.own[1]
  });
  for (const [year, sems] of [[2, [3, 4]], [3, [5, 6]], [4, [7, 8]]]) {
    const vtu = sems.flatMap((sem) => coreCourses(branch, sem, trackId));
    const electives = electiveGroups(branch, trackId)
      .filter((g) => sems.includes(g.sem))
      .map((g) => ({ sem: g.sem, key: g.key, kind: g.kind, picks: g.options.filter((o) => o.recommended).map((o) => ({ code: o.code, title: o.title })) }))
      .filter((g) => g.picks.length);
    const entry = { year, semesters: sems, vtu, electives, own: t.own[year] };
    if (sems.includes(8)) entry.sem8 = semester8(branch);
    years.push(entry);
  }
  return years;
}
