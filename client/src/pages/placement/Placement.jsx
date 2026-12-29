import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import PathLayout, { Notice, Loading } from '../path/PathLayout.jsx';
import { Inline } from '../../components/RichText.jsx';

const ROOT = { to: '/placement', label: 'Placement' };
const Frame = (props) => <PathLayout root={ROOT} {...props} />;
const primary = 'rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-400 disabled:opacity-40';
const ghost = 'rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-40';
const input = 'w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-indigo-400';

function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: '' });
  const load = useCallback(() => fn().then((data) => setState({ data, error: '' })).catch((e) => setState({ data: null, error: e.message })), deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return [state.data, state.error, load];
}

// ---- hub ------------------------------------------------------------------------------------------

const CARDS = [
  ['/placement/aptitude', '🧮 Aptitude', 'Quantitative, logical and verbal practice sets, with worked answers.', 'border-amber-400/30 bg-amber-500/10'],
  ['/placement/dsa', '🧩 DSA sheet', 'Classic interview problems by topic. Tick them off as you solve them.', 'border-sky-400/30 bg-sky-500/10'],
  ['/placement/coding', '⌨️ Mock coding round', 'A timed problem in a CodeOrbit room with real test cases. Invite a friend to interview you.', 'border-fuchsia-400/30 bg-fuchsia-500/10'],
  ['/placement/interview', '🎙️ Mock interview', 'An AI interviewer asks HR or technical questions and coaches each answer.', 'border-emerald-400/30 bg-emerald-500/10'],
  ['/placement/portfolio', '📁 Portfolio', 'A public page with your verified skills and team projects — you choose what to show.', 'border-indigo-400/30 bg-indigo-500/10'],
  ['/placement/higher-studies', '🎓 Higher studies', 'GATE, M.Tech, MS abroad, MBA — what each needs, with the official links.', 'border-rose-400/30 bg-rose-500/10']
];

export function PlacementHub() {
  return (
    <Frame wide>
      <h1 className="text-2xl font-bold text-white">Placement preparation</h1>
      <p className="mt-1 text-sm text-slate-400">Practise the rounds companies use, and build proof of what you can do.</p>
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {CARDS.map(([to, title, text, cls]) => (
          <Link key={to} to={to} className={`rounded-2xl border p-5 hover:brightness-125 ${cls}`}>
            <div className="text-lg font-semibold text-white">{title}</div>
            <p className="mt-1 text-sm text-slate-300">{text}</p>
          </Link>
        ))}
      </div>
      <p className="mt-6 text-sm"><Link to="/career" className="text-emerald-300 hover:text-emerald-200">🧭 Not sure which field to aim for? Open the career guide →</Link></p>
    </Frame>
  );
}

// ---- aptitude -------------------------------------------------------------------------------------

