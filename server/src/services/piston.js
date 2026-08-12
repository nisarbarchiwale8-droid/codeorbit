import { config } from '../config.js';

// Piston (https://github.com/engineer-man/piston) executes untrusted code in an
// isolated sandbox off this host. As of Feb 2026 the public instance requires
// manual Discord authorization for non-educational use — this module degrades
// gracefully (PistonError('unauthorized', ...)) rather than assuming it just
// works; self-hosting via Docker is the practical path (see .env.example).
export class PistonError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'not_configured' | 'unauthorized' | 'unsupported_language' | 'upstream_error'
  }
}

export function pistonConfigured() {
  return Boolean(config.pistonApiUrl);
}

let runtimesCache = null;
let runtimesCacheAt = 0;

async function fetchRuntimes() {
  let res;
  try {
    res = await fetch(`${config.pistonApiUrl}/runtimes`);
  } catch (err) {
    throw new PistonError('upstream_error', `Could not reach Piston: ${err.message}`);
  }
  if (res.status === 401 || res.status === 403) {
    throw new PistonError('unauthorized', 'Piston rejected this request — the public instance now requires Discord authorization for non-educational use. Self-host your own instance (see .env.example) or request access.');
  }
  if (!res.ok) {
    throw new PistonError('upstream_error', `Piston returned HTTP ${res.status}`);
  }
  return res.json();
}

export async function getRuntimes() {
  if (runtimesCache && Date.now() - runtimesCacheAt < config.limits.pistonRuntimesCacheMs) {
    return runtimesCache;
  }
  runtimesCache = await fetchRuntimes();
  runtimesCacheAt = Date.now();
  return runtimesCache;
}

export async function resolveVersion(language) {
  const runtimes = await getRuntimes();
  const match = runtimes.find((r) => r.language === language || r.aliases?.includes(language));
  if (!match) {
    throw new PistonError('unsupported_language', `Piston has no runtime available for "${language}".`);
  }
  return match.version;
}

export async function executeProject({ language, version, files, entryPath, stdin, args }) {
  if (!pistonConfigured()) {
    throw new PistonError('not_configured', 'Code execution is not configured on this server (set PISTON_API_URL).');
  }

  const ordered = entryPath
    ? [...files.filter((f) => f.path === entryPath), ...files.filter((f) => f.path !== entryPath)]
    : files;

  let res;
  try {
    res = await fetch(`${config.pistonApiUrl}/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language, version,
        files: ordered.map((f) => ({ name: f.path, content: f.content })),
        stdin: stdin || '',
        args: args || [],
        compile_timeout: 10_000,
        run_timeout: 3_000,
        compile_memory_limit: -1,
        run_memory_limit: -1
      })
    });
  } catch (err) {
    throw new PistonError('upstream_error', `Could not reach Piston: ${err.message}`);
  }

  if (res.status === 401 || res.status === 403) {
    throw new PistonError('unauthorized', 'Piston rejected this request — the public instance now requires Discord authorization for non-educational use. Self-host your own instance (see .env.example) or request access.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new PistonError('upstream_error', body.message || `Piston returned HTTP ${res.status}`);
  }

  return res.json();
}
