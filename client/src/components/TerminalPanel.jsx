import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

const TERMINAL_ERROR_MESSAGES = {
  forbidden: 'Only the room administrator can use the terminal.',
  not_configured: 'The integrated terminal is turned off or not available on this server.',
  already_running: 'A terminal session is already running for this room.',
  spawn_failed: 'Could not start a shell on the server.'
};

// A real, unsandboxed shell running with the server's own OS privileges (see
// terminal.js's security note) — admin-only, and its live output is never
// broadcast to the room (emitToAdmins, not io.to(room)), unlike app-hosting logs.
export default function TerminalPanel({ emit, on }) {
  const containerRef = useRef(null);
  const termRef = useRef(null);
  const fitAddonRef = useRef(null);
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const term = new Terminal({ convertEol: true, fontSize: 13, theme: { background: '#0f172a' } });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();
    termRef.current = term;
    fitAddonRef.current = fitAddon;

    const onResize = () => fitAddon.fit();
    window.addEventListener('resize', onResize);

    const disposeData = term.onData((data) => emit('admin:terminal:input', { data }));
    const disposeResize = term.onResize(({ cols, rows }) => emit('admin:terminal:resize', { cols, rows }));

    // A session may already be running (started earlier by this admin, or by
    // another admin viewing the same room) — pick up its status on mount.
    emit('terminal:status', {}, (res) => {
      if (res?.ok && res.running) setRunning(true);
    });

    const offData = on('terminal:data', ({ data }) => term.write(data));
    const offExited = on('terminal:exited', ({ exitCode, signal }) => {
      setRunning(false);
      term.write(`\r\n\x1b[90m[process exited${signal ? ` (signal ${signal})` : ` (code ${exitCode})`}]\x1b[0m\r\n`);
    });

    return () => {
      window.removeEventListener('resize', onResize);
      disposeData.dispose();
      disposeResize.dispose();
      offData();
      offExited();
      term.dispose();
    };
  }, [emit, on]);

  function start() {
    setBusy(true);
    setMessage('');
    const { cols, rows } = termRef.current;
    emit('admin:terminal:start', { cols, rows }, (res) => {
      setBusy(false);
      if (!res?.ok) {
        setMessage(TERMINAL_ERROR_MESSAGES[res?.error] || res?.message || 'Could not start the terminal.');
        return;
      }
      setRunning(true);
      termRef.current?.clear();
      requestAnimationFrame(() => fitAddonRef.current?.fit());
    });
  }

  function stop() {
    setBusy(true);
    emit('admin:terminal:stop', {}, () => {
      setBusy(false);
      setRunning(false);
    });
  }

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
        ⚠️ This is a real, unsandboxed shell running with the server&apos;s own OS privileges — not Piston&apos;s
        sandbox. Treat it like SSH access to the server. Visible to admins only; never broadcast to the room.
      </div>

      {message && <p className="text-xs text-rose-400">{message}</p>}

      <div className="flex gap-2">
        {!running ? (
          <button
            onClick={start}
            disabled={busy}
            className="flex-1 rounded-lg bg-emerald-500/90 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? 'Starting…' : 'Start terminal'}
          </button>
        ) : (
          <button
            onClick={stop}
            disabled={busy}
            className="flex-1 rounded-lg bg-rose-500/90 py-2 text-sm font-medium hover:bg-rose-400 disabled:opacity-50"
          >
            {busy ? 'Stopping…' : 'Stop terminal'}
          </button>
        )}
      </div>

      <div ref={containerRef} className="h-64 overflow-hidden rounded-lg border border-white/10 bg-slate-950 p-1" />
    </div>
  );
}
