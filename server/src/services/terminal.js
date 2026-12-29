import { config } from '../config.js';
import { getHostedApp, materialize } from './appHost.js';

// ⚠️ SECURITY: this gives an admin a real, unsandboxed interactive shell running
// with the CodeOrbit server process's own OS privileges — no container/VM/
// seccomp boundary. Unlike the Run button (Piston, off-host sandbox) or even
// Live App Hosting (which only ever runs the project's own install/start
// scripts), ANY command the admin types executes directly on this host. Treat
// access to this the same way you'd treat SSH access to the server itself.
// Admin-only — never broadcast to the room (see gateway.js's use of
// emitToAdmins instead of io.to(room)) — and scoped to the room's own project
// directory as a starting `cwd`, not a sandbox: nothing stops `cd ..`, `rm -rf`,
// etc. once inside. Known, accepted edge case for this demo-scoped feature: if
// Live App Hosting is stopped for this room while a terminal session is still
// using the same directory, appHost.js's stopApp deletes that directory out
// from under it — not silently protected against, just documented here.
export class TerminalError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'not_configured' | 'already_running' | 'spawn_failed'
  }
}

// Lazily imported (native module, needs compilation at install time) so a
// failed/missing install degrades to "not configured" instead of crashing the
// whole server at boot — same convention as aiConfigured()/pistonConfigured().
let ptySpawn = null;
try {
  ({ spawn: ptySpawn } = await import('node-pty'));
} catch (err) {
  console.warn('[terminal] node-pty not available — integrated terminal disabled:', err.message);
}

export function terminalConfigured() {
  return ptySpawn !== null && config.hostExec;
}

const sessions = new Map(); // roomId -> { pty, cols, rows, startedAt, lastAccessedAt }

function shellCommand() {
  if (process.platform === 'win32') return 'powershell.exe';
  return process.env.SHELL || 'bash';
}

// Reuses Live App Hosting's materialized directory as-is if an app is
// currently running for this room (never wipes a live app's files out from
// under it); otherwise (re)materializes fresh from the room's current project
// so the terminal always starts somewhere reflecting the latest saved state.
function resolveDir(roomId, files) {
  const hosted = getHostedApp(roomId);
  if (hosted) return hosted.appDir;
  return materialize(roomId, files);
}

export function startTerminal(roomId, files, { cols, rows }, onData, onExit) {
  if (!terminalConfigured()) {
    throw new TerminalError('not_configured', config.hostExec
      ? 'The integrated terminal is not available on this server.'
      : 'The integrated terminal is turned off on this server (ENABLE_HOST_EXEC).');
  }
  if (sessions.has(roomId)) {
    throw new TerminalError('already_running', 'A terminal session is already running for this room — stop it first.');
  }

  const dir = resolveDir(roomId, files);
  let term;
  try {
    term = ptySpawn(shellCommand(), [], {
      name: 'xterm-256color',
      cols: cols || 80,
      rows: rows || 24,
      cwd: dir,
      env: process.env
    });
  } catch (err) {
    throw new TerminalError('spawn_failed', `Could not start a shell: ${err.message}`);
  }

  const session = { pty: term, cols: cols || 80, rows: rows || 24, startedAt: Date.now(), lastAccessedAt: Date.now() };
  sessions.set(roomId, session);

  term.onData((data) => {
    session.lastAccessedAt = Date.now();
    onData(data);
  });
  term.onExit(({ exitCode, signal }) => {
    sessions.delete(roomId);
    onExit({ exitCode, signal });
  });

  return { cols: session.cols, rows: session.rows, cwd: dir };
}

export function writeToTerminal(roomId, data) {
  const session = sessions.get(roomId);
  if (!session) return;
  session.lastAccessedAt = Date.now();
  session.pty.write(data);
}

export function resizeTerminal(roomId, cols, rows) {
  const session = sessions.get(roomId);
  if (!session) return;
  session.cols = cols;
  session.rows = rows;
  session.lastAccessedAt = Date.now();
  session.pty.resize(cols, rows);
}

export function stopTerminal(roomId) {
  const session = sessions.get(roomId);
  if (!session) return;
  session.pty.kill();
  sessions.delete(roomId);
}

export function getTerminalStatus(roomId) {
  const session = sessions.get(roomId);
  if (!session) return { running: false };
  return { running: true, cols: session.cols, rows: session.rows, startedAt: session.startedAt };
}

// Mirrors appHost.js's startAppReaper exactly — reclaims sessions idle past
// the configured TTL. Only catches *abandoned* sessions, not ones actively
// misbehaving (see the security note above).
export function startTerminalReaper() {
  const interval = setInterval(() => {
    const now = Date.now();
    for (const [roomId, session] of [...sessions.entries()]) {
      if (now - session.lastAccessedAt > config.limits.terminalIdleTtlMs) {
        console.log(`[terminal] reclaiming idle terminal session for room ${roomId}`);
        stopTerminal(roomId);
      }
    }
  }, 60_000);
  interval.unref();
}
