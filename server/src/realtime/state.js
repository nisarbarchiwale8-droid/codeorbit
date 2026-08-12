import * as Y from 'yjs';
import { config } from '../config.js';
import { defaultExtensionForLanguage } from '../utils/language.js';

// In-memory live state per active room: the authoritative Y.Doc replica, the
// connected roster, and the voice mesh membership. Everything durable lives in
// the store; this layer is rebuildable from persisted doc state.
const liveRooms = new Map();

export async function getLiveRoom(store, roomId, room) {
  let lr = liveRooms.get(roomId);
  if (!lr) {
    const doc = new Y.Doc();
    const saved = await store.getDocState(roomId);
    if (saved) Y.applyUpdate(doc, saved);
    lr = {
      roomId,
      doc,
      users: new Map(),   // userId -> { sockets:Set<socketId>, name, color, selfMuted, speaking }
      voice: new Set(),   // userIds currently in the voice mesh
      pendingOps: 0,
      lastPersist: Date.now(),
      persistTimer: null,
      emptySince: Date.now(),
      spotlightUserId: null   // ephemeral, live-session-only — never persisted to the store
    };
    seedFilesIfEmpty(lr, room);
    liveRooms.set(roomId, lr);
    // Seed one baseline replay entry for rooms with no history yet — either a
    // brand-new room, or one that predates the replay feature. Without this,
    // "rewind to the start" has nothing to rewind to; the replay UI surfaces
    // this baseline's timestamp as "history available from" rather than
    // presenting an unexplained non-empty starting point.
    if (!(await store.hasReplayHistory(roomId))) {
      await store.appendReplayUpdate(roomId, { userId: null, update: Y.encodeStateAsUpdate(doc), source: 'baseline' });
    }
  }
  return lr;
}

// Every room always has >=1 file. Migrates pre-multi-file legacy documents
// (a single Y.Text named 'monaco') into a real file the first time a room built
// before this change is reopened; otherwise seeds one empty default file.
function seedFilesIfEmpty(lr, room) {
  const filesMap = getFilesMap(lr);
  if (filesMap.size > 0) return;
  const ext = defaultExtensionForLanguage(room?.language || 'javascript');
  const path = `main.${ext}`;
  const legacyText = lr.doc.getText('monaco').toString();
  lr.doc.transact(() => {
    const text = new Y.Text(legacyText || '');
    filesMap.set(path, text);
    getFileOrder(lr).push([path]);
  });
}

export function peekLiveRoom(roomId) {
  return liveRooms.get(roomId);
}

// Doc-based variants — operate on a bare Y.Doc rather than a full live-room
// object, so the replay feature can call them against a scratch doc reconstructed
// from stored updates. The lr-based functions below are one-line delegates.
export function getFilesMapFromDoc(doc) {
  return doc.getMap('files');
}

export function getFileOrderFromDoc(doc) {
  return doc.getArray('fileOrder');
}

// Defensive against desync (a path in the order array whose map entry is
// missing is simply dropped).
export function listFilesFromDoc(doc) {
  const filesMap = getFilesMapFromDoc(doc);
  return getFileOrderFromDoc(doc).toArray()
    .filter((path) => filesMap.has(path))
    .map((path) => ({ path }));
}

// The whole project as plain {path, content} objects — the single helper reused
// by snapshots, the AI agent, Piston, app hosting, and replay reconstruction.
export function snapshotProjectFromDoc(doc) {
  const filesMap = getFilesMapFromDoc(doc);
  return listFilesFromDoc(doc).map(({ path }) => ({ path, content: filesMap.get(path).toString() }));
}

export function getFilesMap(lr) {
  return getFilesMapFromDoc(lr.doc);
}

export function getFileOrder(lr) {
  return getFileOrderFromDoc(lr.doc);
}

export function getFileText(lr, path) {
  return getFilesMap(lr).get(path);
}

export function listFiles(lr) {
  return listFilesFromDoc(lr.doc);
}

export function isOnlyFile(lr, path) {
  const order = getFileOrder(lr).toArray();
  return order.length <= 1 && order[0] === path;
}

export function snapshotProject(lr) {
  return snapshotProjectFromDoc(lr.doc);
}

// Common-prefix/suffix character diff — same technique as client/src/lib/simpleDiff.js,
// applied per-character instead of per-line. A pure length difference would
// undercount same-length replacements (e.g. renaming a variable) as zero change;
// this correctly reports the actual added/removed volume for the changed middle.
function charDiffCounts(before, after) {
  const maxPrefix = Math.min(before.length, after.length);
  let prefixLen = 0;
  while (prefixLen < maxPrefix && before[prefixLen] === after[prefixLen]) prefixLen++;
  const maxSuffix = maxPrefix - prefixLen;
  let suffixLen = 0;
  while (
    suffixLen < maxSuffix &&
    before[before.length - 1 - suffixLen] === after[after.length - 1 - suffixLen]
  ) suffixLen++;
  return { added: after.length - prefixLen - suffixLen, removed: before.length - prefixLen - suffixLen };
}

