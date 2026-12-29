import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import PathLayout, { Notice, Loading } from './PathLayout.jsx';

const KIND_LABEL = {
  ETC: 'Emerging Technology course', PLC: 'Programming Language course',
  'EN-COMM': 'English', 'EN-WRITE': 'English', KANNADA: 'Kannada', CONSTITUTION: 'Constitution',
  DESIGN: 'Design thinking', HEALTH: 'Health'
};

// The first-year study path: choose a Physics/Chemistry group and the electives
// the scheme asks for, then see every course with the student's progress.
// The study path, year by year: year 1 (shared first-year syllabus, Physics/Chemistry group) and years 2–4
// (semesters 3–8 of the student's branch, with their elective choices).
export default function PathHome() {
  const [state, setState] = useState({ loading: true, error: '', profile: null, upper: null });
  const [editing, setEditing] = useState(false);
  const [year, setYear] = useState(null);

  const load = useCallback(() => api.pathMe()
    .then((d) => setState({ loading: false, error: '', profile: d.profile, upper: d.upper }))
    .catch((err) => setState({ loading: false, error: err.message, profile: null, upper: null })), []);
  useEffect(() => { load(); }, [load]);

  if (state.loading) return <PathLayout><Loading>Loading your study path…</Loading></PathLayout>;
  if (state.error) return <PathLayout><Notice tone="rose">{state.error}</Notice></PathLayout>;

  const shown = year ?? state.upper?.year ?? 1;
  return (
    <PathLayout wide>
      <YearTabs year={shown} onPick={(y) => { setYear(y); setEditing(false); }} />
      {shown === 1 ? (
        (!state.profile || editing)
          ? <Onboarding initial={state.profile} onCancel={state.profile ? () => setEditing(false) : null} onSaved={() => { setEditing(false); load(); }} />
          : <Plan profile={state.profile} onEdit={() => setEditing(true)} />
      ) : (
        <UpperYear year={shown} upper={state.upper} onChanged={load} />
      )}
    </PathLayout>
  );
}

const YEARS = [[1, 'Sem 1–2'], [2, 'Sem 3–4'], [3, 'Sem 5–6'], [4, 'Sem 7–8']];

function YearTabs({ year, onPick }) {
  return (
    <div className="mb-8 grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-white/5 p-1">
      {YEARS.map(([y, sems]) => (
        <button key={y} onClick={() => onPick(y)}
          className={`rounded-xl px-2 py-2 text-center ${year === y ? 'bg-indigo-500 text-white' : 'text-slate-300 hover:bg-white/5'}`}>
          <div className="text-sm font-semibold">Year {y}</div>
          <div className="text-[10px] opacity-70">{sems}</div>
        </button>
      ))}
    </div>
  );
}

const BRANCH_LABEL = { cse: 'Computer Science & Engineering', aiml: 'AI & Machine Learning' };

function BranchSetup({ initial, onSaved, onCancel }) {
  const [branch, setBranch] = useState(initial?.branch || null);
  const [now, setNow] = useState(initial?.year || 2);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true); setError('');
    try { await api.pathSaveBranch({ branch, year: now }); onSaved(); } catch (e) { setError(e.message); setSaving(false); }
  }
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold text-white">{initial ? 'Change your branch' : 'Set up years 2–4'}</h1>
      <p className="mt-1 text-sm text-slate-400">From semester 3, VTU's syllabus depends on your branch. CodeOrbit has the official 2022-scheme lists for CSE and AI&amp;ML.</p>
      <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-slate-500">Your branch</h2>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {Object.entries(BRANCH_LABEL).map(([id, label]) => (
          <button key={id} onClick={() => setBranch(id)} className={`rounded-2xl border p-4 text-left ${branch === id ? 'border-indigo-400 bg-indigo-500/15' : 'border-white/10 bg-white/5 hover:bg-white/[0.07]'}`}>
            <div className="font-semibold text-white">{label}</div>
            <div className="mt-1 text-xs text-slate-400">{id === 'cse' ? 'CSE' : 'AI&ML'} · semesters 3–8</div>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">In another CS branch (ISE, CS-DS…)? Pick the closer one — your own course list may differ, so check it with your department.</p>
      <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-slate-500">Which year are you in now?</h2>
      <div className="mt-2 flex gap-2">
        {[1, 2, 3, 4].map((y) => (
          <button key={y} onClick={() => setNow(y)} className={`rounded-lg px-4 py-2 text-sm ${now === y ? 'bg-indigo-500 text-white' : 'bg-white/10 text-slate-300'}`}>Year {y}</button>
        ))}
      </div>
      {error && <div className="mt-4"><Notice tone="rose">{error}</Notice></div>}
      <div className="mt-6 flex items-center gap-3">
        <button onClick={save} disabled={!branch || saving} className="rounded-lg bg-indigo-500 px-5 py-2.5 text-sm font-medium hover:bg-indigo-400 disabled:opacity-40">{saving ? 'Saving…' : 'Save'}</button>
        {onCancel && <button onClick={onCancel} className="text-sm text-slate-400 hover:text-white">Cancel</button>}
      </div>
    </div>
  );
}

