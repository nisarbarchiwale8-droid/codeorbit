import crypto from 'node:crypto';
import { getModuleSource } from './catalog.js';
import { runPathOutline, runPathUnit, runPathQuizCheck, AiError } from '../services/ai.js';

// A module is taught as a PLAN (an outline of lessons, from foundations up to advanced extensions) and each
// lesson in that plan is written in full by the AI from the OFFICIAL module text, cached once, and shown with an
// "AI-written, not yet reviewed" label until a teacher approves it. The quiz answers never leave the server:
// the client gets questions and options, and the server grades.

// Bump when a prompt or the lesson shape changes so stale cached lessons are not reused.
export const LESSON_VERSION = 6;
export const PASS_FRACTION = 0.7;
export const MIN_SYLLABUS_CHARS = 40;
export const MIN_QUIZ_QUESTIONS = 4; // after unfair questions are dropped
// A lesson is meant to teach, not summarise. Below this many words of teaching text it is rejected and rewritten.
export const MIN_TEACHING_WORDS = 1200;
// If every attempt comes out below the minimum, the longest draft at least this long is kept (flagged `short`)
// instead of showing the student an error: a slightly short lesson is better than no lesson, and a reviewer sees the flag.
export const MIN_ACCEPTABLE_WORDS = 900;
export const LEVELS = ['foundation', 'core', 'advanced'];

export function outlineKey(docCode, n) {
  return `${docCode}:m${n}:outline:v${LESSON_VERSION}`;
}

export function unitKey(docCode, n, u) {
  return `${docCode}:m${n}:u${u}:v${LESSON_VERSION}`;
}

export class LessonError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

// ---- validating what the model returned -------------------------------------

// Models sometimes write maths as \( ... \) or \[ ... \] instead of $ ... $ / $$ ... $$. Stored lessons use the
// dollar form only, so there is one thing for the reviewer and the renderer to understand. Code fences are left alone.
export function normalizeMathDelimiters(text) {
  if (typeof text !== 'string' || !text.includes('\\')) return text;
  return text.split(/(```[\s\S]*?```)/g).map((part, i) => (i % 2 === 1 ? part : part
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => `$${m.trim()}$`)
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `$$${m.trim()}$$`))).join('');
}

function cleanText(v, max) {
  // repairMath runs first: it needs the raw control characters, and the \r strip below would hide them.
  return typeof v === 'string' ? normalizeMathDelimiters(repairMath(v)).replace(/\r/g, '').trim().slice(0, max) : '';
}

const cleanList = (v, itemMax, limit) => (Array.isArray(v) ? v : []).map((k) => cleanText(typeof k === 'string' ? k : '', itemMax)).filter(Boolean).slice(0, limit);

// The lesson arrives as JSON, and in JSON a single backslash plus b, f, n, r or t is an escape:
// "\\frac" becomes a form feed + "rac", "\\theta" a tab + "heta", "\\nabla" a newline + "abla".
// The prompt tells the model to double every backslash, but a model that forgets would otherwise
// corrupt the formula without any error. Inside $...$ maths (never inside code fences) those
// control characters are turned back into the backslash commands they came from.
export function repairMath(text) {
  if (typeof text !== 'string' || !/[\f\b\t\r\n]/.test(text) || !text.includes('$')) return text;
  return text.split(/(```[\s\S]*?```)/g).map((part, i) => (
    i % 2 === 1 ? part : part.replace(/\$\$?[^$]{1,400}?\$\$?/g, (m) => m
      .replace(/\f/g, '\\f').replace(/\x08/g, '\\b').replace(/\t/g, '\\t').replace(/\r/g, '\\r')
      // a newline directly before letters inside a formula is "\\n..." (\neq, \nabla), not a line break
      .replace(/(?<=[$\s({\[^_=+\-*/,|&])\n(?=[A-Za-z])/g, '\\n'))
  )).join('');
}

function extractJson(text) {
  const stripped = String(text || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '');
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start) throw new LessonError('bad_lesson', 'The AI did not return a lesson.');
  // LaTeX commands such as \\alpha, \\sqrt and \\int are not valid JSON escapes, so a reply that forgot to
  // double its backslashes would fail to parse at all. A backslash that does not begin a real JSON escape
  // can only be a LaTeX backslash, so it is doubled; the ones that DO look like escapes (\\f, \\t, \\n ...)
  // parse "successfully" into control characters and are repaired afterwards by repairMath.
  // Escapes are consumed as whole units, left to right: "\\\\alpha" (a correctly doubled backslash) must stay
  // as it is, while a lone "\\alpha" gets its backslash doubled.
  const body = stripped.slice(start, end + 1).replace(/\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})|\\/g, (m) => (m.length > 1 ? m : '\\\\'));
  try {
    return JSON.parse(body);
  } catch {
    throw new LessonError('bad_lesson', 'The AI returned a lesson that could not be read.');
  }
}

