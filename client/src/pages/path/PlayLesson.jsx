import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import RichText, { Inline } from '../../components/RichText.jsx';
import { buildCards, speakText, translateText } from './cards.js';
import { LEVELS, LESSON_ERRORS } from './PathModule.jsx';

// The "play" view of a lesson: the same written lesson, served one small card at a time instead of as a long page.
// One idea per screen, a progress bar, XP and a daily streak, step-by-step reveals instead of walls of solution text,
// a read-aloud button, and the quiz played as the last round. The cards are cut from the lesson text itself (see
// cards.js); nothing is generated here. XP and streak are kept in this browser only.

// Bigger, brighter type than the chapter view: this is read one card at a time.
const BIG = '[&_p]:text-lg [&_p]:leading-8 [&_p]:text-slate-100 [&_li]:text-lg [&_li]:leading-8 [&_li]:text-slate-100 [&_pre]:text-sm [&_pre]:leading-6';
const XP = { card: 5, correct: 20, pass: 50 };

const KINDS = {
  intro: { emoji: '🚀', label: 'Let’s go', ring: 'from-fuchsia-500/50 to-indigo-500/50' },
  warmup: { emoji: '🧩', label: 'Quick warm-up', ring: 'from-sky-500/50 to-cyan-500/50' },
  idea: { emoji: '💡', label: 'Big idea', ring: 'from-indigo-500/50 to-violet-500/50' },
  example: { emoji: '🔍', label: 'See it in action', ring: 'from-cyan-500/50 to-emerald-500/50' },
  remember: { emoji: '🧠', label: 'Lock it in', ring: 'from-emerald-500/50 to-teal-500/50' },
  worked: { emoji: '🛠️', label: 'Solve it together', ring: 'from-violet-500/50 to-fuchsia-500/50' },
  trap: { emoji: '⚠️', label: 'Watch out', ring: 'from-amber-500/50 to-orange-500/50' },
  practice: { emoji: '✏️', label: 'Your turn', ring: 'from-pink-500/50 to-rose-500/50' },
  recap: { emoji: '🏁', label: 'Recap', ring: 'from-emerald-500/50 to-sky-500/50' },
  quiz: { emoji: '🎯', label: 'Quick quiz', ring: 'from-fuchsia-500/50 to-indigo-500/50' },
  results: { emoji: '🏆', label: 'Result', ring: 'from-amber-400/50 to-fuchsia-500/50' }
};

// ---- XP and streak, kept in this browser -------------------------------------

const dayKey = (d) => d.toLocaleDateString('en-CA');

function readGame(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return { xp: Number(v?.xp) || 0, streak: Number(v?.streak) || 0, last: typeof v?.last === 'string' ? v.last : '' };
  } catch {
    return { xp: 0, streak: 0, last: '' };
  }
}

function useGame(userId) {
  const key = `codeorbit.game.${userId || 'anon'}`;
  const [game, setGame] = useState(() => readGame(key));
  const save = (next) => { try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private window: the numbers just don't persist */ } return next; };
  return {
    ...game,
    award: (points) => setGame((g) => save({ ...g, xp: g.xp + points })),
    touchStreak: () => setGame((g) => {
      const today = dayKey(new Date());
      if (g.last === today) return g;
      const yesterday = dayKey(new Date(Date.now() - 864e5));
      return save({ ...g, streak: g.last === yesterday ? g.streak + 1 : 1, last: today });
    })
  };
}

// Which cards of a lesson already paid their XP, so reloading a lesson cannot earn it again.
function readSeen(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); }
}
function writeSeen(key, set) {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch { /* not persisted in a private window */ }
}

// ---- the player ---------------------------------------------------------------

