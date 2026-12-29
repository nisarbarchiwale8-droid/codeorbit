import { Router } from 'express';
import crypto from 'node:crypto';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { isRateLimited } from '../utils/rateLimiter.js';
import { sanitizeText } from '../utils/sanitize.js';
import { newId, generateRoomCode } from '../utils/ids.js';
import { config } from '../config.js';
import {
  AiError, runVivaQuestions, runVivaFeedback, runLongQuestions, runLongAnswerFeedback, runTranslate
} from '../services/ai.js';
import { getCourse, getModuleSource, documentCode, selectedCourses, branchCourses } from '../path/catalog.js';
import { unitKey, lessonText } from '../path/lessons.js';
import {
  parseJsonLoose, cleanVivaSet, cleanVivaFeedback, cleanLongQuestions, cleanLongFeedback,
  questionBank, buildMockTest, publicMockQuestions, gradeMockTest, MOCK_MIN_QUESTIONS, mockPlan,
  MOCK_SECONDS_PER_QUESTION, MOCK_GRACE_MS, revisionCards, dueCards, reviewCard, labsFor, labStarterFiles, seedRoomFiles
} from '../learn/tools.js';

const CODE_RE = /^[A-Za-z0-9]{5,12}$/;
const LANGS = { kn: 'Kannada', hi: 'Hindi' };

function aiFailed(res, err) {
  if (err instanceof AiError) {
    const status = err.code === 'rate_limited' ? 429 : err.code === 'not_configured' ? 503 : 502;
    return res.status(status).json({ error: err.code, message: err.message });
  }
  console.error('[learn] unexpected error:', err);
  return res.status(500).json({ error: 'internal_error' });
}

// One generation per key at a time, even if several students ask at once.
const inflight = new Map();
function once(key, make) {
  if (!inflight.has(key)) inflight.set(key, make().finally(() => inflight.delete(key)));
  return inflight.get(key);
}

function courseOr404(req, res) {
  const code = String(req.params.code || req.body?.code || '');
  const course = CODE_RE.test(code) ? getCourse(code) : null;
  if (!course) { res.status(404).json({ error: 'unknown_course' }); return null; }
  return course;
}

function moduleOr404(req, res) {
  const course = courseOr404(req, res);
  if (!course) return null;
  const n = Number(req.params.n ?? req.body?.n);
  const src = Number.isInteger(n) ? getModuleSource(course.docCode, n) : null;
  if (!src) { res.status(404).json({ error: 'unknown_module' }); return null; }
  return { course, n, src };
}

