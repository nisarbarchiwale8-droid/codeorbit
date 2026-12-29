import { TRACKS, QUESTIONS, SKILLS, LANGUAGE_TRACKS, trackById, TRACK_IDS } from './tracks.js';
import { tracksForTitle } from './guide.js';
import { getCourse } from '../path/catalog.js';

const courseTitle = (code) => getCourse(code)?.title || null;

// Suggests career tracks from the interest quiz plus what the student has really done in CodeOrbit
// (Study Path quiz results and Learning Mode chapters), and works out which of a track's skills are
// verified, self-marked or still to learn. Pure functions: callers pass in the stored data.

export const INTEREST_WEIGHT = 0.75;

// Keeps only answers to real questions with real options.
export function cleanAnswers(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const q of QUESTIONS) {
    const pick = raw[q.id];
    if (typeof pick === 'string' && q.options.some((o) => o.id === pick)) out[q.id] = pick;
  }
  return out;
}

export const quizComplete = (answers) => QUESTIONS.every((q) => answers?.[q.id]);

// The most each track could score, so interest is a fair 0–1 for every track.
const MAX_INTEREST = Object.fromEntries(TRACK_IDS.map((id) => [id,
  QUESTIONS.reduce((n, q) => n + Math.max(0, ...q.options.map((o) => o.tracks[id] || 0)), 0)]));

export function interestScores(answers) {
  const raw = Object.fromEntries(TRACK_IDS.map((id) => [id, 0]));
  const because = Object.fromEntries(TRACK_IDS.map((id) => [id, []]));
  for (const q of QUESTIONS) {
    const opt = q.options.find((o) => o.id === answers?.[q.id]);
    if (!opt) continue;
    for (const [id, w] of Object.entries(opt.tracks)) {
      raw[id] += w;
      because[id].push({ w, text: opt.text });
    }
  }
  const scores = Object.fromEntries(TRACK_IDS.map((id) => [id, MAX_INTEREST[id] ? raw[id] / MAX_INTEREST[id] : 0]));
  for (const id of TRACK_IDS) because[id].sort((a, b) => b.w - a.w);
  return { scores, because };
}

// Lessons passed and quiz marks per first-year course, from the Study Path profile.
export function pathCourseStats(pathProfile) {
  const out = [];
  for (const [docCode, modules] of Object.entries(pathProfile?.progress || {})) {
    let passed = 0, best = 0, total = 0, attempted = 0;
    for (const units of Object.values(modules || {})) {
      for (const u of Object.values(units || {})) {
        if (!u || !u.attempts) continue;
        attempted++;
        if (u.quizPassed) passed++;
        best += u.bestScore || 0;
        total += u.total || 0;
      }
    }
    if (!attempted) continue;
    const title = courseTitle(docCode);
    out.push({ docCode, title: title || docCode, passed, attempted, percent: total ? Math.round((best / total) * 100) : 0, tracks: title ? tracksForTitle(title) : [] });
  }
  return out;
}

// learning: { [language]: masteredChapterCount }
export function performance(pathProfile, learning) {
  const courses = pathCourseStats(pathProfile);
  const perTrack = {};
  for (const id of TRACK_IDS) {
    const cs = courses.filter((c) => c.tracks.includes(id));
    const langs = Object.entries(learning || {}).filter(([lang, n]) => n > 0 && (LANGUAGE_TRACKS[lang] || []).includes(id));
    const chapters = langs.reduce((n, [, c]) => n + c, 0);
    const signals = [];
    if (cs.length) {
      const pct = cs.reduce((n, c) => n + c.percent, 0) / cs.length;
      signals.push(pct / 100);
    }
    if (chapters) signals.push(Math.min(1, chapters / 5));
    perTrack[id] = { value: signals.length ? signals.reduce((a, b) => a + b, 0) / signals.length : null, courses: cs, languages: langs };
  }
  const any = Object.values(perTrack).some((p) => p.value !== null);
  return { perTrack, any };
}

