import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import PathLayout, { Notice, Loading } from '../path/PathLayout.jsx';
import { Inline } from '../../components/RichText.jsx';

const ROOT = { to: '/learn', label: 'Practice' };
const Frame = (props) => <PathLayout root={ROOT} {...props} />;
const btn = 'rounded-lg px-3 py-1.5 text-xs font-medium';
const primary = `${btn} bg-indigo-500 text-white hover:bg-indigo-400 disabled:opacity-40`;
const ghost = `${btn} border border-white/10 text-slate-300 hover:bg-white/5 disabled:opacity-40`;

function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: '' });
  const load = useCallback(() => fn().then((data) => setState({ data, error: '' })).catch((e) => setState({ data: null, error: e.message })), deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return [state.data, state.error, load];
}

// ---- hub ------------------------------------------------------------------------------------------

export function LearnHub() {
  const [courses, error] = useLoad(() => api.learnCourses(), []);
  const [rev] = useLoad(() => api.revision(), []);
  const [hist] = useLoad(() => api.mockHistory(), []);

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!courses) return <Frame><Loading>Loading your practice tools…</Loading></Frame>;

  return (
    <Frame wide>
      <h1 className="text-2xl font-bold text-white">Practice</h1>
      <p className="mt-1 text-sm text-slate-400">Mock tests, revision, lab programs, viva and long-answer practice for your courses.</p>

      <div className="mt-2 text-sm"><Link to="/classes" className="text-indigo-300 hover:text-indigo-200">👩‍🏫 Your classes and assignments →</Link></div>
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <Link to="/learn/revision" className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-5 hover:border-amber-300/50">
          <div className="text-lg font-semibold text-white">🔁 Revision cards</div>
          <p className="mt-1 text-sm text-slate-300">
            {rev ? (rev.stats.total ? `${rev.stats.due} due now · ${rev.stats.learned} of ${rev.stats.total} learned` : 'Pass a lesson to get cards') : '…'}
          </p>
          <p className="mt-2 text-[11px] text-slate-400">Short reviews spaced out over days, so you don't forget before the exam.</p>
        </Link>
        <Link to="/learn/visualize" className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-5 hover:border-sky-300/50">
          <div className="text-lg font-semibold text-white">🎬 Visualiser</div>
          <p className="mt-1 text-sm text-slate-300">Watch sorting, searching, stacks, queues and trees work step by step.</p>
        </Link>
        <Link to="/career" className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-5 hover:border-emerald-300/50">
          <div className="text-lg font-semibold text-white">🧭 Career guide</div>
          <p className="mt-1 text-sm text-slate-300">Your track, the electives that fit it and the skills you still need.</p>
        </Link>
      </div>

      {!courses.courses ? (
        <div className="mt-8"><Notice tone="indigo">Set up your <Link to="/path" className="underline">Study Path</Link> first, so practice can follow your own courses.</Notice></div>
      ) : (
        <>
          <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-slate-500">Your courses</h2>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {courses.courses.filter((c) => c.available || c.labs).map((c) => (
              <div key={c.code} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <div className="text-sm font-semibold text-white">{c.title}</div>
                <div className="text-[11px] text-slate-500">{c.code} · semester {c.sem}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to={`/learn/mock/${c.code}`} className={ghost}>🧪 Mock test{c.mockQuestions ? ` · ${c.mockQuestions} q` : ''}</Link>
                  {c.labs > 0 && <Link to={`/learn/labs/${c.code}`} className={ghost}>🧑‍🔬 Lab programs · {c.labs}</Link>}
                  {c.available && <Link to={`/learn/long/${c.code}/1`} className={ghost}>✍️ Long answers &amp; PYQs</Link>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {hist?.tests?.length > 0 && (
        <>
          <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-slate-500">Recent mock tests</h2>
          <div className="mt-3 overflow-hidden rounded-2xl border border-white/10">
            {hist.tests.slice(0, 6).map((t) => (
              <div key={t.id} className="flex items-center justify-between border-b border-white/5 px-4 py-2.5 text-sm last:border-0">
                <span className="text-slate-200">{t.courseTitle}</span>
                <span className="text-slate-400">{new Date(t.startedAt).toLocaleDateString()} · <span className={t.percent >= 70 ? 'text-emerald-300' : 'text-amber-300'}>{t.score}/{t.total} ({t.percent}%)</span></span>
              </div>
            ))}
          </div>
        </>
      )}
    </Frame>
  );
}

// ---- mock test --------------------------------------------------------------------------------------

export function MockTestPage() {
  const { code } = useParams();
  const [info, error] = useLoad(() => api.mockInfo(code), [code]);
  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [now, setNow] = useState(Date.now());
  const submitted = useRef(false);

  const endsAt = test ? test.startedAt + test.durationMs : 0;
  const left = Math.max(0, endsAt - now);

  const submit = useCallback(async () => {
    if (submitted.current || !test) return;
    submitted.current = true;
    setBusy(true); setErr('');
    try {
      setResult(await api.mockSubmit(test.testId, answers));
    } catch (e) {
      submitted.current = false;
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }, [test, answers]);

  useEffect(() => {
    if (!test || result) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [test, result]);
  useEffect(() => { if (test && !result && left === 0) submit(); }, [left, test, result, submit]);

  async function start() {
    setBusy(true); setErr('');
    try {
      const t = await api.mockStart(code);
      setTest(t); setAnswers(t.questions.map(() => null)); setNow(Date.now());
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!info) return <Frame><Loading /></Frame>;
  const crumbs = [{ label: info.course.title }, { label: 'Mock test' }];

  if (result) {
    const byQ = new Map(test.questions.map((q) => [q.i, q]));
    return (
      <Frame crumbs={crumbs}>
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
          <div className="text-sm text-slate-400">Your score</div>
          <div className={`mt-1 text-5xl font-extrabold ${result.percent >= 70 ? 'text-emerald-300' : result.percent >= 40 ? 'text-amber-300' : 'text-rose-300'}`}>{result.score}/{result.total}</div>
          <div className="mt-1 text-sm text-slate-300">{result.percent}% · {Math.round(result.timeTakenMs / 60000)} min{result.late ? ' · submitted after time' : ''}</div>
        </div>
        <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">By module</h2>
        <div className="mt-2 space-y-2">
          {result.byModule.map((m) => (
            <div key={m.module} className="flex items-center gap-3 text-sm">
              <span className="w-20 text-slate-400">Module {m.module}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-indigo-400" style={{ width: `${(m.score / m.total) * 100}%` }} /></div>
              <span className="w-12 text-right text-slate-300">{m.score}/{m.total}</span>
            </div>
          ))}
        </div>
        <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Questions</h2>
        <ul className="mt-2 space-y-3">
          {result.rows.map((r) => {
            const q = byQ.get(r.i);
            return (
              <li key={r.i} className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
                <div className="flex gap-2">
                  <span>{r.status === 'correct' ? '✅' : r.status === 'changed' ? '⚪' : '❌'}</span>
                  <span className="text-white"><Inline text={q?.question || ''} /></span>
                </div>
                {r.status === 'changed' && <p className="mt-1 text-xs text-slate-400">This question changed after the test started and was not counted.</p>}
                {r.answerIndex !== undefined && r.status !== 'correct' && <p className="mt-2 text-xs text-emerald-300">Answer: <Inline text={q?.options[r.answerIndex] || ''} /></p>}
                {r.why && <p className="mt-1 text-xs text-slate-400"><Inline text={r.why} /></p>}
                {r.revisit && (
                  <p className="mt-2 text-xs text-slate-400">
                    {r.answerIndex === undefined && 'The answer stays hidden until you pass this lesson. '}
                    <Link to={`/path/${code}/${r.revisit.module}/${r.revisit.unit}`} className="text-indigo-300 hover:text-indigo-200">Revisit “{r.revisit.title}” →</Link>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex gap-2">
          <button onClick={() => { submitted.current = false; setResult(null); setTest(null); }} className={primary}>Take another test</button>
          <Link to="/learn" className={ghost}>Back to practice</Link>
        </div>
      </Frame>
    );
  }

  if (test) {
    const mm = String(Math.floor(left / 60000)).padStart(2, '0');
    const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
    const answered = answers.filter((a) => a !== null).length;
    const modules = [...new Set(test.questions.map((q) => q.module))];
    return (
      <Frame crumbs={crumbs}>
        <div className="sticky top-0 z-10 -mx-4 mb-4 flex items-center justify-between border-b border-white/10 bg-slate-950/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <span className="text-sm text-slate-300">{answered}/{test.questions.length} answered</span>
          <span className={`font-mono text-lg font-bold ${left < 120000 ? 'text-rose-300' : 'text-white'}`}>⏱ {mm}:{ss}</span>
          <button onClick={submit} disabled={busy} className={primary}>{busy ? 'Submitting…' : 'Submit'}</button>
        </div>
        {modules.map((m) => (
          <section key={m} className="mb-8">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Module {m}</h2>
            {test.questions.filter((q) => q.module === m).map((q) => (
              <div key={q.i} className="mt-3 rounded-xl border border-white/10 bg-white/5 p-4">
                <div className="text-sm text-white"><span className="text-slate-500">Q{q.i + 1}.</span> <Inline text={q.question} /></div>
                <div className="mt-3 grid gap-2">
                  {q.options.map((o, k) => (
                    <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${answers[q.i] === k ? 'border-indigo-400 bg-indigo-500/15 text-white' : 'border-white/10 text-slate-300 hover:bg-white/5'}`}>
                      <input type="radio" name={`q${q.i}`} checked={answers[q.i] === k} onChange={() => setAnswers((a) => a.map((x, j) => (j === q.i ? k : x)))} className="mt-1" />
                      <span><Inline text={o} /></span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ))}
        {err && <Notice tone="rose">{err}</Notice>}
      </Frame>
    );
  }

  const canStart = info.total >= info.minQuestions;
  return (
    <Frame crumbs={crumbs}>
      <h1 className="text-2xl font-bold text-white">Mock test · {info.course.title}</h1>
      <p className="mt-1 text-sm text-slate-400">
        Timed, module by module, marked by the server. Questions come from the quizzes of lessons that already exist in this course.
      </p>
      <div className="mt-6 overflow-hidden rounded-2xl border border-white/10">
        {info.modules.map((m) => (
          <div key={m.module} className="flex items-center justify-between border-b border-white/5 px-4 py-2.5 text-sm last:border-0">
            <span className="text-slate-200">Module {m.module}: {m.title}</span>
            <span className={m.questions ? 'text-slate-300' : 'text-slate-600'}>{m.questions} question{m.questions === 1 ? '' : 's'}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {info.total} questions · about {Math.max(10, Math.round((info.total * info.secondsPerQuestion) / 60))} minutes. The real VTU exam is descriptive — practise that in Long answers.
      </p>
      {!canStart && <div className="mt-4"><Notice tone="amber">A mock test needs at least {info.minQuestions} questions. Open more lessons of this course in the Study Path — each one adds its quiz here.</Notice></div>}
      {err && <div className="mt-4"><Notice tone="rose">{err}</Notice></div>}
      <button onClick={start} disabled={!canStart || busy} className={`${primary} mt-5 px-5 py-2.5 text-sm`}>{busy ? 'Starting…' : 'Start the test ⏱'}</button>
    </Frame>
  );
}

// ---- revision ---------------------------------------------------------------------------------------

export function RevisionPage() {
  const [data, error, reload] = useLoad(() => api.revision(), []);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState({ good: 0, again: 0 });

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!data) return <Frame><Loading /></Frame>;
  const card = data.cards[idx];

  async function review(result) {
    setBusy(true);
    try {
      await api.revisionReview(card.id, result);
      setDone((d) => ({ ...d, [result]: d[result] + 1 }));
      setFlipped(false);
      if (idx + 1 < data.cards.length) setIdx(idx + 1);
      else { setIdx(0); await reload(); }
    } finally { setBusy(false); }
  }

  return (
    <Frame crumbs={[{ label: 'Revision' }]}>
      <h1 className="text-2xl font-bold text-white">Revision cards</h1>
      <p className="mt-1 text-sm text-slate-400">
        {data.stats.total} cards from lessons you've passed · {data.stats.learned} learned · {data.stats.due} due now
        {(done.good + done.again) > 0 && ` · this session: ${done.good} ✓, ${done.again} again`}
      </p>
      {!data.stats.total && <div className="mt-6"><Notice tone="indigo">Cards appear when you pass a lesson's quiz in the <Link to="/path" className="underline">Study Path</Link>. They only ever show answers to lessons you have already passed.</Notice></div>}
      {data.stats.total > 0 && !card && (
        <div className="mt-8 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-8 text-center">
          <div className="text-4xl">🎉</div>
          <div className="mt-2 text-lg font-semibold text-white">All caught up</div>
          <p className="mt-1 text-sm text-slate-300">{data.stats.nextDue ? `Next card is due ${new Date(data.stats.nextDue).toLocaleString()}.` : 'Come back tomorrow.'}</p>
        </div>
      )}
      {card && (
        <div className="mt-8">
          <button onClick={() => setFlipped(!flipped)} className="block w-full rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.07] to-white/[0.02] p-8 text-left">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">{card.lesson} · {card.kind === 'question' ? 'question' : 'key points'} · card {idx + 1}/{data.cards.length}</div>
            <div className="mt-3 text-xl font-semibold text-white"><Inline text={card.front} /></div>
            {flipped
              ? <div className="mt-5 space-y-1 border-t border-white/10 pt-4 text-base text-emerald-200">{card.back.split('\n').map((line, k) => <div key={k}><Inline text={line} /></div>)}</div>
              : <div className="mt-5 text-sm text-slate-500">Think of the answer, then tap to check.</div>}
          </button>
          {flipped && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button onClick={() => review('again')} disabled={busy} className="rounded-2xl bg-rose-500/20 py-3 text-sm font-semibold text-rose-100 hover:bg-rose-500/30">🔁 Forgot — show again soon</button>
              <button onClick={() => review('good')} disabled={busy} className="rounded-2xl bg-emerald-500/25 py-3 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/35">✓ Got it</button>
            </div>
          )}
        </div>
      )}
    </Frame>
  );
}

// ---- lab programs -----------------------------------------------------------------------------------

export function LabsPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [labs, error] = useLoad(() => api.labs(code), [code]);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState('');

  async function open(i) {
    setBusy(i); setErr('');
    try { const r = await api.labOpen(code, i); navigate(`/room/${r.roomId}`); } catch (e) { setErr(e.message); setBusy(null); }
  }

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!labs) return <Frame><Loading /></Frame>;
  return (
    <Frame crumbs={[{ label: labs.title }, { label: 'Lab programs' }]}>
      <h1 className="text-2xl font-bold text-white">Lab programs · {labs.title}</h1>
      <p className="mt-1 text-sm text-slate-400">
        The official VTU list for this course.{labs.language ? ' Open one in the editor — the task is already written into the file — then run it and practise the viva.' : ' These are experiments: practise the viva for each one.'}
      </p>
      {err && <div className="mt-4"><Notice tone="rose">{err}</Notice></div>}
      <ol className="mt-6 space-y-3">
        {labs.programs.map((p) => (
          <li key={p.i} className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <div className="flex gap-3">
              <span className="shrink-0 font-mono text-sm text-slate-500">{p.i + 1}.</span>
              <p className="whitespace-pre-line text-sm text-slate-200">{p.text}</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 pl-7">
              {labs.language && <button onClick={() => open(p.i)} disabled={busy !== null} className={primary}>{busy === p.i ? 'Opening…' : '💻 Open in editor'}</button>}
              <Link to={`/learn/viva/${code}/lab/${p.i}`} className={ghost}>🎤 Viva practice</Link>
            </div>
          </li>
        ))}
      </ol>
    </Frame>
  );
}

// ---- viva practice ----------------------------------------------------------------------------------

const VERDICT = { good: ['✅', 'Good answer', 'text-emerald-300'], partly: ['🟡', 'Partly there', 'text-amber-300'], missing: ['❌', 'Not quite', 'text-rose-300'] };

export function VivaPage() {
  const { code, source, index } = useParams();
  const [set, error] = useLoad(() => api.vivaSet(code, source, Number(index)), [code, source, index]);
  const [qi, setQi] = useState(0);
  const [answer, setAnswer] = useState('');
  const [fb, setFb] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [tally, setTally] = useState({ good: 0, partly: 0, missing: 0 });
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const Speech = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

  function dictate() {
    if (!Speech) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new Speech();
    rec.lang = 'en-IN'; rec.interimResults = false;
    rec.onresult = (e) => setAnswer((a) => `${a}${a ? ' ' : ''}${[...e.results].map((r) => r[0].transcript).join(' ')}`);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start(); setListening(true);
  }

  async function check() {
    setBusy(true); setErr('');
    try {
      const r = await api.vivaAnswer(set.setId, qi, answer);
      setFb(r); setTally((t) => ({ ...t, [r.verdict]: t[r.verdict] + 1 }));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!set) return <Frame><Loading>The examiner is preparing your questions…</Loading></Frame>;
  const q = set.questions[qi];
  const finished = qi >= set.questions.length;

  return (
    <Frame crumbs={[{ label: set.courseTitle }, { label: 'Viva' }]}>
      <h1 className="text-2xl font-bold text-white">Viva practice</h1>
      <p className="mt-1 text-sm text-slate-400">{set.title} · answer as you would aloud — type or use the microphone.</p>
      <div className="mt-3"><Notice tone="indigo">An AI examiner writes the questions and checks your answers. It is practice only and can be wrong — your real examiner decides.</Notice></div>

      {finished ? (
        <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
          <div className="text-lg font-semibold text-white">Viva finished</div>
          <p className="mt-2 text-sm text-slate-300">✅ {tally.good} good · 🟡 {tally.partly} partly · ❌ {tally.missing} not quite</p>
          <button onClick={() => { setQi(0); setFb(null); setAnswer(''); setTally({ good: 0, partly: 0, missing: 0 }); }} className={`${primary} mt-4`}>Practise again</button>
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="text-xs text-slate-500">Question {qi + 1} of {set.questions.length}</div>
          <div className="mt-2 text-lg font-semibold text-white">{q.question}</div>
          <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} disabled={Boolean(fb)} rows={4} placeholder="Your answer…"
            className="mt-4 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-indigo-400" />
          {!fb && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={check} disabled={busy || answer.trim().length < 2} className={primary}>{busy ? 'Checking…' : 'Check my answer'}</button>
              {Speech && <button onClick={dictate} className={listening ? `${btn} bg-rose-500 text-white` : ghost}>{listening ? '⏹ Stop' : '🎤 Speak'}</button>}
              <button onClick={() => { setQi(qi + 1); setAnswer(''); }} className={ghost}>Skip</button>
            </div>
          )}
          {fb && (
            <div className="mt-4 rounded-xl bg-black/20 p-4">
              <div className={`text-sm font-semibold ${VERDICT[fb.verdict][2]}`}>{VERDICT[fb.verdict][0]} {VERDICT[fb.verdict][1]}</div>
              <p className="mt-1 text-sm text-slate-200">{fb.feedback}</p>
              <p className="mt-3 text-xs text-slate-400"><span className="font-semibold text-slate-300">A good answer:</span> {fb.idealAnswer}</p>
              <button onClick={() => { setQi(qi + 1); setFb(null); setAnswer(''); }} className={`${primary} mt-3`}>Next question →</button>
            </div>
          )}
          {err && <div className="mt-3"><Notice tone="rose">{err}</Notice></div>}
        </div>
      )}
    </Frame>
  );
}

// ---- long answers & previous-year questions ---------------------------------------------------------------

export function LongAnswerPage() {
  const { code, n } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [course] = useLoad(() => api.pathCourse(code), [code]);
  const [info, error, reload] = useLoad(() => api.longInfo(code, n), [code, n]);
  const [question, setQuestion] = useState('');
  const [marks, setMarks] = useState(8);
  const [answer, setAnswer] = useState('');
  const [fb, setFb] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [pyqForm, setPyqForm] = useState({ year: '', question: '', marks: '' });
  const words = useMemo(() => (answer.trim() ? answer.trim().split(/\s+/).length : 0), [answer]);
  const isAdmin = user?.platformRole === 'super_admin';

  useEffect(() => { setQuestion(''); setAnswer(''); setFb(null); setErr(''); }, [code, n]);

  async function suggest() {
    setBusy('suggest'); setErr('');
    try { await api.longSuggest(code, n); await reload(); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  async function check() {
    setBusy('check'); setErr(''); setFb(null);
    try { setFb(await api.longFeedback(code, n, { question, marks, answer })); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  }
  async function addPyq(e) {
    e.preventDefault(); setErr('');
    try { await api.pyqAdd({ code, n: Number(n), ...pyqForm }); setPyqForm({ year: '', question: '', marks: '' }); await reload(); } catch (x) { setErr(x.message); }
  }
  const pick = (q, m) => { setQuestion(q); if (m) setMarks(m); setFb(null); };

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!info) return <Frame><Loading /></Frame>;

  return (
    <Frame crumbs={[{ label: info.course.title, to: `/path/${code}` }, { label: 'Long answers' }]} wide>
      <h1 className="text-2xl font-bold text-white">Long-answer practice</h1>
      <p className="mt-1 text-sm text-slate-400">Write a full answer the way you would in the exam and get feedback on what's missing.</p>

      {course?.course && (
        <div className="mt-5 flex flex-wrap gap-2">
          {course.course.modules.map((m) => (
            <button key={m.n} onClick={() => navigate(`/learn/long/${code}/${m.n}`)}
              className={`rounded-lg px-3 py-1.5 text-xs ${String(m.n) === String(n) ? 'bg-indigo-500 text-white' : 'border border-white/10 text-slate-300 hover:bg-white/5'}`}>Module {m.n}</button>
          ))}
          <Link to={`/learn/viva/${code}/module/${n}`} className={`${ghost} ml-auto`}>🎤 Viva on this module</Link>
        </div>
      )}
      <h2 className="mt-4 text-lg font-semibold text-white">Module {info.module.n}: {info.module.title}</h2>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Previous-year questions</h3>
            {info.pyq.length ? (
              <ul className="mt-2 space-y-2">
                {info.pyq.map((p) => (
                  <li key={p.id} className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
                    <div className="text-[11px] text-amber-300">VTU {p.year}{p.marks ? ` · ${p.marks} marks` : ''}</div>
                    <div className="mt-1 text-slate-200">{p.question}</div>
                    <div className="mt-2 flex gap-3">
                      <button onClick={() => pick(p.question, p.marks)} className="text-xs text-indigo-300 hover:text-indigo-200">Answer this →</button>
                      {isAdmin && <button onClick={async () => { await api.pyqDelete(p.id); reload(); }} className="text-xs text-rose-300">Remove</button>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-xs text-slate-500">No previous-year questions added for this module yet. CodeOrbit only shows real exam questions that a teacher has entered — none are made up.</p>}
            {isAdmin && (
              <form onSubmit={addPyq} className="mt-3 space-y-2 rounded-xl border border-white/10 p-3">
                <div className="text-xs font-semibold text-slate-300">Add a previous-year question</div>
                <div className="flex gap-2">
                  <input value={pyqForm.year} onChange={(e) => setPyqForm({ ...pyqForm, year: e.target.value })} placeholder="Session, e.g. Jan/Feb 2024" className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs outline-none" />
                  <input value={pyqForm.marks} onChange={(e) => setPyqForm({ ...pyqForm, marks: e.target.value })} placeholder="Marks" className="w-20 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs outline-none" />
                </div>
                <textarea value={pyqForm.question} onChange={(e) => setPyqForm({ ...pyqForm, question: e.target.value })} rows={2} placeholder="The question exactly as printed" className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs outline-none" />
                <button className={primary}>Add</button>
              </form>
            )}
          </section>

          <section>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Practice questions</h3>
            {info.suggested ? (
              <ul className="mt-2 space-y-2">
                {info.suggested.map((q) => (
                  <li key={q.question} className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
                    <div className="text-[11px] text-slate-400">AI-written from the module text · {q.marks} marks</div>
                    <div className="mt-1 text-slate-200">{q.question}</div>
                    <button onClick={() => pick(q.question, q.marks)} className="mt-2 text-xs text-indigo-300 hover:text-indigo-200">Answer this →</button>
                  </li>
                ))}
              </ul>
            ) : (
              <button onClick={suggest} disabled={busy === 'suggest'} className={`${ghost} mt-2`}>{busy === 'suggest' ? 'Writing questions…' : '✨ Suggest exam-style questions'}</button>
            )}
          </section>
        </div>

        <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <h3 className="text-sm font-semibold text-white">Your answer</h3>
          <textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={2} placeholder="Pick a question on the left, or type your own"
            className="mt-3 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-indigo-400" />
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-400">Marks
            <select value={marks} onChange={(e) => setMarks(Number(e.target.value))} className="rounded border border-white/10 bg-slate-900 px-2 py-1 text-slate-200">
              {[...new Set([4, 5, 6, 7, 8, 10, 12, 20, marks])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={12} placeholder="Write your answer here — definitions, steps, an example, a diagram described in words…"
            className="mt-3 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm leading-relaxed placeholder-slate-500 outline-none focus:border-indigo-400" />
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs text-slate-500">{words} words</span>
            <button onClick={check} disabled={busy === 'check' || !question.trim() || words < 25} className={primary}>{busy === 'check' ? 'Reading your answer…' : 'Check my answer'}</button>
          </div>
          {err && <div className="mt-3"><Notice tone="rose">{err}</Notice></div>}
          {fb && (
            <div className="mt-4 rounded-xl bg-black/20 p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-slate-300">Estimated mark</span>
                <span className="text-2xl font-bold text-white">{fb.estimate}<span className="text-sm text-slate-400">/{fb.outOf}</span></span>
              </div>
              {fb.strengths.length > 0 && <><div className="mt-3 text-xs font-semibold text-emerald-300">What you did well</div><ul className="mt-1 list-disc pl-5 text-sm text-slate-200">{fb.strengths.map((s) => <li key={s}>{s}</li>)}</ul></>}
              {fb.missing.length > 0 && <><div className="mt-3 text-xs font-semibold text-amber-300">What's missing</div><ul className="mt-1 list-disc pl-5 text-sm text-slate-200">{fb.missing.map((s) => <li key={s}>{s}</li>)}</ul></>}
              {fb.tip && <p className="mt-3 text-sm text-indigo-200">💡 {fb.tip}</p>}
              <p className="mt-3 text-[11px] text-slate-500">AI estimate for practice — not an official mark. Check important points with your textbook and teacher.</p>
            </div>
          )}
        </section>
      </div>
    </Frame>
  );
}
