import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { isSuperAdmin } from '../realtime/permissions.js';
import { isRateLimited } from '../utils/rateLimiter.js';
import { sanitizeText } from '../utils/sanitize.js';
import { newId, generateRoomCode } from '../utils/ids.js';
import { config } from '../config.js';
import { documentCode } from '../path/catalog.js';
import { unitKey } from '../path/lessons.js';
import { seedRoomFiles } from '../learn/tools.js';

const CODE_RE = /^[A-Za-z0-9]{5,12}$/;
const FORUM = 'forumPosts';

// Long text keeps its line breaks (questions and answers can have steps or code), but loses markup.
function cleanLong(text, max) {
  return String(text || '').replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
}

async function lessonFrom(store, req, res) {
  const code = String(req.params.code || req.body?.code || '');
  const docCode = CODE_RE.test(code) ? documentCode(code) : null;
  const n = Number(req.params.n ?? req.body?.n), u = Number(req.params.u ?? req.body?.u);
  const key = docCode && Number.isInteger(n) && Number.isInteger(u) ? unitKey(docCode, n, u) : null;
  const doc = key ? await store.getPathLesson(key) : null;
  if (!doc?.content) { res.status(404).json({ error: 'unknown_lesson' }); return null; }
  return { code, docCode, n, u, key, doc };
}

// A teacher is a platform super admin or anyone who runs a class.
export async function isTeacher(store, user) {
  if (isSuperAdmin(user)) return true;
  return (await store.listDocs('classes')).some((c) => c.teacherId === user.id);
}

// The lesson as notes for a study room. The quiz is left out on purpose: the room is for learning together,
// and the quiz stays each student's own.
export function lessonNotes(doc) {
  const c = doc.content;
  const out = [`# ${doc.unitTitle}`, '', c.overview, ''];
  if (c.prerequisites?.length) out.push('## Before you start', ...c.prerequisites.map((p) => `- ${p}`), '');
  for (const t of c.topics) {
    out.push(`## ${t.title}`, '', t.explanation, '');
    if (t.example) out.push(t.example, '');
    if (t.keyPoints?.length) out.push('Key points:', ...t.keyPoints.map((k) => `- ${k}`), '');
  }
  if (c.workedExamples?.length) {
    out.push('## Worked examples', '');
    for (const w of c.workedExamples) out.push(`### ${w.title}`, '', w.problem, '', 'Solution:', '', w.solution, '');
  }
  if (c.commonMistakes?.length) out.push('## Mistakes students make', ...c.commonMistakes.map((m) => `- ${m}`), '');
  if (c.practice?.length) {
    out.push('## Practise together', '');
    c.practice.forEach((p, i) => out.push(`${i + 1}. ${p.problem}`, `   Hint: ${p.hint}`, ''));
  }
  if (c.summary?.length) out.push('## Summary', ...c.summary.map((s) => `- ${s}`), '');
  out.push('---', '_AI-written lesson from the official VTU syllabus. Not yet reviewed by a teacher._');
  return out.join('\n');
}

function publicPost(p, me) {
  return {
    id: p.id, text: p.text, userName: p.userName, createdAt: p.createdAt, mine: p.userId === me,
    answers: [...(p.answers || [])]
      .sort((a, b) => (b.accepted - a.accepted) || ((b.votes?.length || 0) - (a.votes?.length || 0)) || a.createdAt - b.createdAt)
      .map((a) => ({ id: a.id, text: a.text, userName: a.userName, createdAt: a.createdAt, accepted: Boolean(a.accepted), acceptedBy: a.acceptedBy || null, votes: a.votes?.length || 0, voted: (a.votes || []).includes(me), mine: a.userId === me }))
  };
}