const LANG_LABEL = { python: 'Python', javascript: 'JavaScript', java: 'Java', c: 'C', cpp: 'C++', sql: 'SQL', go: 'Go', rust: 'Rust', csharp: 'C#', php: 'PHP', ruby: 'Ruby' };

export function suggest(answers, pathProfile, learning) {
  if (!quizComplete(answers)) return [];
  const { scores, because } = interestScores(answers);
  const perf = performance(pathProfile, learning);
  return TRACKS.map((t) => {
    const p = perf.perTrack[t.id];
    const value = perf.any ? INTEREST_WEIGHT * scores[t.id] + (1 - INTEREST_WEIGHT) * (p.value ?? 0) : scores[t.id];
    const reasons = because[t.id].slice(0, 2).map((b) => `You chose “${b.text}”`);
    const bestCourse = [...p.courses].sort((a, b) => b.percent - a.percent)[0];
    if (bestCourse) reasons.push(`Your Study Path quizzes in ${bestCourse.title}: ${bestCourse.percent}% (${bestCourse.passed} lessons passed)`);
    const bestLang = [...p.languages].sort((a, b) => b[1] - a[1])[0];
    if (bestLang) reasons.push(`${bestLang[1]} Learning Mode chapter${bestLang[1] === 1 ? '' : 's'} mastered in ${LANG_LABEL[bestLang[0]] || bestLang[0]}`);
    return { id: t.id, name: t.name, tagline: t.tagline, match: Math.round(value * 100), reasons };
  }).sort((a, b) => b.match - a.match);
}

// ---- skills -------------------------------------------------------------------------------------

function lessonsPassed(pathProfile, codes) {
  let n = 0;
  for (const code of codes) {
    for (const units of Object.values(pathProfile?.progress?.[code] || {})) {
      for (const u of Object.values(units || {})) if (u?.quizPassed) n++;
    }
  }
  return n;
}

function chaptersMastered(learning, languages) {
  if (languages === '*') return Object.values(learning || {}).reduce((n, c) => n + c, 0);
  return Math.max(0, ...languages.map((l) => learning?.[l] || 0));
}

export function verifySkill(skillId, pathProfile, learning) {
  const ev = SKILLS[skillId]?.evidence;
  if (!ev) return null;
  if (ev.learn) {
    const n = chaptersMastered(learning, ev.learn.languages);
    if (n >= ev.learn.chapters) {
      const where = ev.learn.languages === '*' ? 'Learning Mode' : `Learning Mode (${ev.learn.languages.map((l) => LANG_LABEL[l] || l).join(' / ')})`;
      return `${n} chapter${n === 1 ? '' : 's'} mastered in ${where}`;
    }
  }
  if (ev.path) {
    const n = lessonsPassed(pathProfile, ev.path.courses);
    if (n >= ev.path.lessons) return `${n} Study Path lesson${n === 1 ? '' : 's'} passed`;
  }
  return null;
}

export function howToVerify(skillId) {
  const ev = SKILLS[skillId]?.evidence;
  if (!ev) return null;
  const parts = [];
  if (ev.learn) parts.push(`master ${ev.learn.chapters} Learning Mode chapters${ev.learn.languages === '*' ? '' : ` in ${ev.learn.languages.map((l) => LANG_LABEL[l] || l).join(' or ')}`}`);
  if (ev.path) parts.push(`pass ${ev.path.lessons} Study Path lessons in ${ev.path.courses.map((c) => courseTitle(c) || c).filter((v, i, a) => a.indexOf(v) === i).join(' or ')}`);
  return parts.join(', or ');
}

export function skillStatus(trackId, pathProfile, learning, selfSkills = []) {
  const t = trackById(trackId);
  if (!t) return [];
  const self = new Set(selfSkills);
  return t.skills.map((id) => {
    const verified = verifySkill(id, pathProfile, learning);
    return {
      id, label: SKILLS[id]?.label || id,
      status: verified ? 'verified' : self.has(id) ? 'self' : 'todo',
      evidence: verified, howToVerify: howToVerify(id)
    };
  });
}

export function cleanSelfSkills(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((s) => typeof s === 'string' && SKILLS[s]))].slice(0, 60);
}
