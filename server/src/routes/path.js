import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { config } from '../config.js';
import { isRateLimited } from '../utils/rateLimiter.js';
import { sanitizeText } from '../utils/sanitize.js';
import { generateRoomCode } from '../utils/ids.js';
import { AiError, runPathDoubt } from '../services/ai.js';
import {
  PROGRAM, GROUPS, COMPLEMENTS, getYear1Plan, getCourse, getModuleSource, documentCode, validateSelections, selectedCourses,
  BRANCHES, getBranchPlan, validateElectives
} from '../path/catalog.js';
import { electiveGroups } from '../career/guide.js';
import {
  getOrCreateOutline, getOrCreateUnit, publicLesson, lessonDigest, gradeQuiz, moduleSummary, outlineKey, unitKey,
  LessonError, PASS_FRACTION, validateLesson, LESSON_VERSION
} from '../path/lessons.js';
import { practiceFor, practiceLanguage, languageLabel } from '../path/practice.js';

const CODE_RE = /^[A-Za-z0-9]{5,12}$/;

function moduleParams(req, res) {
  const code = req.params.code;
  const n = Number(req.params.n);
  if (!CODE_RE.test(code) || !Number.isInteger(n) || n < 1 || n > 5 || !documentCode(code)) {
    res.status(404).json({ error: 'unknown_module' });
    return null;
  }
  return { code, docCode: documentCode(code), n };
}

function unitParams(req, res) {
  const p = moduleParams(req, res);
  if (!p) return null;
  const u = Number(req.params.u);
  if (!Number.isInteger(u) || u < 1 || u > 14) {
    res.status(404).json({ error: 'unknown_unit' });
    return null;
  }
  return { ...p, u };
}

function sendLessonError(res, err) {
  if (err instanceof LessonError) {
    const status = err.code === 'no_syllabus_text' ? 422 : err.code === 'rate_limited' ? 429
      : (err.code === 'unknown_module' || err.code === 'unknown_unit') ? 404 : 502;
    return res.status(status).json({ error: err.code, message: err.message });
  }
  if (err instanceof AiError) {
    const status = err.code === 'rate_limited' ? 429 : err.code === 'not_configured' ? 503 : 502;
    return res.status(status).json({ error: err.code, message: err.message });
  }
  console.error('[path] unexpected error:', err);
  return res.status(500).json({ error: 'internal_error' });
}

// A student's progress through one module: { [unit]: { attempts, bestScore, total, quizPassed, passedAt } }.
function unitProgress(profile, docCode, n) {
  return profile?.progress?.[docCode]?.[n] || {};
}