// ---- the plan for a module ---------------------------------------------------

export function validateOutline(raw) {
  const obj = typeof raw === 'string' ? extractJson(raw) : raw;
  const units = (Array.isArray(obj?.units) ? obj.units : []).slice(0, 14).map((u) => ({
    title: cleanText(u?.title, 160),
    level: LEVELS.includes(u?.level) ? u.level : 'core',
    covers: cleanList(u?.covers, 220, 14),
    goal: cleanText(u?.goal, 260)
  })).filter((u) => u.title);
  if (units.length < 4) throw new LessonError('bad_outline', 'The AI lesson plan was too short to cover a whole module.');
  if (!units.some((u) => u.level === 'core')) throw new LessonError('bad_outline', 'The AI lesson plan had no lesson for the syllabus itself.');
  return { units };
}

// ---- one lesson --------------------------------------------------------------

// Deterministic per-lesson shuffle: models love putting the right answer first,
// so options are reordered once, when the lesson is stored.
function shuffleOptions(options, answerIndex, seed) {
  const order = options.map((_, i) => i);
  let h = crypto.createHash('sha256').update(seed).digest();
  for (let i = order.length - 1; i > 0; i--) {
    const j = h[i % h.length] % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
    if (i % h.length === h.length - 1) h = crypto.createHash('sha256').update(h).digest();
  }
  return { options: order.map((i) => options[i]), answerIndex: order.indexOf(answerIndex) };
}

const wordCount = (s) => (String(s || '').match(/\S+/g) || []).length;

// Words of actual teaching in a lesson: the sections plus the worked solutions.
export function teachingWords(content) {
  return content.topics.reduce((n, t) => n + wordCount(t.explanation) + wordCount(t.example), 0)
    + (content.workedExamples || []).reduce((n, w) => n + wordCount(w.problem) + wordCount(w.solution), 0);
}

