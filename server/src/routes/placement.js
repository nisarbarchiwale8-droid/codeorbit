import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { isRateLimited } from '../utils/rateLimiter.js';
import { sanitizeText } from '../utils/sanitize.js';
import { newId, generateRoomCode } from '../utils/ids.js';
import { config } from '../config.js';
import { AiError, runAptitudeQuestions, runPathQuizCheck, runInterviewQuestions, runInterviewFeedback } from '../services/ai.js';
import { applyQuizCheck } from '../path/lessons.js';
import { seedRoomFiles, parseJsonLoose, cleanVivaSet, cleanVivaFeedback } from '../learn/tools.js';
import { APTITUDE, APTITUDE_TOPICS, APTITUDE_MIN_KEPT, cleanAptitude, gradeAptitude } from '../placement/aptitude.js';
import { DSA_SHEET, DSA_IDS } from '../placement/sheet.js';
import { PROBLEMS, CODING_LANGUAGES, problemFiles, problemTestCases } from '../placement/problems.js';
import { TRACKS, trackById } from '../career/tracks.js';
import { skillStatus } from '../career/score.js';
import { learningCounts } from './career.js';

function aiFailed(res, err) {
  if (err instanceof AiError) {
    const status = err.code === 'rate_limited' ? 429 : err.code === 'not_configured' ? 503 : 502;
    return res.status(status).json({ error: err.code, message: err.message });
  }
  console.error('[placement] unexpected error:', err);
  return res.status(500).json({ error: 'internal_error' });
}

const inflight = new Map();
function once(key, make) {
  if (!inflight.has(key)) inflight.set(key, make().finally(() => inflight.delete(key)));
  return inflight.get(key);
}

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;
function cleanUrl(v) {
  if (!v) return '';
  try {
    const u = new URL(String(v));
    return /^https?:$/.test(u.protocol) ? u.toString().slice(0, 300) : null;
  } catch { return null; }
}

// What anyone may see on a student's public portfolio. Rooms show their title, language and how much the
// student wrote — never the code, and never other people's names.
async function portfolioView(store, user, settings) {
  const profile = await store.getPathProfile(user.id);
  const learning = await learningCounts(store, user.id);
  const track = trackById(profile?.career?.chosenTrack);
  let lessonsPassed = 0;
  for (const modules of Object.values(profile?.progress || {})) for (const units of Object.values(modules || {})) for (const u of Object.values(units || {})) if (u?.quizPassed) lessonsPassed++;
  const mocks = (await store.listDocs('mockTests')).filter((t) => t.userId === user.id && t.submittedAt);
  const projects = [];
  for (const p of settings.projects || []) {
    const room = await store.findRoomById(p.roomId);
    if (!room || room.ownerId !== user.id) continue;
    const contributions = await store.getContributions(room.id);
    const mine = contributions.filter((c) => c.userId === user.id).reduce((n, c) => n + c.added, 0);
    const all = contributions.reduce((n, c) => n + c.added, 0);
    projects.push({
      title: room.title, language: room.language, createdAt: room.createdAt, note: p.note || '',
      collaborators: Math.max(0, Object.keys(room.members || {}).length - 1),
      sharePercent: all ? Math.round((mine / all) * 100) : null
    });
  }
  return {
    name: user.name, headline: settings.headline || '', about: settings.about || '',
    links: { github: settings.github || '', linkedin: settings.linkedin || '' },
    track: track ? { id: track.id, name: track.name } : null,
    verifiedSkills: track ? skillStatus(track.id, profile, learning, []).filter((s) => s.status === 'verified').map((s) => ({ label: s.label, evidence: s.evidence })) : [],
    stats: {
      lessonsPassed,
      learningChapters: Object.values(learning).reduce((n, c) => n + c, 0),
      bestMockPercent: mocks.length ? Math.max(...mocks.map((t) => t.percent || 0)) : null
    },
    projects
  };
}

