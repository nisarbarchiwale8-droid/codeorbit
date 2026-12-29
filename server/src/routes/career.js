import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { isSuperAdmin } from '../realtime/permissions.js';
import { isRateLimited } from '../utils/rateLimiter.js';
import { sanitizeText } from '../utils/sanitize.js';
import { newId } from '../utils/ids.js';
import { listAvailableLanguages } from '../curricula/index.js';
import { TRACKS, QUESTIONS, BRANCHES, SKILLS, trackById } from '../career/tracks.js';
import { electiveGroups, nptelFor, roadmap } from '../career/guide.js';
import { cleanAnswers, quizComplete, suggest, skillStatus, cleanSelfSkills } from '../career/score.js';

const FACTS = 'careerFacts';
const BRANCH_IDS = BRANCHES.map((b) => b.id);

// Learning Mode chapters mastered per language for one student: { python: 3, c: 1, … }.
export async function learningCounts(store, userId) {
  const out = {};
  await Promise.all(listAvailableLanguages().map(async (lang) => {
    const lp = await store.getLearningProgress(userId, lang);
    const n = (lp?.masteredChapters || []).length;
    if (n) out[lang] = n;
  }));
  return out;
}

function validFact(body) {
  const trackId = String(body?.trackId || '');
  if (!trackById(trackId)) return { error: 'unknown_track', message: 'Pick a track.' };
  const statement = sanitizeText(body?.statement || '', 300);
  if (statement.length < 10) return { error: 'statement', message: 'Write the fact in a full sentence (at least 10 characters).' };
  const source = sanitizeText(body?.source || '', 120);
  if (source.length < 2) return { error: 'source', message: 'Name the source (for example the report or website).' };
  let url;
  try {
    url = new URL(String(body?.url || ''));
    if (!/^https?:$/.test(url.protocol)) throw new Error('protocol');
  } catch {
    return { error: 'url', message: 'Give the http(s) link where this fact can be checked.' };
  }
  const asOf = String(body?.asOf || '').trim();
  if (!/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(asOf)) return { error: 'as_of', message: 'Give the date of the figure as YYYY or YYYY-MM.' };
  return { fact: { trackId, statement, source, url: url.toString(), asOf } };
}

// The career guide: an interest quiz that suggests a track (also using the student's real Study Path
// and Learning Mode results), and per track a roadmap, the VTU electives that fit, semester-8 NPTEL
// guidance, a skill-gap check, and job facts — only ever from sourced, dated entries a person adds.
export function careerRouter(store) {
  const router = Router();
  router.use(requireAuth(store));

  router.get('/meta', (req, res) => {
    res.json({
      branches: BRANCHES,
      tracks: TRACKS.map((t) => ({ id: t.id, name: t.name, tagline: t.tagline })),
      questions: QUESTIONS.map((q) => ({ id: q.id, text: q.text, options: q.options.map((o) => ({ id: o.id, text: o.text })) }))
    });
  });

  router.get('/me', async (req, res) => {
    const profile = await store.getPathProfile(req.user.id);
    const career = profile?.career || null;
    const learning = await learningCounts(store, req.user.id);
    res.json({
      career: career ? { branch: career.branch || null, answers: career.answers || {}, chosenTrack: career.chosenTrack || null, selfSkills: career.selfSkills || [], quizAt: career.quizAt || null } : null,
      suggestions: career ? suggest(career.answers, profile, learning) : []
    });
  });

  router.put('/me', async (req, res) => {
    if (isRateLimited(`career:save:${req.user.id}`, 30)) return res.status(429).json({ error: 'rate_limited' });
    const profile = await store.getPathProfile(req.user.id);
    const current = profile?.career || {};
    const next = { ...current };
    const body = req.body || {};

    if ('branch' in body) {
      if (!BRANCH_IDS.includes(body.branch)) return res.status(400).json({ error: 'unknown_branch', message: 'Choose CSE or AI&ML.' });
      next.branch = body.branch;
    }
    if ('answers' in body) {
      const answers = cleanAnswers(body.answers);
      if (!quizComplete(answers)) return res.status(400).json({ error: 'incomplete_quiz', message: 'Answer every question first.' });
      next.answers = answers;
      next.quizAt = Date.now();
    }
    if ('chosenTrack' in body) {
      if (body.chosenTrack !== null && !trackById(body.chosenTrack)) return res.status(400).json({ error: 'unknown_track' });
      next.chosenTrack = body.chosenTrack;
    }
    if ('selfSkills' in body) next.selfSkills = cleanSelfSkills(body.selfSkills);

    await store.upsertPathProfile(req.user.id, { career: next });
    res.json({ ok: true });
  });

  // Everything about one track, for this student's branch (defaults to their saved branch, then CSE).
  router.get('/tracks/:id', async (req, res) => {
    const track = trackById(req.params.id);
    if (!track) return res.status(404).json({ error: 'unknown_track' });
    const profile = await store.getPathProfile(req.user.id);
    const branch = BRANCH_IDS.includes(req.query.branch) ? req.query.branch : (profile?.career?.branch || 'cse');
    const learning = await learningCounts(store, req.user.id);
    const facts = (await store.listDocs(FACTS))
      .filter((f) => f.trackId === track.id)
      .sort((a, b) => String(b.asOf).localeCompare(String(a.asOf)))
      .map(({ id, statement, source, url, asOf, addedByName }) => ({ id, statement, source, url, asOf, addedByName }));
    res.json({
      branch,
      track: { id: track.id, name: track.name, tagline: track.tagline, what: track.what, roles: track.roles, matchRule: track.match.source },
      roadmap: roadmap(branch, track.id),
      electives: electiveGroups(branch, track.id),
      nptel: nptelFor(branch, track.id),
      skills: skillStatus(track.id, profile, learning, profile?.career?.selfSkills || []),
      facts,
      canEditFacts: isSuperAdmin(req.user)
    });
  });

  // ---- sourced job facts (platform super admins add them; everyone reads them) ----
  router.post('/facts', requireSuperAdmin, async (req, res) => {
    const checked = validFact(req.body);
    if (checked.error) return res.status(400).json(checked);
    const id = newId('fact');
    const saved = await store.putDoc(FACTS, id, { ...checked.fact, addedBy: req.user.id, addedByName: req.user.name, createdAt: Date.now() });
    res.status(201).json({ ok: true, fact: saved });
  });

  router.delete('/facts/:id', requireSuperAdmin, async (req, res) => {
    const ok = await store.deleteDoc(FACTS, String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  });

  router.get('/skills', (req, res) => {
    res.json({ skills: Object.entries(SKILLS).map(([id, s]) => ({ id, label: s.label })) });
  });

  return router;
}
