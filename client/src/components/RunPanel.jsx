import { useState } from 'react';

const ERROR_MESSAGES = {
  forbidden: 'You need edit rights in this room to run code.',
  rate_limited: 'Too many run requests — wait a moment and try again.',
  project_too_large: 'This project is too large to run — trim it down first.',
  no_files: 'There is nothing to run yet.',
  not_runnable: 'This looks like a static HTML/CSS/JS project — use "App live" above to preview it instead of Run.',
  not_configured: 'Code execution is not configured on this server.',
  unauthorized: 'The code execution service rejected this request — it may require authorization or a self-hosted instance.',
  unsupported_language: 'This language is not supported by the code execution service.',
  upstream_error: 'The code execution service returned an error.'
};

// A collapsible bottom drawer showing Piston's real stdout/stderr for the
// current project. Execution is sandboxed off-host by Piston — nothing here
// runs on this server.
export default function RunPanel({ emit, editable, activePath }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  function run() {
    setOpen(true);
    setBusy(true);
    setError('');
    setResult(null);
    emit('code:run', { path: activePath }, (res) => {
      setBusy(false);
      if (res?.error) {
        setError(ERROR_MESSAGES[res.error] || res.message || 'The run failed.');
        return;
      }
      setResult(res);
    });
  }

  return (
    <div className="border-t border-white/10 bg-slate-900/80">
      <div className="flex items-center justify-between px-3 py-1.5">
        <button
          onClick={run} disabled={busy || !editable}
          className="flex items-center gap-1.5 rounded-md bg-emerald-500/90 px-3 py-1 text-xs font-medium text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? 'Running…' : '▶ Run'}
        </button>
        {(result || error) && (
          <button onClick={() => setOpen((v) => !v)} className="text-xs text-slate-500 hover:text-white">
            {open ? 'Hide output ▾' : 'Show output ▸'}
          </button>
        )}
      </div>

      {open && (result || error) && (
        <div className="max-h-48 overflow-y-auto border-t border-white/10 px-3 py-2 font-mono text-xs">
          {error && <p className="text-rose-400">{error}</p>}
          {result && (
            <>
              <div className="mb-1 text-slate-500">
                {result.result.language} {result.result.version} · entry {result.entryPath}
                {typeof result.result.code === 'number' && ` · exit ${result.result.code}`}
                {typeof result.result.wall_time === 'number' && ` · ${result.result.wall_time}ms`}
              </div>
              {result.result.stdout && <pre className="whitespace-pre-wrap text-slate-200">{result.result.stdout}</pre>}
              {result.result.stderr && <pre className="whitespace-pre-wrap text-rose-300">{result.result.stderr}</pre>}
              {!result.result.stdout && !result.result.stderr && <p className="text-slate-500">(no output)</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