export default function PlayLesson({ code, n, u, unit, lesson, progress: initialProgress, backTo, nextTo, onRead, tools }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const game = useGame(user?.id || user?.email);
  const cards = useMemo(() => buildCards(lesson, unit), [lesson, unit]);

  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [answers, setAnswers] = useState(() => lesson.quiz.map(() => null));
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gain, setGain] = useState(0);
  const [drawer, setDrawer] = useState(null); // null | 'ask' | 'report'
  const [speaking, setSpeaking] = useState(false);
  const [attempts, setAttempts] = useState(0);
  // Kannada / Hindi help for the current card: null | { open } | { lang, loading } | { lang, text } | { lang, error }
  const [tr, setTr] = useState(null);
  const seenKey = `codeorbit.seen.${user?.id || user?.email || 'anon'}.${code}.${n}.${u}`;
  const visited = useRef(null);
  if (visited.current === null) visited.current = readSeen(seenKey);
  const alreadyPassed = useRef(Boolean(initialProgress?.quizPassed));
  const advanceRef = useRef(() => {});
  const backRef = useRef(() => {});
  const iRef = useRef(0);

  const card = cards[i];
  const firstQuiz = cards.findIndex((c) => c.type === 'quiz');
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const pct = cards.length > 1 ? Math.round((i / (cards.length - 1)) * 100) : 100;
  const level = Math.floor(game.xp / 100) + 1;

  // XP is paid for learning a lesson the first time, not for replaying one already passed (that would be farmable);
  // a replay still counts toward the daily streak.
  const earn = (points) => {
    game.touchStreak();
    if (alreadyPassed.current || points <= 0) return;
    game.award(points);
    setGain((g) => g + points);
  };

  // The position is also kept in a ref that changes at once, so two quick key presses are two steps, not one.
  function goTo(index, direction) {
    const target = Math.max(0, Math.min(cards.length - 1, index));
    iRef.current = target;
    setDir(direction);
    setI(target);
  }

  async function submit() {
    setBusy(true); setError('');
    try {
      const res = await api.pathQuiz(code, n, u, answers);
      setResult(res);
      setAttempts((a) => a + 1);
      earn(res.score * XP.correct + (res.passed && !alreadyPassed.current ? XP.pass : 0));
      if (res.passed) alreadyPassed.current = true;
      goTo(cards.length - 1, 1);
    } catch (err) {
      setError(LESSON_ERRORS[err.code] || err.message);
    } finally {
      setBusy(false);
    }
  }

  function advance() {
    const at = iRef.current;
    const current = cards[at];
    if (!current || current.type === 'results' || busy) return;
    if (current.type === 'quiz') {
      if (answers[current.q] === null) return;
      if (current.q === current.total - 1) { submit(); return; }
    } else if (!visited.current.has(current.id)) {
      visited.current.add(current.id);
      writeSeen(seenKey, visited.current);
      earn(XP.card);
    } else {
      game.touchStreak();
    }
    goTo(at + 1, 1);
  }

  function back() { if (iRef.current > 0) goTo(iRef.current - 1, -1); }

  function retry() {
    setResult(null); setError('');
    setAnswers(lesson.quiz.map(() => null));
    goTo(firstQuiz, -1);
  }

  function reviewTopic(title) {
    const at = cards.findIndex((c) => c.topicTitle === title);
    if (at >= 0) goTo(at, -1);
  }

  const cardsRef = useRef(cards);
  advanceRef.current = advance;
  backRef.current = back;
  cardsRef.current = cards;

  // Keyboard: → next, ← back, 1-4 / A-D answer a quiz question, Esc closes the help drawer.
  useEffect(() => {
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (drawer) { if (e.key === 'Escape') setDrawer(null); return; }
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') { e.preventDefault(); advanceRef.current(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); backRef.current(); }
      else if (/^[1-4a-dA-D]$/.test(e.key)) {
        setAnswers((prev) => {
          const c = cardsRef.current[iRef.current];
          if (c?.type !== 'quiz') return prev;
          const choice = /\d/.test(e.key) ? Number(e.key) - 1 : e.key.toLowerCase().charCodeAt(0) - 97;
          if (choice >= c.options.length) return prev;
          return prev.map((a, k) => (k === c.q ? choice : a));
        });
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  // A new card starts at the top, and stops any read-aloud from the previous one.
  useEffect(() => {
    window.scrollTo?.(0, 0);
    if (canSpeak) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [i, canSpeak]);
  useEffect(() => () => { if (canSpeak) window.speechSynthesis.cancel(); }, [canSpeak]);

  useEffect(() => { setTr(null); }, [i]);

  async function translateCard(lang) {
    const text = translateText(card);
    if (!text) return;
    setTr({ lang, loading: true });
    try {
      const out = await api.translate({ code, n, u, lang, text });
      setTr({ lang, text: out.text });
    } catch (err) {
      setTr({ lang, error: err.message });
    }
  }

  function toggleSpeak() {
    if (!canSpeak) return;
    const synth = window.speechSynthesis;
    if (speaking) { synth.cancel(); setSpeaking(false); return; }
    const text = speakText(card);
    if (!text) return;
    const voice = new SpeechSynthesisUtterance(text);
    voice.lang = 'en-IN';
    voice.rate = 0.95;
    voice.onend = () => setSpeaking(false);
    voice.onerror = () => setSpeaking(false);
    synth.cancel();
    synth.speak(voice);
    setSpeaking(true);
  }

  const ctx = {
    unit, lesson, progress: initialProgress, answers, result, gain, attempts, nextTo, backTo, navigate,
    setAnswer: (q, choice) => setAnswers((prev) => prev.map((a, k) => (k === q ? choice : a))),
    retry, reviewTopic, quizCards: cards.filter((c) => c.type === 'quiz')
  };

  const isQuiz = card.type === 'quiz';
  const lastQuiz = isQuiz && card.q === card.total - 1;
  const canAdvance = card.type !== 'results' && (!isQuiz || answers[card.q] !== null) && !busy;
  const continueLabel = busy ? 'Checking…'
    : card.type === 'intro' ? 'Let’s go! 🚀'
      : card.type === 'recap' && firstQuiz >= 0 ? 'Start the quiz 🎯'
        : lastQuiz ? 'Check my answers ⚡'
          : 'Continue →';

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/90 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Link to={backTo} aria-label="Leave the lesson" title="Leave the lesson" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-lg text-slate-400 hover:bg-white/10 hover:text-white">✕</Link>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Lesson progress" className="h-3 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-fuchsia-400 transition-all duration-500" style={{ width: `${Math.max(pct, 3)}%` }} />
          </div>
          <div className="flex shrink-0 items-center gap-2 text-sm font-bold">
            <span title="Days in a row you've studied" className="rounded-full bg-orange-400/15 px-2.5 py-1 text-orange-300">🔥 {game.streak}</span>
            <span key={game.xp} title={`Level ${level}`} className="xp-pop rounded-full bg-amber-400/15 px-2.5 py-1 text-amber-300">⚡ {game.xp}</span>
          </div>
        </div>
        <div className="mx-auto mt-1.5 flex max-w-3xl items-center justify-between gap-3 px-1 text-[11px] text-slate-500 sm:px-12">
          <span className="truncate">Lesson {unit.u} of {unit.total} · {unit.title}</span>
          <span className="shrink-0">Level {level} · {game.xp % 100}/100 XP</span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-x-clip px-4 py-6">
        <div key={card.id} className={`${dir > 0 ? 'card-fwd' : 'card-back'}`}>
          <CardBody card={card} ctx={ctx} />
        </div>
        {tr && card.type !== 'results' && (
          <div className="mt-4 rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-sky-200">Explain in my language:</span>
              {[['kn', 'ಕನ್ನಡ'], ['hi', 'हिंदी']].map(([k, label]) => (
                <button key={k} onClick={() => translateCard(k)} disabled={tr.loading}
                  className={`rounded-lg px-3 py-1 text-sm ${tr.lang === k ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}>{label}</button>
              ))}
              <button onClick={() => setTr(null)} aria-label="Close" className="ml-auto text-slate-400 hover:text-white">✕</button>
            </div>
            {tr.loading && <p className="mt-3 animate-pulse text-sm text-slate-300">Translating…</p>}
            {tr.text && <RichText text={tr.text} className="mt-3 text-base leading-relaxed text-white" />}
            {tr.error && <p className="mt-3 text-sm text-rose-200">{tr.error}</p>}
            {tr.text && <p className="mt-2 text-[11px] text-slate-400">Machine translation by AI — not checked by a teacher. Technical words stay in English.</p>}
          </div>
        )}
        {error && <p className="mt-4 rounded-xl bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p>}
        <p className="mt-6 text-center text-xs text-slate-600">
          <button onClick={onRead} className="underline hover:text-slate-300">Read this lesson as one long chapter instead</button>
        </p>
      </main>

      {result?.passed && card.type === 'results' && <Confetti key={attempts} />}

      <footer className="sticky bottom-0 z-20 border-t border-white/10 bg-slate-950/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <button onClick={back} disabled={i === 0} aria-label="Previous card" className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/10 text-lg hover:bg-white/20 disabled:opacity-30">←</button>
          {canSpeak && card.type !== 'results' && (
            <button onClick={toggleSpeak} aria-pressed={speaking} aria-label={speaking ? 'Stop reading aloud' : 'Read this card aloud'}
              className={`h-12 shrink-0 rounded-2xl px-3 text-sm font-semibold ${speaking ? 'bg-sky-500 text-slate-950' : 'bg-white/10 hover:bg-white/20'}`}>
              {speaking ? '⏹' : '🔊'}<span className="hidden sm:inline">{speaking ? ' Stop' : ' Listen'}</span>
            </button>
          )}
          {card.type !== 'results' && (
            <button onClick={() => setTr(tr ? null : { open: true })} aria-pressed={Boolean(tr)} aria-label="Explain this card in Kannada or Hindi"
              className={`h-12 shrink-0 rounded-2xl px-3 text-sm font-semibold ${tr ? 'bg-sky-500 text-slate-950' : 'bg-white/10 hover:bg-white/20'}`}>
              ಅ/अ<span className="hidden sm:inline"> Language</span>
            </button>
          )}
          <button onClick={() => setDrawer('ask')} aria-label="Ask a doubt or report a mistake" className="h-12 shrink-0 rounded-2xl bg-white/10 px-3 text-sm font-semibold hover:bg-white/20">💬<span className="hidden sm:inline"> Ask</span></button>
          {card.type !== 'results' && (
            <button onClick={advance} disabled={!canAdvance}
              className="h-12 min-w-0 flex-1 rounded-2xl bg-gradient-to-r from-indigo-500 to-fuchsia-500 px-4 text-base font-extrabold text-white shadow-lg shadow-fuchsia-500/20 sm:ml-auto sm:max-w-[14rem] transition hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:shadow-none">
              {continueLabel}
            </button>
          )}
        </div>
      </footer>

      {drawer && <Drawer tab={drawer} setTab={setDrawer} onClose={() => setDrawer(null)} tools={tools} />}
    </div>
  );
}

// ---- cards -----------------------------------------------------------------

function Shell({ kind, kicker, children }) {
  const k = KINDS[kind];
  return (
    <div className={`rounded-3xl bg-gradient-to-br ${k.ring} p-px shadow-2xl shadow-black/40`}>
      <div className="rounded-[calc(1.5rem-1px)] bg-slate-900 p-6 sm:p-9">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
          <span className="text-lg normal-case">{k.emoji}</span>
          <span>{k.label}</span>
          {kicker && <span className="font-normal normal-case tracking-normal text-slate-500">· {kicker}</span>}
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

function Dots({ n, at }) {
  return (
    <div className="mt-5 flex gap-1.5" aria-label={`Part ${at} of ${n}`}>
      {Array.from({ length: n }, (_, k) => <span key={k} className={`h-1.5 rounded-full ${k + 1 === at ? 'w-6 bg-indigo-400' : k + 1 < at ? 'w-3 bg-indigo-400/50' : 'w-3 bg-white/15'}`} />)}
    </div>
  );
}

function CardBody({ card, ctx }) {
  switch (card.type) {
    case 'intro': return <Intro card={card} ctx={ctx} />;
    case 'warmup': return <Warmup card={card} />;
    case 'idea':
      return (
        <Shell kind="idea" kicker={`Topic ${card.topic + 1} of ${card.topics}`}>
          <h2 className="text-2xl font-bold text-white">{card.topicTitle}</h2>
          <RichText text={card.text} className={`mt-3 ${BIG}`} />
          {card.parts > 1 && <Dots n={card.parts} at={card.part} />}
        </Shell>
      );
    case 'example':
      return (
        <Shell kind="example" kicker={card.topicTitle}>
          <RichText text={card.text} className={BIG} />
          {card.parts > 1 && <Dots n={card.parts} at={card.part} />}
        </Shell>
      );
    case 'remember':
      return (
        <Shell kind="remember" kicker={card.topicTitle}>
          <h2 className="text-2xl font-bold text-white">Remember these</h2>
          <ul className="mt-4 space-y-3">
            {card.points.map((p, k) => (
              <li key={k} className="rise-in flex gap-3 rounded-2xl bg-emerald-500/10 px-4 py-3 text-lg leading-8 text-emerald-50" style={{ animationDelay: `${k * 0.18}s` }}>
                <span aria-hidden>✅</span><span><Inline text={p} /></span>
              </li>
            ))}
          </ul>
        </Shell>
      );
    case 'worked':
      return (
        <Shell kind="worked" kicker={`Example ${card.n} of ${card.total}`}>
          <h2 className="text-2xl font-bold text-white">{card.title || `Example ${card.n}`}</h2>
          <RichText text={card.problem} className={`mt-3 ${BIG}`} />
          <StepReveal steps={card.steps} nudge="Try it on paper first. When you're ready, reveal the solution one step at a time." />
        </Shell>
      );
    case 'trap':
      return (
        <Shell kind="trap" kicker={card.parts > 1 ? `${card.part} of ${card.parts}` : undefined}>
          <h2 className="text-2xl font-bold text-white">Mistakes students make</h2>
          <ul className="mt-4 space-y-3">
            {card.items.map((p, k) => (
              <li key={k} className="rise-in flex gap-3 rounded-2xl bg-amber-500/10 px-4 py-3 text-lg leading-8 text-amber-50" style={{ animationDelay: `${k * 0.2}s` }}>
                <span aria-hidden>⚠️</span><span><Inline text={p} /></span>
              </li>
            ))}
          </ul>
        </Shell>
      );
    case 'practice': return <Practice card={card} />;
    case 'recap':
      return (
        <Shell kind="recap">
          <h2 className="text-2xl font-bold text-white">What you just learned</h2>
          <ul className="mt-4 space-y-3">
            {card.points.map((p, k) => (
              <li key={k} className="rise-in flex gap-3 rounded-2xl bg-sky-500/10 px-4 py-3 text-lg leading-8 text-sky-50" style={{ animationDelay: `${k * 0.15}s` }}>
                <span aria-hidden>⭐</span><span><Inline text={p} /></span>
              </li>
            ))}
          </ul>
          {card.quizCount > 0 && <p className="mt-5 text-base text-slate-300">Next: a {card.quizCount}-question quiz. Get {Math.ceil(card.quizCount * 0.7)} right to pass — you've got this. 💪</p>}
        </Shell>
      );
    case 'quiz': return <QuizCard card={card} ctx={ctx} />;
    case 'results': return <Results ctx={ctx} />;
    default: return null;
  }
}

function Intro({ card, ctx }) {
  const level = LEVELS[ctx.unit.level] || LEVELS.core;
  const p = ctx.progress;
  return (
    <Shell kind="intro" kicker={`Lesson ${ctx.unit.u} of ${ctx.unit.total}`}>
      <span className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${level.badge}`}>{level.label}</span>
      <h1 className="mt-3 text-3xl font-extrabold leading-tight text-white sm:text-4xl">{card.title}</h1>
      {card.goal && <p className="mt-3 text-lg leading-8 text-fuchsia-200">🎯 By the end: <Inline text={card.goal} /></p>}
      <RichText text={card.overview} className={`mt-4 ${BIG}`} />
      <div className="mt-5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">What we'll cover</div>
        <div className="mt-2 flex flex-wrap gap-2">
          {card.topics.map((t, k) => <span key={k} className="rounded-full bg-white/10 px-3 py-1 text-sm text-slate-200">{k + 1}. {t}</span>)}
        </div>
      </div>
      <p className="mt-5 text-sm text-slate-400">⏱ About {card.minutes} minutes · press <kbd className="rounded bg-white/10 px-1.5">→</kbd> or tap Continue to move on</p>
      {p?.quizPassed && <p className="mt-2 text-sm text-emerald-300">✅ You passed this lesson before (best {p.bestScore}/{p.total}). Replay it any time.</p>}
      <p className="mt-4 rounded-xl bg-white/5 px-3 py-2 text-xs leading-relaxed text-slate-400">
        {ctx.lesson.reviewed
          ? `Reviewed${ctx.lesson.reviewerName ? ` by ${ctx.lesson.reviewerName}` : ''}. If you still spot a mistake, tap 💬 Ask and report it.`
          : 'Written by AI from VTU’s official syllabus and not yet checked by a teacher. If something looks wrong, tap 💬 Ask and report it.'}
      </p>
    </Shell>
  );
}

function Warmup({ card }) {
  const [ticked, setTicked] = useState(() => new Set());
  const toggle = (k) => setTicked((prev) => { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next; });
  return (
    <Shell kind="warmup">
      <h2 className="text-2xl font-bold text-white">Do you already know these?</h2>
      <p className="mt-1 text-base text-slate-400">Tap the ones you know. Don't know one? No problem — we start gently.</p>
      <ul className="mt-4 space-y-2">
        {card.items.map((p, k) => {
          const on = ticked.has(k);
          return (
            <li key={k}>
              <button onClick={() => toggle(k)} aria-pressed={on}
                className={`flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left text-base transition active:scale-[.99] ${on ? 'border-emerald-400/60 bg-emerald-500/10 text-emerald-100' : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'}`}>
                <span aria-hidden>{on ? '✅' : '⬜'}</span><span><Inline text={p} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}

// A solution shown one step at a time, so the student follows it instead of skimming a wall of text.
function StepReveal({ steps, nudge }) {
  const [shown, setShown] = useState(0);
  if (!steps.length) return null;
  return (
    <div className="mt-5">
      {shown === 0 && <p className="text-sm text-slate-400">{nudge}</p>}
      <ol className="mt-3 space-y-3">
        {steps.slice(0, shown).map((s, k) => (
          <li key={k} className="rise-in rounded-2xl border border-emerald-400/20 bg-emerald-500/5 px-4 py-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Step {k + 1}{steps.length > 1 ? ` of ${steps.length}` : ''}</div>
            <RichText text={s} className={BIG} />
          </li>
        ))}
      </ol>
      {shown < steps.length ? (
        <button onClick={() => setShown(shown + 1)} className="mt-4 rounded-2xl bg-emerald-500 px-5 py-3 text-base font-bold text-slate-950 transition hover:bg-emerald-400 active:scale-95">
          {shown === 0 ? '👀 Show me the solution' : `➕ Next step (${shown + 1} of ${steps.length})`}
        </button>
      ) : (
        <p className="mt-4 text-sm font-semibold text-emerald-300">✓ That's the whole solution.</p>
      )}
    </div>
  );
}

function Practice({ card }) {
  const [hint, setHint] = useState(false);
  return (
    <Shell kind="practice" kicker={`${card.n} of ${card.total} · not graded`}>
      <RichText text={card.problem} className={BIG} />
      {card.hint && (
        <div className="mt-4">
          <button onClick={() => setHint((v) => !v)} className="rounded-xl bg-amber-400/15 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-400/25">{hint ? 'Hide the hint' : '💡 I need a hint'}</button>
          {hint && <div className="rise-in mt-2 rounded-2xl bg-amber-500/10 px-4 py-3 text-base leading-7 text-amber-50"><Inline text={card.hint} /></div>}
        </div>
      )}
      <StepReveal steps={card.steps} nudge="Work it out on paper first — then check yourself, one step at a time." />
    </Shell>
  );
}

function QuizCard({ card, ctx }) {
  const chosen = ctx.answers[card.q];
  return (
    <Shell kind="quiz" kicker={`Question ${card.q + 1} of ${card.total}`}>
      <RichText text={card.question} className="[&_p]:text-xl [&_p]:font-semibold [&_p]:leading-8 [&_p]:text-white [&_pre]:text-sm" />
      <div className="mt-5 space-y-3">
        {card.options.map((o, oi) => {
          const on = chosen === oi;
          return (
            <button key={oi} onClick={() => ctx.setAnswer(card.q, oi)} aria-pressed={on}
              className={`flex w-full items-start gap-3 rounded-2xl border-2 px-4 py-3 text-left text-base transition active:scale-[.99] ${on ? 'border-indigo-400 bg-indigo-500/20 text-white' : 'border-white/10 bg-white/5 text-slate-200 hover:border-white/30'}`}>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm font-bold ${on ? 'bg-indigo-400 text-slate-950' : 'bg-white/10 text-slate-300'}`}>{'ABCD'[oi]}</span>
              <span className="pt-0.5"><Inline text={o} /></span>
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-slate-500">Tip: press 1–4 (or A–D) to choose, → to continue.</p>
    </Shell>
  );
}

function Results({ ctx }) {
  const { result, unit, nextTo, backTo, navigate, quizCards } = ctx;

  if (quizCards.length === 0 || !result) {
    return (
      <Shell kind="results">
        <h2 className="text-3xl font-extrabold text-white">That's the lesson! 🎉</h2>
        <p className="mt-2 text-lg text-slate-300">You moved through every card. +{ctx.gain} XP.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {nextTo ? <button onClick={() => navigate(nextTo)} className="rounded-2xl bg-gradient-to-r from-indigo-500 to-fuchsia-500 px-6 py-3 font-extrabold">Next lesson →</button> : null}
          <Link to={backTo} className="rounded-2xl bg-white/10 px-6 py-3 font-semibold hover:bg-white/20">Back to the module</Link>
        </div>
      </Shell>
    );
  }

  const pct = Math.round((result.score / result.total) * 100);
  const need = Math.ceil(result.total * 0.7);
  const weak = [...new Set(result.results.map((r) => r.revisit).filter(Boolean))];
  return (
    <Shell kind="results" kicker={`Lesson ${unit.u} of ${unit.total}`}>
      <div className="flex flex-wrap items-center gap-6">
        <div className="grid h-32 w-32 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${result.passed ? '#34d399' : '#fbbf24'} ${pct}%, rgba(255,255,255,.1) 0)` }}>
          <div className="grid h-[6.5rem] w-[6.5rem] place-items-center rounded-full bg-slate-900 text-center"><span className="text-3xl font-extrabold text-white">{result.score}<span className="text-lg text-slate-500">/{result.total}</span></span></div>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-3xl font-extrabold text-white">{result.passed ? 'Lesson passed! 🎉' : 'So close! 💪'}</h2>
          <p className="mt-1 text-base text-slate-300">
            {result.passed ? 'Brilliant work — that lesson is yours now.' : `You need ${need} right to pass. You got ${result.score}. One more go — you'll nail it.`}
          </p>
          <p className="mt-2 inline-block rounded-full bg-amber-400/15 px-3 py-1 text-sm font-bold text-amber-300">+{ctx.gain} XP this lesson</p>
        </div>
      </div>

      {result.passed && result.summary?.passed && <p className="mt-4 rounded-2xl bg-emerald-500/10 px-4 py-3 text-base font-semibold text-emerald-200">🎓 That completes the required lessons — module passed!</p>}

      {!result.passed && weak.length > 0 && (
        <div className="mt-5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Quick refresh before you retry</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {weak.map((t) => <button key={t} onClick={() => ctx.reviewTopic(t)} className="rounded-full bg-amber-400/15 px-3 py-1.5 text-sm font-semibold text-amber-200 hover:bg-amber-400/25">↺ {t}</button>)}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {!result.passed && <button onClick={ctx.retry} className="rounded-2xl bg-gradient-to-r from-indigo-500 to-fuchsia-500 px-6 py-3 font-extrabold">Try the quiz again</button>}
        {result.passed && nextTo && <button onClick={() => navigate(nextTo)} className="rounded-2xl bg-gradient-to-r from-indigo-500 to-fuchsia-500 px-6 py-3 font-extrabold">Next lesson →</button>}
        <Link to={backTo} className="rounded-2xl bg-white/10 px-6 py-3 font-semibold hover:bg-white/20">Back to the module</Link>
      </div>

      <details className="mt-6 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-300">See how each question went</summary>
        <ol className="mt-3 space-y-3">
          {quizCards.map((q, k) => {
            const r = result.results[k];
            return (
              <li key={k} className={`rounded-xl px-3 py-2 text-sm ${r.correct ? 'bg-emerald-500/10 text-emerald-100' : 'bg-rose-500/10 text-rose-100'}`}>
                <div className="font-semibold">{r.correct ? '✅' : '❌'} Q{k + 1}. <Inline text={q.question} /></div>
                {r.why && <div className="mt-1 text-slate-300"><Inline text={r.why} /></div>}
              </li>
            );
          })}
        </ol>
      </details>
    </Shell>
  );
}

// ---- extras ----------------------------------------------------------------

const CONFETTI_COLORS = ['#f472b6', '#818cf8', '#34d399', '#fbbf24', '#38bdf8', '#fb7185'];

function Confetti() {
  const bits = useMemo(() => Array.from({ length: 48 }, (_, k) => ({
    left: Math.random() * 100, delay: Math.random() * 0.9, dur: 2.4 + Math.random() * 1.8,
    color: CONFETTI_COLORS[k % CONFETTI_COLORS.length], size: 6 + Math.random() * 6
  })), []);
  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
      {bits.map((b, k) => <span key={k} className="confetti" style={{ left: `${b.left}%`, width: b.size, height: b.size * 1.6, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s` }} />)}
    </div>
  );
}

function Drawer({ tab, setTab, onClose, tools }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-label="Ask, discuss or report" onClick={(e) => e.stopPropagation()} className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl border border-white/10 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2 text-sm font-semibold">
            {[['ask', '💬 Ask AI'], ['forum', '👥 Classmates'], ['report', '⚑ Report a mistake']].filter(([k]) => tools[k]).map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} className={`rounded-xl px-3 py-1.5 ${tab === k ? 'bg-indigo-500 text-white' : 'bg-white/10 text-slate-300'}`}>{label}</button>
            ))}
          </div>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-xl text-lg text-slate-400 hover:bg-white/10 hover:text-white">✕</button>
        </div>
        <div className={tab === 'forum' ? '-mt-4' : '-mt-6'}>{tools[tab]}</div>
      </div>
    </div>
  );
}
