import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import RichText from '../../components/RichText.jsx';
import PathLayout, { Notice, Loading } from './PathLayout.jsx';

// For teachers (platform super admins): read each AI-written lesson next to the official syllabus text,
// correct what is wrong, and mark it reviewed — or throw it away so it is written again. Students then see
// "Reviewed by …" instead of the draft notice. The server enforces the permission; this page only hides itself.
export default function PathReview() {
  const { user } = useAuth();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [openKey, setOpenKey] = useState(null);
  const [filter, setFilter] = useState('open'); // open | all

  function load() {
    api.pathReviewList().then((d) => setList(d.lessons)).catch((e) => setError(e.status === 403 ? 'Only platform administrators can review lessons.' : e.message));
  }
  useEffect(load, []);

  if (user?.platformRole !== 'super_admin') {
    return <PathLayout crumbs={[{ label: 'Review lessons' }]}><Notice tone="rose">Only platform administrators can review lessons.</Notice></PathLayout>;
  }

  const shown = (list || []).filter((l) => filter === 'all' || l.status !== 'reviewed' || l.reportCount > 0);

  return (
    <PathLayout crumbs={[{ label: 'Review lessons' }]} wide>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Review lessons</h1>
          <p className="mt-1 text-sm text-slate-400">Lessons are written by AI. Check them against the official syllabus, fix mistakes (especially worked numerical examples), then approve.</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-white/10 p-1 text-xs">
          {[['open', 'Needs review'], ['all', 'All']].map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)} className={`rounded px-3 py-1 ${filter === id ? 'bg-white/10 text-white' : 'text-slate-400'}`}>{label}</button>
          ))}
        </div>
      </div>

      {error && <div className="mt-4"><Notice tone="rose">{error}</Notice></div>}
      {!list && !error && <Loading />}
      {list && shown.length === 0 && <p className="mt-8 text-sm text-slate-500">Nothing to review yet. Lessons appear here after a student opens a module (or after running <code>scripts/pregenerate-path.mjs</code>).</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[22rem_1fr]">
        <ul className="space-y-2 lg:max-h-[75vh] lg:overflow-y-auto">
          {shown.map((l) => (
            <li key={l.key}>
              <button onClick={() => setOpenKey(l.key)}
                className={`w-full rounded-xl border p-3 text-left text-sm ${openKey === l.key ? 'border-indigo-400 bg-indigo-500/10' : 'border-white/10 bg-white/5 hover:bg-white/[0.07]'}`}>
                <div className="font-medium text-white">{l.courseTitle}</div>
                <div className="text-xs text-slate-400">Module {l.module} · {l.moduleTitle}</div>
                <div className="mt-0.5 text-xs text-slate-300">Lesson {l.unit}: {l.unitTitle} <span className="text-slate-500">({l.level})</span></div>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                  <span className={`rounded px-1.5 py-0.5 ${l.status === 'reviewed' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>{l.status === 'reviewed' ? 'reviewed' : 'draft'}</span>
                  {l.reportCount > 0 && <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-300">{l.reportCount} report{l.reportCount > 1 ? 's' : ''}</span>}
                  {!l.quizChecked && <span className="rounded bg-white/10 px-1.5 py-0.5 text-slate-400">quiz not AI-checked</span>}
                </div>
              </button>
            </li>
          ))}
        </ul>

        <div>
          {openKey ? <Detail key={openKey} lessonKey={openKey} onChanged={() => { load(); }} onGone={() => { setOpenKey(null); load(); }} /> : <p className="text-sm text-slate-500">Choose a lesson on the left.</p>}
        </div>
      </div>
      <p className="mt-8 text-xs text-slate-600"><Link to="/path" className="underline">Back to the study path</Link></p>
    </PathLayout>
  );
}

function Detail({ lessonKey, onChanged, onGone }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    api.pathReviewGet(lessonKey)
      .then((d) => { setData(d); setText(JSON.stringify(d.content, null, 2)); setNote(d.reviewNote || ''); })
      .catch((e) => setError(e.message));
  }, [lessonKey]);

  async function save(approve) {
    setBusy(true); setError(''); setMessage('');
    let content;
    try { content = JSON.parse(text); } catch { setError('The lesson text is not valid JSON — check commas and quotes.'); setBusy(false); return; }
    try {
      await api.pathReviewSave(lessonKey, { content, approve, note });
      setMessage(approve ? 'Saved and marked as reviewed.' : 'Saved as a draft.');
      const fresh = await api.pathReviewGet(lessonKey);
      setData(fresh); setText(JSON.stringify(fresh.content, null, 2));
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    if (!window.confirm('Throw this lesson away? It will be written again the next time someone opens the module.')) return;
    setBusy(true);
    try { await api.pathReviewRegenerate(lessonKey); onGone(); } catch (e) { setError(e.message); setBusy(false); }
  }

  if (error && !data) return <Notice tone="rose">{error}</Notice>;
  if (!data) return <Loading />;
  const c = data.content;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-white">{data.courseTitle} — module {data.module}</h2>
        <p className="text-sm text-slate-300">Lesson {data.unit}: {data.unitTitle} ({data.level})</p>
        <p className="text-xs text-slate-500">{data.moduleTitle} · written by {data.provider}{data.reviewedAt ? ` · reviewed by ${data.reviewerName}` : ''}</p>
      </div>

      {data.reports.length > 0 && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-rose-300">Reported by students</div>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-rose-100">{data.reports.map((r, i) => <li key={i}>{r.note}</li>)}</ul>
        </div>
      )}

      <details className="rounded-xl border border-white/10 bg-white/5 p-3" open>
        <summary className="cursor-pointer text-sm font-semibold text-white">Official syllabus text (what the lesson must stay within)</summary>
        <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-400">{data.syllabus}</p>
      </details>

      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <p className="text-sm text-slate-200">{c.overview}</p>
        {c.topics.map((t, i) => (
          <div key={i} className="mt-4">
            <h3 className="font-semibold text-white">{i + 1}. {t.title}</h3>
            <RichText text={t.explanation} />
            {t.example && <div className="mt-2 rounded-lg bg-black/20 p-3"><div className="text-[10px] uppercase tracking-wide text-slate-500">Example</div><RichText text={t.example} /></div>}
          </div>
        ))}
        {c.workedExamples?.length > 0 && <h3 className="mt-5 font-semibold text-white">Worked examples</h3>}
        {(c.workedExamples || []).map((w, i) => (
          <div key={`w${i}`} className="mt-2 rounded-lg bg-indigo-500/5 p-3">
            <div className="text-sm font-medium text-white">{w.title}</div>
            <RichText text={w.problem} />
            <div className="mt-1 text-[10px] uppercase tracking-wide text-slate-500">Solution</div>
            <RichText text={w.solution} />
          </div>
        ))}
        {c.commonMistakes?.length > 0 && (
          <>
            <h3 className="mt-5 font-semibold text-white">Common mistakes</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-300">{c.commonMistakes.map((m, i) => <li key={i}><RichText text={m} className="inline [&_p]:inline" /></li>)}</ul>
          </>
        )}
        {c.practice?.length > 0 && <h3 className="mt-5 font-semibold text-white">Practice problems (with solutions)</h3>}
        {(c.practice || []).map((p, i) => (
          <div key={`p${i}`} className="mt-2 rounded-lg bg-white/5 p-3 text-sm">
            <RichText text={`${i + 1}. ${p.problem}`} />
            <div className="text-xs text-slate-500">Hint: {p.hint}</div>
            <div className="mt-1 text-[10px] uppercase tracking-wide text-slate-500">Solution</div>
            <RichText text={p.solution} />
          </div>
        ))}
        {c.summary?.length > 0 && (
          <>
            <h3 className="mt-5 font-semibold text-white">Summary</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-300">{c.summary.map((m, i) => <li key={i}>{m}</li>)}</ul>
          </>
        )}
        <h3 className="mt-5 font-semibold text-white">Quiz (✔ = answer key)</h3>
        <ol className="mt-2 space-y-3">
          {c.quiz.map((q, i) => (
            <li key={i} className="text-sm">
              <RichText text={`${i + 1}. ${q.question}`} className="[&_p]:font-medium [&_p]:text-white" />
              <ul className="ml-4 mt-1 space-y-0.5">
                {q.options.map((o, j) => <li key={j} className={j === q.answerIndex ? 'text-emerald-300' : 'text-slate-400'}>{j === q.answerIndex ? '✔' : '○'} <RichText text={o} className="inline [&_p]:inline [&_p]:text-inherit" /></li>)}
              </ul>
              <p className="ml-4 mt-1 text-xs text-slate-500">Why: {q.why}</p>
            </li>
          ))}
        </ol>
      </div>

      <details className="rounded-xl border border-white/10 bg-white/5 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-white">Edit the lesson (text)</summary>
        <p className="mt-2 text-xs text-slate-500">
          Change the words inside the quotes. For the quiz, <code>answerIndex</code> is the position of the right option (0 = first). Maths goes between dollar signs, e.g. <code>$\\frac{'{a}{b}'}$</code> — inside this text every backslash is written twice.
        </p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} rows={22}
          className="mt-2 w-full rounded-lg border border-white/10 bg-black/30 p-3 font-mono text-xs text-slate-200 outline-none focus:border-indigo-400" />
      </details>

      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Optional note about what you changed"
        className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-600 outline-none focus:border-indigo-400" />

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => save(true)} disabled={busy} className="rounded-lg bg-emerald-500/90 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50">Save and mark as reviewed</button>
        <button onClick={() => save(false)} disabled={busy} className="rounded-lg bg-white/10 px-4 py-2 text-sm text-slate-200 hover:bg-white/20 disabled:opacity-50">Save as draft</button>
        <button onClick={regenerate} disabled={busy} className="rounded-lg border border-rose-400/30 px-4 py-2 text-sm text-rose-200 hover:bg-rose-500/10 disabled:opacity-50">Throw away and rewrite</button>
        {message && <span className="text-sm text-emerald-300">{message}</span>}
        {error && <span className="text-sm text-rose-300">{error}</span>}
      </div>
    </div>
  );
}
