import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { isRateLimited } from '../utils/rateLimiter.js';
import { sanitizeText } from '../utils/sanitize.js';
import { newId } from '../utils/ids.js';
import { getCourse, allReferencedCodes, allUpperCodes, documentCode } from '../path/catalog.js';
import { classDashboard, assignmentStatus, joinCode, MOCK_PASS_DEFAULT } from '../learn/classes.js';

const CLASSES = 'classes';
const MAX_MEMBERS = 200;
const DAY = 24 * 60 * 60 * 1000;

// Every first-year course a teacher can set work from, once per syllabus document.
function catalog() {
  const seen = new Set();
  const out = [];
  for (const code of [...allReferencedCodes(), ...allUpperCodes()]) {
    const c = getCourse(code);
    if (!c || seen.has(c.docCode)) continue;
    seen.add(c.docCode);
    const modules = c.modules.filter((m) => m.lessonAvailable).map((m) => ({ n: m.n, title: m.title }));
    if (modules.length) out.push({ code: c.docCode, title: c.title, semester: c.semester || 1, modules });
  }
  // Grouped by semester for the teacher's picker (first year shows as semester 1–2 courses).
  return out.sort((a, b) => (a.semester - b.semester) || a.title.localeCompare(b.title));
}

// Classes: a teacher creates one and shares its join code; students who join let the teacher see their
// Study Path progress and mock-test results, and get the teacher's assignments with deadlines.
export function classesRouter(store) {
  const router = Router();
  router.use(requireAuth(store));

  router.get('/', async (req, res) => {
    const all = await store.listDocs(CLASSES);
    const me = req.user.id;
    res.json({
      teaching: all.filter((c) => c.teacherId === me).map((c) => ({ id: c.id, name: c.name, code: c.code, members: c.members.length, assignments: c.assignments.length })),
      enrolled: all.filter((c) => c.members.some((m) => m.userId === me)).map((c) => ({
        id: c.id, name: c.name, teacherName: c.teacherName,
        upcoming: c.assignments.filter((a) => a.due > Date.now()).length
      }))
    });
  });

  router.get('/catalog', (req, res) => res.json({ courses: catalog() }));

  router.post('/', async (req, res) => {
    const name = sanitizeText(req.body?.name || '', 80);
    if (name.length < 3) return res.status(400).json({ error: 'name', message: 'Give the class a name, for example "CSE 1st sem — Section A".' });
    if (isRateLimited(`classes:create:${req.user.id}`, 5)) return res.status(429).json({ error: 'rate_limited' });
    const all = await store.listDocs(CLASSES);
    let code;
    do { code = joinCode(); } while (all.some((c) => c.code === code));
    const id = newId('cls');
    const saved = await store.putDoc(CLASSES, id, { name, code, teacherId: req.user.id, teacherName: req.user.name, members: [], assignments: [], createdAt: Date.now() });
    res.status(201).json({ class: { id: saved.id, name, code } });
  });

  router.post('/join', async (req, res) => {
    const code = String(req.body?.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (isRateLimited(`classes:join:${req.user.id}`, 10)) return res.status(429).json({ error: 'rate_limited' });
    const cls = (await store.listDocs(CLASSES)).find((c) => c.code === code);
    if (!cls) return res.status(404).json({ error: 'not_found', message: 'No class has that code. Check it with your teacher.' });
    if (cls.teacherId === req.user.id) return res.status(400).json({ error: 'own_class', message: 'You teach this class.' });
    if (!cls.members.some((m) => m.userId === req.user.id)) {
      if (cls.members.length >= MAX_MEMBERS) return res.status(409).json({ error: 'class_full' });
      await store.putDoc(CLASSES, cls.id, { ...cls, members: [...cls.members, { userId: req.user.id, name: req.user.name, joinedAt: Date.now() }] });
    }
    res.json({ ok: true, classId: cls.id, name: cls.name });
  });

  async function classOr404(req, res) {
    const cls = await store.getDoc(CLASSES, String(req.params.id));
    const role = cls?.teacherId === req.user.id ? 'teacher' : cls?.members.some((m) => m.userId === req.user.id) ? 'student' : null;
    if (!role) { res.status(404).json({ error: 'not_found' }); return {}; }
    return { cls, role };
  }

  router.get('/:id', async (req, res) => {
    const { cls, role } = await classOr404(req, res);
    if (!cls) return;
    const base = { id: cls.id, name: cls.name, teacherName: cls.teacherName, role };
    if (role === 'teacher') return res.json({ ...base, code: cls.code, ...(await classDashboard(store, cls)) });
    // A student sees only their own standing.
    const profile = await store.getPathProfile(req.user.id);
    const mockTests = (await store.listDocs('mockTests')).filter((t) => t.userId === req.user.id);
    const assignments = await Promise.all(cls.assignments.map(async (a) => ({ ...a, ...(await assignmentStatus(store, a, req.user.id, profile, mockTests)) })));
    res.json({ ...base, assignments: assignments.sort((a, b) => a.due - b.due) });
  });

  router.post('/:id/assignments', async (req, res) => {
    const { cls, role } = await classOr404(req, res);
    if (!cls) return;
    if (role !== 'teacher') return res.status(403).json({ error: 'forbidden' });
    const kind = req.body?.kind === 'mock' ? 'mock' : 'module';
    const code = String(req.body?.code || '');
    const course = /^[A-Za-z0-9]{5,12}$/.test(code) ? getCourse(code) : null;
    if (!course) return res.status(400).json({ error: 'course', message: 'Pick a course.' });
    const due = Number(req.body?.due);
    if (!Number.isFinite(due) || due < Date.now() - DAY || due > Date.now() + 365 * DAY) return res.status(400).json({ error: 'due', message: 'Pick a due date within the next year.' });
    let module = null, moduleTitle = null, title;
    if (kind === 'module') {
      const m = course.modules.find((x) => x.n === Number(req.body?.n) && x.lessonAvailable);
      if (!m) return res.status(400).json({ error: 'module', message: 'Pick a module that has lessons.' });
      module = m.n; moduleTitle = m.title;
      title = `Finish module ${m.n}: ${m.title}`;
    } else {
      title = `Mock test: ${course.title}`;
    }
    const minPercent = kind === 'mock' ? Math.min(100, Math.max(10, Math.round(Number(req.body?.minPercent) || MOCK_PASS_DEFAULT))) : null;
    const a = { id: newId('asg'), kind, courseCode: documentCode(code), courseTitle: course.title, module, moduleTitle, title, due, minPercent, createdAt: Date.now() };
    await store.putDoc(CLASSES, cls.id, { ...cls, assignments: [...cls.assignments, a].slice(-100) });
    res.status(201).json({ assignment: a });
  });

  router.delete('/:id/assignments/:aid', async (req, res) => {
    const { cls, role } = await classOr404(req, res);
    if (!cls) return;
    if (role !== 'teacher') return res.status(403).json({ error: 'forbidden' });
    await store.putDoc(CLASSES, cls.id, { ...cls, assignments: cls.assignments.filter((a) => a.id !== req.params.aid) });
    res.json({ ok: true });
  });

  // The teacher removes a student, or a student leaves.
  router.delete('/:id/members/:userId', async (req, res) => {
    const { cls, role } = await classOr404(req, res);
    if (!cls) return;
    if (role !== 'teacher' && req.params.userId !== req.user.id) return res.status(403).json({ error: 'forbidden' });
    await store.putDoc(CLASSES, cls.id, { ...cls, members: cls.members.filter((m) => m.userId !== req.params.userId) });
    res.json({ ok: true });
  });

  router.delete('/:id', async (req, res) => {
    const { cls, role } = await classOr404(req, res);
    if (!cls) return;
    if (role !== 'teacher') return res.status(403).json({ error: 'forbidden' });
    await store.deleteDoc(CLASSES, cls.id);
    res.json({ ok: true });
  });

  return router;
}
