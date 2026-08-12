// Strip anything that could execute when a display name / room title is rendered
// in another participant's browser.
export function sanitizeText(input, maxLen = 120) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

// Heuristic screen for instruction-injection patterns in document text bound for the
// inference service. Flagged content is still sent (code legitimately contains such
// strings) but the flag is recorded and the content is hard-delimited in the prompt.
const INJECTION_PATTERNS = [
  /ignore (all |any |the |previous |prior |above )*(instructions|prompts)/i,
  /disregard (all |the |previous |prior )*(instructions|prompts)/i,
  /you are now (a|an|the)/i,
  /system prompt/i,
  /\bnew instructions\b/i
];

export function flagsInjection(text) {
  return INJECTION_PATTERNS.some((r) => r.test(text));
}

// Rejects path traversal, absolute paths, and anything that couldn't be a
// reasonable relative project file path. Used to authorize file CRUD and,
// separately, before any of that path is used to touch the real filesystem
// (Piston's file list, app-hosting materialization) as defense-in-depth.
export function isValidFilePath(path) {
  if (typeof path !== 'string') return false;
  const trimmed = path.trim();
  if (!trimmed || trimmed.length > 200) return false;
  if (trimmed.startsWith('/') || /^[A-Za-z]:[\\/]/.test(trimmed)) return false;
  const segments = trimmed.split(/[\\/]/);
  if (segments.some((s) => s === '..' || s === '.' || s === '')) return false;
  return /^[A-Za-z0-9_\-./ ]+$/.test(trimmed);
}

// Derives a safe, path-legal slug for a breakout group's auto-created file
// (e.g. "Group 1!" -> "group-1"). Output only ever contains [a-z0-9-], always
// within isValidFilePath's allowed charset.
export function slugify(text) {
  return String(text || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-+|-+$)/g, '');
}
