import { useState } from 'react';

const ERROR_MESSAGES = {
  forbidden: 'You need edit rights in this room to run tests.',
  no_test_cases: 'No test cases have been set up for this room yet.',
  no_files: 'There is nothing to run yet.',
  not_configured: 'Code execution is not configured on this server.',
  unauthorized: 'The code execution service rejected this request — it may require authorization or a self-hosted instance.',
  unsupported_language: 'This language is not supported by the code execution service.',
  upstream_error: 'The code execution service returned an error.'
};

// Sibling to RunPanel — kept separate since grading needs per-test-case rows,
// not a single stdout/stderr block. Renders nothing when the room has no test
// cases configured, so most rooms see no extra UI at all.
export default function TestGradingPanel({ emit, editable, activePath, testCases }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');

  if (!testCases || testCases.length === 0) return null;

  function runTests() {
    setOpen(true);
    setBusy(true);
    setError('');
    setResults(null);
    emit('code:runTests', { path: activePath }, (res) => {
      setBusy(false);
      if (res?.error) {
        setError(ERROR_MESSAGES[res.error] || res.message || 'The test run failed.');
        return;
      }
      setResults(res);
    });
  }

  return (
    <div className="border-t border-white/10 bg-slate-900/80">
      <div className="flex items-center justify-between px-3 py-1.5">
        <button
          onClick={runTests} disabled={busy || !editable}
          className="flex items-center gap-1.5 rounded-md bg-indigo-500/90 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? 'Running tests…' : `▶ Run tests (${testCases.length})`}
        </button>
        {(results || error) && (
          <button onClick={() => setOpen((v) => !v)} className="text-xs text-slate-500 hover:text-white">
            {open ? 'Hide results ▾' : 'Show results ▸'}
          </button>
        )}
      </div>

      {open && (results || error) && (
        <div className="max-h-64 overflow-y-auto border-t border-white/10 px-3 py-2 font-mono text-xs">
          {error && <p className="text-rose-400">{error}</p>}
          {results && (
            <>
              <div className="mb-2 text-slate-400">
                {results.passCount}/{results.total} passed
                {results.truncated && <span className="ml-2 text-amber-400">— rate-limited, some cases skipped, try again shortly</span>}
              </div>
              <div className="space-y-2">
                {results.results.map((r, i) => (
                  <TestCaseRow key={r.id} row={r} index={i} />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TestCaseRow({ row, index }) {
  const [expanded, setExpanded] = useState(false);
  const dotClass = row.skipped ? 'bg-amber-400' : row.pass ? 'bg-emerald-500' : 'bg-rose-500';
  const label = row.description || `Test ${index + 1}`;

  return (
    <div className="rounded border border-white/10 bg-white/5 px-2 py-1.5">
      <button onClick={() => setExpanded((v) => !v)} className="flex w-full items-center gap-2 text-left">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
        <span className="flex-1 truncate text-slate-200">{label}</span>
        {row.skipped && <span className="text-[10px] text-amber-400">skipped</span>}
      </button>
      {expanded && !row.skipped && (
        <div className="mt-1.5 space-y-1 pl-4 text-[10px] leading-tight">
          {row.error && <div className="text-rose-400">Error: {row.error}</div>}
          {!row.error && (
            <>
              <div>
                <span className="text-slate-500">expected: </span>
                <span className="text-slate-300 whitespace-pre-wrap">{row.expected || '(empty)'}</span>
              </div>
              <div>
                <span className="text-slate-500">actual: </span>
                <span className={row.pass ? 'text-emerald-300' : 'text-rose-300'}>{row.actual || '(empty)'}</span>
              </div>
              {row.stderr && <div className="text-rose-400 whitespace-pre-wrap">stderr: {row.stderr}</div>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
