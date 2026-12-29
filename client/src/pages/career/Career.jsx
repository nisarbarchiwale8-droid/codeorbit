import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import PathLayout, { Notice, Loading } from '../path/PathLayout.jsx';

const ROOT = { to: '/career', label: 'Career guide' };
const BRANCH_SHORT = { cse: 'CSE', aiml: 'AI&ML' };

// The career guide: a short interest quiz that suggests a track (also using what the student has
// really done in CodeOrbit), then for any track a roadmap, the VTU electives that fit, semester-8
// NPTEL guidance, a skill-gap check and sourced job facts.
export default function CareerHome() {
  const [meta, setMeta] = useState(null);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [retake, setRetake] = useState(false);

  const load = useCallback(() => Promise.all([api.careerMeta(), api.careerMe()])
    .then(([m, d]) => { setMeta(m); setMe(d); })
    .catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  if (error) return <PathLayout root={ROOT}><Notice tone="rose">{error}</Notice></PathLayout>;
  if (!meta || !me) return <PathLayout root={ROOT}><Loading>Loading your career guide…</Loading></PathLayout>;

  const done = me.career?.branch && me.suggestions.length > 0;
  if (!done || retake) {
    return (
      <PathLayout root={ROOT}>
        <Quiz meta={meta} initial={me.career} onCancel={done ? () => setRetake(false) : null}
          onDone={async () => { await load(); setRetake(false); }} />
      </PathLayout>
    );
  }
  return <Results meta={meta} me={me} onRetake={() => setRetake(true)} onChanged={load} />;
}

// A track opened directly (from "see all tracks").
export function CareerTrackPage() {
  const { id } = useParams();
  const [meta, setMeta] = useState(null);
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => Promise.all([api.careerMeta(), api.careerMe()])
    .then(([m, d]) => { setMeta(m); setMe(d); })
    .catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const name = meta?.tracks.find((t) => t.id === id)?.name || 'Track';
  if (error) return <PathLayout root={ROOT}><Notice tone="rose">{error}</Notice></PathLayout>;
  if (!meta || !me) return <PathLayout root={ROOT}><Loading /></PathLayout>;
  return (
    <PathLayout root={ROOT} crumbs={[{ label: name }]} wide>
      <TrackDetail key={id} id={id} meta={meta} branch={me.career?.branch} isChosen={me.career?.chosenTrack === id}
        onChoose={async () => { await api.careerSaveMe({ chosenTrack: id }); await load(); }} />
    </PathLayout>
  );
}

// ---- the quiz -----------------------------------------------------------------------------------

function Quiz({ meta, initial, onDone, onCancel }) {
  const [step, setStep] = useState(0);
  const [branch, setBranch] = useState(initial?.branch || null);
  const [answers, setAnswers] = useState(initial?.answers || {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const count = meta.questions.length;
  const q = step > 0 ? meta.questions[step - 1] : null;

  async function finish(finalAnswers) {
    setSaving(true); setError('');
    try {
      await api.careerSaveMe({ branch, answers: finalAnswers });
      await onDone();
    } catch (e) {
      setError(e.message); setSaving(false);
    }
  }

  function choose(optionId) {
    if (saving) return;
    if (step === 0) { setBranch(optionId); setStep(1); return; }
    const next = { ...answers, [q.id]: optionId };
    setAnswers(next);
    if (step === count) finish(next); else setStep(step + 1);
  }

  const options = step === 0 ? meta.branches.map((b) => ({ id: b.id, text: b.label })) : q.options;
  const selected = step === 0 ? branch : answers[q.id];

  // Number keys pick an option; ← goes back.
  useEffect(() => {
    function onKey(e) {
      if (e.target.closest?.('input, textarea, select')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) choose(options[n - 1].id);
      if (e.key === 'ArrowLeft' && step > 0) setStep(step - 1);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Find your track</h1>
        {onCancel && <button onClick={onCancel} className="text-sm text-slate-400 hover:text-white">Cancel</button>}
      </div>
      <p className="mt-1 text-sm text-slate-400">
        {count + 1} quick questions. There are no right answers — pick what sounds most like you.
      </p>

      <div className="mt-6 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${(step / (count + 1)) * 100}%` }} />
        </div>
        <span className="text-xs text-slate-400">{step + 1} / {count + 1}</span>
      </div>

      <div key={step} className="rise-in mt-6 rounded-2xl border border-white/10 bg-white/5 p-6">
        <h2 className="text-lg font-semibold text-white">{step === 0 ? 'Which branch are you in?' : q.text}</h2>
        {step === 0 && (
          <p className="mt-1 text-xs text-slate-400">
            Electives differ by branch. CodeOrbit has the official VTU lists for CSE and AI&amp;ML; if you are in another CS branch, pick the closer one — your electives may differ.
          </p>
        )}
        <div className="mt-4 grid gap-2">
          {options.map((o, i) => (
            <button key={o.id} onClick={() => choose(o.id)} disabled={saving}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                selected === o.id ? 'border-emerald-400 bg-emerald-500/15 text-white' : 'border-white/10 text-slate-200 hover:border-white/25 hover:bg-white/5'}`}>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-xs text-slate-300">{i + 1}</span>
              {o.text}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm">
        <button onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0 || saving} className="text-slate-400 hover:text-white disabled:opacity-30">← Back</button>
        {saving && <span className="animate-pulse text-slate-400">Working out your matches…</span>}
      </div>
      {error && <div className="mt-4"><Notice tone="rose">{error}</Notice></div>}
    </div>
  );
}

// ---- results --------------------------------------------------------------------------------------

function Results({ meta, me, onRetake, onChanged }) {
  const top = me.suggestions.slice(0, 3);
  const rest = me.suggestions.slice(3);
  const chosen = me.career.chosenTrack;
  const showId = chosen || top[0]?.id;

  async function choose(id) {
    await api.careerSaveMe({ chosenTrack: id });
    await onChanged();
  }

  return (
    <PathLayout root={ROOT} wide>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Your career guide</h1>
          <p className="mt-1 text-sm text-slate-400">{BRANCH_SHORT[me.career.branch]} · VTU 2022 scheme</p>
        </div>
        <button onClick={onRetake} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5">Retake the quiz</button>
      </div>

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Tracks that fit you best</h2>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {top.map((s, i) => (
          <div key={s.id} className={`flex flex-col rounded-2xl border p-5 ${s.id === showId ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/10 bg-white/5'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-400">{i === 0 ? 'Best match' : `#${i + 1}`}</span>
              <span className="text-sm font-semibold text-emerald-300">{s.match}%</span>
            </div>
            <div className="mt-1 text-lg font-semibold text-white">{s.name}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-emerald-400" style={{ width: `${s.match}%` }} />
            </div>
            <p className="mt-3 text-xs text-slate-300">{s.tagline}</p>
            <ul className="mt-3 space-y-1 text-[11px] leading-snug text-slate-400">
              {s.reasons.slice(0, 3).map((r) => <li key={r}>• {r}</li>)}
            </ul>
            <div className="mt-auto pt-4">
              {chosen === s.id
                ? <span className="text-xs font-medium text-emerald-300">✓ Your track</span>
                : <button onClick={() => choose(s.id)} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400">Choose this track</button>}
            </div>
          </div>
        ))}
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-slate-400 hover:text-white">See all {me.suggestions.length} tracks</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {rest.map((s) => (
            <Link key={s.id} to={`/career/track/${s.id}`} className="flex items-center justify-between rounded-lg border border-white/10 px-3 py-2 hover:bg-white/5">
              <span className="text-slate-200">{s.name}</span>
              <span className="text-xs text-slate-400">{s.match}%</span>
            </Link>
          ))}
        </div>
      </details>

      <div className="mt-5">
        <Notice tone="indigo">
          Matches combine your quiz answers with what you have actually done in CodeOrbit (Study Path quizzes and Learning Mode chapters).
          They are a starting point, not a verdict — talk to seniors and teachers too, and change track any time.
        </Notice>
      </div>

      <p className="mt-3 text-sm"><Link to="/placement" className="text-sky-300 hover:text-sky-200">🎓 Ready to prepare? Aptitude, DSA, mock coding rounds and interviews →</Link></p>

      {showId && (
        <div className="mt-10 border-t border-white/10 pt-8">
          <TrackDetail key={`${showId}-${me.career.branch}`} id={showId} meta={meta} branch={me.career.branch}
            isChosen={chosen === showId} onChoose={() => choose(showId)} />
        </div>
      )}
    </PathLayout>
  );
}

// ---- one track ----------------------------------------------------------------------------------

const TABS = [
  ['roadmap', 'Roadmap'], ['electives', 'Electives'], ['nptel', 'NPTEL & internship'], ['skills', 'Skills'], ['jobs', 'Jobs']
];

function TrackDetail({ id, meta, branch: initialBranch, isChosen, onChoose }) {
  const [branch, setBranch] = useState(initialBranch || 'cse');
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('roadmap');
  const [error, setError] = useState('');
  const trackName = useMemo(() => Object.fromEntries(meta.tracks.map((t) => [t.id, t.name])), [meta]);

  const load = useCallback(() => api.careerTrack(id, branch).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), [id, branch]);
  useEffect(() => { load(); }, [load]);

  async function changeBranch(b) {
    setBranch(b);
    try { await api.careerSaveMe({ branch: b }); } catch { /* showing the other branch still works */ }
  }

  if (error) return <Notice tone="rose">{error}</Notice>;
  if (!data) return <Loading>Loading the track…</Loading>;
  const t = data.track;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h2 className="text-2xl font-bold text-white">{t.name}</h2>
          <p className="mt-1 text-sm text-slate-300">{t.what}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {t.roles.map((r) => <span key={r} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-slate-200">{r}</span>)}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          {isChosen
            ? <span className="rounded-lg border border-emerald-400/40 px-3 py-1.5 text-xs text-emerald-200">✓ Your track</span>
            : <button onClick={onChoose} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-emerald-400">Make this my track</button>}
          <label className="text-[11px] text-slate-400">
            Showing for{' '}
            <select value={branch} onChange={(e) => changeBranch(e.target.value)} className="rounded border border-white/10 bg-slate-900 px-1.5 py-0.5 text-slate-200">
              {meta.branches.map((b) => <option key={b.id} value={b.id}>{BRANCH_SHORT[b.id]}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-1 border-b border-white/10">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px rounded-t-lg border-b-2 px-3 py-2 text-sm ${tab === k ? 'border-emerald-400 text-white' : 'border-transparent text-slate-400 hover:text-white'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === 'roadmap' && <Roadmap data={data} />}
        {tab === 'electives' && <Electives data={data} trackName={trackName} />}
        {tab === 'nptel' && <Nptel data={data} />}
        {tab === 'skills' && <Skills data={data} onChanged={load} />}
        {tab === 'jobs' && <Jobs data={data} onChanged={load} />}
      </div>
    </div>
  );
}

function Roadmap({ data }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {data.roadmap.map((y) => (
        <div key={y.year} className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-lg font-semibold text-white">Year {y.year}</h3>
            <span className="text-xs text-slate-500">Semesters {y.semesters.join(' & ')}</span>
          </div>

          <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-slate-500">From your VTU syllabus</h4>
          {y.vtu.length ? (
            <ul className="mt-1.5 space-y-1 text-sm">
              {y.vtu.map((c) => (
                <li key={c.code} className="text-slate-200">
                  {c.title} <span className="text-[11px] text-slate-500">{c.code}{c.sem ? ` · sem ${c.sem}` : ''}</span>
                  {c.note && <span className="ml-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">{c.note}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="mt-1.5 text-xs text-slate-500">No required course in these semesters is specific to this track — your electives and own learning carry it.</p>}

          {y.electives.length > 0 && (
            <>
              <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Electives to consider</h4>
              <ul className="mt-1.5 space-y-1 text-sm">
                {y.electives.map((e) => (
                  <li key={`${e.sem}-${e.key}`} className="text-slate-200">
                    <span className="text-slate-500">Sem {e.sem}{e.kind === 'open' ? ' (open elective)' : ''}:</span> {e.picks.map((p) => p.title).join(' or ')}
                  </li>
                ))}
              </ul>
            </>
          )}

          <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Learn on your own</h4>
          <ul className="mt-1.5 space-y-1.5 text-sm text-slate-300">
            {y.own.map((o) => <li key={o} className="flex gap-2"><span className="text-emerald-400">→</span><span>{o}</span></li>)}
          </ul>

          {y.sem8 && (
            <p className="mt-4 rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-400">
              Semester 8: NPTEL electives and an internship{y.sem8.internship ? ` (${y.sem8.internship.code})` : ''} — see the NPTEL &amp; internship tab.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function Electives({ data, trackName }) {
  const bySem = [3, 4, 5, 6, 7].map((sem) => ({ sem, groups: data.electives.filter((g) => g.sem === sem) })).filter((s) => s.groups.length);
  return (
    <div>
      <Notice tone="indigo">
        From the official VTU 2022 scheme for {BRANCH_SHORT[data.branch]}. Options are matched to tracks by course title — read each syllabus and ask seniors before you choose.
      </Notice>
      <div className="mt-5 space-y-6">
        {bySem.map(({ sem, groups }) => (
          <section key={sem}>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Semester {sem}</h3>
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              {groups.map((g) => (
                <div key={g.key} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="text-xs text-slate-400">{g.kind === 'open' ? 'Open elective' : 'Professional elective'} · pick one</div>
                  {g.kind === 'open' && <p className="mt-1 text-[11px] text-slate-500">Open electives offered by your own department usually can't be taken — check with your department.</p>}
                  <ul className="mt-2 space-y-1.5">
                    {g.options.map((o) => (
                      <li key={o.code} className={`rounded-lg px-2.5 py-1.5 text-sm ${o.recommended ? 'bg-emerald-500/15 text-white' : 'text-slate-300'}`}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={o.unknown ? 'italic text-slate-500' : ''}>{o.title}</span>
                          <span className="text-[10px] text-slate-500">{o.code}</span>
                          {o.recommended && <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] text-emerald-200">fits {data.track.name}</span>}
                        </div>
                        {(o.fits.length > 0 || o.ownDept) && (
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {o.fits.filter((f) => f !== data.track.id).map((f) => (
                              <span key={f} className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400">{trackName[f]}</span>
                            ))}
                            {o.ownDept && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">your own department's open elective</span>}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {!g.anyRecommended && <p className="mt-2 text-[11px] text-slate-500">None of these is specific to {data.track.name} — pick the one you find most interesting.</p>}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function Nptel({ data }) {
  const n = data.nptel;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h3 className="text-lg font-semibold text-white">Semester 8</h3>
        <p className="mt-2 text-sm text-slate-300">{n.note}</p>
        {n.internship && (
          <p className="mt-3 text-sm text-slate-300">Internship course: <span className="text-white">{n.internship.title}</span> <span className="text-xs text-slate-500">({n.internship.code})</span></p>
        )}
        <p className="mt-3 text-xs text-slate-400">Aim the internship at your track: it is the strongest line on a fresher's resume.</p>
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h3 className="text-lg font-semibold text-white">NPTEL topics to look for</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {n.searchTopics.map((s) => <span key={s} className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-200">{s}</span>)}
        </div>
        <a href={n.catalogue} target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm text-indigo-300 hover:text-indigo-200">Open the NPTEL course catalogue ↗</a>
        <div className="mt-4"><Notice tone="amber">{n.caution}</Notice></div>
      </div>
    </div>
  );
}

function Skills({ data, onChanged }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const verified = data.skills.filter((s) => s.status === 'verified').length;
  const self = data.skills.filter((s) => s.status === 'self').length;
  const total = data.skills.length;

  async function toggle(skill) {
    setBusy(skill.id); setError('');
    // Self-marks are stored for every track together, so keep the ones from other tracks too.
    try {
      const me = await api.careerMe();
      const current = new Set(me.career?.selfSkills || []);
      if (current.has(skill.id)) current.delete(skill.id); else current.add(skill.id);
      await api.careerSaveMe({ selfSkills: [...current] });
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div>
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-300">Skills for {data.track.name}</span>
          <span className="text-slate-400">{verified} verified · {self} marked by you · {total - verified - self} to learn</span>
        </div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-emerald-400" style={{ width: `${(verified / total) * 100}%` }} />
          <div className="h-full bg-amber-400" style={{ width: `${(self / total) * 100}%` }} />
        </div>
      </div>
      {error && <div className="mt-3"><Notice tone="rose">{error}</Notice></div>}
      <ul className="mt-4 grid gap-2 md:grid-cols-2">
        {data.skills.map((s) => (
          <li key={s.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 px-4 py-3">
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
              s.status === 'verified' ? 'bg-emerald-500 text-slate-950' : s.status === 'self' ? 'bg-amber-400 text-slate-950' : 'border border-white/25 text-transparent'}`}>✓</span>
            <div className="min-w-0 flex-1">
              <div className="text-sm text-white">{s.label}</div>
              {s.status === 'verified' && <div className="text-[11px] text-emerald-300">Verified by CodeOrbit: {s.evidence}</div>}
              {s.status === 'self' && <div className="text-[11px] text-amber-300">Marked by you</div>}
              {s.status !== 'verified' && s.howToVerify && <div className="text-[11px] text-slate-500">CodeOrbit can verify this: {s.howToVerify}.</div>}
            </div>
            {s.status !== 'verified' && (
              <button onClick={() => toggle(s)} disabled={busy === s.id}
                className="shrink-0 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-300 hover:bg-white/5 disabled:opacity-40">
                {s.status === 'self' ? 'Undo' : 'I’ve learned this'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Jobs({ data, onChanged }) {
  const [form, setForm] = useState({ statement: '', source: '', url: '', asOf: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function add(e) {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      await api.careerAddFact({ trackId: data.track.id, ...form });
      setForm({ statement: '', source: '', url: '', asOf: '' });
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(id) {
    try { await api.careerDeleteFact(id); await onChanged(); } catch (err) { setError(err.message); }
  }

  return (
    <div>
      {data.facts.length ? (
        <ul className="space-y-3">
          {data.facts.map((f) => (
            <li key={f.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="text-sm text-white">{f.statement}</p>
              <p className="mt-1 text-[11px] text-slate-400">
                Source: <a href={f.url} target="_blank" rel="noreferrer" className="text-indigo-300 hover:text-indigo-200">{f.source} ↗</a> · as of {f.asOf}
                {f.addedByName ? ` · added by ${f.addedByName}` : ''}
              </p>
              {data.canEditFacts && <button onClick={() => remove(f.id)} className="mt-2 text-[11px] text-rose-300 hover:text-rose-200">Remove</button>}
            </li>
          ))}
        </ul>
      ) : (
        <Notice tone="indigo">
          No verified job figures for {data.track.name} yet. CodeOrbit only shows job numbers that come with a source and a date, so nothing here is guessed.
          {data.canEditFacts ? ' You can add one below.' : ' A teacher or platform admin can add them.'}
        </Notice>
      )}

      {data.canEditFacts && (
        <form onSubmit={add} className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
          <h3 className="text-sm font-semibold text-white">Add a sourced fact</h3>
          <p className="mt-1 text-[11px] text-slate-400">Only add figures you have read in the source yourself. Every fact needs the link and the date of the figure.</p>
          <textarea value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} rows={2} maxLength={300}
            placeholder="The fact, in one sentence" className="mt-3 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-emerald-400" />
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="Source name"
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-emerald-400" />
            <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…"
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-emerald-400" />
            <input value={form.asOf} onChange={(e) => setForm({ ...form, asOf: e.target.value })} placeholder="Date of figure (YYYY-MM)"
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-emerald-400" />
          </div>
          {error && <div className="mt-3"><Notice tone="rose">{error}</Notice></div>}
          <button disabled={saving} className="mt-3 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-40">
            {saving ? 'Saving…' : 'Add fact'}
          </button>
        </form>
      )}
    </div>
  );
}
