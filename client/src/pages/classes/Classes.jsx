import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import PathLayout, { Notice, Loading } from '../path/PathLayout.jsx';

const ROOT = { to: '/classes', label: 'Classes' };
const input = 'rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-indigo-400';
const primary = 'rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium hover:bg-indigo-400 disabled:opacity-40';
const dateText = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export default function ClassesHome() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => api.classesList().then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function create(e) {
    e.preventDefault(); setBusy('create'); setError('');
    try { const r = await api.classCreate(name); navigate(`/classes/${r.class.id}`); } catch (x) { setError(x.message); setBusy(''); }
  }
  async function join(e) {
    e.preventDefault(); setBusy('join'); setError('');
    try { const r = await api.classJoin(code); navigate(`/classes/${r.classId}`); } catch (x) { setError(x.message); setBusy(''); }
  }

  if (!data && !error) return <PathLayout root={ROOT}><Loading /></PathLayout>;
  return (
    <PathLayout root={ROOT}>
      <h1 className="text-2xl font-bold text-white">Classes</h1>
      <p className="mt-1 text-sm text-slate-400">Teachers set work and follow progress; students see what is due.</p>
      {error && <div className="mt-4"><Notice tone="rose">{error}</Notice></div>}

      {data?.enrolled.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Classes you're in</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {data.enrolled.map((c) => (
              <Link key={c.id} to={`/classes/${c.id}`} className="rounded-2xl border border-white/10 bg-white/5 p-4 hover:bg-white/[0.07]">
                <div className="font-semibold text-white">{c.name}</div>
                <div className="mt-1 text-xs text-slate-400">Teacher: {c.teacherName} · {c.upcoming} upcoming</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {data?.teaching.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Classes you teach</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {data.teaching.map((c) => (
              <Link key={c.id} to={`/classes/${c.id}`} className="rounded-2xl border border-indigo-400/20 bg-indigo-500/10 p-4 hover:bg-indigo-500/15">
                <div className="font-semibold text-white">{c.name}</div>
                <div className="mt-1 text-xs text-slate-400">Code {c.code} · {c.members} students · {c.assignments} assignments</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <form onSubmit={join} className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="font-semibold text-white">Join a class</h2>
          <p className="mt-1 text-xs text-slate-400">Your teacher will be able to see your Study Path progress and mock-test scores. You can leave any time.</p>
          <div className="mt-3 flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Class code" maxLength={8} className={`${input} flex-1 font-mono tracking-widest`} />
            <button disabled={code.length < 6 || busy === 'join'} className={primary}>Join</button>
          </div>
        </form>
        <form onSubmit={create} className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="font-semibold text-white">Create a class</h2>
          <p className="mt-1 text-xs text-slate-400">For teachers: share the code with your students.</p>
          <div className="mt-3 flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. CSE 1st sem — Section A" className={`${input} flex-1`} />
            <button disabled={name.trim().length < 3 || busy === 'create'} className={primary}>Create</button>
          </div>
        </form>
      </div>
    </PathLayout>
  );
}

const STATUS = {
  done: ['✓', 'bg-emerald-500/20 text-emerald-200'],
  started: ['◐', 'bg-amber-500/15 text-amber-200'],
  not_started: ['○', 'bg-white/5 text-slate-400']
};

function Chip({ s }) {
  const [icon, cls] = STATUS[s.status];
  return <span title={s.detail} className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] ${s.overdue ? 'bg-rose-500/20 text-rose-200' : cls}`}>{icon} {s.detail}{s.overdue ? ' · late' : ''}</span>;
}

export function ClassPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api.classGet(id).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <PathLayout root={ROOT}><Notice tone="rose">{error}</Notice></PathLayout>;
  if (!data) return <PathLayout root={ROOT}><Loading /></PathLayout>;

  if (data.role === 'student') {
    return (
      <PathLayout root={ROOT} crumbs={[{ label: data.name }]}>
        <h1 className="text-2xl font-bold text-white">{data.name}</h1>
        <p className="mt-1 text-sm text-slate-400">Teacher: {data.teacherName}</p>
        <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Your assignments</h2>
        {data.assignments.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing set yet.</p> : (
          <ul className="mt-3 space-y-2">
            {data.assignments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                <div>
                  <div className="text-sm text-white">{a.title}</div>
                  <div className="text-[11px] text-slate-400">{a.courseTitle} · due {dateText(a.due)}{a.kind === 'mock' ? ` · needs ${a.minPercent}%` : ''}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Chip s={a} />
                  {a.status !== 'done' && (
                    <Link to={a.kind === 'mock' ? `/learn/mock/${a.courseCode}` : `/path/${a.courseCode}/${a.module}`} className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium hover:bg-indigo-400">Do it →</Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <LeaveButton id={id} onLeft={() => navigate('/classes')} />
      </PathLayout>
    );
  }

  return <TeacherView data={data} reload={load} onDeleted={() => navigate('/classes')} />;
}

function LeaveButton({ id, onLeft }) {
  const { user } = useAuth();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState('');
  async function leave() {
    try {
      await api.classRemoveMember(id, user.id);
      onLeft();
    } catch (e) { setError(e.message); }
  }
  return (
    <div className="mt-10 text-sm">
      {sure
        ? <span className="text-slate-300">Leave this class? Your teacher will stop seeing your progress. <button onClick={leave} className="ml-2 text-rose-300 hover:text-rose-200">Leave</button> <button onClick={() => setSure(false)} className="ml-2 text-slate-400">Cancel</button></span>
        : <button onClick={() => setSure(true)} className="text-slate-500 hover:text-rose-300">Leave class</button>}
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
    </div>
  );
}

function TeacherView({ data, reload, onDeleted }) {
  const [catalog, setCatalog] = useState(null);
  const [form, setForm] = useState({ kind: 'module', code: '', n: '', due: '', minPercent: 60 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => { api.classCatalog().then((d) => setCatalog(d.courses)).catch(() => setCatalog([])); }, []);
  const course = catalog?.find((c) => c.code === form.code);

  async function assign(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const due = new Date(`${form.due}T23:59:00`).getTime();
      await api.classAssign(data.id, { kind: form.kind, code: form.code, n: Number(form.n), due, minPercent: Number(form.minPercent) });
      setForm({ ...form, n: '', due: '' });
      await reload();
    } catch (x) { setError(x.message); } finally { setBusy(false); }
  }

  return (
    <PathLayout root={ROOT} crumbs={[{ label: data.name }]} wide>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">{data.name}</h1>
          <p className="mt-1 text-sm text-slate-400">{data.members.length} student{data.members.length === 1 ? '' : 's'} · you teach this class</p>
        </div>
        <button onClick={() => { navigator.clipboard?.writeText(data.code); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 px-4 py-2 text-left">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">Join code {copied ? '· copied' : '· click to copy'}</div>
          <div className="font-mono text-2xl font-bold tracking-[0.3em] text-white">{data.code}</div>
        </button>
      </div>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Assignments</h2>
        {data.assignments.length === 0 ? <p className="mt-2 text-sm text-slate-500">None yet — set the first one below.</p> : (
          <ul className="mt-3 space-y-2">
            {data.assignments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                <div>
                  <div className="text-sm text-white">{a.title}</div>
                  <div className="text-[11px] text-slate-400">{a.courseTitle} · due {dateText(a.due)}{a.kind === 'mock' ? ` · pass mark ${a.minPercent}%` : ''}</div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-32">
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${a.total ? (a.done / a.total) * 100 : 0}%` }} /></div>
                    <div className="mt-0.5 text-right text-[10px] text-slate-400">{a.done}/{a.total} done</div>
                  </div>
                  <button onClick={async () => { await api.classUnassign(data.id, a.id); reload(); }} className="text-xs text-slate-500 hover:text-rose-300">Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={assign} className="mt-4 flex flex-wrap items-end gap-2 rounded-2xl border border-white/10 bg-white/5 p-4">
          <label className="text-xs text-slate-400">Type<br />
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={`${input} mt-1 bg-slate-900`}>
              <option value="module">Finish a module</option>
              <option value="mock">Take a mock test</option>
            </select>
          </label>
          <label className="text-xs text-slate-400">Course<br />
            <select value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value, n: '' })} className={`${input} mt-1 max-w-[16rem] bg-slate-900`}>
              <option value="">Choose…</option>
              {catalog?.map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}
            </select>
          </label>
          {form.kind === 'module' && (
            <label className="text-xs text-slate-400">Module<br />
              <select value={form.n} onChange={(e) => setForm({ ...form, n: e.target.value })} disabled={!course} className={`${input} mt-1 max-w-[14rem] bg-slate-900`}>
                <option value="">Choose…</option>
                {course?.modules.map((m) => <option key={m.n} value={m.n}>{m.n}. {m.title}</option>)}
              </select>
            </label>
          )}
          {form.kind === 'mock' && (
            <label className="text-xs text-slate-400">Pass mark %<br />
              <input type="number" min={10} max={100} value={form.minPercent} onChange={(e) => setForm({ ...form, minPercent: e.target.value })} className={`${input} mt-1 w-24`} />
            </label>
          )}
          <label className="text-xs text-slate-400">Due<br />
            <input type="date" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} className={`${input} mt-1 bg-slate-900`} />
          </label>
          <button disabled={busy || !form.code || !form.due || (form.kind === 'module' && !form.n)} className={primary}>Set assignment</button>
          {error && <p className="w-full text-xs text-rose-300">{error}</p>}
        </form>
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Students</h2>
        {data.members.length === 0 ? <p className="mt-2 text-sm text-slate-500">No one has joined yet. Share the code {data.code}.</p> : (
          <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/5 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2">Student</th><th className="px-3 py-2">Lessons passed</th><th className="px-3 py-2">Avg quiz</th><th className="px-3 py-2">Last active</th>
                  {data.assignments.map((a) => <th key={a.id} className="max-w-[10rem] px-3 py-2" title={a.title}>{a.kind === 'mock' ? 'Mock' : `M${a.module}`} · {dateText(a.due)}</th>)}
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.userId} className="border-t border-white/5">
                    <td className="px-4 py-2 text-white">{m.name}</td>
                    <td className="px-3 py-2 text-slate-300">{m.lessonsPassed}</td>
                    <td className="px-3 py-2 text-slate-300">{m.averagePercent === null ? '—' : `${m.averagePercent}%`}</td>
                    <td className="px-3 py-2 text-slate-400">{m.lastActive ? dateText(m.lastActive) : '—'}</td>
                    {data.assignments.map((a) => <td key={a.id} className="px-3 py-2"><Chip s={m.assignments[a.id]} /></td>)}
                    <td className="px-3 py-2"><button onClick={async () => { await api.classRemoveMember(data.id, m.userId); reload(); }} className="text-[11px] text-slate-500 hover:text-rose-300">Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Lessons the class finds hardest</h2>
        {data.weakLessons.length === 0 ? <p className="mt-2 text-sm text-slate-500">Shows up once students start taking lesson quizzes.</p> : (
          <ul className="mt-3 space-y-2">
            {data.weakLessons.map((w) => (
              <li key={w.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm">
                <Link to={`/path/${w.code}/${w.module}/${w.unit}`} className="text-white hover:text-indigo-200">{w.title}</Link>
                <span className="text-xs text-slate-400">average {w.averagePercent}% · {w.students} tried · {w.notPassed} not passed yet</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <DeleteClass id={data.id} onDeleted={onDeleted} />
    </PathLayout>
  );
}

function DeleteClass({ id, onDeleted }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="mt-12 text-sm">
      {sure
        ? <span className="text-slate-300">Delete this class and its assignments? Students keep their own progress. <button onClick={async () => { await api.classDelete(id); onDeleted(); }} className="ml-2 text-rose-300">Delete</button> <button onClick={() => setSure(false)} className="ml-2 text-slate-400">Cancel</button></span>
        : <button onClick={() => setSure(true)} className="text-slate-500 hover:text-rose-300">Delete class</button>}
    </div>
  );
}
