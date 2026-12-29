import { useCallback, useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';

// Same ids as server/src/config.js SUPPORTED_LANGUAGES / CodeEditor's own map.
const MONACO_LANGUAGE_MAP = {
  javascript: 'javascript', typescript: 'typescript', python: 'python', java: 'java',
  c: 'c', cpp: 'cpp', csharp: 'csharp', go: 'go', rust: 'rust', php: 'php', ruby: 'ruby', sql: 'sql'
};

const ERROR_MESSAGES = {
  not_enabled: 'Learning Mode is not enabled in this room.',
  forbidden: 'You do not have access to this.',
  locked: 'Finish the previous chapter first.',
  rate_limited: 'Too many requests — wait a moment and try again.',
  invalid_code: 'There is no code to submit yet.',
  empty_explanation: 'Write your explanation first.',
  upstream_error: 'The service returned an error — try again.',
  not_configured: 'This feature is not configured on this server.'
};

// The server's own message wins when it sent one (it knows whether
// "not_configured" meant the code runner or the AI tutor); otherwise fall back
// to a generic line per error code.
function describeError(res) {
  return res?.message || ERROR_MESSAGES[res?.error] || 'Something went wrong — try again.';
}

// Socket.IO never calls an ack for a request the connection dropped on (a wifi
// blip, a server restart), which would leave whichever button sent it disabled
// forever. This guarantees the callback fires exactly once: with the real
// response if it arrives in time, otherwise with a timeout error the UI can
// show and recover from. Long enough for slow AI answers, short enough that a
// dropped connection isn't a dead panel.
const REQUEST_TIMEOUT_MS = 90_000;
function request(emit, event, payload, callback) {
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    callback({ error: 'timeout', message: 'That took too long — check your connection and try again.' });
  }, REQUEST_TIMEOUT_MS);
  emit(event, payload, (res) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    callback(res);
  });
}