// `shuffle: false` and `enforceLength: false` are for a reviewer's edit: the quiz is already in the order students
// see (so options and answer index are kept exactly as written), and a teacher may legitimately trim a lesson.
export function validateLesson(raw, seed = 'seed', { shuffle = true, enforceLength = true } = {}) {
  const obj = typeof raw === 'string' ? extractJson(raw) : raw;
  const overview = cleanText(obj?.overview, 800);
  const topics = (Array.isArray(obj?.topics) ? obj.topics : []).slice(0, 8).map((t) => ({
    title: cleanText(t?.title, 140),
    explanation: cleanText(t?.explanation, 7000),
    example: cleanText(t?.example, 2500),
    keyPoints: cleanList(t?.keyPoints, 240, 6)
  })).filter((t) => t.title && t.explanation);
  const workedExamples = (Array.isArray(obj?.workedExamples) ? obj.workedExamples : []).slice(0, 6).map((w) => ({
    // the page already numbers the examples, so a title that begins "Example 1:" would read "Example 1 — Example 1: ..."
    title: cleanText(w?.title, 160).replace(/^(?:worked\s+)?example\s*\d*\s*[:.\-–—]\s*/i, ''),
    problem: cleanText(w?.problem, 1500), solution: cleanText(w?.solution, 4500)
  })).filter((w) => w.problem && w.solution);
  const practice = (Array.isArray(obj?.practice) ? obj.practice : []).slice(0, 10).map((p) => ({
    problem: cleanText(p?.problem, 1000), hint: cleanText(p?.hint, 500), solution: cleanText(p?.solution, 3000)
  })).filter((p) => p.problem && p.solution);
  const commonMistakes = cleanList(obj?.commonMistakes, 500, 8);
  const summary = cleanList(obj?.summary, 500, 10);
  const prerequisites = cleanList(obj?.prerequisites, 220, 6);

  if (!overview || topics.length < 3) throw new LessonError('bad_lesson', 'The AI lesson was incomplete.');
  if (workedExamples.length < 2 || practice.length < 3 || commonMistakes.length < 2 || summary.length < 2) {
    throw new LessonError('bad_lesson', 'The AI lesson was missing worked examples, practice problems or a summary.');
  }

  const quiz = (Array.isArray(obj?.quiz) ? obj.quiz : []).slice(0, 10).map((q, qi) => {
    const options = (Array.isArray(q?.options) ? q.options : []).map((o) => cleanText(String(o ?? ''), 260));
    const answerIndex = Number(q?.answerIndex);
    const question = cleanText(q?.question, 600);
    if (!question || options.length !== 4 || options.some((o) => !o) || new Set(options).size !== 4) return null;
    if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > 3) return null;
    const shuffled = shuffle ? shuffleOptions(options, answerIndex, `${seed}:${qi}`) : { options, answerIndex };
    const topic = Number.isInteger(Number(q?.topic)) && Number(q.topic) >= 0 && Number(q.topic) < topics.length ? Number(q.topic) : 0;
    return { question, options: shuffled.options, answerIndex: shuffled.answerIndex, topic, why: cleanText(q?.why, 600) };
  }).filter(Boolean);
  if (quiz.length < 3) throw new LessonError('bad_lesson', 'The AI lesson did not include a usable quiz.');

  const content = { overview, prerequisites, topics, workedExamples, commonMistakes, practice, summary, quiz };
  if (enforceLength && teachingWords(content) < MIN_TEACHING_WORDS) {
    throw new LessonError('too_short', `The AI wrote only ${teachingWords(content)} words of teaching — that is a summary, not a lesson.`, { words: teachingWords(content), content });
  }
  return content;
}

// ---- checking the quiz with a second opinion ---------------------------------

export function lessonText(content) {
  const sections = content.topics.map((t) => `${t.title}\n${t.explanation}\n${t.example}\n${t.keyPoints.join('\n')}`);
  const worked = (content.workedExamples || []).map((w) => `${w.title}\n${w.problem}\n${w.solution}`);
  return `${content.overview}\n\n${sections.join('\n\n')}\n\n${worked.join('\n\n')}\n\n${(content.summary || []).join('\n')}`;
}

// Parses the checker's reply and keeps only the questions where it found exactly one acceptable
// option and that option is the key. Pure so it can be tested without a model.
export function applyQuizCheck(content, checkText) {
  let verdicts;
  try {
    const start = String(checkText).indexOf('[');
    const end = String(checkText).lastIndexOf(']');
    verdicts = JSON.parse(String(checkText).slice(start, end + 1));
  } catch {
    return { content, checked: false, dropped: 0 };
  }
  if (!Array.isArray(verdicts) || verdicts.length !== content.quiz.length) return { content, checked: false, dropped: 0 };
  // Kept only if the checker accepts exactly one option and it is the key. Two acceptable options means
  // the question is unfair (a student could be marked wrong for a right answer); none means the key is wrong.
  const quiz = content.quiz.filter((q, i) => {
    const ok = verdicts[i]?.correct;
    return Array.isArray(ok) && ok.length === 1 && Number(ok[0]) === q.answerIndex;
  });
  return { content: { ...content, quiz }, checked: true, dropped: content.quiz.length - quiz.length };
}

