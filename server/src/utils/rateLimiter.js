// Generic sliding-window rate limiter keyed by an arbitrary string — shared by
// the AI service and Piston code execution (FR-33 for AI; the same shape for Run).
const windows = new Map();

export function isRateLimited(key, maxPerMinute, now = Date.now()) {
  const hits = (windows.get(key) || []).filter((t) => now - t < 60_000);
  if (hits.length >= maxPerMinute) {
    windows.set(key, hits);
    return true;
  }
  hits.push(now);
  windows.set(key, hits);
  return false;
}