// Snapshots every file's current text, runs mutateFn, then diffs after vs.
// before per path — returns Map<path, {added, removed}> character-count deltas
// (not exact positions/ranges; that would require per-item Yjs authorship
// metadata, which isn't exposed without parsing undocumented internals). Also
// detects deletions (present before, gone after) as a full-length removal.
export function withTouchedPaths(lr, mutateFn) {
  const filesMap = getFilesMap(lr);
  const before = new Map();
  for (const [path, ytext] of filesMap.entries()) before.set(path, ytext.toString());

  mutateFn();

  const effects = new Map();
  for (const [path, ytext] of filesMap.entries()) {
    const beforeText = before.get(path) ?? '';
    const afterText = ytext.toString();
    if (beforeText === afterText) continue;
    effects.set(path, charDiffCounts(beforeText, afterText));
  }
  for (const [path, text] of before) {
    if (!filesMap.has(path)) effects.set(path, { added: 0, removed: text.length });
  }
  return effects;
}

// Feeds both the contribution heatmap (per-user/per-file volume) and the
// session replay log (raw update bytes) from one shared call site. Best-effort
// — attribution/history bookkeeping should never block or fail the edit itself.
export function recordAttribution(store, roomId, userId, effects, updateBytes, source) {
  for (const [path, { added, removed }] of effects) {
    store.bumpContribution(roomId, userId, path, added, removed).catch(() => {});
  }
  store.appendReplayUpdate(roomId, { userId, update: updateBytes, source }).catch(() => {});
}

// Runs a Yjs transaction, captures the resulting update, and broadcasts it as an
// ordinary doc:update — file CRUD rides the existing wire protocol, so clients
// need no new handler to apply it (they already apply any doc:update).
// `attribution` (optional {userId, source}) records who made this change for
// the contribution heatmap and session replay log — omitted by callers that
// don't yet attribute their edits (harmless; just means no attribution record).
export function applyFileMutation(io, store, lr, roomId, mutateFn, attribution = null) {
  let captured = null;
  const capture = (update) => { captured = update; };
  lr.doc.on('update', capture);
  let effects;
  try {
    effects = withTouchedPaths(lr, () => lr.doc.transact(mutateFn));
  } finally {
    lr.doc.off('update', capture);
  }
  if (captured) {
    io.to(`room:${roomId}`).emit('doc:update', { update: Array.from(captured) });
    if (attribution) recordAttribution(store, roomId, attribution.userId, effects, captured, attribution.source || 'edit');
    schedulePersist(store, io, lr);
  }
}

// Debounced persistence: at most one write per 30 s unless 100 ops accumulate first
// (FR-35, Table 3.1 "30 s or 100 operations").
export function schedulePersist(store, io, lr) {
  lr.pendingOps += 1;
  if (lr.pendingOps >= config.limits.snapshotOpThreshold ||
      Date.now() - lr.lastPersist >= config.limits.snapshotIntervalMs) {
    persistNow(store, io, lr);
  } else if (!lr.persistTimer) {
    lr.persistTimer = setTimeout(
      () => persistNow(store, io, lr),
      config.limits.snapshotIntervalMs
    );
    lr.persistTimer.unref?.();
  }
}

export async function persistNow(store, io, lr) {
  clearTimeout(lr.persistTimer);
  lr.persistTimer = null;
  lr.pendingOps = 0;
  lr.lastPersist = Date.now();
  try {
    await store.saveDocState(lr.roomId, Y.encodeStateAsUpdate(lr.doc));
    // Lets clients distinguish "synchronised between peers" from "saved on the server".
    io?.to(`room:${lr.roomId}`).emit('doc:persisted', { at: lr.lastPersist });
    // Batched into this existing 30s/100-op cadence rather than trimmed on every
    // keystroke — the replay log writes far more often than the audit/chat logs
    // (which only trim at read time), so it needs genuine write-time shrinking.
    store.pruneReplayLog(lr.roomId, config.limits.maxReplayLogEntriesPerRoom).catch(() => {});
  } catch (err) {
    console.error(`[persist] failed for room ${lr.roomId}: ${err.message} — will retry on next change`);
    lr.pendingOps = config.limits.snapshotOpThreshold; // force retry on next op
  }
}

export function destroyLiveRoom(roomId) {
  const lr = liveRooms.get(roomId);
  if (!lr) return;
  clearTimeout(lr.persistTimer);
  lr.doc.destroy();
  liveRooms.delete(roomId);
}

// Reclaims rooms with no connected participants for 10 minutes (FR-39).
export function startReaper(store, io) {
  const interval = setInterval(async () => {
    for (const lr of [...liveRooms.values()]) {
      if (lr.users.size === 0 && Date.now() - lr.emptySince > config.limits.inactiveRoomTtlMs) {
        await persistNow(store, io, lr);
        destroyLiveRoom(lr.roomId);
        console.log(`[lifecycle] reclaimed inactive room ${lr.roomId}`);
      }
    }
  }, 60_000);
  interval.unref();
}

export function buildRoster(room, lr) {
  return [...lr.users.entries()].map(([userId, u]) => {
    const member = room.members?.[userId] || {};
    return {
      userId,
      name: u.name,
      color: u.color,
      role: member.role || 'viewer',
      voiceRevoked: Boolean(member.voiceRevoked),
      forceMuted: Boolean(member.forceMuted),
      selfMuted: Boolean(u.selfMuted),
      speaking: Boolean(u.speaking),
      inVoice: lr.voice.has(userId)
    };
  });
}

export function emitToUser(io, lr, userId, event, payload) {
  const u = lr.users.get(userId);
  if (!u) return;
  for (const sid of u.sockets) io.to(sid).emit(event, payload);
}

export function emitToAdmins(io, room, lr, event, payload) {
  for (const [userId, u] of lr.users) {
    if (room.members?.[userId]?.role === 'admin') {
      for (const sid of u.sockets) io.to(sid).emit(event, payload);
    }
  }
}
