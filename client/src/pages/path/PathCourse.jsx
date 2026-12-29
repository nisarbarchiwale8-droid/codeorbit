import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import PathLayout, { Notice, Loading } from './PathLayout.jsx';

// One course: the official facts straight from VTU's syllabus, then its modules
// (each opens an AI-written lesson), the lab programs and the prescribed books.
export default function PathCourse() {
  const { code } = useParams();
  const [state, setState] = useState({ loading: true, error: '', course: null });

  useEffect(() => {
    setState({ loading: true, error: '', course: null });
    api.pathCourse(code)
      .then((d) => setState({ loading: false, error: '', course: d.course }))
      .catch((err) => setState({ loading: false, error: err.status === 404 ? 'This course is not in the first-year syllabus.' : err.message, course: null }));
  }, [code]);

  if (state.loading) return <PathLayout><Loading /></PathLayout>;
  if (state.error) return <PathLayout><Notice tone="rose">{state.error}</Notice></PathLayout>;
  const c = state.course;
  const passed = c.modules.filter((m) => m.passed).length;

  return (
    <PathLayout crumbs={[{ label: c.title }]}>
      <h1 className="text-2xl font-bold text-white">{c.title}</h1>
      <p className="mt-1 text-sm text-slate-400">
        {c.code}{c.semester ? ` · semester ${c.semester}` : ''}{c.credits ? ` · ${c.credits} credits` : ''}{c.type ? ` · ${c.type}` : ''}
        {c.cie ? ` · CIE ${c.cie} + SEE ${c.see} marks` : ''}{c.examHours ? ` · ${c.examHours} hour exam` : ''}
      </p>

      {c.notice && <div className="mt-4"><Notice>{c.notice}</Notice></div>}

      <div className="mt-5 flex flex-wrap gap-2">
        <Link to={`/learn/mock/${code}`} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5">🧪 Mock test</Link>
        {c.labPrograms.length > 0 && <Link to={`/learn/labs/${code}`} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5">🧑‍🔬 Lab programs &amp; viva</Link>}
        {c.modules.some((m) => m.lessonAvailable) && <Link to={`/learn/long/${code}/${c.modules.find((m) => m.lessonAvailable).n}`} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5">✍️ Long answers &amp; previous-year questions</Link>}
        <Link to="/learn/revision" className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5">🔁 Revision cards</Link>
      </div>

      {c.modules.length > 0 && (
        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Modules</h2>
            <span className="text-xs text-slate-500">{passed} of {c.modules.length} passed</span>
          </div>
          <div className="mt-3 divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/5">
            {c.modules.map((m) => {
              const inner = (
                <>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${m.passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-300'}`}>
                      {m.passed ? '✓' : m.n}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-white">{m.title}</span>
                      <span className="block text-[11px] text-slate-500">
                        {m.hours ? `${m.hours} hours` : ''}
                        {m.hasPractice ? `${m.hours ? ' · ' : ''}coding practice` : ''}
                        {!m.lessonAvailable ? `${m.hours || m.hasPractice ? ' · ' : ''}no readable syllabus text` : ''}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-500">
                    {m.lessonAvailable ? (m.lessons ? `${m.lessons.requiredPassed}/${m.lessons.requiredTotal} lessons${m.passed ? ' ✓' : ''}` : 'Start →') : '—'}
                  </span>
                </>
              );
              return m.lessonAvailable
                ? <Link key={m.n} to={`/path/${code}/${m.n}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/5">{inner}</Link>
                : <div key={m.n} className="flex items-center justify-between gap-3 px-4 py-3 opacity-60">{inner}</div>;
            })}
          </div>
        </section>
      )}

      {c.outcomes.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">By the end of this course you can…</h2>
          <ol className="mt-3 space-y-1.5 text-sm text-slate-300">
            {c.outcomes.map((o, i) => <li key={i} className="flex gap-2"><span className="text-slate-500">CO{i + 1}</span><span>{o}</span></li>)}
          </ol>
        </section>
      )}

      {c.labPrograms.length > 0 && (
        <details className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-white">Lab programs ({c.labPrograms.length})</summary>
          {c.labGroups && (
            <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">
              {Object.entries(c.labGroups).map(([k, v]) => <li key={k}>{k}: {v}</li>)}
            </ul>
          )}
          <ol className="mt-3 space-y-2 text-sm text-slate-300">
            {c.labPrograms.map((p, i) => <li key={i} className="flex gap-2"><span className="w-6 shrink-0 text-slate-500">{i + 1}.</span><span>{p}</span></li>)}
          </ol>
        </details>
      )}

      {c.practical && (
        <details className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-white">Practical component (as printed by VTU)</summary>
          <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap text-xs leading-relaxed text-slate-300">{c.practical}</pre>
        </details>
      )}

      {c.textbooks.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Prescribed books</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-400">
            {c.textbooks.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
          <p className="mt-2 text-[11px] text-slate-600">CodeOrbit's lessons are written in original words — for full detail, read these books.</p>
        </section>
      )}

      <p className="mt-10 text-[11px] text-slate-600">
        Source: VTU's official syllabus{c.source?.url ? <> — <a href={c.source.url} target="_blank" rel="noreferrer" className="underline hover:text-slate-400">{c.source.file}</a></> : ''}.
      </p>
    </PathLayout>
  );
}