// ---- what a student is allowed to see ---------------------------------------

export function publicLesson(doc) {
  const c = doc.content;
  return {
    status: doc.status, generatedAt: doc.generatedAt, provider: doc.provider,
    // Shown instead of the "not yet reviewed" notice once a teacher has approved the lesson.
    reviewed: doc.status === 'reviewed', reviewedAt: doc.reviewedAt || null, reviewerName: doc.reviewerName || null,
    overview: c.overview, prerequisites: c.prerequisites || [],
    topics: c.topics, workedExamples: c.workedExamples || [], commonMistakes: c.commonMistakes || [],
    // Practice solutions are shown on request: this practice is for the student's own learning and is not graded.
    practice: c.practice || [], summary: c.summary || [],
    // No answerIndex, no explanation: those are revealed only by grading.
    quiz: c.quiz.map((q) => ({ question: q.question, options: q.options }))
  };
}

// Short text used as context when the student asks the AI a doubt.
export function lessonDigest(doc) {
  if (!doc?.content) return '';
  const c = doc.content;
  return `${c.overview}\n${c.topics.map((t) => `- ${t.title}: ${t.keyPoints.join('; ')}`).join('\n')}\n${(c.summary || []).join(' ')}`;
}

// ---- progress through a module ----------------------------------------------

// A module is passed when every foundation and core lesson in its plan has had its quiz passed.
// Advanced lessons are optional extras and never block it.
export function moduleSummary(outlineDoc, unitProgress = {}) {
  const units = outlineDoc?.content?.units;
  if (!units) return null;
  const required = units.map((x, i) => ({ level: x.level, u: i + 1 })).filter((x) => x.level !== 'advanced');
  const requiredPassed = required.filter(({ u }) => unitProgress[u]?.quizPassed).length;
  return {
    unitsTotal: units.length, requiredTotal: required.length, requiredPassed,
    passed: required.length > 0 && requiredPassed === required.length
  };
}

// ---- getting (or making) the plan and the lessons ----------------------------

const healing = new Map();
const lastHealTry = new Map();
const HEAL_RETRY_MS = 5 * 60_000;

// A lesson stored while the checker was unavailable (down, or rate-limited) has quizCheck.checked === false.
// Rather than leave that quiz unchecked forever, the next time the lesson is opened the check is tried again
// (at most once every few minutes). If the check now shows most of the quiz is unfair, the cached lesson is
// emptied so it is written again from scratch on the next request.
async function healQuiz(store, key, doc) {
  if (doc.quizCheck?.checked !== false) return doc;
  if (healing.has(key)) return healing.get(key);
  if (Date.now() - (lastHealTry.get(key) || 0) < HEAL_RETRY_MS) return doc;
  lastHealTry.set(key, Date.now());
  const run = (async () => {
    try {
      const verdict = await runPathQuizCheck({ lessonText: lessonText(doc.content), questions: doc.content.quiz });
      const applied = applyQuizCheck(doc.content, verdict.text);
      if (!applied.checked) return doc;
      if (applied.content.quiz.length < MIN_QUIZ_QUESTIONS) {
        await store.putPathLesson(key, { ...doc, content: null, quizCheck: { checked: true, dropped: applied.dropped, regenerate: true } });
        return null;
      }
      return await store.putPathLesson(key, { ...doc, content: applied.content, quizCheck: { checked: true, dropped: applied.dropped } });
    } catch {
      return doc; // still unavailable — try again later
    }
  })().finally(() => healing.delete(key));
  healing.set(key, run);
  return run;
}

