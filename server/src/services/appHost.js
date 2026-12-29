import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { config } from '../config.js';
import { isValidFilePath } from '../utils/sanitize.js';
import { detectEntry } from '../utils/entrypoint.js';

// ⚠️ SECURITY: this runs arbitrary (often AI-generated) code as a real OS process
// on THIS host, with this process's own privileges — there is no container/VM/
// seccomp boundary, unlike Piston (which runs off-host in its own sandbox). For
// Node apps, `npm install` executes arbitrary third-party install scripts with
// no allowlist. A custom command (see setCustomCommand below) is the same risk
// again, deliberately: it runs via a real shell (`shell: true`), so an admin
// configuring one has the same effective access as the integrated terminal —
// never anything a member without admin rights can reach. There are no
// cgroup/ulimit resource limits, so a running app can exhaust host CPU/memory/
// disk; the idle reaper below only reclaims *abandoned* apps, not ones actively
// misbehaving. This is a scoped, demo-appropriate feature — admin-gated, one
// app per room, self-hosted-appropriate — not a production-hardened
// multi-tenant sandbox. See AdminPanel's hosting tab for the user-facing
// version of this warning.
export class AppHostError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'disabled' | 'unsupported_project' | 'no_ports_available' | 'install_failed' | 'start_failed' | 'already_running'
  }
}

const hostedApps = new Map(); // roomId -> { roomId, kind, port, process|server, appDir, startedAt, lastAccessedAt, status, logs }
const usedPorts = new Set();
// roomId -> { install?: string, start: string } — set explicitly by an admin
// via the Hosting tab. Kept separate from hostedApps so it survives a
// stop/start cycle within the same server run (cleared only by an explicit
// "use auto-detect" action or a server restart) — in-memory only, matching
// every other room-scoped map in this file; not a persisted room setting.
const customCommands = new Map();

export function setCustomCommand(roomId, command) {
  customCommands.set(roomId, command);
}

export function clearCustomCommand(roomId) {
  customCommands.delete(roomId);
}

export function getCustomCommand(roomId) {
  return customCommands.get(roomId) || null;
}

// A custom command always wins over auto-detection — this is deliberate, not
// just a fallback: auto-detection can misclassify a real backend project as
// 'static' (e.g. a Node/Python/Java project that also happens to ship an
// index.html landing page), silently serving only the HTML and ignoring the
// actual server. A configured custom command bypasses that guesswork entirely.
export function detectAppKind(files) {
  if (files.some((f) => f.path === 'package.json')) return 'node';
  if (files.some((f) => f.path === 'index.html')) return 'static';
  return null;
}

function allocatePort() {
  const { start, end } = config.limits.appHostPortRange;
  for (let port = start; port <= end; port++) {
    if (!usedPorts.has(port)) { usedPorts.add(port); return port; }
  }
  throw new AppHostError('no_ports_available', 'No hosting slots are available right now — try again shortly.');
}

function releasePort(port) {
  usedPorts.delete(port);
}

// Exported so terminal.js can reuse the exact same directory (and re-run
// materialization) rather than re-implementing it — one project directory
// per room, shared between whichever of these two features is active.
export function appDirFor(roomId) {
  return path.join(config.dataDir, 'apps', roomId);
}

// Re-validates every path with isValidFilePath as defense-in-depth (paths were
// already validated at file-creation time, but this is the point where they
// touch a real filesystem, so it's worth checking again). Exported so callers
// with their own target directory (git export's scratch dir, e.g.) don't need
// to duplicate this — materialize() below is just this pinned to the room's
// own app directory.
export function writeFilesToDir(dir, files) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const file of files) {
    if (!isValidFilePath(file.path)) continue;
    const fullPath = path.join(dir, file.path);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.content, 'utf8');
  }
  return dir;
}

export function materialize(roomId, files) {
  return writeFilesToDir(appDirFor(roomId), files);
}

function pushLog(app, stream, text) {
  for (const line of text.split('\n')) {
    if (!line) continue;
    app.logs.push({ stream, line, at: Date.now() });
  }
  if (app.logs.length > 200) app.logs.splice(0, app.logs.length - 200);
  app.onUpdate?.();
}

function setStatus(app, status) {
  app.status = status;
  app.onUpdate?.();
}

const STATIC_MIME = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'application/javascript',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml'
};

