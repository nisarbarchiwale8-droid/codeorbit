import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import PathLayout, { Notice, Loading } from './PathLayout.jsx';

export const LEVELS = {
  foundation: { label: 'Foundation', blurb: 'Background the syllabus assumes — start here if any of it is new to you.', badge: 'bg-sky-500/20 text-sky-300' },
  core: { label: 'Core', blurb: 'The official VTU syllabus for this module, taught completely.', badge: 'bg-emerald-500/20 text-emerald-300' },
  advanced: { label: 'Advanced', blurb: 'Beyond the syllabus: harder problems, applications, GATE and placement style questions. Optional.', badge: 'bg-fuchsia-500/20 text-fuchsia-300' }
};

export const LESSON_ERRORS = {
  no_syllabus_text: 'VTU\'s file for this module has no readable syllabus text, so lessons cannot be written from it.',
  rate_limited: 'The AI that writes lessons is busy right now. Wait a minute and try again.',
  not_configured: 'The AI that writes lessons is not set up on this server.',
  bad_lesson: 'The AI could not write a complete lesson this time. Try again in a moment.',
  too_short: 'The AI could not write a full-length lesson this time. Try again in a moment.',
  bad_outline: 'The AI could not plan this module this time. Try again in a moment.'
};

// A module is taught as a plan of lessons: foundations first, then the syllabus itself, then optional advanced
// lessons. This page is that plan with the student's progress; each lesson opens a full chapter.
export default function PathModule() {
  const { code, n } = useParams();
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [course, setCourse] = useState(null);
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    setState({ loading: true, error: '', data: null });
    window.scrollTo?.(0, 0);
    api.pathModule(code, n)
      .then((data) => { if (mine === seq.current) setState({ loading: false, error: '', data }); })
      .catch((err) => { if (mine === seq.current) setState({ loading: false, error: LESSON_ERRORS[err.code] || err.message, data: null }); });
  }, [code, n]);

  useEffect(() => { api.pathCourse(code).then((d) => setCourse(d.course)).catch(() => {}); }, [code]);

  const courseTitle = course?.title || state.data?.module.courseTitle || code;
  const crumbs = [{ label: courseTitle, to: `/path/${code}` }, { label: `Module ${n}` }];

  if (state.loading) {
    return (
      <PathLayout crumbs={crumbs}>
        <Loading>Planning this module… the first time anyone opens it, the AI works out the lessons needed to teach it from the basics. This can take a minute.</Loading>
      </PathLayout>
    );
  }
  if (state.error) {
    return (
      <PathLayout crumbs={crumbs}>
        <Notice tone="rose">{state.error}</Notice>
        <Link to={`/path/${code}`} className="mt-4 inline-block text-sm text-indigo-300 hover:text-indigo-200">← Back to the course</Link>
      </PathLayout>
    );
  }

  const { module: mod, units, summary, practice } = state.data;
  const percent = summary?.requiredTotal ? Math.round((summary.requiredPassed / summary.requiredTotal) * 100) : 0;
  const next = units.find((u) => u.level !== 'advanced' && !u.passed) || null;

  return (
    <PathLayout crumbs={crumbs}>
      <div className="text-xs text-slate-500">Module {mod.n}{mod.hours ? ` · ${mod.hours} hours of teaching in the syllabus` : ''}</div>
      <h1 className="mt-1 text-2xl font-bold text-white">{mod.title}</h1>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-300">{summary.passed ? '🎉 Module passed' : 'Lessons passed'}</span>
          <span className="text-slate-400">{summary.requiredPassed} / {summary.requiredTotal} required · {summary.unitsTotal} lessons in all</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${percent}%` }} />
        </div>
        {next ? (
          <Link to={`/path/${code}/${n}/${next.u}`} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium hover:bg-indigo-400">
            {summary.requiredPassed === 0 ? 'Start' : 'Continue'}: lesson {next.u} — {next.title} →
          </Link>
        ) : (
          <p className="mt-3 text-sm text-emerald-300">Every required lesson is passed. The advanced lessons below are optional.</p>
        )}
      </div>

      <p className="mt-4 text-sm leading-relaxed text-slate-400">
        This module is taught as a course of its own: study the lessons in order. Each one explains the idea from the basics, works through examples, lists the
        mistakes students make, gives you problems to try, and ends with a short quiz. Ask the AI whenever you are stuck.
      </p>

      {practice && <Practice code={code} n={mod.n} practice={practice} />}

      {Object.entries(LEVELS).map(([level, meta]) => {
        const group = units.filter((u) => u.level === level);
        if (group.length === 0) return null;
        return (
          <section key={level} className="mt-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${meta.badge}`}>{meta.label}</span>
              <span className="text-xs text-slate-500">{meta.blurb}</span>
            </div>
            <ol className="mt-3 divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/5">
              {group.map((u) => (
                <li key={u.u}>
                  <Link to={`/path/${code}/${n}/${u.u}`} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-white/5">
                    <span className="flex min-w-0 items-start gap-3">
                      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${u.passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-300'}`}>
                        {u.passed ? '✓' : u.u}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-white">{u.title}</span>
                        {u.goal && <span className="mt-0.5 block text-xs text-slate-400">{u.goal}</span>}
                        {u.covers.length > 0 && <span className="mt-1 block text-[11px] text-slate-600">Covers: {u.covers.join(' · ')}</span>}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1 text-[11px]">
                      {u.passed
                        ? <span className="text-emerald-300">passed · best {u.bestScore}/{u.total}</span>
                        : <span className="text-slate-500">{u.written ? 'ready' : 'written when you open it'}</span>}
                      {u.reviewed && <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">teacher-reviewed</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        );
      })}

      <details className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-white">The official syllabus text for this module</summary>
        <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-400">{mod.syllabus}</p>
      </details>
    </PathLayout>
  );
}

// ---- graded coding practice (Learning Mode) -----------------------------------

function Practice({ code, n, practice }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function open() {
    setBusy(true); setError('');
    try {
      const { roomId } = await api.pathPractice(code);
      const firstOpen = practice.chapters.find((c) => !c.mastered) || practice.chapters[0];
      const back = encodeURIComponent(`/path/${code}/${n}`);
      navigate(`/room/${roomId}?learn=1&chapter=${encodeURIComponent(firstOpen.id)}&back=${back}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-emerald-400/20 bg-emerald-500/5 p-5">
      <h2 className="text-lg font-semibold text-white">Practise in {practice.languageLabel}</h2>
      <p className="mt-1 text-sm text-slate-400">
        Real code, run and checked against hidden tests. To move on you also explain your own code, and the AI tutor only gives hints — never the answer.
      </p>
      <ul className="mt-3 space-y-1 text-sm">
        {practice.chapters.map((c) => (
          <li key={c.id} className="flex items-center gap-2 text-slate-300">
            <span>{c.mastered ? '✅' : '○'}</span>{c.title}<span className="text-xs text-slate-500">· {c.tasks} tasks</span>
          </li>
        ))}
      </ul>
      <button onClick={open} disabled={busy} className="mt-4 rounded-lg bg-emerald-500/90 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50">
        {busy ? 'Opening…' : '▶ Start coding practice'}
      </button>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
    </section>
  );
}
