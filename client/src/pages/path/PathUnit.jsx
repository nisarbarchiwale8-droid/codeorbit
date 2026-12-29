import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import RichText, { Inline } from '../../components/RichText.jsx';
import PathLayout, { Notice, Loading } from './PathLayout.jsx';
import { LEVELS, LESSON_ERRORS } from './PathModule.jsx';
import PlayLesson from './PlayLesson.jsx';
import { Discussion } from '../../components/Together.jsx';

// One lesson of a module. By default it is played one small card at a time (PlayLesson); `?view=read` shows the same
// lesson as one chapter: why it matters, the ideas built up from the basics, worked examples, common mistakes,
// problems to try yourself, a summary, a quiz graded on the server, and a place to ask doubts.
export default function PathUnit() {
  const { code, n, u } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const reading = params.get('view') === 'read';
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [course, setCourse] = useState(null);
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    setState({ loading: true, error: '', data: null });
    window.scrollTo?.(0, 0);
    api.pathUnit(code, n, u)
      .then((data) => { if (mine === seq.current) setState({ loading: false, error: '', data }); })
      .catch((err) => { if (mine === seq.current) setState({ loading: false, error: LESSON_ERRORS[err.code] || err.message, data: null }); });
  }, [code, n, u]);

  useEffect(() => { api.pathCourse(code).then((d) => setCourse(d.course)).catch(() => {}); }, [code]);

  const number = Number(u);
  const courseTitle = course?.title || code;
  const moduleTitle = course?.modules.find((m) => m.n === Number(n))?.title;
  const crumbs = [
    { label: courseTitle, to: `/path/${code}` },
    { label: moduleTitle ? `Module ${n}: ${moduleTitle}` : `Module ${n}`, to: `/path/${code}/${n}` },
    { label: `Lesson ${u}` }
  ];

  if (state.loading) {
    return (
      <PathLayout crumbs={crumbs}>
        <Loading>Writing this lesson in full from the official syllabus… the first time anyone opens a lesson it is written from scratch, which can take a minute or two.</Loading>
      </PathLayout>
    );
  }
  if (state.error) {
    return (
      <PathLayout crumbs={crumbs}>
        <Notice tone="rose">{state.error}</Notice>
        <Link to={`/path/${code}/${n}`} className="mt-4 inline-block text-sm text-indigo-300 hover:text-indigo-200">← Back to the module</Link>
      </PathLayout>
    );
  }

  const { unit, plan, lesson, module: mod } = state.data;
  const level = LEVELS[unit.level] || LEVELS.core;
  const hasNext = number < unit.total;
  const hasPrev = number > 1;

  if (!reading) {
    return (
      <PlayLesson key={`${code}-${n}-${u}`} code={code} n={n} u={u} unit={unit} lesson={lesson} progress={state.data.progress}
        backTo={`/path/${code}/${n}`} nextTo={hasNext ? `/path/${code}/${n}/${number + 1}` : null}
        onRead={() => setParams({ view: 'read' })}
        tools={{ ask: <Doubts code={code} n={n} u={u} />, forum: <Discussion code={code} n={n} u={u} />, report: <Report code={code} n={n} u={u} /> }} />
    );
  }

  return (
    <PathLayout crumbs={crumbs}>
      <button onClick={() => setParams({})} className="mb-4 rounded-xl bg-gradient-to-r from-indigo-500 to-fuchsia-500 px-4 py-2 text-sm font-bold hover:brightness-110">
        ▶ Play this lesson instead — small cards, XP and a quiz round
      </button>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${level.badge}`}>{level.label}</span>
        <span>Lesson {unit.u} of {unit.total} · {mod.title}</span>
      </div>
      <h1 className="mt-2 text-2xl font-bold text-white">{unit.title}</h1>
      {unit.goal && <p className="mt-1 text-sm text-slate-400">After this lesson: {unit.goal}</p>}

      <div className="mt-4">
        {lesson.reviewed ? (
          <Notice tone="green">
            Reviewed{lesson.reviewerName ? ` by ${lesson.reviewerName}` : ''}{lesson.reviewedAt ? ` on ${new Date(lesson.reviewedAt).toLocaleDateString()}` : ''}.
            Written from VTU's official syllabus text. If you still spot a mistake, please report it.
          </Notice>
        ) : (
          <Notice tone="indigo">
            Written by AI from VTU's official syllabus text — <strong>not yet reviewed by a teacher</strong>. Worked numerical examples in particular can contain mistakes.
            Use it to learn, check details in the prescribed book, and report anything that looks wrong.
          </Notice>
        )}
      </div>

      <p className="mt-6 text-base leading-relaxed text-slate-200"><Inline text={lesson.overview} /></p>

      {lesson.prerequisites.length > 0 && (
        <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">You should already know</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-300">
            {lesson.prerequisites.map((p, i) => <li key={i}><Inline text={p} /></li>)}
          </ul>
        </div>
      )}

      {lesson.topics.map((t, i) => (
        <section key={i} className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="text-lg font-semibold text-white"><span className="mr-2 text-slate-500">{i + 1}.</span>{t.title}</h2>
          <RichText text={t.explanation} className="mt-2" />
          {t.example && (
            <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Example</div>
              <RichText text={t.example} />
            </div>
          )}
          {t.keyPoints.length > 0 && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400/80">Remember</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-300">
                {t.keyPoints.map((k, j) => <li key={j}><Inline text={k} /></li>)}
              </ul>
            </div>
          )}
        </section>
      ))}

      {lesson.workedExamples.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-white">Worked examples</h2>
          <p className="mt-1 text-xs text-slate-500">Read the problem, try it yourself first, then follow the solution step by step.</p>
          <div className="mt-3 space-y-4">
            {lesson.workedExamples.map((w, i) => (
              <div key={i} className="rounded-2xl border border-indigo-400/20 bg-indigo-500/5 p-5">
                <div className="text-sm font-semibold text-white">Example {i + 1}{w.title ? ` — ${w.title}` : ''}</div>
                <div className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Problem</div>
                <RichText text={w.problem} />
                <div className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Solution</div>
                <RichText text={w.solution} />
              </div>
            ))}
          </div>
        </section>
      )}

      {lesson.commonMistakes.length > 0 && (
        <section className="mt-10 rounded-2xl border border-amber-400/20 bg-amber-500/5 p-5">
          <h2 className="text-lg font-semibold text-white">Mistakes students make</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-300">
            {lesson.commonMistakes.map((m, i) => <li key={i}><Inline text={m} /></li>)}
          </ul>
        </section>
      )}

      {lesson.practice.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-white">Try it yourself</h2>
          <p className="mt-1 text-xs text-slate-500">Work these out on paper first. This practice is for you — it is not graded. Open the hint if you are stuck, and the solution only after you have tried.</p>
          <ol className="mt-3 space-y-3">
            {lesson.practice.map((p, i) => <PracticeItem key={i} n={i + 1} item={p} />)}
          </ol>
        </section>
      )}

      {lesson.summary.length > 0 && (
        <section className="mt-10 rounded-2xl border border-emerald-400/20 bg-emerald-500/5 p-5">
          <h2 className="text-lg font-semibold text-white">Summary</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-300">
            {lesson.summary.map((s, i) => <li key={i}><Inline text={s} /></li>)}
          </ul>
        </section>
      )}

      <Quiz key={`${code}-${n}-${u}`} code={code} n={n} u={u} lesson={lesson} initialProgress={state.data.progress} />

      <Doubts code={code} n={n} u={u} />

      <Discussion code={code} n={n} u={u} />

      <Report code={code} n={n} u={u} />

      <nav className="mt-10 border-t border-white/10 pt-5 text-sm">
        <div className="flex items-center justify-between">
          {hasPrev
            ? <button onClick={() => navigate(`/path/${code}/${n}/${number - 1}`)} className="text-slate-400 hover:text-white">← Lesson {number - 1}: {plan[number - 2]?.title}</button>
            : <span />}
          {hasNext
            ? <button onClick={() => navigate(`/path/${code}/${n}/${number + 1}`)} className="rounded-lg bg-indigo-500 px-4 py-2 font-medium hover:bg-indigo-400">Next lesson →</button>
            : <Link to={`/path/${code}/${n}`} className="rounded-lg bg-indigo-500 px-4 py-2 font-medium hover:bg-indigo-400">Back to the module</Link>}
        </div>
        <div className="mt-3 text-center"><Link to={`/path/${code}/${n}`} className="text-xs text-slate-500 hover:text-slate-300">All lessons in this module</Link></div>
      </nav>
    </PathLayout>
  );
}

function PracticeItem({ n, item }) {
  const [hint, setHint] = useState(false);
  const [solution, setSolution] = useState(false);
  return (
    <li className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div className="text-sm text-slate-200"><span className="mr-2 font-semibold text-slate-500">Q{n}.</span></div>
      <RichText text={item.problem} className="[&_p]:text-slate-200" />
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        {item.hint && <button onClick={() => setHint((v) => !v)} className="rounded-lg bg-white/10 px-3 py-1 text-slate-300 hover:bg-white/20">{hint ? 'Hide hint' : 'Show hint'}</button>}
        <button onClick={() => setSolution((v) => !v)} className="rounded-lg bg-white/10 px-3 py-1 text-slate-300 hover:bg-white/20">{solution ? 'Hide solution' : 'Show solution'}</button>
      </div>
      {hint && item.hint && <div className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-100"><Inline text={item.hint} /></div>}
      {solution && <div className="mt-2 rounded-lg bg-emerald-500/10 px-3 py-2"><RichText text={item.solution} /></div>}
    </li>
  );
}

// ---- quiz --------------------------------------------------------------------

function Quiz({ code, n, u, lesson, initialProgress }) {
  const [answers, setAnswers] = useState(() => lesson.quiz.map(() => null));
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(initialProgress);

  const answered = answers.every((a) => a !== null);

  async function submit() {
    setBusy(true); setError('');
    try {
      const res = await api.pathQuiz(code, n, u, answers);
      setResult(res);
      setProgress({ quizPassed: res.unit.quizPassed, bestScore: res.unit.bestScore, total: res.unit.total, attempts: res.unit.attempts });
    } catch (err) {
      setError(LESSON_ERRORS[err.code] || err.message);
    } finally {
      setBusy(false);
    }
  }

  function tryAgain() { setResult(null); setError(''); }

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">Check yourself</h2>
        {progress?.quizPassed && <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] text-emerald-300">Lesson passed · best {progress.bestScore}/{progress.total}</span>}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Get {Math.ceil(lesson.quiz.length * 0.7)} of {lesson.quiz.length} right to pass this lesson. If you miss, you'll be told which section to read again — then try once more.
      </p>

      <ol className="mt-4 space-y-5">
        {lesson.quiz.map((q, qi) => {
          const r = result?.results[qi];
          return (
            <li key={qi} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="flex gap-2 text-sm"><span className="shrink-0 font-medium text-slate-500">Q{qi + 1}.</span><RichText text={q.question} className="min-w-0 [&_p]:my-0 [&_p]:font-medium [&_p]:text-white" /></div>
              <div className="mt-3 space-y-1.5">
                {q.options.map((o, oi) => {
                  const chosen = answers[qi] === oi;
                  const isRight = result && r?.answerIndex === oi;
                  const isWrongPick = result && chosen && !r?.correct;
                  return (
                    <label key={oi} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                      isRight ? 'border-emerald-400/60 bg-emerald-500/10 text-emerald-100'
                        : isWrongPick ? 'border-rose-400/50 bg-rose-500/10 text-rose-100'
                          : chosen ? 'border-indigo-400 bg-indigo-500/15 text-white'
                            : 'border-white/10 text-slate-300 hover:bg-white/5'} ${result ? 'cursor-default' : 'cursor-pointer'}`}>
                      <input type="radio" name={`q${qi}`} checked={chosen} disabled={Boolean(result)} className="mt-1"
                        onChange={() => setAnswers((prev) => prev.map((a, i) => (i === qi ? oi : a)))} />
                      <span><Inline text={o} /></span>
                    </label>
                  );
                })}
              </div>
              {r && (
                <div className={`mt-3 rounded-lg px-3 py-2 text-xs ${r.correct ? 'bg-emerald-500/10 text-emerald-200' : 'bg-rose-500/10 text-rose-200'}`}>
                  {r.correct ? '✅ Correct. ' : '❌ Not quite. '}
                  {r.why && <Inline text={r.why} />}
                  {!r.correct && r.revisit && <span> Read again: <strong>{r.revisit}</strong>.</span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!result && (
          <button onClick={submit} disabled={!answered || busy} className="rounded-lg bg-indigo-500 px-5 py-2 text-sm font-medium hover:bg-indigo-400 disabled:opacity-40">
            {busy ? 'Checking…' : 'Check my answers'}
          </button>
        )}
        {result && !result.passed && (
          <button onClick={tryAgain} className="rounded-lg bg-indigo-500 px-5 py-2 text-sm font-medium hover:bg-indigo-400">Try again</button>
        )}
        {result && (
          <span className={`text-sm font-medium ${result.passed ? 'text-emerald-300' : 'text-amber-300'}`}>
            {result.score} / {result.total} — {result.passed ? '🎉 Lesson passed!' : `you need ${Math.ceil(result.total * 0.7)} to pass`}
          </span>
        )}
        {result?.passed && result.summary?.passed && <span className="text-sm text-emerald-300">🎓 That completes the required lessons — module passed.</span>}
        {error && <span className="text-xs text-rose-300">{error}</span>}
      </div>
    </section>
  );
}