const inFlight = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Free-tier AI providers limit tokens per minute. When every provider is limited, waiting a little and trying
// again is far better for a student than an error — the lesson is cached for everyone afterwards.
export async function withRateLimitRetry(fn, waitsMs = [20_000, 40_000]) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof AiError) || err.code !== 'rate_limited' || i >= waitsMs.length) throw err;
      console.log(`[path] every AI provider is rate limited — waiting ${waitsMs[i] / 1000}s before trying again`);
      await sleep(waitsMs[i]);
    }
  }
}

// Two students opening the same new module at once must not each pay for a generation.
function once(key, make) {
  if (!inFlight.has(key)) inFlight.set(key, make().finally(() => inFlight.delete(key)));
  return inFlight.get(key);
}

function moduleSource(code, n) {
  const src = getModuleSource(code, n);
  if (!src) throw new LessonError('unknown_module', 'There is no such module.');
  if (src.syllabus.trim().length < MIN_SYLLABUS_CHARS) {
    // Refusing is the honest behaviour: with no official text there is nothing to ground a lesson on,
    // and an AI asked anyway would just invent a syllabus.
    throw new LessonError('no_syllabus_text', 'VTU\'s file for this module has no readable syllabus text, so a lesson cannot be written from it.');
  }
  return src;
}

// The lesson plan for a module. Cheap (one short AI call) and made the first time anyone opens the module.
export async function getOrCreateOutline(store, code, n, { beforeGenerate } = {}) {
  const src = moduleSource(code, n);
  const key = outlineKey(src.docCode, src.n);
  const cached = await store.getPathLesson(key);
  if (cached?.content?.units) return { key, doc: cached, created: false, src };

  const doc = await once(key, async () => {
    beforeGenerate?.();
    let lastErr;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const out = await withRateLimitRetry(() => runPathOutline({
          courseTitle: src.courseTitle, moduleNumber: src.n, moduleTitle: src.title,
          syllabusText: src.syllabus, outcomes: src.outcomes, semester: src.semester
        }));
        const content = validateOutline(out.text);
        return await store.putPathLesson(key, {
          kind: 'outline', courseCode: src.docCode, module: src.n, version: LESSON_VERSION,
          generatedAt: Date.now(), provider: out.provider, content
        });
      } catch (err) {
        lastErr = err;
        if (!(err instanceof LessonError)) break; // a malformed plan is worth one more try; a provider failure is not
      }
    }
    throw lastErr;
  });
  return { key, doc, created: true, src };
}

// Runs the quiz check and builds the stored document for a lesson. `short` marks a draft that missed the minimum length.
async function finishUnit(src, unit, u, key, content, provider, short) {
  // An unfair question is worse than a missing one: ask a second, independent call to
  // answer the quiz blind, and drop whatever it disagrees with or finds ambiguous.
  let quizCheck = { checked: false, dropped: 0 };
  try {
    const verdict = await runPathQuizCheck({ lessonText: lessonText(content), questions: content.quiz });
    const applied = applyQuizCheck(content, verdict.text);
    quizCheck = { checked: applied.checked, dropped: applied.dropped };
    content = applied.content;
  } catch (checkErr) {
    // The checker being down must not stop a student studying; the lesson is stored
    // marked as unchecked so a reviewer can see it and the check is retried later.
    console.warn('[path] quiz check unavailable:', checkErr?.message);
  }
  if (content.quiz.length < MIN_QUIZ_QUESTIONS) {
    throw new LessonError('bad_lesson', 'Too many quiz questions were unclear; writing the lesson again.');
  }
  return {
    kind: 'unit', courseCode: src.docCode, module: src.n, unit: Number(u), unitTitle: unit.title, level: unit.level,
    version: LESSON_VERSION, status: 'ai-draft', generatedAt: Date.now(), provider,
    sourceHash: crypto.createHash('sha256').update(src.syllabus).digest('hex').slice(0, 16),
    content, quizCheck, reports: [], ...(short ? { short: true } : {})
  };
}