function startStaticServer(dir, port, app) {
  const server = http.createServer((req, res) => {
    app.lastAccessedAt = Date.now();
    let reqPath = decodeURIComponent(req.url.split('?')[0]);
    if (reqPath === '/') reqPath = '/index.html';
    const resolved = path.normalize(path.join(dir, reqPath));
    if (!resolved.startsWith(dir)) { res.writeHead(403); res.end('Forbidden'); return; }
    fs.readFile(resolved, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      const ext = path.extname(resolved);
      res.writeHead(200, { 'Content-Type': STATIC_MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
  server.listen(port);
  return server;
}

function startNodeApp(dir, port, entryPath, room, app) {
  pushLog(app, 'system', 'Installing dependencies…');
  const install = spawn('npm', ['install', '--omit=dev'], { cwd: dir });
  const installTimeout = setTimeout(() => install.kill('SIGKILL'), config.limits.appHostInstallTimeoutMs);

  install.stdout.on('data', (d) => pushLog(app, 'stdout', d.toString()));
  install.stderr.on('data', (d) => pushLog(app, 'stderr', d.toString()));

  install.on('exit', (code) => {
    clearTimeout(installTimeout);
    if (code !== 0) {
      pushLog(app, 'system', `npm install exited with code ${code}`);
      setStatus(app, 'crashed');
      return;
    }
    pushLog(app, 'system', 'Starting application…');
    let pkg;
    try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { pkg = {}; }
    const child = pkg.scripts?.start
      ? spawn('npm', ['start'], { cwd: dir, env: { ...process.env, PORT: String(port) } })
      : spawn('node', [entryPath], { cwd: dir, env: { ...process.env, PORT: String(port) } });

    app.process = child;
    setStatus(app, 'running');
    child.stdout.on('data', (d) => pushLog(app, 'stdout', d.toString()));
    child.stderr.on('data', (d) => pushLog(app, 'stderr', d.toString()));
    child.on('exit', (exitCode) => {
      if (app.status !== 'stopped') {
        pushLog(app, 'system', `Process exited unexpectedly (code ${exitCode}).`);
        setStatus(app, 'crashed');
      }
    });
  });
}

// Runs an admin-supplied install/start command through a real shell — this is
// what makes any language/framework hostable (Python, Java, Go, Ruby, PHP,
// …), not just the two auto-detected kinds above: the shell, not this code,
// is what actually knows how to run `python app.py` or `./mvnw spring-boot:run`.
// Mirrors startNodeApp's install-then-start, log-piping, and crash-detection
// pattern exactly. The app's own code is expected to read PORT from env and
// bind to it — the same convention startNodeApp already uses.
function startCustomApp(dir, port, command, app) {
  const env = { ...process.env, PORT: String(port) };

  const runStart = () => {
    pushLog(app, 'system', `Starting: ${command.start}`);
    const child = spawn(command.start, { cwd: dir, env, shell: true });
    app.process = child;
    setStatus(app, 'running');
    child.stdout.on('data', (d) => pushLog(app, 'stdout', d.toString()));
    child.stderr.on('data', (d) => pushLog(app, 'stderr', d.toString()));
    child.on('exit', (exitCode) => {
      if (app.status !== 'stopped') {
        pushLog(app, 'system', `Process exited unexpectedly (code ${exitCode}).`);
        setStatus(app, 'crashed');
      }
    });
  };

  if (!command.install) {
    runStart();
    return;
  }

  pushLog(app, 'system', `Installing: ${command.install}`);
  const install = spawn(command.install, { cwd: dir, env, shell: true });
  const installTimeout = setTimeout(() => install.kill('SIGKILL'), config.limits.appHostInstallTimeoutMs);
  install.stdout.on('data', (d) => pushLog(app, 'stdout', d.toString()));
  install.stderr.on('data', (d) => pushLog(app, 'stderr', d.toString()));
  install.on('exit', (code) => {
    clearTimeout(installTimeout);
    if (code !== 0) {
      pushLog(app, 'system', `Install command exited with code ${code}`);
      setStatus(app, 'crashed');
      return;
    }
    runStart();
  });
}

export function startApp(room, files, onUpdate) {
  if (!config.hostExec) {
    throw new AppHostError('disabled', 'Live App Hosting is turned off on this server (ENABLE_HOST_EXEC).');
  }
  if (hostedApps.has(room.id)) {
    throw new AppHostError('already_running', 'An app is already hosted for this room — stop it first.');
  }
  const customCommand = getCustomCommand(room.id);
  const kind = customCommand ? 'custom' : detectAppKind(files);
  if (!kind) {
    throw new AppHostError('unsupported_project', 'This project needs a package.json (Node app), an index.html (static site), or a custom run command to be hosted.');
  }

  const dir = materialize(room.id, files);
  const port = allocatePort();
  const app = {
    roomId: room.id, kind, port, appDir: dir, startedAt: Date.now(), lastAccessedAt: Date.now(),
    status: 'installing', logs: [], process: null, server: null, onUpdate
  };
  hostedApps.set(room.id, app);

  if (kind === 'custom') {
    startCustomApp(dir, port, customCommand, app);
  } else if (kind === 'static') {
    app.server = startStaticServer(dir, port, app);
    setStatus(app, 'running');
  } else {
    const entryPath = detectEntry(files, { preferredLanguage: 'javascript' });
    startNodeApp(dir, port, entryPath, room, app);
  }

  return { url: `/apps/${room.id}/`, kind, status: app.status };
}

export function stopApp(roomId) {
  const app = hostedApps.get(roomId);
  if (!app) return;
  app.status = 'stopped';
  app.process?.kill('SIGTERM');
  app.server?.close();
  releasePort(app.port);
  hostedApps.delete(roomId);
  fs.rmSync(app.appDir, { recursive: true, force: true });
}

export function getStatus(roomId) {
  const app = hostedApps.get(roomId);
  const customCommand = getCustomCommand(roomId);
  if (!app) return { status: 'stopped', customCommand };
  return { status: app.status, kind: app.kind, url: `/apps/${roomId}/`, logs: app.logs.slice(-50), customCommand };
}

export function getHostedApp(roomId) {
  return hostedApps.get(roomId) || null;
}

export function bumpLastAccessed(app) {
  app.lastAccessedAt = Date.now();
}

// Mirrors state.js's startReaper exactly — reclaims apps idle past the
// configured TTL. This only catches *abandoned* apps; it does not limit the
// resource usage of one that's actively running (see the security note above).
export function startAppReaper() {
  const interval = setInterval(() => {
    const now = Date.now();
    for (const app of [...hostedApps.values()]) {
      if (now - app.lastAccessedAt > config.limits.appHostIdleTtlMs) {
        console.log(`[apphost] reclaiming idle app for room ${app.roomId}`);
        stopApp(app.roomId);
      }
    }
  }, 60_000);
  interval.unref();
}