// ---- ask a doubt -------------------------------------------------------------

function Doubts({ code, n, u }) {
  const [question, setQuestion] = useState('');
  const [thread, setThread] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function ask(e) {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true); setError('');
    try {
      const history = thread.flatMap((t) => [{ role: 'user', message: t.q }, { role: 'assistant', message: t.a }]);
      const { answer } = await api.pathAsk(code, n, u, q, history);
      setThread((prev) => [...prev, { q, a: answer }]);
      setQuestion('');
    } catch (err) {
      setError(LESSON_ERRORS[err.code] || err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold text-white">Stuck on something?</h2>
      <p className="mt-1 text-xs text-slate-500">Ask any doubt about this lesson. The AI answers from the official syllabus text. For lab programs it explains the idea and steps, not the full program.</p>
      <div className="mt-3 space-y-3">
        {thread.map((t, i) => (
          <div key={i} className="space-y-1.5">
            <div className="ml-8 rounded-lg bg-white/5 px-3 py-2 text-sm text-slate-200">{t.q}</div>
            <div className="mr-8 rounded-lg bg-indigo-500/10 px-3 py-2"><RichText text={t.a} /></div>
          </div>
        ))}
      </div>
      <form onSubmit={ask} className="mt-3 flex gap-2">
        <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={600} placeholder="Type your doubt…"
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-indigo-400" />
        <button disabled={busy || !question.trim()} className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium hover:bg-indigo-400 disabled:opacity-40">
          {busy ? 'Thinking…' : 'Ask'}
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
    </section>
  );
}

// ---- report a mistake --------------------------------------------------------

function Report({ code, n, u }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | sent | error

  async function send(e) {
    e.preventDefault();
    if (!note.trim()) return;
    setState('sending');
    try {
      await api.pathReport(code, n, u, note.trim());
      setState('sent');
      setNote('');
    } catch {
      setState('error');
    }
  }

  return (
    <div className="mt-8 text-xs text-slate-500">
      {state === 'sent' ? (
        <span className="text-emerald-300">Thank you — your report is saved with this lesson so it can be corrected.</span>
      ) : !open ? (
        <button onClick={() => setOpen(true)} className="underline hover:text-slate-300">Report a mistake in this lesson</button>
      ) : (
        <form onSubmit={send} className="flex flex-col gap-2 sm:flex-row">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="What is wrong?"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 placeholder-slate-600 outline-none focus:border-indigo-400" />
          <button disabled={state === 'sending' || !note.trim()} className="rounded-lg bg-white/10 px-4 py-2 text-sm text-slate-200 hover:bg-white/20 disabled:opacity-40">
            {state === 'sending' ? 'Sending…' : 'Send report'}
          </button>
          {state === 'error' && <span className="self-center text-rose-300">Could not send — try again.</span>}
        </form>
      )}
    </div>
  );
}