// Per-viewer convenience only — losing it (private window, blocked storage)
// just means starting from the starter code again, never a broken page.
function draftKey(userId, language, taskId) {
  return `codeorbit.learn.${userId}.${language}.${taskId}`;
}
function readDraft(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeDraft(key, value) {
  try { window.localStorage.setItem(key, value); } catch { /* storage unavailable — draft just isn't saved */ }
}

// Student-facing Learning Mode workspace: a syllabus on the left, the current
// task + editor in the middle, results and the tutor on the right. All grading
// and all "did they actually understand it" checks happen on the server — this
// component only ever displays what the server says, never decides a task is
// passed itself.
export default function LearningPanel({ emit, language, userId, onClose, focusChapterId, backLabel }) {
  const [curriculum, setCurriculum] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState(null); // { chapterId, taskId }
  const [taskData, setTaskData] = useState(null);
  const [taskError, setTaskError] = useState('');
  const [code, setCode] = useState('');
  const [results, setResults] = useState(null);
  const [grading, setGrading] = useState(false);
  const [runError, setRunError] = useState('');
  // The exact code the server confirmed passed every test — the explanation is
  // always submitted against THIS, never whatever is in the editor right now.
  const [passedCode, setPassedCode] = useState(null);
  const [hintsByTask, setHintsByTask] = useState({});
  const [hintQuestion, setHintQuestion] = useState('');
  const [hintBusy, setHintBusy] = useState(false);
  const [hintError, setHintError] = useState('');
  const [explanation, setExplanation] = useState('');
  const [explainBusy, setExplainBusy] = useState(false);
  const [explainError, setExplainError] = useState('');
  const [explainResult, setExplainResult] = useState(null);
  // Per-task open/closed overrides for the concept block; absent means "use the default".
  const [conceptOpen, setConceptOpen] = useState({});
  const taskSeq = useRef(0);

  const loadCurriculum = useCallback((selectFromProgress) => {
    request(emit, 'learning:getCurriculum', {}, (res) => {
      if (!res?.ok) { setLoadError(describeError(res)); return; }
      setLoadError('');
      setCurriculum(res);
      if (selectFromProgress) {
        const { currentChapterId, currentTaskId } = res.progress;
        const first = res.chapters[0];
        // Opened from a study-path lesson: start on that chapter (its first task not yet passed) — if it is unlocked.
        const focus = focusChapterId && res.chapters.find((c) => c.id === focusChapterId && c.unlocked);
        if (focus) {
          const task = focus.tasks.find((t) => !t.passed) || focus.tasks[0];
          setSelected({ chapterId: focus.id, taskId: task.id });
          return;
        }
        setSelected(currentChapterId && currentTaskId
          ? { chapterId: currentChapterId, taskId: currentTaskId }
          : { chapterId: first.id, taskId: first.tasks[0].id });
      }
    });
  }, [emit, focusChapterId]);

  useEffect(() => { loadCurriculum(true); }, [loadCurriculum]);

  // Opening a task: fetch it fresh from the server (which re-checks the
  // chapter is unlocked), then restore this student's own draft if they have
  // one. taskSeq guards against a slow earlier response landing after a
  // faster later one and overwriting the task the student is actually on.
  useEffect(() => {
    if (!selected) return;
    const seq = ++taskSeq.current;
    setTaskData(null);
    setTaskError('');
    setResults(null);
    setRunError('');
    setPassedCode(null);
    setExplanation('');
    setExplainError('');
    setExplainResult(null);
    setHintError('');
    request(emit, 'learning:getTask', selected, (res) => {
      if (seq !== taskSeq.current) return;
      if (!res?.ok) { setTaskError(describeError(res)); return; }
      setTaskData(res);
      setCode(readDraft(draftKey(userId, language, res.task.id)) ?? res.task.starterCode);
    });
  }, [selected, emit, userId, language]);

  useEffect(() => {
    if (taskData && selected && taskData.task.id === selected.taskId) {
      writeDraft(draftKey(userId, language, taskData.task.id), code);
    }
  }, [code, taskData, selected, userId, language]);

  function runTests() {
    if (!selected || grading) return;
    const submitted = code;
    setGrading(true);
    setRunError('');
    setExplainResult(null);
    setExplainError('');
    request(emit, 'learning:submitTask', { ...selected, code: submitted }, (res) => {
      setGrading(false);
      if (!res?.ok) { setRunError(describeError(res)); setResults(null); setPassedCode(null); return; }
      setResults(res.results);
      setPassedCode(res.allPassed ? submitted : null);
    });
  }

  function askHint() {
    if (!selected || hintBusy) return;
    const question = hintQuestion.trim();
    setHintBusy(true);
    setHintError('');
    request(emit, 'learning:requestHint', { ...selected, code, question }, (res) => {
      setHintBusy(false);
      if (!res?.ok) { setHintError(describeError(res)); return; }
      setHintsByTask((prev) => ({
        ...prev, [selected.taskId]: [...(prev[selected.taskId] || []), { question, hint: res.hint }]
      }));
      setHintQuestion('');
    });
  }

  function submitExplanation() {
    if (!selected || explainBusy || passedCode === null) return;
    setExplainBusy(true);
    setExplainError('');
    request(emit, 'learning:submitExplanation', { ...selected, code: passedCode, explanation }, (res) => {
      setExplainBusy(false);
      if (!res?.ok) { setExplainError(describeError(res)); return; }
      setExplainResult(res);
      if (res.passed) {
        setExplanation('');
        loadCurriculum(false);
      }
    });
  }

  function goToNext(next) {
    if (next) setSelected({ chapterId: next.chapterId, taskId: next.taskId });
  }

  if (loadError) {
    return (
      <Overlay onClose={onClose} title="Learning Mode">
        <div className="m-auto max-w-sm text-center text-sm text-rose-300">{loadError}</div>
      </Overlay>
    );
  }
  if (!curriculum) {
    return (
      <Overlay onClose={onClose} title="Learning Mode">
        <div className="m-auto animate-pulse text-sm text-slate-400">Loading your syllabus…</div>
      </Overlay>
    );
  }

  const totalTasks = curriculum.chapters.reduce((n, c) => n + c.taskCount, 0);
  const passedTasks = curriculum.chapters.reduce((n, c) => n + c.tasksPassed, 0);
  const percent = totalTasks ? Math.round((passedTasks / totalTasks) * 100) : 0;
  const hints = (selected && hintsByTask[selected.taskId]) || [];
  // Open by default on a chapter's first task (that's where the new idea is
  // introduced), collapsed on later ones so the editor isn't pushed off-screen
  // by a block the student has already read — but always overridable.
  const currentChapter = selected && curriculum.chapters.find((c) => c.id === selected.chapterId);
  const isFirstTaskOfChapter = Boolean(currentChapter && currentChapter.tasks[0]?.id === selected.taskId);
  const showConcept = selected ? (conceptOpen[selected.taskId] ?? isFirstTaskOfChapter) : false;
  const codeChangedSincePass = passedCode !== null && code !== passedCode;

  return (
    <Overlay
      onClose={onClose}
      backLabel={backLabel}
      title={curriculum.curriculumTitle}
      right={(
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span>{passedTasks}/{totalTasks} tasks · {percent}%</span>
          <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}
    >
      <aside className="order-2 w-full shrink-0 border-t border-white/10 p-3 lg:order-1 lg:w-56 lg:overflow-y-auto lg:border-r lg:border-t-0">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Syllabus</div>
        {curriculum.chapters.map((chapter) => (
          <div key={chapter.id} className="mb-3">
            <div className={`flex items-center gap-2 text-sm font-medium ${chapter.unlocked ? 'text-white' : 'text-slate-600'}`}>
              <span>{chapter.mastered ? '✅' : chapter.unlocked ? '▶' : '🔒'}</span>
              <span className="flex-1">{chapter.title}</span>
              <span className="text-[11px] text-slate-500">{chapter.tasksPassed}/{chapter.taskCount}</span>
            </div>
            <ul className="mt-1 space-y-0.5 pl-6">
              {chapter.tasks.map((task) => {
                const isSelected = selected?.taskId === task.id;
                return (
                  <li key={task.id}>
                    <button
                      disabled={!chapter.unlocked}
                      onClick={() => setSelected({ chapterId: chapter.id, taskId: task.id })}
                      className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs ${
                        isSelected ? 'bg-indigo-500/20 text-indigo-200'
                          : chapter.unlocked ? 'text-slate-300 hover:bg-white/5' : 'cursor-not-allowed text-slate-600'
                      }`}
                    >
                      <span>{task.passed ? '✔' : '○'}</span>{task.title}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </aside>

      <main className="order-1 flex min-w-0 flex-1 flex-col lg:order-2 lg:overflow-y-auto">
        {taskError && <div className="m-6 rounded-lg bg-rose-500/10 p-3 text-sm text-rose-300">{taskError}</div>}
        {!taskData && !taskError && <div className="m-auto animate-pulse text-sm text-slate-400">Loading task…</div>}
        {taskData && (
          <div className="flex min-h-0 flex-1 flex-col p-5">
            <div className="mb-3">
              <button onClick={() => setConceptOpen((prev) => ({ ...prev, [selected.taskId]: !showConcept }))} className="text-xs text-indigo-300 hover:text-indigo-200">
                {showConcept ? '▾' : '▸'} {taskData.chapter.title} — concept
              </button>
              {showConcept && <div className="mt-1 rounded-lg bg-white/[0.03] px-4 py-2"><Concept text={taskData.chapter.concept} /></div>}
            </div>

            <div className="mb-2 flex items-center gap-2">
              <h2 className="text-lg font-semibold text-white">{taskData.task.title}</h2>
              {taskData.passed && <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] text-emerald-300">Completed</span>}
            </div>
            <p className="mb-3 text-sm text-slate-300">{taskData.task.prompt}</p>

            <div className="min-h-[260px] flex-1 overflow-hidden rounded-lg border border-white/10">
              <Editor
                height="100%" theme="vs-dark" language={MONACO_LANGUAGE_MAP[language] || 'plaintext'}
                value={code} onChange={(v) => setCode(v ?? '')}
                options={{ minimap: { enabled: false }, fontSize: 14, automaticLayout: true, scrollBeyondLastLine: false, fixedOverflowWidgets: true }}
              />
            </div>

            <div className="mt-3 flex items-center gap-3">
              <button onClick={runTests} disabled={grading}
                className="rounded-lg bg-emerald-500/90 px-4 py-1.5 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50">
                {grading ? 'Running tests…' : '▶ Run tests'}
              </button>
              <button onClick={() => setCode(taskData.task.starterCode)}
                className="text-xs text-slate-500 hover:text-slate-300">Reset to starter code</button>
              {runError && <span className="text-xs text-rose-300">{runError}</span>}
            </div>

            {passedCode !== null && !explainResult?.passed && (
              <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4">
                <div className="text-sm font-medium text-emerald-300">All tests passed ✅ — now show you understand it</div>
                <p className="mt-1 text-xs text-slate-400">
                  Passing tests isn't enough to move on. In your own words: what does each part of your code do, and why does it work?
                </p>
                {codeChangedSincePass ? (
                  <div className="mt-3 rounded bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                    You've edited your code since it passed — run the tests again before explaining it.
                  </div>
                ) : (
                  <>
                    <textarea
                      value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={4}
                      placeholder="Walk through your code step by step: what does each part do, and why does it solve the task?"
                      className="mt-3 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
                    />
                    <div className="mt-2 flex items-center gap-3">
                      <button onClick={submitExplanation} disabled={explainBusy || !explanation.trim()}
                        className="rounded-lg bg-indigo-500 px-4 py-1.5 text-sm font-medium hover:bg-indigo-400 disabled:opacity-50">
                        {explainBusy ? 'Checking…' : 'Submit explanation'}
                      </button>
                      {explainError && <span className="text-xs text-rose-300">{explainError}</span>}
                    </div>
                    {explainResult && explainResult.passed === false && (
                      <div className="mt-2 rounded bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                        Not quite yet — {explainResult.feedback}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {explainResult?.passed && (
              <div className="mt-4 rounded-lg border border-indigo-400/30 bg-indigo-500/10 p-4">
                {explainResult.curriculumComplete ? (
                  <div className="text-sm font-medium text-indigo-200">🎓 You've completed the whole {curriculum.curriculumTitle} syllabus!</div>
                ) : explainResult.chapterComplete ? (
                  <div className="text-sm font-medium text-indigo-200">🎉 Chapter mastered — the next one is unlocked.</div>
                ) : (
                  <div className="text-sm font-medium text-indigo-200">Task complete.</div>
                )}
                <p className="mt-1 text-xs text-slate-300">{explainResult.feedback}</p>
                {explainResult.next && (
                  <button onClick={() => goToNext(explainResult.next)}
                    className="mt-3 rounded-lg bg-indigo-500 px-4 py-1.5 text-sm font-medium hover:bg-indigo-400">
                    Next task →
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <aside className="order-3 flex w-full shrink-0 flex-col border-t border-white/10 lg:w-72 lg:border-l lg:border-t-0">
        <div className="max-h-72 overflow-y-auto border-b border-white/10 p-3 lg:max-h-[45%]">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Test results</div>
          {!results && <p className="text-xs text-slate-500">Run your tests to see results here.</p>}
          {results && (
            <ul className="space-y-2">
              {results.map((r, i) => (
                <li key={r.id} className={`rounded-lg px-3 py-2 text-xs ${r.pass ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
                  <div className="font-medium">{r.pass ? '✅' : '❌'} Test {i + 1}</div>
                  {!r.pass && r.error && <div className="mt-1 text-slate-400">Couldn't run this test ({r.error}).</div>}
                  {!r.pass && !r.error && (
                    <div className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-300">
                      <div>expected: {r.expected}</div>
                      <div>got: {r.actual === '' ? '(nothing printed)' : r.actual}</div>
                      {r.stderr && <pre className="mt-1 whitespace-pre-wrap text-rose-300">{r.stderr.slice(0, 400)}</pre>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col p-3">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">AI tutor</div>
          <p className="mb-2 text-[11px] text-slate-500">Stuck? The tutor will nudge you in the right direction — it never gives you the answer.</p>
          <div className="max-h-72 min-h-0 flex-1 space-y-2 overflow-y-auto lg:max-h-none">
            {hints.length === 0 && <p className="text-xs text-slate-600">No hints yet for this task.</p>}
            {hints.map((h, i) => (
              <div key={i} className="space-y-1">
                {h.question && <div className="ml-6 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-slate-300">{h.question}</div>}
                <div className="mr-6 rounded-lg bg-indigo-500/10 px-3 py-2 text-xs text-indigo-100">{h.hint}</div>
              </div>
            ))}
          </div>
          {hintError && <div className="mt-2 text-xs text-rose-300">{hintError}</div>}
          <div className="mt-2 flex gap-2">
            <input
              value={hintQuestion} onChange={(e) => setHintQuestion(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') askHint(); }}
              placeholder="What are you stuck on? (optional)"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs"
            />
            <button onClick={askHint} disabled={hintBusy || !taskData}
              className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium hover:bg-indigo-400 disabled:opacity-50">
              {hintBusy ? '…' : 'Hint'}
            </button>
          </div>
        </div>
      </aside>
    </Overlay>
  );
}

function Overlay({ title, right, onClose, backLabel = '← Back to room', children }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="text-sm text-slate-400 hover:text-white">{backLabel}</button>
          <div className="text-sm font-semibold text-white">📚 {title}</div>
        </div>
        {right}
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">{children}</div>
    </div>
  );
}

// A deliberately tiny renderer for the two bits of markup curriculum text
// uses — fenced code blocks and `inline code` — built from real React
// elements, so there's no dangerouslySetInnerHTML and no way for content to
// inject markup. Not a general markdown renderer, on purpose.
function Concept({ text }) {
  const parts = text.split(/```[a-zA-Z]*\n([\s\S]*?)```/g);
  return parts.map((part, i) => (
    i % 2 === 1
      ? <pre key={i} className="my-2 overflow-x-auto rounded-lg bg-black/40 p-3 text-xs text-slate-200"><code>{part.replace(/\n$/, '')}</code></pre>
      : part.split(/\n{2,}/).filter((p) => p.trim()).map((para, j) => (
        <p key={`${i}-${j}`} className="my-2 text-sm leading-relaxed text-slate-300">{renderInline(para)}</p>
      ))
  ));
}

function renderInline(text) {
  return text.split(/`([^`]+)`/g).map((seg, i) => (
    i % 2 === 1 ? <code key={i} className="rounded bg-white/10 px-1 py-0.5 text-[12px] text-indigo-200">{seg}</code> : seg
  ));
}