// Studying together: a room for one lesson (notes + voice + the room's AI), and a doubt forum per lesson.
export function togetherRouter(store) {
  const router = Router();
  router.use(requireAuth(store));

  // ---- study rooms ----
  router.post('/study-room', async (req, res) => {
    const l = await lessonFrom(store, req, res);
    if (!l) return;
    if (isRateLimited(`together:room:${req.user.id}`, 10)) return res.status(429).json({ error: 'rate_limited' });
    const linkId = `${req.user.id}:${l.key}`;
    const link = await store.getDoc('studyRooms', linkId);
    const existing = link ? await store.findRoomById(link.roomId) : null;
    if (existing && !existing.closed && existing.members?.[req.user.id]) return res.json({ ok: true, roomId: existing.id, code: existing.code });

    let roomCode;
    do { roomCode = generateRoomCode(); } while (await store.findRoomByCode(roomCode));
    const room = await store.createRoom({
      code: roomCode, title: `Study: ${l.doc.unitTitle}`.slice(0, 80), language: 'markdown',
      ownerId: req.user.id, maxParticipants: config.limits.maxParticipantsPerRoom
    });
    await seedRoomFiles(store, room.id, [
      { path: 'lesson.md', content: lessonNotes(l.doc) },
      { path: 'our-notes.md', content: `# Our notes — ${l.doc.unitTitle}\n\nWrite your group's notes, questions and answers here.\n` }
    ]);
    await store.putDoc('studyRooms', linkId, { userId: req.user.id, roomId: room.id, lessonKey: l.key });
    res.status(201).json({ ok: true, roomId: room.id, code: room.code });
  });

  // ---- doubt forum, one thread list per lesson ----
  router.get('/forum/lesson/:code/:n/:u', async (req, res) => {
    const l = await lessonFrom(store, req, res);
    if (!l) return;
    const posts = (await store.listDocs(FORUM)).filter((p) => p.lessonKey === l.key).sort((a, b) => b.createdAt - a.createdAt);
    res.json({ posts: posts.map((p) => publicPost(p, req.user.id)), canAccept: await isTeacher(store, req.user) });
  });

  router.post('/forum/lesson/:code/:n/:u', async (req, res) => {
    const l = await lessonFrom(store, req, res);
    if (!l) return;
    const text = cleanLong(req.body?.text, 1500);
    if (text.length < 8) return res.status(400).json({ error: 'too_short', message: 'Write your doubt in a full sentence.' });
    if (isRateLimited(`together:post:${req.user.id}`, 5)) return res.status(429).json({ error: 'rate_limited', message: 'You are posting very quickly — wait a minute.' });
    const id = newId('post');
    const saved = await store.putDoc(FORUM, id, { lessonKey: l.key, userId: req.user.id, userName: req.user.name, text, answers: [], createdAt: Date.now() });
    res.status(201).json({ post: publicPost(saved, req.user.id) });
  });

  async function postOr404(req, res) {
    const p = await store.getDoc(FORUM, String(req.params.id));
    if (!p) { res.status(404).json({ error: 'not_found' }); return null; }
    return p;
  }

  router.post('/forum/posts/:id/answers', async (req, res) => {
    const p = await postOr404(req, res);
    if (!p) return;
    const text = cleanLong(req.body?.text, 2500);
    if (text.length < 2) return res.status(400).json({ error: 'empty' });
    if (isRateLimited(`together:answer:${req.user.id}`, 10)) return res.status(429).json({ error: 'rate_limited' });
    const answers = [...(p.answers || []), { id: newId('ans'), userId: req.user.id, userName: req.user.name, text, createdAt: Date.now(), votes: [], accepted: false }].slice(-100);
    const saved = await store.putDoc(FORUM, p.id, { ...p, answers });
    res.status(201).json({ post: publicPost(saved, req.user.id) });
  });

  router.post('/forum/posts/:id/answers/:aid/vote', async (req, res) => {
    const p = await postOr404(req, res);
    if (!p) return;
    const a = (p.answers || []).find((x) => x.id === req.params.aid);
    if (!a) return res.status(404).json({ error: 'not_found' });
    if (a.userId === req.user.id) return res.status(400).json({ error: 'own_answer', message: 'You cannot vote for your own answer.' });
    const votes = new Set(a.votes || []);
    if (votes.has(req.user.id)) votes.delete(req.user.id); else votes.add(req.user.id);
    const answers = p.answers.map((x) => (x.id === a.id ? { ...x, votes: [...votes] } : x));
    const saved = await store.putDoc(FORUM, p.id, { ...p, answers });
    res.json({ post: publicPost(saved, req.user.id) });
  });

  // A teacher marks the answer that is right (one per question; marking again moves it).
  router.post('/forum/posts/:id/answers/:aid/accept', async (req, res) => {
    if (!(await isTeacher(store, req.user))) return res.status(403).json({ error: 'forbidden', message: 'Only a teacher can mark an answer as correct.' });
    const p = await postOr404(req, res);
    if (!p) return;
    if (!(p.answers || []).some((x) => x.id === req.params.aid)) return res.status(404).json({ error: 'not_found' });
    const answers = p.answers.map((x) => ({ ...x, accepted: x.id === req.params.aid ? !x.accepted : false, acceptedBy: x.id === req.params.aid && !x.accepted ? req.user.name : null }));
    const saved = await store.putDoc(FORUM, p.id, { ...p, answers });
    res.json({ post: publicPost(saved, req.user.id) });
  });

  // Delete your own question (or any, as a teacher).
  router.delete('/forum/posts/:id', async (req, res) => {
    const p = await postOr404(req, res);
    if (!p) return;
    if (p.userId !== req.user.id && !(await isTeacher(store, req.user))) return res.status(403).json({ error: 'forbidden' });
    await store.deleteDoc(FORUM, p.id);
    res.json({ ok: true });
  });

  return router;
}
