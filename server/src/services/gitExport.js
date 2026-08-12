import { config } from '../config.js';
import { listReplayTimeline, reconstructProjectAt } from '../realtime/replay.js';

// Turns a room's replay log into a real git commit history. The replay log
// has no session/turn boundaries (each entry is one Yjs update broadcast —
// roughly "one debounced batch of keystrokes," not "one meaningful edit
// session") and no per-entry path list or diff content, so this is a
// heuristic reconstruction, not a perfectly faithful one. Rooms with more
// than config.limits.maxReplayLogEntriesPerRoom history will have their
// oldest activity collapsed into the room's seeded 'baseline' entry — this
// module can only work with what's actually still in the log.

// Groups a chronological {id, at, userId, source}[] timeline into commit-worthy
// buckets: a new bucket starts whenever the author or the kind of change
// changes, or when there's been a gap longer than gapMs since the last entry
// in the current bucket. Pure, no I/O — unit-testable on its own.
export function bucketReplayEntries(entries, gapMs) {
  const buckets = [];
  let current = null;
  for (const entry of entries) {
    const startsNewBucket = !current
      || entry.userId !== current.userId
      || entry.source !== current.source
      || entry.at - current.lastAt > gapMs;
    if (startsNewBucket) {
      current = { userId: entry.userId, source: entry.source, firstAt: entry.at, lastAt: entry.at, count: 1 };
      buckets.push(current);
    } else {
      current.lastAt = entry.at;
      current.count += 1;
    }
  }
  return buckets;
}

// Bounds worst-case export size: keeps the most recent (maxBuckets - 1)
// buckets at full granularity — the part anyone actually cares about — and
// squashes everything older into one "earlier history" bucket rather than
// silently dropping it.
export function capBuckets(buckets, maxBuckets) {
  if (buckets.length <= maxBuckets || maxBuckets < 2) return buckets;
  const keepCount = maxBuckets - 1;
  const recent = buckets.slice(buckets.length - keepCount);
  const older = buckets.slice(0, buckets.length - keepCount);
  const merged = {
    userId: null, source: 'squashed',
    firstAt: older[0].firstAt, lastAt: older[older.length - 1].lastAt,
    count: older.reduce((n, b) => n + b.count, 0)
  };
  return [merged, ...recent];
}

// Path-level diff only (added/removed/modified filenames) — no diff/patch
// content is stored anywhere upstream, and none is needed here: git itself
// computes the real diff once the files are written and committed.
export function diffFileLists(before, after) {
  const beforeMap = new Map(before.map((f) => [f.path, f.content]));
  const afterMap = new Map(after.map((f) => [f.path, f.content]));
  const added = [], removed = [], modified = [];
  for (const [path, content] of afterMap) {
    if (!beforeMap.has(path)) added.push(path);
    else if (beforeMap.get(path) !== content) modified.push(path);
  }
  for (const path of beforeMap.keys()) {
    if (!afterMap.has(path)) removed.push(path);
  }
  return { added, removed, modified };
}

function listPaths(paths, max = 5) {
  if (paths.length === 0) return '';
  if (paths.length <= max) return paths.join(', ');
  return `${paths.slice(0, max).join(', ')}, and ${paths.length - max} more`;
}

export function buildCommitMessage(bucket, diff, authorName) {
  let who;
  if (bucket.source === 'squashed') who = 'Earlier history';
  else if (bucket.userId === 'ai-copilot') who = 'AI Copilot';
  else who = authorName || bucket.userId || 'unknown';

  const parts = [];
  if (diff.added.length) parts.push(`created ${listPaths(diff.added)}`);
  if (diff.modified.length) parts.push(`edited ${listPaths(diff.modified)}`);
  if (diff.removed.length) parts.push(`deleted ${listPaths(diff.removed)}`);
  const summary = parts.length ? parts.join('; ') : 'updated the project';
  return `${who}: ${summary}`;
}

// Orchestrates the above into an ordered list of {files, message, authorName,
// authorUserId, at} — one entry per commit to make, each carrying the FULL
// project state at that point (git needs the whole tree per commit, not a diff).
// Not pure (hits the store) — exercised by the live manual export test, not
// unit tests; bucketing/diffing/message-building above are what's unit-tested.
export async function planCommits(store, roomId) {
  const timeline = await listReplayTimeline(store, roomId);
  const buckets = capBuckets(
    bucketReplayEntries(timeline, config.limits.gitExportBucketGapMs),
    config.limits.gitExportMaxBuckets
  );

  const nameCache = new Map();
  async function authorName(userId) {
    if (!userId || userId === 'ai-copilot') return null;
    if (!nameCache.has(userId)) {
      const user = await store.findUserById(userId);
      nameCache.set(userId, user?.name ?? null);
    }
    return nameCache.get(userId);
  }

  const commits = [];
  let previousFiles = [];
  for (const bucket of buckets) {
    const { files } = await reconstructProjectAt(store, roomId, bucket.lastAt);
    const diff = diffFileLists(previousFiles, files);
    const name = await authorName(bucket.userId);
    // Same precedence buildCommitMessage uses internally for its "who" prefix
    // (squashed → ai-copilot → resolved name → raw userId → 'unknown') —
    // computed once here so the commit message text and the actual git
    // author identity (this field becomes GIT_AUTHOR_NAME) never disagree.
    const displayName = bucket.source === 'squashed'
      ? 'Earlier history'
      : bucket.userId === 'ai-copilot'
        ? 'AI Copilot'
        : (name || bucket.userId || 'unknown');
    commits.push({
      files,
      // added/modified need their new content written; removed need deleting —
      // github.js applies this diff directly rather than wiping the working
      // directory (which would destroy .git) between commits.
      diff,
      message: buildCommitMessage(bucket, diff, name),
      authorName: displayName,
      authorUserId: bucket.userId,
      at: bucket.lastAt
    });
    previousFiles = files;
  }
  return commits;
}