export function AptitudePage() {
  const [data, error] = useLoad(() => api.aptitude(), []);
  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!data) return <Frame><Loading /></Frame>;
  return (
    <Frame crumbs={[{ label: 'Aptitude' }]} wide>
      <h1 className="text-2xl font-bold text-white">Aptitude practice</h1>
      <p className="mt-1 text-sm text-slate-400">10-question sets per topic. Questions are written by AI and double-checked by a second, blind AI pass — still, if one looks wrong, trust your working.</p>
      {data.groups.map((g) => (
        <section key={g.group} className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{g.group}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.topics.map((t) => (
              <Link key={t.id} to={`/placement/aptitude/${t.id}`} className="rounded-2xl border border-white/10 bg-white/5 p-4 hover:bg-white/[0.07]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{t.title}</span>
                  {t.best !== null && <span className={`text-xs ${t.best >= 70 ? 'text-emerald-300' : 'text-amber-300'}`}>best {t.best}%</span>}
                </div>
                <p className="mt-1 text-xs text-slate-400">{t.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </Frame>
  );
}

export function AptitudeTopicPage() {
  const { topic } = useParams();
  const [set, error, reload] = useLoad(() => api.aptitudeSet(topic), [topic]);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (set) setAnswers(set.questions.map(() => null)); }, [set]);

  async function submit() {
    setBusy(true); setErr('');
    try { setResult(await api.aptitudeSubmit(topic, answers)); window.scrollTo(0, 0); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (error) return <Frame crumbs={[{ label: 'Aptitude', to: '/placement/aptitude' }]}><Notice tone="rose">{error}</Notice><button onClick={reload} className={`${ghost} mt-3`}>Try again</button></Frame>;
  if (!set) return <Frame crumbs={[{ label: 'Aptitude', to: '/placement/aptitude' }]}><Loading>Getting your questions ready — the first time takes up to a minute while they are written and checked…</Loading></Frame>;
  const done = answers.every((a) => a !== null);

  return (
    <Frame crumbs={[{ label: 'Aptitude', to: '/placement/aptitude' }, { label: set.topic.title }]}>
      <h1 className="text-2xl font-bold text-white">{set.topic.title}</h1>
      <p className="mt-1 text-sm text-slate-400">{set.topic.group} · {set.questions.length} questions · use rough paper</p>
      {result && (
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5 text-center">
          <div className={`text-4xl font-extrabold ${result.percent >= 70 ? 'text-emerald-300' : 'text-amber-300'}`}>{result.score}/{result.total}</div>
          <button onClick={() => { setResult(null); setAnswers(set.questions.map(() => null)); }} className={`${ghost} mt-3`}>Try again</button>
        </div>
      )}
      <ol className="mt-6 space-y-4">
        {set.questions.map((q) => {
          const r = result?.results[q.i];
          return (
            <li key={q.i} className={`rounded-2xl border p-4 ${r ? (r.correct ? 'border-emerald-400/30 bg-emerald-500/5' : 'border-rose-400/30 bg-rose-500/5') : 'border-white/10 bg-white/5'}`}>
              <div className="text-sm text-white"><span className="text-slate-500">{q.i + 1}.</span> <Inline text={q.question} /></div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {q.options.map((o, k) => {
                  const picked = answers[q.i] === k;
                  const isKey = r && r.answerIndex === k;
                  return (
                    <button key={k} disabled={Boolean(result)} onClick={() => setAnswers((a) => a.map((x, j) => (j === q.i ? k : x)))}
                      className={`rounded-lg border px-3 py-2 text-left text-sm ${isKey ? 'border-emerald-400 bg-emerald-500/15 text-white' : picked ? (r ? 'border-rose-400 bg-rose-500/15' : 'border-indigo-400 bg-indigo-500/15 text-white') : 'border-white/10 text-slate-300 hover:bg-white/5'}`}>
                      <span className="mr-2 text-slate-500">{'ABCD'[k]}</span><Inline text={o} />
                    </button>
                  );
                })}
              </div>
              {r?.why && <p className="mt-2 text-xs text-slate-300">💡 <Inline text={r.why} /></p>}
            </li>
          );
        })}
      </ol>
      {err && <div className="mt-4"><Notice tone="rose">{err}</Notice></div>}
      {!result && <button onClick={submit} disabled={!done || busy} className={`${primary} mt-6`}>{busy ? 'Checking…' : done ? 'Check my answers' : `Answer all ${set.questions.length} to check`}</button>}
    </Frame>
  );
}

// ---- DSA sheet --------------------------------------------------------------------------------------

export function DsaPage() {
  const [data, error, reload] = useLoad(() => api.dsa(), []);
  const [busy, setBusy] = useState('');
  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!data) return <Frame><Loading /></Frame>;
  const all = data.topics.flatMap((t) => t.problems);
  const solved = all.filter((p) => p.solved).length;

  async function toggle(p) {
    setBusy(p.id);
    try { await api.dsaMark(p.id, !p.solved); await reload(); } finally { setBusy(''); }
  }

  return (
    <Frame crumbs={[{ label: 'DSA sheet' }]} wide>
      <h1 className="text-2xl font-bold text-white">DSA sheet</h1>
      <p className="mt-1 text-sm text-slate-400">Classic interview problems, easiest first in each topic. They open on LeetCode; tick each one here when you've solved it on your own.</p>
      <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4">
        <div className="flex justify-between text-sm"><span className="text-slate-300">Solved</span><span className="text-slate-400">{solved}/{all.length}</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-sky-400" style={{ width: `${(solved / all.length) * 100}%` }} /></div>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {data.topics.map((t) => {
          const s = t.problems.filter((p) => p.solved).length;
          return (
            <section key={t.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-white">{t.title}</h2>
                <span className="text-xs text-slate-400">{s}/{t.problems.length}</span>
              </div>
              {t.learn && <Link to={t.learn.to} className="mt-1 inline-block text-[11px] text-sky-300 hover:text-sky-200">🎬 {t.learn.label}</Link>}
              <ul className="mt-2 space-y-1">
                {t.problems.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={p.solved} disabled={busy === p.id} onChange={() => toggle(p)} className="h-4 w-4 accent-sky-400" />
                    <a href={p.url} target="_blank" rel="noreferrer" className={p.solved ? 'text-slate-500 line-through' : 'text-slate-200 hover:text-sky-200'}>{p.title} ↗</a>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </Frame>
  );
}

// ---- mock coding round ------------------------------------------------------------------------------

const LANG_LABEL = { python: 'Python', c: 'C', cpp: 'C++', java: 'Java', javascript: 'JavaScript' };

export function CodingRoundPage() {
  const navigate = useNavigate();
  const [data, error] = useLoad(() => api.codingInfo(), []);
  const [language, setLanguage] = useState('python');
  const [problemId, setProblemId] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function start() {
    setBusy(true); setErr('');
    try { const r = await api.codingStart({ language, problemId: problemId || undefined }); navigate(`/room/${r.roomId}`); } catch (e) { setErr(e.message); setBusy(false); }
  }

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!data) return <Frame><Loading /></Frame>;
  return (
    <Frame crumbs={[{ label: 'Mock coding round' }]}>
      <h1 className="text-2xl font-bold text-white">Mock coding round</h1>
      <p className="mt-1 text-sm text-slate-400">
        You get a CodeOrbit room with one problem, a starter file and real test cases. Give yourself 30 minutes, think out loud, and run the tests when you're done.
        Share the room code with a friend and they can sit in as your interviewer.
      </p>
      <div className="mt-6 grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-5 sm:grid-cols-2">
        <label className="text-xs text-slate-400">Language
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className={`${input} mt-1 bg-slate-900`}>
            {data.languages.map((l) => <option key={l} value={l}>{LANG_LABEL[l] || l}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-400">Problem
          <select value={problemId} onChange={(e) => setProblemId(e.target.value)} className={`${input} mt-1 bg-slate-900`}>
            <option value="">Surprise me (one you haven't done)</option>
            {data.problems.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </label>
        <div className="sm:col-span-2">
          <button onClick={start} disabled={busy} className={primary}>{busy ? 'Setting up the room…' : 'Start the round ⏱'}</button>
          {err && <span className="ml-3 text-xs text-rose-300">{err}</span>}
        </div>
      </div>
      {data.rounds.length > 0 && (
        <>
          <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Your rounds</h2>
          <ul className="mt-2 divide-y divide-white/5 rounded-2xl border border-white/10">
            {data.rounds.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span className="text-slate-200">{r.title} <span className="text-xs text-slate-500">· {LANG_LABEL[r.language]} · {new Date(r.startedAt).toLocaleDateString()}</span></span>
                <Link to={`/room/${r.roomId}`} className="text-xs text-indigo-300 hover:text-indigo-200">Open room →</Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Frame>
  );
}

// ---- AI mock interview ------------------------------------------------------------------------------

const VERDICT = { good: ['✅', 'Strong answer', 'text-emerald-300'], partly: ['🟡', 'On the right lines', 'text-amber-300'], missing: ['❌', 'Needs work', 'text-rose-300'] };

export function InterviewPage() {
  const [meta, setMeta] = useState(null);
  const [kind, setKind] = useState('technical');
  const [track, setTrack] = useState('');
  const [session, setSession] = useState(null);
  const [log, setLog] = useState([]);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const Speech = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

  useEffect(() => {
    Promise.all([api.careerMeta(), api.careerMe()]).then(([m, me]) => {
      setMeta(m); setTrack(me.career?.chosenTrack || m.tracks[0].id);
    }).catch((e) => setErr(e.message));
  }, []);

  async function start() {
    setBusy(true); setErr(''); setLog([]);
    try {
      const s = await api.interviewStart({ kind, track });
      setSession({ ...s, current: s.question, summary: null });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  async function send() {
    setBusy(true); setErr('');
    try {
      const r = await api.interviewAnswer(session.id, answer);
      setLog((l) => [...l, { q: session.current.text, a: answer, ...r }]);
      setAnswer('');
      setSession((s) => ({ ...s, current: r.next, summary: r.summary }));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  function dictate() {
    if (!Speech) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new Speech();
    rec.lang = 'en-IN'; rec.interimResults = false;
    rec.onresult = (e) => setAnswer((a) => `${a}${a ? ' ' : ''}${[...e.results].map((x) => x[0].transcript).join(' ')}`);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec; rec.start(); setListening(true);
  }

  if (!meta && !err) return <Frame><Loading /></Frame>;
  return (
    <Frame crumbs={[{ label: 'Mock interview' }]}>
      <h1 className="text-2xl font-bold text-white">Mock interview</h1>
      <p className="mt-1 text-sm text-slate-400">Five questions, one at a time. Answer as you would in the room — type or speak — and get coached on each answer.</p>
      <div className="mt-3"><Notice tone="indigo">The interviewer and the coaching are AI. Use it to practise putting answers into words; real interviewers differ.</Notice></div>

      {!session && meta && (
        <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="flex flex-wrap gap-2">
            {[['technical', 'Technical'], ['hr', 'HR / behavioural']].map(([k, label]) => (
              <button key={k} onClick={() => setKind(k)} className={`rounded-lg px-3 py-1.5 text-sm ${kind === k ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200'}`}>{label}</button>
            ))}
          </div>
          {kind === 'technical' && (
            <label className="mt-4 block text-xs text-slate-400">Field
              <select value={track} onChange={(e) => setTrack(e.target.value)} className={`${input} mt-1 bg-slate-900`}>
                {meta.tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          )}
          <button onClick={start} disabled={busy} className={`${primary} mt-4`}>{busy ? 'The interviewer is getting ready…' : 'Start the interview'}</button>
        </div>
      )}

      {log.map((x, i) => (
        <div key={i} className="mt-5 space-y-2">
          <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white/10 px-4 py-2.5 text-sm text-white">🎙️ {x.q}</div>
          <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-indigo-500/25 px-4 py-2.5 text-sm text-slate-100">{x.a}</div>
          <div className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm">
            <div className={`font-semibold ${VERDICT[x.verdict][2]}`}>{VERDICT[x.verdict][0]} {VERDICT[x.verdict][1]}</div>
            <p className="mt-1 text-slate-200">{x.feedback}</p>
            <p className="mt-2 text-xs text-slate-400"><span className="font-semibold text-slate-300">A strong answer includes:</span> {x.strongAnswer}</p>
          </div>
        </div>
      ))}

      {session?.current && (
        <div className="mt-5">
          <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white/10 px-4 py-2.5 text-sm text-white">🎙️ {session.current.text} <span className="text-xs text-slate-400">({session.current.i + 1}/{session.total})</span></div>
          <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={4} placeholder="Your answer…" className={`${input} mt-3`} />
          <div className="mt-2 flex gap-2">
            <button onClick={send} disabled={busy || answer.trim().length < 2} className={primary}>{busy ? 'Listening…' : 'Answer'}</button>
            {Speech && <button onClick={dictate} className={listening ? 'rounded-lg bg-rose-500 px-3 py-1.5 text-xs text-white' : ghost}>{listening ? '⏹ Stop' : '🎤 Speak'}</button>}
          </div>
        </div>
      )}

      {session?.summary && (
        <div className="mt-6 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-5 text-center">
          <div className="text-lg font-semibold text-white">Interview finished</div>
          <p className="mt-1 text-sm text-slate-200">✅ {session.summary.good} strong · 🟡 {session.summary.partly} on the right lines · ❌ {session.summary.missing} need work</p>
          <button onClick={() => { setSession(null); setLog([]); }} className={`${ghost} mt-3`}>Another interview</button>
        </div>
      )}
      {err && <div className="mt-4"><Notice tone="rose">{err}</Notice></div>}
    </Frame>
  );
}

// ---- portfolio ----------------------------------------------------------------------------------------

export function PortfolioEditPage() {
  const [data, error, reload] = useLoad(() => api.portfolioMe(), []);
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (data) setForm({ ...data.settings, projects: data.settings.projects || [] }); }, [data]);

  if (error) return <Frame><Notice tone="rose">{error}</Notice></Frame>;
  if (!data || !form) return <Frame><Loading /></Frame>;
  const picked = new Map(form.projects.map((p) => [p.roomId, p]));
  const set = (k, v) => { setForm({ ...form, [k]: v }); setSaved(''); };

  async function save() {
    setErr(''); setSaved('');
    try { await api.portfolioSave(form); setSaved('Saved.'); await reload(); } catch (e) { setErr(e.message); }
  }

  return (
    <Frame crumbs={[{ label: 'Portfolio' }]} wide>
      <h1 className="text-2xl font-bold text-white">Your portfolio</h1>
      <p className="mt-1 text-sm text-slate-400">A public page you can put on your resume. It shows only what you choose — never your code or your classmates' names.</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5">
          <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} className="h-4 w-4 accent-indigo-400" /> Make my portfolio public</label>
          <label className="block text-xs text-slate-400">Link name
            <div className="mt-1 flex items-center gap-1 text-sm text-slate-500">…/p/<input value={form.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} placeholder="asha-cse" className={input} /></div>
          </label>
          <label className="block text-xs text-slate-400">Headline<input value={form.headline} onChange={(e) => set('headline', e.target.value)} placeholder="CSE 2nd year · interested in web development" className={`${input} mt-1`} /></label>
          <label className="block text-xs text-slate-400">About you<textarea value={form.about} onChange={(e) => set('about', e.target.value)} rows={3} className={`${input} mt-1`} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-slate-400">GitHub<input value={form.github} onChange={(e) => set('github', e.target.value)} placeholder="https://github.com/…" className={`${input} mt-1`} /></label>
            <label className="block text-xs text-slate-400">LinkedIn<input value={form.linkedin} onChange={(e) => set('linkedin', e.target.value)} placeholder="https://linkedin.com/in/…" className={`${input} mt-1`} /></label>
          </div>
          <div>
            <div className="text-xs text-slate-400">Projects to show (rooms you created)</div>
            {data.rooms.length === 0 ? <p className="mt-1 text-xs text-slate-500">You haven't created any rooms yet.</p> : (
              <ul className="mt-2 space-y-2">
                {data.rooms.map((r) => (
                  <li key={r.id} className="rounded-lg border border-white/10 px-3 py-2">
                    <label className="flex items-center gap-2 text-sm text-slate-200">
                      <input type="checkbox" checked={picked.has(r.id)} onChange={(e) => set('projects', e.target.checked ? [...form.projects, { roomId: r.id, note: '' }] : form.projects.filter((p) => p.roomId !== r.id))} className="h-4 w-4 accent-indigo-400" />
                      {r.title} <span className="text-[11px] text-slate-500">{r.language}</span>
                    </label>
                    {picked.has(r.id) && <input value={picked.get(r.id).note} onChange={(e) => set('projects', form.projects.map((p) => (p.roomId === r.id ? { ...p, note: e.target.value } : p)))} placeholder="One line about what you built" className={`${input} mt-2 text-xs`} />}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button onClick={save} className={primary}>Save</button>
            {saved && <span className="text-xs text-emerald-300">{saved}</span>}
            {data.settings.enabled && data.settings.slug && <Link to={`/p/${data.settings.slug}`} className="text-xs text-indigo-300 hover:text-indigo-200">Open my public page ↗</Link>}
          </div>
          {err && <Notice tone="rose">{err}</Notice>}
        </div>
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500">Preview</div>
          <div className="mt-2 rounded-2xl border border-white/10 bg-slate-900 p-5"><PortfolioView p={{ ...data.preview, headline: form.headline, about: form.about }} /></div>
        </div>
      </div>
    </Frame>
  );
}

function PortfolioView({ p }) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-white">{p.name}</h2>
      {p.headline && <p className="mt-1 text-slate-300">{p.headline}</p>}
      <div className="mt-2 flex flex-wrap gap-3 text-xs">
        {p.links?.github && <a href={p.links.github} target="_blank" rel="noreferrer" className="text-indigo-300">GitHub ↗</a>}
        {p.links?.linkedin && <a href={p.links.linkedin} target="_blank" rel="noreferrer" className="text-indigo-300">LinkedIn ↗</a>}
      </div>
      {p.about && <p className="mt-4 text-sm text-slate-300">{p.about}</p>}
      <div className="mt-5 grid grid-cols-3 gap-2 text-center">
        <Stat n={p.stats.lessonsPassed} label="lessons passed" />
        <Stat n={p.stats.learningChapters} label="coding chapters mastered" />
        <Stat n={p.stats.bestMockPercent === null ? '—' : `${p.stats.bestMockPercent}%`} label="best mock test" />
      </div>
      {p.track && <p className="mt-5 text-sm text-slate-300">Focus: <span className="font-semibold text-white">{p.track.name}</span></p>}
      {p.verifiedSkills.length > 0 && (
        <div className="mt-3">
          <div className="text-xs uppercase tracking-wide text-slate-500">Skills verified by CodeOrbit</div>
          <ul className="mt-1 space-y-1">{p.verifiedSkills.map((s) => <li key={s.label} className="text-sm text-emerald-200">✓ {s.label} <span className="text-[11px] text-slate-500">— {s.evidence}</span></li>)}</ul>
        </div>
      )}
      {p.projects.length > 0 && (
        <div className="mt-5">
          <div className="text-xs uppercase tracking-wide text-slate-500">Projects</div>
          <ul className="mt-2 space-y-2">
            {p.projects.map((x) => (
              <li key={`${x.title}-${x.createdAt}`} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                <div className="text-sm font-semibold text-white">{x.title} <span className="text-[11px] font-normal text-slate-500">{x.language}</span></div>
                {x.note && <p className="text-xs text-slate-300">{x.note}</p>}
                <p className="mt-1 text-[11px] text-slate-500">
                  {x.collaborators ? `Team of ${x.collaborators + 1}` : 'Solo'}{x.sharePercent !== null ? ` · wrote ${x.sharePercent}% of the code (CodeOrbit contribution record)` : ''}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Stat({ n, label }) {
  return <div className="rounded-xl bg-white/5 px-2 py-3"><div className="text-xl font-bold text-white">{n}</div><div className="text-[10px] text-slate-400">{label}</div></div>;
}

export function PublicPortfolioPage() {
  const { slug } = useParams();
  const [p, error] = useLoad(() => api.publicPortfolio(slug), [slug]);
  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-2xl">
        {error ? <Notice tone="rose">This portfolio doesn't exist or isn't public.</Notice> : !p ? <Loading /> : <PortfolioView p={p} />}
        <p className="mt-10 text-center text-[11px] text-slate-600">Made with CodeOrbit · skills marked ✓ are verified from the student's own work in CodeOrbit</p>
      </div>
    </div>
  );
}

// ---- higher studies (general guidance + official links; nothing date- or cutoff-specific) ---------------------------

const PATHS = [
  {
    title: 'M.Tech / M.E. in India', exam: 'GATE (national) or Karnataka PGCET (state)',
    text: 'GATE scores are used for M.Tech admission at IITs, NITs, IISc and many other institutes, and some public-sector companies also recruit through GATE. Karnataka PGCET is used for M.Tech admission to colleges in Karnataka.',
    links: [['KEA (Karnataka PGCET)', 'https://cetonline.karnataka.gov.in/kea/']],
    note: 'GATE is run by a different IIT or IISc each year, so its website changes — search for "GATE <year> official website" and use only the .ac.in site.'
  },
  {
    title: 'MS abroad', exam: 'Often GRE, plus an English test (TOEFL or IELTS)',
    text: 'Many universities in the USA, Canada, Europe and Australia ask for an English test; some also ask for the GRE. Requirements differ by university, so check each one\'s admissions page.',
    links: [['GRE (ETS)', 'https://www.ets.org/gre.html'], ['TOEFL (ETS)', 'https://www.ets.org/toefl.html'], ['IELTS', 'https://ielts.org']]
  },
  {
    title: 'MBA', exam: 'CAT (IIMs and many others), Karnataka PGCET for MBA in Karnataka',
    text: 'An MBA suits you if you want to move towards product, consulting or business roles. Many people work for a few years before doing one.',
    links: [['CAT', 'https://iimcat.ac.in'], ['KEA (Karnataka PGCET)', 'https://cetonline.karnataka.gov.in/kea/']]
  },
  {
    title: 'Research (PhD / research master\'s)', exam: 'Usually GATE, or the institute\'s own process',
    text: 'If you enjoy going deep into one problem, research programmes at IISc, IITs and others take students after B.E. A final-year project with a published or well-written report helps a lot.',
    links: [['NPTEL (free courses from IITs/IISc)', 'https://nptel.ac.in']]
  }
];

export function HigherStudiesPage() {
  return (
    <Frame crumbs={[{ label: 'Higher studies' }]} wide>
      <h1 className="text-2xl font-bold text-white">Higher studies</h1>
      <p className="mt-1 text-sm text-slate-400">The main routes after B.E., what each one needs, and where to read the official rules. Exam dates, fees and cutoffs change every year — always check the official site.</p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {PATHS.map((x) => (
          <section key={x.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="text-lg font-semibold text-white">{x.title}</h2>
            <div className="mt-1 text-xs text-amber-300">{x.exam}</div>
            <p className="mt-3 text-sm text-slate-300">{x.text}</p>
            {x.note && <p className="mt-2 text-xs text-slate-400">{x.note}</p>}
            <div className="mt-3 flex flex-wrap gap-3 text-xs">{x.links.map(([label, url]) => <a key={url + label} href={url} target="_blank" rel="noreferrer" className="text-indigo-300 hover:text-indigo-200">{label} ↗</a>)}</div>
          </section>
        ))}
      </div>
      <div className="mt-6"><Notice tone="indigo">The Study Path's advanced lessons include GATE-style questions, and the career guide shows which VTU electives fit each field — both help whichever route you pick.</Notice></div>
    </Frame>
  );
}