// One full lesson of a module's plan. `u` is 1-based, as in the plan.
export async function getOrCreateUnit(store, code, n, u, { beforeGenerate } = {}) {
  const { doc: outline, src } = await getOrCreateOutline(store, code, n, { beforeGenerate });
  const plan = outline.content.units;
  const unit = plan[Number(u) - 1];
  if (!unit) throw new LessonError('unknown_unit', 'There is no such lesson in this module.');
  const key = unitKey(src.docCode, src.n, u);

  const cached = await store.getPathLesson(key);
  // unitTitle guards against a plan that was rewritten after this lesson was stored.
  if (cached?.content && cached.unitTitle === unit.title) {
    const healed = await healQuiz(store, key, cached);
    if (healed?.content) return { key, doc: healed, created: false, src, unit, plan };
    // healed === null: the quiz turned out unusable and the cached lesson was emptied — fall through and write it again.
  }

  const doc = await once(key, async () => {
    beforeGenerate?.();
    let lastErr;
    let feedback = '';
    let best = null; // the longest draft that was valid but shorter than the minimum
    for (let attempt = 0; attempt < 3; attempt++) {
      let out;
      try {
        out = await withRateLimitRetry(() => runPathUnit({
          courseTitle: src.courseTitle, moduleNumber: src.n, moduleTitle: src.title,
          unitNumber: Number(u), unit, plan, syllabusText: src.syllabus, outcomes: src.outcomes, feedback, semester: src.semester
        }));
        let content;
        try {
          content = validateLesson(out.text, key);
        } catch (err) {
          if (err.code === 'too_short' && err.content) {
            if (!best || err.words > best.words) best = { content: err.content, words: err.words, provider: out.provider };
            // Asking again with the same prompt tends to give the same length, so say what was wrong.
            feedback = `it contained only about ${err.words} words of teaching, which is far too short. Write the whole lesson again with much more depth: `
              + 'at least 6 teaching sections of 350 to 500 words each, explaining every step and the reason behind it, with extra intermediate steps, '
              + 'a further worked example for each hard idea, and every term defined before it is used.';
          }
          throw err;
        }
        return await store.putPathLesson(key, await finishUnit(src, unit, u, key, content, out.provider, false));
      } catch (err) {
        lastErr = err;
        // A malformed or too-short answer is worth another try; a provider/config failure is not.
        if (!(err instanceof LessonError)) break;
      }
    }
    if (best && best.words >= MIN_ACCEPTABLE_WORDS) {
      console.warn(`[path] keeping a short lesson (${best.words} words) for ${key} rather than failing the student`);
      return await store.putPathLesson(key, await finishUnit(src, unit, u, key, best.content, best.provider, true));
    }
    throw lastErr;
  });
  return { key, doc, created: true, src, unit, plan };
}

// ---- grading ----------------------------------------------------------------

export function gradeQuiz(doc, answers) {
  const quiz = doc.content.quiz;
  if (!Array.isArray(answers) || answers.length !== quiz.length) return null;
  const rows = quiz.map((q, i) => {
    const picked = answers[i];
    const valid = Number.isInteger(picked) && picked >= 0 && picked < q.options.length;
    return { correct: valid && picked === q.answerIndex, topic: q.topic, q };
  });
  const score = rows.filter((r) => r.correct).length;
  const passed = score / quiz.length >= PASS_FRACTION;
  const topics = doc.content.topics;
  return {
    score, total: quiz.length, passed,
    results: rows.map((r) => ({
      correct: r.correct,
      // The explanation is shown for questions answered correctly, or for every question once the
      // lesson is passed. A failed attempt does not reveal the right option, so the retry is a real one.
      why: r.correct || passed ? r.q.why : null,
      answerIndex: passed ? r.q.answerIndex : undefined,
      revisit: !r.correct && !passed ? topics[r.topic]?.title : undefined
    }))
  };
}

export { AiError };