// The study path for first-year students: choose a branch group and electives, open a course, work through
// a module's lessons (each one written in full by the AI from the official syllabus), pass each lesson's quiz,
// and do graded coding practice where Learning Mode has it.
export function pathRouter(store) {
  const router = Router();
  router.use(requireAuth(store));

  // Opening a lesson that does not exist yet costs an AI call; opening a cached one is free.
  const generationLimit = (req) => () => {
    if (isRateLimited(`path:gen:${req.user.id}`, 8)) {
      throw new LessonError('rate_limited', 'You are opening new lessons very quickly. Wait a minute and try again.');
    }
  };

  router.get('/program', (req, res) => {
    res.json({ program: PROGRAM, groups: GROUPS, passPercent: Math.round(PASS_FRACTION * 100) });
  });

  router.get('/plan/:group', (req, res) => {
    const plan = getYear1Plan(req.params.group);
    if (!plan) return res.status(404).json({ error: 'unknown_group' });
    // `pairs` lets the client narrow semester-2 choices to the legal ones; the server still re-checks on save.
    res.json({ plan, pairs: COMPLEMENTS });
  });

  // How many of a course's modules are passed. A module can only be passed once its plan exists, so a course the
  // student has not started needs no lookups at all.
  async function modulesPassed(profile, docCode, moduleCount) {
    const prog = profile?.progress?.[docCode];
    if (!prog) return 0;
    let passed = 0;
    for (let n = 1; n <= moduleCount; n++) {
      if (!prog[n]) continue;
      const outline = await store.getPathLesson(outlineKey(docCode, n));
      if (moduleSummary(outline, prog[n])?.passed) passed++;
    }
    return passed;
  }

  // Years 2–4 for this student: each semester's courses with progress, and each elective group with their pick
  // and, for every option, which career tracks it fits (and whether it is an open elective of their own department).
  async function upperView(profile) {
    const plan = getBranchPlan(profile.branch);
    if (!plan) return null;
    const track = profile.career?.chosenTrack || null;
    const hints = new Map(electiveGroups(profile.branch, track).flatMap((g) => g.options.map((o) => [`${g.key}:${o.code}`, o])));
    const withProgress = async (c) => ({ ...c, modulesPassed: c.docCode ? await modulesPassed(profile, c.docCode, c.moduleCount) : 0 });
    const semesters = await Promise.all(plan.semesters.map(async (s) => ({
      sem: s.sem, note: s.note, other: s.other,
      courses: await Promise.all(s.courses.map(withProgress)),
      groups: await Promise.all(s.groups.map(async (g) => {
        const chosen = profile.electives?.[g.key] || null;
        const options = g.options.map((o) => {
          const h = hints.get(`${g.key}:${o.code}`) || {};
          return { ...o, fits: h.fits || [], recommended: Boolean(h.recommended), ownDept: Boolean(h.ownDept) };
        });
        const pick = options.find((o) => o.code === chosen);
        return { key: g.key, kind: g.kind, chosen, course: pick ? await withProgress(pick) : null, options };
      }))
    })));
    return { branch: profile.branch, year: profile.year || null, track, semesters };
  }

  // The student's profile plus their chosen courses with progress: year 1, and years 2–4 once a branch is set.
  router.get('/me', async (req, res) => {
    const profile = await store.getPathProfile(req.user.id);
    let year1 = null;
    if (profile?.group && profile.selections) {
      const courses = await Promise.all(selectedCourses(profile.group, profile.selections).map(async (c) => ({
        ...c, modulesPassed: await modulesPassed(profile, c.docCode, c.moduleCount)
      })));
      year1 = { group: profile.group, selections: profile.selections, courses };
    }
    res.json({ profile: year1, upper: profile?.branch ? await upperView(profile) : null });
  });

  router.get('/branches', (req, res) => res.json({ branches: BRANCHES }));

  // Branch, current year and elective picks for semesters 3–8. Any field may be sent on its own.
  router.put('/me/branch', async (req, res) => {
    const profile = await store.getPathProfile(req.user.id);
    const branch = req.body?.branch ?? profile?.branch;
    if (!BRANCHES.some((b) => b.id === branch)) return res.status(400).json({ error: 'unknown_branch', message: 'Choose CSE or AI&ML.' });
    const patch = { branch };
    if ('year' in (req.body || {})) {
      const year = Number(req.body.year);
      if (![1, 2, 3, 4].includes(year)) return res.status(400).json({ error: 'year', message: 'Year must be 1 to 4.' });
      patch.year = year;
    }
    // Changing branch clears picks that belonged to the other branch's lists.
    const electives = 'electives' in (req.body || {}) ? req.body.electives : (branch === profile?.branch ? profile?.electives : {});
    const checked = validateElectives(branch, electives || {});
    if (!checked.ok) return res.status(400).json({ error: checked.error, message: checked.message });
    patch.electives = checked.electives;
    await store.upsertPathProfile(req.user.id, patch);
    res.json({ ok: true, electives: checked.electives });
  });

  router.put('/me', async (req, res) => {
    const group = req.body?.group;
    const checked = validateSelections(group, req.body?.selections);
    if (!checked.ok) return res.status(400).json({ error: checked.error, message: checked.message });
    await store.upsertPathProfile(req.user.id, { programId: PROGRAM.id, group, selections: checked.selections });
    res.json({ ok: true });
  });

  router.get('/courses/:code', async (req, res) => {
    if (!CODE_RE.test(req.params.code)) return res.status(404).json({ error: 'unknown_course' });
    const course = getCourse(req.params.code);
    if (!course) return res.status(404).json({ error: 'unknown_course' });
    const profile = await store.getPathProfile(req.user.id);
    const modules = await Promise.all(course.modules.map(async (m) => {
      const outline = await store.getPathLesson(outlineKey(course.docCode, m.n));
      const summary = moduleSummary(outline, unitProgress(profile, course.docCode, m.n));
      return {
        ...m, hasPractice: Boolean(practiceFor(course.docCode, m.n)),
        // null until someone has opened the module and its lesson plan exists
        lessons: summary, passed: Boolean(summary?.passed)
      };
    }));
    res.json({ course: { ...course, modules } });
  });

  // A module: its plan — the lessons, from foundations up to advanced extensions — with the student's progress.
  router.get('/courses/:code/modules/:n', async (req, res) => {
    const p = moduleParams(req, res);
    if (!p) return;
    try {
      const { doc: outline, src } = await getOrCreateOutline(store, p.code, p.n, { beforeGenerate: generationLimit(req) });
      const profile = await store.getPathProfile(req.user.id);
      const prog = unitProgress(profile, p.docCode, p.n);

      const units = await Promise.all(outline.content.units.map(async (unit, i) => {
        const u = i + 1;
        const written = await store.getPathLesson(unitKey(p.docCode, p.n, u));
        return {
          u, title: unit.title, level: unit.level, goal: unit.goal, covers: unit.covers,
          written: Boolean(written?.content && written.unitTitle === unit.title),
          reviewed: written?.status === 'reviewed',
          passed: Boolean(prog[u]?.quizPassed), bestScore: prog[u]?.bestScore ?? null, total: prog[u]?.total ?? null
        };
      }));

      let practice = practiceFor(p.docCode, p.n);
      if (practice) {
        const lp = await store.getLearningProgress(req.user.id, practice.language);
        practice = {
          ...practice,
          chapters: practice.chapters.map((c) => ({ ...c, mastered: (lp?.masteredChapters || []).includes(c.id) }))
        };
      }

      res.json({
        module: { n: src.n, title: src.title, hours: src.hours, syllabus: src.syllabus, courseTitle: src.courseTitle },
        units, summary: moduleSummary(outline, prog), practice
      });
    } catch (err) {
      sendLessonError(res, err);
    }
  });

  // One lesson of the plan, written in full the first time anyone opens it.
  router.get('/courses/:code/modules/:n/units/:u', async (req, res) => {
    const p = unitParams(req, res);
    if (!p) return;
    try {
      const { doc, src, unit, plan } = await getOrCreateUnit(store, p.code, p.n, p.u, { beforeGenerate: generationLimit(req) });
      const profile = await store.getPathProfile(req.user.id);
      const progress = unitProgress(profile, p.docCode, p.n)[p.u] || null;
      res.json({
        module: { n: src.n, title: src.title, courseTitle: src.courseTitle },
        unit: { u: p.u, title: unit.title, level: unit.level, goal: unit.goal, total: plan.length },
        plan: plan.map((x, i) => ({ u: i + 1, title: x.title, level: x.level })),
        lesson: publicLesson(doc),
        progress: progress ? { quizPassed: Boolean(progress.quizPassed), bestScore: progress.bestScore, total: progress.total, attempts: progress.attempts } : null
      });
    } catch (err) {
      sendLessonError(res, err);
    }
  });

  router.post('/courses/:code/modules/:n/units/:u/quiz', async (req, res) => {
    const p = unitParams(req, res);
    if (!p) return;
    if (isRateLimited(`path:quiz:${req.user.id}`, 20)) return res.status(429).json({ error: 'rate_limited' });
    try {
      // Grading needs the stored lesson; it is never generated here, so a quiz can only be graded
      // for a lesson this student could actually have been shown.
      const { doc } = await getOrCreateUnit(store, p.code, p.n, p.u);
      const graded = gradeQuiz(doc, req.body?.answers);
      // The stored quiz can change between a student opening the lesson and submitting (an unchecked quiz
      // is re-checked when the lesson is next opened); say so plainly instead of grading against a different quiz.
      if (!graded) return res.status(409).json({ error: 'quiz_changed', message: 'This quiz was just updated. Reload the lesson and try again.' });

      const profile = await store.getPathProfile(req.user.id);
      const progress = { ...(profile?.progress || {}) };
      const course = { ...(progress[p.docCode] || {}) };
      const module = { ...(course[p.n] || {}) };
      const prev = module[p.u] || { attempts: 0, bestScore: 0, quizPassed: false };
      module[p.u] = {
        attempts: prev.attempts + 1,
        bestScore: Math.max(prev.bestScore || 0, graded.score),
        total: graded.total,
        // Passing is remembered: a later weaker attempt never un-passes a lesson.
        quizPassed: prev.quizPassed || graded.passed,
        passedAt: prev.quizPassed ? prev.passedAt : (graded.passed ? Date.now() : null)
      };
      course[p.n] = module;
      progress[p.docCode] = course;
      await store.upsertPathProfile(req.user.id, { progress });

      const outline = await store.getPathLesson(outlineKey(p.docCode, p.n));
      res.json({
        ok: true, ...graded, passPercent: Math.round(PASS_FRACTION * 100),
        unit: module[p.u], summary: moduleSummary(outline, module)
      });
    } catch (err) {
      sendLessonError(res, err);
    }
  });

  // A student's own doubt about the lesson — answered by the AI from the official syllabus text.
  router.post('/courses/:code/modules/:n/units/:u/ask', async (req, res) => {
    const p = unitParams(req, res);
    if (!p) return;
    const question = sanitizeText(req.body?.question || '', 600);
    if (!question) return res.status(400).json({ error: 'empty_question' });
    if (isRateLimited(`path:ask:${req.user.id}`, config.limits.aiPerUserPerMin)) {
      return res.status(429).json({ error: 'rate_limited', message: 'Too many questions — wait a moment and try again.' });
    }
    try {
      const { doc, src, unit } = await getOrCreateUnit(store, p.code, p.n, p.u);
      const history = Array.isArray(req.body?.history)
        ? req.body.history.slice(-4).map((h) => ({ role: h?.role === 'user' ? 'user' : 'assistant', message: sanitizeText(String(h?.message || ''), 800) }))
        : [];
      const out = await runPathDoubt({
        courseTitle: src.courseTitle, moduleTitle: src.title, unitTitle: unit.title, syllabusText: src.syllabus,
        lessonDigest: lessonDigest(doc), question, history
      });
      res.json({ ok: true, answer: out.answer });
    } catch (err) {
      sendLessonError(res, err);
    }
  });

  // "This lesson has a mistake" — kept with the lesson so a reviewer can fix it later.
  router.post('/courses/:code/modules/:n/units/:u/report', async (req, res) => {
    const p = unitParams(req, res);
    if (!p) return;
    const note = sanitizeText(req.body?.note || '', 500);
    if (!note) return res.status(400).json({ error: 'empty_note' });
    if (isRateLimited(`path:report:${req.user.id}`, 5)) return res.status(429).json({ error: 'rate_limited' });
    try {
      const { key, doc } = await getOrCreateUnit(store, p.code, p.n, p.u);
      const reports = [...(doc.reports || []), { userId: req.user.id, note, at: Date.now() }].slice(-50);
      await store.putPathLesson(key, { ...doc, reports });
      res.json({ ok: true });
    } catch (err) {
      sendLessonError(res, err);
    }
  });

  // Opens (or reuses) the student's own practice room for a language, with Learning Mode already on,
  // so the same real-code, server-graded tasks used in classrooms work with no teacher involved.
  router.post('/practice', async (req, res) => {
    const code = String(req.body?.code || '');
    const docCode = CODE_RE.test(code) ? documentCode(code) : null;
    const language = docCode && practiceLanguage(docCode);
    if (!language) return res.status(400).json({ error: 'no_practice', message: 'There is no graded coding practice for this course yet.' });
    if (isRateLimited(`path:practice:${req.user.id}`, 10)) return res.status(429).json({ error: 'rate_limited' });

    const profile = await store.getPathProfile(req.user.id);
    let room = profile?.practiceRooms?.[language] ? await store.findRoomById(profile.practiceRooms[language]) : null;
    if (!room || room.closed || !room.members?.[req.user.id]) {
      let roomCode;
      do { roomCode = generateRoomCode(); } while (await store.findRoomByCode(roomCode));
      room = await store.createRoom({
        code: roomCode, title: `My ${languageLabel(language)} practice`, language,
        ownerId: req.user.id, maxParticipants: config.limits.maxParticipantsPerRoom
      });
      await store.upsertPathProfile(req.user.id, { practiceRooms: { ...(profile?.practiceRooms || {}), [language]: room.id } });
    }
    if (room.learningMode?.enabled !== true || room.learningMode.language !== language) {
      await store.updateRoom(room.id, { learningMode: { enabled: true, language } });
    }
    res.json({ ok: true, roomId: room.id, language });
  });

  // ---- reviewing lessons (platform super admins) --------------------------------
  // AI-written lessons are unreviewed drafts. Reading them critically found real mistakes (wrong worked
  // examples, a quiz answer that contradicted its own lesson), so a teacher can read each one here, correct
  // it, and mark it reviewed — or throw it away so it is written again.
  const review = Router();
  review.use(requireSuperAdmin);

  review.get('/lessons', async (req, res) => {
    const docs = await store.listPathLessons();
    const rows = docs.filter((d) => d.kind === 'unit' && d.content && d.version === LESSON_VERSION).map((d) => {
      const src = getModuleSource(d.courseCode, d.module);
      return {
        key: d.key, courseCode: d.courseCode, courseTitle: src?.courseTitle || d.courseCode,
        module: d.module, moduleTitle: src?.title || `Module ${d.module}`,
        unit: d.unit, unitTitle: d.unitTitle, level: d.level,
        status: d.status, reportCount: (d.reports || []).length,
        quizChecked: d.quizCheck?.checked === true, short: d.short === true, generatedAt: d.generatedAt,
        reviewedAt: d.reviewedAt || null, reviewerName: d.reviewerName || null
      };
    });
    // Lessons that need attention first: reported, then unreviewed, then by course, module and lesson order.
    rows.sort((a, b) => (b.reportCount - a.reportCount) || ((a.status === 'reviewed') - (b.status === 'reviewed'))
      || a.courseCode.localeCompare(b.courseCode) || a.module - b.module || a.unit - b.unit);
    res.json({ lessons: rows, version: LESSON_VERSION });
  });

  review.get('/lessons/:key', async (req, res) => {
    const doc = await store.getPathLesson(req.params.key);
    if (!doc?.content || doc.kind !== 'unit') return res.status(404).json({ error: 'not_found' });
    const src = getModuleSource(doc.courseCode, doc.module);
    res.json({
      key: doc.key, status: doc.status, provider: doc.provider, generatedAt: doc.generatedAt,
      reviewedAt: doc.reviewedAt || null, reviewerName: doc.reviewerName || null, reviewNote: doc.reviewNote || '',
      quizChecked: doc.quizCheck?.checked === true,
      courseCode: doc.courseCode, courseTitle: src?.courseTitle, module: doc.module, moduleTitle: src?.title,
      unit: doc.unit, unitTitle: doc.unitTitle, level: doc.level,
      syllabus: src?.syllabus || '',
      content: doc.content, // includes the answer key — reviewers only
      reports: doc.reports || []
    });
  });

  // Save the reviewer's corrections and mark the lesson reviewed.
  review.put('/lessons/:key', async (req, res) => {
    const doc = await store.getPathLesson(req.params.key);
    if (!doc?.content || doc.kind !== 'unit') return res.status(404).json({ error: 'not_found' });
    let content;
    try {
      // A teacher may legitimately trim a lesson, so the minimum-length rule for AI output is not applied here.
      content = validateLesson(req.body?.content, doc.key, { shuffle: false, enforceLength: false });
    } catch (err) {
      return res.status(400).json({ error: err.code || 'bad_lesson', message: err.message });
    }
    const approve = req.body?.approve === true;
    const saved = await store.putPathLesson(doc.key, {
      ...doc, content,
      status: approve ? 'reviewed' : 'ai-draft',
      reviewedAt: approve ? Date.now() : null,
      reviewerId: approve ? req.user.id : null,
      reviewerName: approve ? req.user.name : null,
      reviewNote: sanitizeText(req.body?.note || '', 500),
      // An edited quiz has been read by a person; the AI check no longer applies to it.
      quizCheck: { checked: true, dropped: doc.quizCheck?.dropped || 0, byReviewer: true }
    });
    res.json({ ok: true, status: saved.status });
  });

  // Throw the lesson away; it is written again the next time anyone opens it.
  review.post('/lessons/:key/regenerate', async (req, res) => {
    const doc = await store.getPathLesson(req.params.key);
    if (!doc || doc.kind !== 'unit') return res.status(404).json({ error: 'not_found' });
    await store.putPathLesson(doc.key, { ...doc, content: null, status: 'ai-draft', reviewedAt: null, reviewerName: null });
    res.json({ ok: true });
  });

  router.use('/review', review);

  return router;
}