// Study tools on top of the Study Path: mock tests, revision cards, lab programs, viva practice,
// long-answer feedback, lesson translation and previous-year questions.
export function learnRouter(store) {
  const router = Router();
  router.use(requireAuth(store));

  // ---- the student's courses, with what each tool has for them ----
  router.get('/courses', async (req, res) => {
    const profile = await store.getPathProfile(req.user.id);
    const year1 = profile?.group && profile.selections ? selectedCourses(profile.group, profile.selections) : [];
    const upper = profile?.branch ? branchCourses(profile.branch, profile.electives).filter((c) => c.docCode) : [];
    if (!year1.length && !upper.length) return res.json({ courses: null });
    const courses = await Promise.all([...year1, ...upper].map(async (c) => {
      const bank = c.docCode ? await questionBank(store, c.docCode) : new Map();
      const questions = [...mockPlan(bank).values()].reduce((n, c) => n + c, 0);
      const labs = c.docCode ? labsFor(c.code) : null;
      return { code: c.code, docCode: c.docCode, title: c.title, sem: c.sem, available: c.available, mockQuestions: questions, labs: labs?.programs.length || 0, labLanguage: labs?.language || null };
    }));
    res.json({ courses });
  });

  // ---- mock tests ----
  router.get('/mock/:code', async (req, res) => {
    const course = courseOr404(req, res);
    if (!course) return;
    const plan = mockPlan(await questionBank(store, course.docCode));
    const modules = course.modules.map((m) => ({ module: m.n, title: m.title, questions: plan.get(m.n) || 0 }));
    const total = modules.reduce((n, m) => n + m.questions, 0);
    res.json({ course: { code: course.code, title: course.title }, modules, total, minQuestions: MOCK_MIN_QUESTIONS, secondsPerQuestion: MOCK_SECONDS_PER_QUESTION });
  });

  router.post('/mock/:code/start', async (req, res) => {
    const course = courseOr404(req, res);
    if (!course) return;
    if (isRateLimited(`learn:mock:${req.user.id}`, 6)) return res.status(429).json({ error: 'rate_limited' });
    const items = await buildMockTest(store, course.docCode, `${req.user.id}:${Date.now()}`);
    if (items.length < MOCK_MIN_QUESTIONS) {
      return res.status(422).json({ error: 'not_enough_questions', message: `A mock test needs at least ${MOCK_MIN_QUESTIONS} questions. Open more lessons of this course first — each one adds its quiz to the question bank.` });
    }
    const id = newId('mock');
    const durationMs = Math.max(10 * 60_000, items.length * MOCK_SECONDS_PER_QUESTION * 1000);
    const startedAt = Date.now();
    await store.putDoc('mockTests', id, { userId: req.user.id, courseCode: course.docCode, courseTitle: course.title, items, startedAt, durationMs, submittedAt: null });
    res.status(201).json({ testId: id, startedAt, durationMs, questions: await publicMockQuestions(store, items) });
  });

  router.post('/mock/tests/:id/submit', async (req, res) => {
    const test = await store.getDoc('mockTests', String(req.params.id));
    if (!test || test.userId !== req.user.id) return res.status(404).json({ error: 'not_found' });
    if (test.submittedAt) return res.status(409).json({ error: 'already_submitted' });
    const answers = Array.isArray(req.body?.answers) ? req.body.answers.slice(0, test.items.length) : [];
    const profile = await store.getPathProfile(req.user.id);
    const result = await gradeMockTest(store, test, answers, profile);
    const now = Date.now();
    const late = now > test.startedAt + test.durationMs + MOCK_GRACE_MS;
    await store.putDoc('mockTests', test.id, { ...test, submittedAt: now, late, score: result.score, total: result.total, percent: result.percent, byModule: result.byModule });
    res.json({ ...result, late, timeTakenMs: now - test.startedAt });
  });

  router.get('/mock-history', async (req, res) => {
    const tests = (await store.listDocs('mockTests'))
      .filter((t) => t.userId === req.user.id && t.submittedAt)
      .sort((a, b) => b.startedAt - a.startedAt).slice(0, 30)
      .map(({ id, courseCode, courseTitle, startedAt, submittedAt, score, total, percent, late }) => ({ id, courseCode, courseTitle, startedAt, submittedAt, score, total, percent, late }));
    res.json({ tests });
  });

  // ---- revision cards ----
  router.get('/revision', async (req, res) => {
    const profile = await store.getPathProfile(req.user.id);
    const cards = await revisionCards(store, profile);
    const state = await store.getDoc('revision', req.user.id);
    res.json(dueCards(cards, state));
  });

  router.post('/revision/review', async (req, res) => {
    const { cardId, result } = req.body || {};
    if (!['good', 'again'].includes(result) || typeof cardId !== 'string') return res.status(400).json({ error: 'bad_request' });
    const profile = await store.getPathProfile(req.user.id);
    const cards = await revisionCards(store, profile);
    if (!cards.some((c) => c.id === cardId)) return res.status(404).json({ error: 'unknown_card' });
    const state = await store.getDoc('revision', req.user.id);
    await store.putDoc('revision', req.user.id, reviewCard(state, cardId, result));
    res.json({ ok: true });
  });

  // ---- official lab programs ----
  router.get('/labs/:code', (req, res) => {
    const course = courseOr404(req, res);
    if (!course) return;
    res.json(labsFor(req.params.code));
  });

  // Opens (or reopens) the student's own room for one lab program, with the task written into the file.
  router.post('/labs/:code/:i/open', async (req, res) => {
    const course = courseOr404(req, res);
    if (!course) return;
    const labs = labsFor(req.params.code);
    const program = labs.programs.find((p) => p.i === Number(req.params.i));
    if (!program) return res.status(404).json({ error: 'unknown_program' });
    if (!labs.language) return res.status(400).json({ error: 'no_code', message: 'This lab is an experiment, not a program — practise it with a viva instead.' });
    if (isRateLimited(`learn:lab:${req.user.id}`, 10)) return res.status(429).json({ error: 'rate_limited' });

    const linkId = `${req.user.id}:${labs.docCode}:${program.i}`;
    const link = await store.getDoc('labRooms', linkId);
    const existing = link ? await store.findRoomById(link.roomId) : null;
    if (existing && !existing.closed && existing.members?.[req.user.id]) return res.json({ ok: true, roomId: existing.id });

    let roomCode;
    do { roomCode = generateRoomCode(); } while (await store.findRoomByCode(roomCode));
    const room = await store.createRoom({
      code: roomCode, title: `${labs.title} — lab ${program.i + 1}`.slice(0, 80), language: labs.language,
      ownerId: req.user.id, maxParticipants: config.limits.maxParticipantsPerRoom
    });
    await seedRoomFiles(store, room.id, labStarterFiles(labs, program));
    await store.putDoc('labRooms', linkId, { userId: req.user.id, roomId: room.id, docCode: labs.docCode, program: program.i });
    res.status(201).json({ ok: true, roomId: room.id });
  });

  // ---- viva practice ----
  // A set of viva questions for one lab program or one syllabus module, written once and shared.
  router.post('/viva/set', async (req, res) => {
    const course = courseOr404(req, res);
    if (!course) return;
    const source = req.body?.source === 'lab' ? 'lab' : 'module';
    const index = Number(req.body?.index);
    let title, material, setId;
    if (source === 'lab') {
      const program = labsFor(course.code).programs.find((p) => p.i === index);
      if (!program) return res.status(404).json({ error: 'unknown_program' });
      title = `Lab program ${index + 1}`; material = program.text; setId = `${course.docCode}:lab${index}`;
    } else {
      const src = getModuleSource(course.docCode, index);
      if (!src) return res.status(404).json({ error: 'unknown_module' });
      title = `Module ${index}: ${src.title}`; material = src.syllabus; setId = `${course.docCode}:m${index}`;
    }
    let set = await store.getDoc('vivaSets', setId);
    if (!set) {
      if (isRateLimited(`learn:viva-gen:${req.user.id}`, 6)) return res.status(429).json({ error: 'rate_limited' });
      try {
        set = await once(`viva:${setId}`, async () => {
          const out = await runVivaQuestions({ subject: course.title, title, material });
          const questions = cleanVivaSet(parseJsonLoose(out.text));
          if (!questions) throw new AiError('upstream_error', 'The AI did not return usable viva questions. Try again.');
          return store.putDoc('vivaSets', setId, { courseCode: course.docCode, source, index, title, questions, provider: out.provider, createdAt: Date.now() });
        });
      } catch (err) {
        return aiFailed(res, err);
      }
    }
    res.json({ setId, title: set.title, courseTitle: course.title, questions: set.questions.map((q, i) => ({ i, question: q.question })) });
  });

  router.post('/viva/answer', async (req, res) => {
    const set = await store.getDoc('vivaSets', String(req.body?.setId || ''));
    const i = Number(req.body?.i);
    const q = set?.questions?.[i];
    if (!q) return res.status(404).json({ error: 'unknown_question' });
    const answer = sanitizeText(req.body?.answer || '', 1500);
    if (answer.length < 2) return res.status(400).json({ error: 'empty_answer' });
    if (isRateLimited(`learn:viva:${req.user.id}`, config.limits.aiPerUserPerMin)) return res.status(429).json({ error: 'rate_limited', message: 'Too many answers too fast — take a breath and try again.' });
    try {
      const out = await runVivaFeedback({ question: q.question, idealAnswer: q.idealAnswer, answer });
      const fb = cleanVivaFeedback(parseJsonLoose(out.text));
      if (!fb) throw new AiError('upstream_error', 'The AI feedback came back in a form we could not read. Try again.');
      res.json({ ...fb, idealAnswer: q.idealAnswer });
    } catch (err) {
      aiFailed(res, err);
    }
  });

  // ---- long-answer practice ----
  router.get('/long/:code/:n', async (req, res) => {
    const m = moduleOr404(req, res);
    if (!m) return;
    const suggested = await store.getDoc('longQuestions', `${m.course.docCode}:m${m.n}`);
    const pyq = (await store.listDocs('pyq')).filter((p) => p.docCode === m.course.docCode && p.module === m.n)
      .sort((a, b) => String(b.year).localeCompare(String(a.year)));
    res.json({
      course: { code: m.course.code, title: m.course.title }, module: { n: m.n, title: m.src.title },
      suggested: suggested?.questions || null, pyq: pyq.map(({ id, year, question, marks }) => ({ id, year, question, marks }))
    });
  });

  router.post('/long/:code/:n/suggest', async (req, res) => {
    const m = moduleOr404(req, res);
    if (!m) return;
    const id = `${m.course.docCode}:m${m.n}`;
    const existing = await store.getDoc('longQuestions', id);
    if (existing) return res.json({ suggested: existing.questions });
    if (!m.src.syllabus || m.src.syllabus.trim().length < 40) return res.status(422).json({ error: 'no_syllabus_text', message: 'VTU\'s file for this module has no readable text, so questions cannot be set from it.' });
    if (isRateLimited(`learn:long-gen:${req.user.id}`, 5)) return res.status(429).json({ error: 'rate_limited' });
    try {
      const saved = await once(`long:${id}`, async () => {
        const out = await runLongQuestions({ courseTitle: m.course.title, moduleTitle: m.src.title, syllabusText: m.src.syllabus });
        const questions = cleanLongQuestions(parseJsonLoose(out.text));
        if (!questions) throw new AiError('upstream_error', 'The AI did not return usable questions. Try again.');
        return store.putDoc('longQuestions', id, { questions, provider: out.provider, createdAt: Date.now() });
      });
      res.json({ suggested: saved.questions });
    } catch (err) {
      aiFailed(res, err);
    }
  });

  router.post('/long/:code/:n/feedback', async (req, res) => {
    const m = moduleOr404(req, res);
    if (!m) return;
    const question = sanitizeText(req.body?.question || '', 800);
    const answer = String(req.body?.answer || '').trim().slice(0, 6000);
    const marks = Math.min(20, Math.max(2, Math.round(Number(req.body?.marks) || 10)));
    if (question.length < 10) return res.status(400).json({ error: 'no_question', message: 'Choose or type a question first.' });
    if (answer.split(/\s+/).length < 25) return res.status(400).json({ error: 'too_short', message: 'Write at least a few sentences (25 words) so there is something to check.' });
    if (isRateLimited(`learn:long:${req.user.id}`, 6)) return res.status(429).json({ error: 'rate_limited', message: 'Wait a minute before the next check.' });
    try {
      const out = await runLongAnswerFeedback({ courseTitle: m.course.title, moduleTitle: m.src.title, syllabusText: m.src.syllabus, question, marks, answer });
      const fb = cleanLongFeedback(parseJsonLoose(out.text), marks);
      if (!fb) throw new AiError('upstream_error', 'The AI feedback came back in a form we could not read. Try again.');
      res.json(fb);
    } catch (err) {
      aiFailed(res, err);
    }
  });

  // ---- explain a lesson card in Kannada or Hindi ----
  router.post('/translate', async (req, res) => {
    const lang = LANGS[req.body?.lang];
    if (!lang) return res.status(400).json({ error: 'unknown_language' });
    const code = String(req.body?.code || '');
    const docCode = CODE_RE.test(code) ? documentCode(code) : null;
    const n = Number(req.body?.n), u = Number(req.body?.u);
    const doc = docCode && Number.isInteger(n) && Number.isInteger(u) ? await store.getPathLesson(unitKey(docCode, n, u)) : null;
    if (!doc?.content) return res.status(404).json({ error: 'unknown_lesson' });
    const text = String(req.body?.text || '').trim().slice(0, 1500);
    if (text.length < 3) return res.status(400).json({ error: 'empty_text' });
    // Only text from this lesson is translated — this is not a general translator.
    const lessonWords = new Set(lessonText(doc.content).toLowerCase().match(/[a-z]{3,}/g) || []);
    const words = text.toLowerCase().match(/[a-z]{3,}/g) || [];
    if (words.length && words.filter((w) => lessonWords.has(w)).length / words.length < 0.6) {
      return res.status(400).json({ error: 'not_from_lesson' });
    }
    const id = crypto.createHash('sha1').update(`${req.body.lang}\n${text}`).digest('hex');
    const cached = await store.getDoc('translations', id);
    if (cached) return res.json({ text: cached.text, language: lang, cached: true });
    if (isRateLimited(`learn:translate:${req.user.id}`, 12)) return res.status(429).json({ error: 'rate_limited', message: 'Too many translations at once — wait a moment.' });
    try {
      const out = await once(`tr:${id}`, async () => {
        const r = await runTranslate({ text, language: lang });
        if (!r.text) throw new AiError('upstream_error', 'The translation came back empty. Try again.');
        return store.putDoc('translations', id, { text: r.text, lang: req.body.lang, provider: r.provider, createdAt: Date.now() });
      });
      res.json({ text: out.text, language: lang, cached: false });
    } catch (err) {
      aiFailed(res, err);
    }
  });

  // ---- previous-year questions (teachers add them; nothing is generated) ----
  router.get('/pyq/:code/:n', async (req, res) => {
    const m = moduleOr404(req, res);
    if (!m) return;
    const rows = (await store.listDocs('pyq')).filter((p) => p.docCode === m.course.docCode && p.module === m.n)
      .sort((a, b) => String(b.year).localeCompare(String(a.year)));
    res.json({ pyq: rows.map(({ id, year, question, marks, addedByName }) => ({ id, year, question, marks, addedByName })) });
  });

  router.post('/pyq', requireSuperAdmin, async (req, res) => {
    const m = moduleOr404(req, res);
    if (!m) return;
    const year = sanitizeText(req.body?.year || '', 20);
    const question = sanitizeText(req.body?.question || '', 1000);
    const marks = req.body?.marks === undefined || req.body?.marks === '' ? null : Math.round(Number(req.body.marks));
    if (!/\d{4}/.test(year)) return res.status(400).json({ error: 'year', message: 'Give the exam session with its year, for example "Jan/Feb 2024".' });
    if (question.length < 10) return res.status(400).json({ error: 'question', message: 'Type the full question.' });
    if (marks !== null && !(marks >= 1 && marks <= 20)) return res.status(400).json({ error: 'marks', message: 'Marks must be between 1 and 20.' });
    const id = newId('pyq');
    const saved = await store.putDoc('pyq', id, { docCode: m.course.docCode, module: m.n, year, question, marks, addedBy: req.user.id, addedByName: req.user.name, createdAt: Date.now() });
    res.status(201).json({ ok: true, pyq: saved });
  });

  router.delete('/pyq/:id', requireSuperAdmin, async (req, res) => {
    if (!(await store.deleteDoc('pyq', String(req.params.id)))) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  });

  return router;
}