function UpperYear({ year, upper, onChanged }) {
  const [setup, setSetup] = useState(false);
  if (!upper || setup) return <BranchSetup initial={upper} onSaved={() => { setSetup(false); onChanged(); }} onCancel={upper ? () => setSetup(false) : null} />;

  const sems = upper.semesters.filter((s) => Math.ceil(s.sem / 2) === year);
  const all = sems.flatMap((s) => [...s.courses, ...s.groups.map((g) => g.course).filter(Boolean)]).filter((c) => c.available);
  const total = all.reduce((n, c) => n + c.moduleCount, 0);
  const done = all.reduce((n, c) => n + (c.modulesPassed || 0), 0);
  const percent = total ? Math.round((done / total) * 100) : 0;
  const electives = Object.fromEntries(upper.semesters.flatMap((s) => s.groups).filter((g) => g.chosen).map((g) => [g.key, g.chosen]));

  async function pick(key, code) {
    await api.pathSaveBranch({ electives: { ...electives, [key]: code } });
    onChanged();
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Year {year}</h1>
          <p className="mt-1 text-sm text-slate-400">{BRANCH_LABEL[upper.branch]} · VTU 2022 scheme · semesters {sems.map((s) => s.sem).join(' & ')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/learn" className="rounded-lg border border-amber-400/30 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-500/10">🎯 Practice</Link>
          <Link to="/career" className="rounded-lg border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/10">🧭 Career guide</Link>
          <button onClick={() => setSetup(true)} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5">Change branch</button>
        </div>
      </div>

      {total > 0 && (
        <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-5">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-300">Modules passed this year</span>
            <span className="text-slate-400">{done} / {total} · {percent}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${percent}%` }} /></div>
        </div>
      )}

      <div className="mt-6">
        <Notice tone="indigo">
          Lessons are written by AI from VTU's official syllabus the first time anyone opens a module (that takes about a minute), and have not been reviewed by a teacher yet.
          Semesters 3–8 follow the 2022-scheme documents (effective 2023-24) — check your exact course list with your department.
        </Notice>
      </div>

      {sems.map((s) => (
        <section key={s.sem} className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Semester {s.sem}</h2>
          {s.sem === 8 ? (
            <div className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-sm text-slate-300">{s.note}</p>
              <Link to="/career" className="mt-3 inline-block text-sm text-emerald-300 hover:text-emerald-200">🧭 See which NPTEL topics and internships fit your track →</Link>
            </div>
          ) : (
            <>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {s.courses.map((c) => <CourseCard key={c.code} course={c} />)}
                {s.groups.map((g) => (g.course
                  ? <ChosenElective key={g.key} group={g} onChange={() => pick(g.key, '')} />
                  : <ElectiveChooser key={g.key} group={g} track={upper.track} onPick={(code) => pick(g.key, code)} />))}
              </div>
              {s.other.length > 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  Also this semester (no lessons): {s.other.map((o) => o.title).join(' · ')}{s.other.some((o) => o.kind === 'activity') ? ' — NSS, PE and Yoga: one of them' : ''}.
                </p>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function ChosenElective({ group, onChange }) {
  return (
    <div className="relative">
      <CourseCard course={group.course} />
      <button onClick={onChange} className="absolute bottom-2 right-3 text-[11px] text-slate-500 hover:text-white">change elective</button>
    </div>
  );
}

function ElectiveChooser({ group, track, onPick }) {
  const [busy, setBusy] = useState('');
  return (
    <div className="rounded-2xl border border-dashed border-indigo-400/40 bg-indigo-500/5 p-4">
      <div className="text-sm font-semibold text-white">Choose your {group.kind === 'open' ? 'open' : 'professional'} elective</div>
      <p className="mt-0.5 text-[11px] text-slate-400">
        {group.kind === 'open' ? 'Open electives from your own department usually can\'t be taken — check with your department. ' : ''}
        {track ? 'Options that fit your career track are marked.' : <>Not sure? <Link to="/career" className="text-emerald-300">Take the career quiz</Link>.</>}
      </p>
      <div className="mt-3 space-y-1.5">
        {group.options.map((o) => (
          <button key={o.code} disabled={!o.docCode || Boolean(busy)} onClick={async () => { setBusy(o.code); await onPick(o.code); }}
            className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${
              !o.docCode ? 'cursor-not-allowed border-white/5 text-slate-600' : o.recommended ? 'border-emerald-400/50 bg-emerald-500/10 text-white hover:bg-emerald-500/20' : 'border-white/10 text-slate-200 hover:bg-white/5'}`}>
            <span className="min-w-0">
              <span className="block">{o.title}</span>
              <span className="block text-[10px] text-slate-500">
                {o.code}{o.ownDept ? ' · your department\'s open elective' : ''}
                {!o.docCode ? ' · syllabus not published' : !o.available ? (o.hasLab ? ' · practical course (lab work, no lessons)' : ' · no lesson text') : ''}
              </span>
            </span>
            {o.recommended && <span className="shrink-0 rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] text-emerald-200">fits your track</span>}
            {busy === o.code && <span className="shrink-0 text-[10px] text-slate-400">saving…</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function Plan({ profile, onEdit }) {
  const { user } = useAuth();
  const sems = [1, 2].map((sem) => ({ sem, courses: profile.courses.filter((c) => c.sem === sem) }));
  const total = profile.courses.filter((c) => c.available).reduce((n, c) => n + c.moduleCount, 0);
  const done = profile.courses.filter((c) => c.available).reduce((n, c) => n + (c.modulesPassed || 0), 0);
  const percent = total ? Math.round((done / total) * 100) : 0;
  // A sensible place to start: the first course that has lessons and isn't finished.
  const next = profile.courses.find((c) => c.available && (c.modulesPassed || 0) < c.moduleCount);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Your first year</h1>
          <p className="mt-1 text-sm text-slate-400">
            {profile.group === 'physics' ? 'Physics group' : 'Chemistry group'} · VTU 2022 scheme · {profile.courses.length} courses
          </p>
        </div>
        <div className="flex items-center gap-2">
          {user?.platformRole === 'super_admin' && (
            <Link to="/path/review" className="rounded-lg border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/10">
              Review lessons
            </Link>
          )}
          <Link to="/learn" className="rounded-lg border border-amber-400/30 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-500/10">
            🎯 Practice
          </Link>
          <Link to="/career" className="rounded-lg border border-emerald-400/30 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/10">
            🧭 Career guide
          </Link>
          <button onClick={onEdit} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5">
            Change group or electives
          </button>
        </div>
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex items-center justify-between text-sm">
          <span className="text-slate-300">Modules passed</span>
          <span className="text-slate-400">{done} / {total} · {percent}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${percent}%` }} />
        </div>
        {next && (
          <Link to={`/path/${next.code}`} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium hover:bg-indigo-400">
            Continue: {next.title} →
          </Link>
        )}
      </div>

      <div className="mt-6">
        <Notice tone="indigo">
          Lessons are written by AI from VTU's official syllabus and have not been reviewed by a teacher yet. If something looks wrong,
          use "Report a mistake" on the lesson and check the prescribed textbook.
        </Notice>
      </div>

      {sems.map(({ sem, courses }) => (
        <section key={sem} className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Semester {sem}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {courses.map((c) => <CourseCard key={c.code} course={c} />)}
          </div>
        </section>
      ))}
    </>
  );
}

function CourseCard({ course }) {
  const pct = course.moduleCount ? Math.round(((course.modulesPassed || 0) / course.moduleCount) * 100) : 0;
  return (
    <Link to={`/path/${course.code}`} className="block rounded-2xl border border-white/10 bg-white/5 p-4 transition hover:border-indigo-300/40 hover:bg-white/[0.07]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{course.title}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">{course.code}{course.credits ? ` · ${course.credits} credits` : ''}{course.hasLab ? ' · lab' : ''}</div>
        </div>
        {course.available
          ? <span className="shrink-0 text-xs text-slate-400">{course.modulesPassed || 0}/{course.moduleCount}</span>
          : <span className="shrink-0 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">{course.hasLab ? 'lab / practical' : 'no lessons yet'}</span>}
      </div>
      {course.available && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
        </div>
      )}
      {course.notice && <p className="mt-2 text-[11px] leading-snug text-amber-300/80">{course.notice}</p>}
    </Link>
  );
}

// ---- choosing the group and electives ---------------------------------------

function Onboarding({ initial, onSaved, onCancel }) {
  const [groups, setGroups] = useState([]);
  const [group, setGroup] = useState(initial?.group || null);
  const [plan, setPlan] = useState(null);
  const [pairs, setPairs] = useState([]);
  const [sel, setSel] = useState(initial?.selections || { sem1: {}, sem2: {} });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { api.pathProgram().then((d) => setGroups(d.groups)).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!group) return;
    setPlan(null);
    api.pathPlan(group).then((d) => { setPlan(d.plan); setPairs(d.pairs); }).catch((e) => setError(e.message));
  }, [group]);

  function chooseGroup(id) {
    if (id === group) return;
    setGroup(id);
    setSel({ sem1: {}, sem2: {} });
  }

  const kindOf = useMemo(() => {
    const map = new Map();
    plan?.semesters.forEach((s) => s.choices.forEach((c) => c.options.forEach((o) => map.set(o.code, o.kind))));
    return (code) => map.get(code);
  }, [plan]);

  const complements = (a, b) => pairs.some(([x, y]) => (a === x && b === y) || (a === y && b === x));

  // Why an option can't be picked, given what is already chosen in the other semester ("" = it can).
  function blockedReason(semKey, index, option) {
    const otherKey = semKey === 'sem1' ? 'sem2' : 'sem1';
    const otherSem = plan.semesters[semKey === 'sem1' ? 1 : 0];
    const otherPick = sel[otherKey]?.[otherSem.choices[index]?.id];
    if (!otherPick) return '';
    if (index === 0) return otherPick.slice(-1) === option.code.slice(-1) ? 'You take a different one in the other semester' : '';
    return complements(kindOf(otherPick), option.kind) ? '' : 'Take the other kind in this semester';
  }

  function pick(semKey, choice, code) {
    setError('');
    setSel((prev) => {
      const next = { sem1: { ...prev.sem1 }, sem2: { ...prev.sem2 } };
      next[semKey][choice.id] = code;
      return next;
    });
  }

  // Drop a pick in the other semester if the new choice makes it illegal.
  useEffect(() => {
    if (!plan) return;
    setSel((prev) => {
      let changed = false;
      const next = { sem1: { ...prev.sem1 }, sem2: { ...prev.sem2 } };
      for (const [semKey, semIdx] of [['sem1', 0], ['sem2', 1]]) {
        plan.semesters[semIdx].choices.forEach((choice, i) => {
          const code = next[semKey][choice.id];
          const option = choice.options.find((o) => o.code === code);
          if (option && blockedReason(semKey, i, option)) { delete next[semKey][choice.id]; changed = true; }
        });
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel.sem1, sel.sem2, plan]);

  const complete = plan && plan.semesters.every((s, i) => s.choices.every((c) => sel[i === 0 ? 'sem1' : 'sem2']?.[c.id]));

  async function save() {
    setSaving(true); setError('');
    try {
      await api.pathSaveMe({ group, selections: sel });
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-white">{initial ? 'Change your first-year choices' : 'Set up your first year'}</h1>
      <p className="mt-1 text-sm text-slate-400">
        VTU makes first-year students choose a group and a few courses. Pick yours so the path shows exactly what you study.
        This is for the 2022 and 2023 admission batches (2022 scheme).
      </p>

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">1 · Your group</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {groups.map((g) => (
          <button key={g.id} onClick={() => chooseGroup(g.id)}
            className={`rounded-2xl border p-4 text-left ${group === g.id ? 'border-indigo-400 bg-indigo-500/15' : 'border-white/10 bg-white/5 hover:bg-white/[0.07]'}`}>
            <div className="font-semibold text-white">{g.label}</div>
            <div className="mt-1 text-xs text-slate-400">{g.detail}</div>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">Not sure? Your college tells you which group you are in. Every student studies both Physics and Chemistry — only the order differs.</p>

      {group && !plan && <Loading>Loading courses…</Loading>}

      {plan && plan.semesters.map((sem, si) => {
        const semKey = si === 0 ? 'sem1' : 'sem2';
        return (
          <section key={sem.sem} className="mt-10">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{si + 2} · Semester {sem.sem} choices</h2>
            <p className="mt-1 text-xs text-slate-500">
              Fixed courses: {sem.fixed.map((c) => c.title).join(' · ')}
            </p>
            {sem.choices.map((choice, ci) => (
              <fieldset key={choice.id} className="mt-5">
                <legend className="text-sm font-medium text-white">{choice.label}</legend>
                {choice.rule && <p className="mt-0.5 text-[11px] text-slate-500">{choice.rule}</p>}
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {choice.options.map((o) => {
                    const reason = blockedReason(semKey, ci, o);
                    const checked = sel[semKey]?.[choice.id] === o.code;
                    return (
                      <label key={o.code} title={reason}
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                          reason ? 'cursor-not-allowed border-white/5 text-slate-600'
                            : checked ? 'cursor-pointer border-indigo-400 bg-indigo-500/15 text-white'
                              : 'cursor-pointer border-white/10 text-slate-300 hover:bg-white/5'}`}>
                        <input type="radio" name={`${semKey}-${choice.id}`} disabled={Boolean(reason)} checked={checked}
                          onChange={() => pick(semKey, choice, o.code)} className="mt-1" />
                        <span className="min-w-0">
                          <span className="block">{o.title}</span>
                          <span className="block text-[11px] text-slate-500">
                            {KIND_LABEL[o.kind] ? `${KIND_LABEL[o.kind]} · ` : ''}{o.code}
                            {!o.available && ' · no lessons yet'}
                          </span>
                          {reason && <span className="block text-[11px] text-slate-600">{reason}</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </section>
        );
      })}

      {error && <div className="mt-6"><Notice tone="rose">{error}</Notice></div>}

      <div className="mt-8 flex items-center gap-3">
        <button onClick={save} disabled={!complete || saving}
          className="rounded-lg bg-indigo-500 px-5 py-2.5 text-sm font-medium hover:bg-indigo-400 disabled:opacity-40">
          {saving ? 'Saving…' : 'Save and open my path'}
        </button>
        {onCancel && <button onClick={onCancel} className="text-sm text-slate-400 hover:text-white">Cancel</button>}
        {plan && !complete && <span className="text-xs text-slate-500">Choose one option in every list.</span>}
      </div>
    </div>
  );
}