// Placement preparation: aptitude practice, a DSA sheet, mock coding rounds in a CodeOrbit room, an AI mock
// interview, and an opt-in public portfolio.
export function placementRouter(store) {
  const router = Router();
  router.use(requireAuth(store));

  // ---- aptitude ----
  router.get('/aptitude', async (req, res) => {
    const sets = new Map((await store.listDocs('aptitudeSets')).map((s) => [s.id, s]));
    const mine = (await store.getDoc('aptitudeProgress', req.user.id))?.best || {};
    res.json({
      groups: APTITUDE.map((g) => ({
        group: g.group,
        topics: g.topics.map(([id, title, description]) => ({ id, title, description, ready: sets.has(id), questions: sets.get(id)?.questions.length || 0, best: mine[id] ?? null }))
      }))
    });
  });

  router.post('/aptitude/:topic/set', async (req, res) => {
    const topic = APTITUDE_TOPICS.get(req.params.topic);
    if (!topic) return res.status(404).json({ error: 'unknown_topic' });
    let set = await store.getDoc('aptitudeSets', topic.id);
    if (!set) {
      if (isRateLimited(`placement:apt-gen:${req.user.id}`, 4)) return res.status(429).json({ error: 'rate_limited', message: 'Wait a minute before opening another new topic.' });
      try {
        set = await once(`apt:${topic.id}`, async () => {
          const out = await runAptitudeQuestions({ topic: topic.title, description: topic.description });
          const questions = cleanAptitude(parseJsonLoose(out.text), topic.id);
          if (!questions) throw new AiError('upstream_error', 'The AI did not return usable questions. Try again.');
          // A second, blind pass: keep only questions where it finds exactly the keyed answer.
          const check = await runPathQuizCheck({ lessonText: `Aptitude practice — ${topic.title}: ${topic.description}`, questions });
          const applied = applyQuizCheck({ quiz: questions }, check.text);
          const kept = applied.checked ? applied.content.quiz : [];
          if (kept.length < APTITUDE_MIN_KEPT) throw new AiError('upstream_error', 'Too many of the AI\'s questions failed the answer check. Try again in a moment.');
          return store.putDoc('aptitudeSets', topic.id, { questions: kept, dropped: questions.length - kept.length, provider: out.provider, createdAt: Date.now() });
        });
      } catch (err) {
        return aiFailed(res, err);
      }
    }
    res.json({ topic: { id: topic.id, title: topic.title, group: topic.group }, questions: set.questions.map((q, i) => ({ i, question: q.question, options: q.options })) });
  });

  router.post('/aptitude/:topic/submit', async (req, res) => {
    const topic = APTITUDE_TOPICS.get(req.params.topic);
    const set = topic && await store.getDoc('aptitudeSets', topic.id);
    if (!set) return res.status(404).json({ error: 'not_found' });
    const graded = gradeAptitude(set.questions, req.body?.answers);
    if (!graded) return res.status(400).json({ error: 'answers', message: 'Answer every question first.' });
    const prog = (await store.getDoc('aptitudeProgress', req.user.id)) || { best: {} };
    prog.best = { ...prog.best, [topic.id]: Math.max(prog.best?.[topic.id] ?? 0, graded.percent) };
    await store.putDoc('aptitudeProgress', req.user.id, prog);
    res.json(graded);
  });

  // ---- DSA sheet ----
  router.get('/dsa', async (req, res) => {
    const solved = new Set((await store.getDoc('dsaProgress', req.user.id))?.solved || []);
    res.json({ topics: DSA_SHEET.map((t) => ({ ...t, problems: t.problems.map((p) => ({ ...p, solved: solved.has(p.id) })) })) });
  });

  router.put('/dsa/:id', async (req, res) => {
    if (!DSA_IDS.has(req.params.id)) return res.status(404).json({ error: 'unknown_problem' });
    const doc = (await store.getDoc('dsaProgress', req.user.id)) || { solved: [] };
    const solved = new Set(doc.solved);
    if (req.body?.solved) solved.add(req.params.id); else solved.delete(req.params.id);
    await store.putDoc('dsaProgress', req.user.id, { solved: [...solved] });
    res.json({ ok: true, solved: solved.size });
  });

  // ---- mock coding round ----
  router.get('/coding', async (req, res) => {
    const rounds = (await store.listDocs('codingRounds')).filter((r) => r.userId === req.user.id).sort((a, b) => b.startedAt - a.startedAt).slice(0, 20);
    res.json({
      languages: CODING_LANGUAGES,
      problems: PROBLEMS.map((p) => ({ id: p.id, title: p.title, tests: p.tests.length })),
      rounds: rounds.map(({ id, roomId, problemId, language, startedAt }) => ({ id, roomId, problemId, title: PROBLEMS.find((p) => p.id === problemId)?.title, language, startedAt }))
    });
  });

  router.post('/coding/start', async (req, res) => {
    const language = CODING_LANGUAGES.includes(req.body?.language) ? req.body.language : null;
    if (!language) return res.status(400).json({ error: 'language', message: 'Choose a language.' });
    if (isRateLimited(`placement:coding:${req.user.id}`, 6)) return res.status(429).json({ error: 'rate_limited' });
    const done = new Set((await store.listDocs('codingRounds')).filter((r) => r.userId === req.user.id).map((r) => r.problemId));
    let problem = PROBLEMS.find((p) => p.id === req.body?.problemId);
    if (!problem) {
      const fresh = PROBLEMS.filter((p) => !done.has(p.id));
      const pool = fresh.length ? fresh : PROBLEMS;
      problem = pool[Math.floor(Math.random() * pool.length)];
    }
    let roomCode;
    do { roomCode = generateRoomCode(); } while (await store.findRoomByCode(roomCode));
    const room = await store.createRoom({
      code: roomCode, title: `Coding round: ${problem.title}`, language, ownerId: req.user.id, maxParticipants: config.limits.maxParticipantsPerRoom
    });
    await seedRoomFiles(store, room.id, problemFiles(problem, language));
    // Like a real test: the AI Copilot starts switched off. The student owns the room and can turn it back on afterwards.
    await store.updateRoom(room.id, { testCases: problemTestCases(problem), aiPolicy: { enabled: false, allowedUserIds: null, autoApply: false } });
    const id = newId('round');
    await store.putDoc('codingRounds', id, { userId: req.user.id, roomId: room.id, problemId: problem.id, language, startedAt: Date.now() });
    res.status(201).json({ ok: true, roomId: room.id, problem: { id: problem.id, title: problem.title } });
  });

  // ---- AI mock interview ----
  router.post('/interview/start', async (req, res) => {
    const kind = req.body?.kind === 'hr' ? 'hr' : 'technical';
    const track = kind === 'technical' ? trackById(req.body?.track) : null;
    if (kind === 'technical' && !track) return res.status(400).json({ error: 'track', message: 'Pick the field for a technical interview.' });
    if (isRateLimited(`placement:interview:${req.user.id}`, 4)) return res.status(429).json({ error: 'rate_limited', message: 'Wait a minute before starting another interview.' });
    try {
      const out = await runInterviewQuestions({ kind, field: track?.name });
      const questions = cleanVivaSet(parseJsonLoose(out.text));
      if (!questions) throw new AiError('upstream_error', 'The AI interviewer did not return usable questions. Try again.');
      const id = newId('intv');
      await store.putDoc('interviews', id, { userId: req.user.id, kind, track: track?.id || null, questions, answers: [], startedAt: Date.now(), provider: out.provider });
      res.status(201).json({ id, kind, field: track?.name || 'HR', total: questions.length, question: { i: 0, text: questions[0].question } });
    } catch (err) {
      aiFailed(res, err);
    }
  });

  router.post('/interview/:id/answer', async (req, res) => {
    const s = await store.getDoc('interviews', String(req.params.id));
    if (!s || s.userId !== req.user.id) return res.status(404).json({ error: 'not_found' });
    const i = s.answers.length;
    if (i >= s.questions.length) return res.status(409).json({ error: 'finished' });
    const answer = sanitizeText(req.body?.answer || '', 2500);
    if (answer.length < 2) return res.status(400).json({ error: 'empty_answer' });
    if (isRateLimited(`placement:interview-answer:${req.user.id}`, config.limits.aiPerUserPerMin)) return res.status(429).json({ error: 'rate_limited' });
    try {
      const q = s.questions[i];
      const out = await runInterviewFeedback({ question: q.question, idealAnswer: q.idealAnswer, answer });
      const fb = cleanVivaFeedback(parseJsonLoose(out.text));
      if (!fb) throw new AiError('upstream_error', 'The feedback came back in a form we could not read. Try again.');
      const answers = [...s.answers, { answer, ...fb }];
      const finished = answers.length >= s.questions.length;
      await store.putDoc('interviews', s.id, { ...s, answers, finishedAt: finished ? Date.now() : null });
      res.json({
        ...fb, strongAnswer: q.idealAnswer,
        next: finished ? null : { i: i + 1, text: s.questions[i + 1].question },
        summary: finished ? { good: answers.filter((a) => a.verdict === 'good').length, partly: answers.filter((a) => a.verdict === 'partly').length, missing: answers.filter((a) => a.verdict === 'missing').length, total: answers.length } : null
      });
    } catch (err) {
      aiFailed(res, err);
    }
  });

  // ---- portfolio (opt-in) ----
  router.get('/portfolio/me', async (req, res) => {
    const settings = (await store.getDoc('portfolios', req.user.id)) || { enabled: false, slug: '', headline: '', about: '', github: '', linkedin: '', projects: [] };
    const rooms = (await store.listRoomsForUser(req.user.id)).filter((r) => r.ownerId === req.user.id).map((r) => ({ id: r.id, title: r.title, language: r.language, createdAt: r.createdAt }));
    res.json({ settings, rooms, preview: await portfolioView(store, req.user, settings), tracks: TRACKS.map((t) => ({ id: t.id, name: t.name })) });
  });

  router.put('/portfolio/me', async (req, res) => {
    const b = req.body || {};
    const enabled = b.enabled === true;
    const slug = String(b.slug || '').toLowerCase().trim();
    if (enabled && !SLUG_RE.test(slug)) return res.status(400).json({ error: 'slug', message: 'Choose a link name of 3–30 letters, numbers or dashes (for example "asha-cse").' });
    if (slug && (await store.listDocs('portfolios')).some((p) => p.slug === slug && p.id !== req.user.id)) {
      return res.status(409).json({ error: 'slug_taken', message: 'That link name is taken — try another.' });
    }
    const github = cleanUrl(b.github), linkedin = cleanUrl(b.linkedin);
    if (github === null || linkedin === null) return res.status(400).json({ error: 'url', message: 'Links must start with http:// or https://' });
    const owned = new Set((await store.listRoomsForUser(req.user.id)).filter((r) => r.ownerId === req.user.id).map((r) => r.id));
    const projects = (Array.isArray(b.projects) ? b.projects : []).filter((p) => owned.has(p?.roomId)).slice(0, 8)
      .map((p) => ({ roomId: p.roomId, note: sanitizeText(p.note || '', 200) }));
    const settings = { enabled, slug, headline: sanitizeText(b.headline || '', 120), about: sanitizeText(b.about || '', 600), github, linkedin, projects };
    await store.putDoc('portfolios', req.user.id, settings);
    res.json({ ok: true, settings });
  });

  return router;
}

// Public, no login: a student's portfolio, only if they switched it on.
export function publicPortfolioRouter(store) {
  const router = Router();
  router.get('/portfolio/:slug', async (req, res) => {
    if (isRateLimited(`public:portfolio:${req.ip}`, 60)) return res.status(429).json({ error: 'rate_limited' });
    const slug = String(req.params.slug || '').toLowerCase();
    const settings = (await store.listDocs('portfolios')).find((p) => p.slug === slug && p.enabled);
    const user = settings && await store.findUserById(settings.id);
    if (!user || user.suspended) return res.status(404).json({ error: 'not_found' });
    res.json(await portfolioView(store, user, settings));
  });
  return router;
}
