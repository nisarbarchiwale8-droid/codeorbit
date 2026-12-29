import { createHash } from 'node:crypto';
import { Server } from 'socket.io';
import * as Y from 'yjs';
import { config, SUPPORTED_LANGUAGES } from '../config.js';
import { verifyToken } from '../services/tokens.js';
import { runAgentTurn, runSessionSummary, runTutorHint, runTutorExplanationCheck, isRateLimited, AiError } from '../services/ai.js';
import { resolveVersion, executeProject, PistonError } from '../services/piston.js';
import {
  getCurriculum, getChapter, getTask, firstChapterAndTask, firstUnpassedTask, isChapterComplete,
  isChapterUnlocked, listAvailableLanguages
} from '../curricula/index.js';
import {
  startApp, stopApp, getStatus, startAppReaper, AppHostError, setCustomCommand, clearCustomCommand
} from '../services/appHost.js';
import {
  startTerminal, writeToTerminal, resizeTerminal, stopTerminal, getTerminalStatus,
  startTerminalReaper, TerminalError
} from '../services/terminal.js';
import { detectEntry } from '../utils/entrypoint.js';
import { sanitizeText, isValidFilePath, slugify } from '../utils/sanitize.js';
import { newId } from '../utils/ids.js';
import { defaultExtensionForLanguage, inferLanguageFromPath } from '../utils/language.js';
import {
  canEdit, canView, canSpeak, canUseAi, isAdmin, soleAdmin, aiAutoApplyEnabled, canEditFile
} from './permissions.js';
import {
  getLiveRoom, peekLiveRoom, schedulePersist, persistNow,
  buildRoster, emitToUser, emitToAdmins, startReaper,
  getFilesMap, getFileOrder, listFiles, isOnlyFile, applyFileMutation, snapshotProject,
  withTouchedPaths, recordAttribution
} from './state.js';
import { logAdminAction } from './audit.js';

const RECONNECT_GRACE_MS = 30_000;
const pendingDisconnects = new Map(); // `${roomId}:${userId}` -> timeout handle

// Applies AI-proposed file edits inside an existing applyFileMutation transaction
// — shared between auto-apply and the explicit accept flow so both go through
// identical logic. A 'write' with before===null is a new file; otherwise the
// existing Y.Text's content is replaced wholesale (delete-all + insert-all,
// never re-parented to a different map key).
function applyEditsWithinTransaction(lr, edits) {
  const filesMap = getFilesMap(lr);
  const order = getFileOrder(lr);
  for (const edit of edits) {
    if (edit.op === 'delete') {
      filesMap.delete(edit.path);
      const idx = order.toArray().indexOf(edit.path);
      if (idx !== -1) order.delete(idx, 1);
    } else if (edit.before === null) {
      filesMap.set(edit.path, new Y.Text(edit.after));
      order.push([edit.path]);
    } else {
      const ytext = filesMap.get(edit.path);
      ytext?.delete(0, ytext.length);
      ytext?.insert(0, edit.after);
    }
  }
}

function broadcastFileEditTreeChanges(io, roomId, edits) {
  for (const edit of edits) {
    const action = edit.op === 'delete' ? 'delete' : (edit.before === null ? 'create' : 'update');
    io.to(`room:${roomId}`).emit('file:treeChanged', { action, path: edit.path });
  }
}

function requireMember(room, userId) {
  const member = room.members?.[userId];
  return member || null;
}

// Fingerprint of a submitted solution — what Learning Mode stores to remember
// "the server watched exactly this code pass every test".
function hashCode(code) {
  return createHash('sha256').update(code).digest('hex');
}

// Called from server/src/routes/admin.js right after a super admin suspends a
// user — the io.use middleware above only blocks *new* connections, so an
// already-open socket (access token still valid, up to 15m) needs an explicit
// kick to actually take effect immediately. Global, not room-scoped: iterates
// every connected socket regardless of which room(s) it's in.
export function disconnectUserEverywhere(io, userId) {
  for (const socket of io.sockets.sockets.values()) {
    if (socket.user?.id === userId) socket.disconnect(true);
  }
}

// The actual "close a room" mechanics — shared by the room-admin socket
// handler below and the platform-level force-close in
// server/src/routes/admin.js (same effect, different gate: room-membership +
// isAdmin there, isSuperAdmin here, no room-membership required). Persists
// the live doc first, flips closed:true, evicts every connected socket. Never
// reads file/document *content* — only touches persistence and the room's own
// closed flag — the boundary server/src/realtime/permissions.js's isSuperAdmin
// comment describes.
export async function closeRoomEverywhere(io, store, roomId) {
  const lr = peekLiveRoom(roomId);
  if (lr) await persistNow(store, io, lr);
  await store.updateRoom(roomId, { closed: true });
  io.to(`room:${roomId}`).emit('room:closed');
  io.in(`room:${roomId}`).socketsLeave(`room:${roomId}`);
}

export function createGateway(httpServer, store) {
  const io = new Server(httpServer, {
    cors: { origin: config.clientOrigin, credentials: true },
    // FR-14 / NFR performance: keep frames small; long-poll fallback happens automatically.
    maxHttpBufferSize: 5 * 1e6
  });

  // FR-4: reject any connection whose token is absent, malformed, expired, or unknown.
  io.use(async (socket, next) => {
    try {
      const payload = verifyToken(socket.handshake.auth?.token, 'access');
      const user = await store.findUserById(payload.sub);
      if (!user) return next(new Error('unauthorized'));
      if (user.suspended) return next(new Error('account_suspended')); // rejects new connections; an already-open one is force-disconnected separately, see disconnectUserEverywhere below
      socket.user = { id: user.id, name: user.name, color: user.color };
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    let currentRoomId = null;

    socket.on('room:join', async ({ roomId }, ack) => {
      try {
        const room = await store.findRoomById(roomId);
        if (!room || room.closed) return ack?.({ error: 'room_not_found' });
        if (room.banned?.includes(socket.user.id)) return ack?.({ error: 'removed_from_room' });

        let member = requireMember(room, socket.user.id);
        const reconnectKey = `${roomId}:${socket.user.id}`;
        const hadGrace = pendingDisconnects.has(reconnectKey);
        if (hadGrace) {
          clearTimeout(pendingDisconnects.get(reconnectKey));
          pendingDisconnects.delete(reconnectKey);
        }

        if (!member) {
          const connectedCount = Object.keys(room.members || {}).length;
          if (connectedCount >= (room.maxParticipants || config.limits.maxParticipantsPerRoom)) {
            return ack?.({ error: 'room_full' });
          }
          member = await store.setMember(roomId, socket.user.id, {
            role: 'viewer', voiceRevoked: false, forceMuted: false, joinedAt: Date.now()
          });
        }

        currentRoomId = roomId;
        socket.join(`room:${roomId}`);
        const lr = await getLiveRoom(store, roomId, room);
        clearTimeout(lr.persistTimer && lr.users.size === 0 ? null : undefined);
        lr.emptySince = Date.now();

        const existing = lr.users.get(socket.user.id);
        if (existing) {
          existing.sockets.add(socket.id);
        } else {
          lr.users.set(socket.user.id, {
            sockets: new Set([socket.id]),
            name: socket.user.name,
            color: socket.user.color,
            selfMuted: false,
            speaking: false
          });
        }

        const freshRoom = await store.findRoomById(roomId);
        ack?.({
          room: {
            id: freshRoom.id, code: freshRoom.code, title: freshRoom.title,
            language: freshRoom.language, docLocked: freshRoom.docLocked,
            aiPolicy: freshRoom.aiPolicy, ownerId: freshRoom.ownerId,
            testCases: freshRoom.testCases || [],
            // Without this, a student joining a room where a teacher already
            // enabled Learning Mode would never find out — the client only
            // learns about toggles via the live room:learningModeChanged event,
            // which a late joiner has already missed.
            learningMode: freshRoom.learningMode || { enabled: false, language: null },
            breakout: freshRoom.breakout || { active: false, groups: [] }
          },
          you: { role: freshRoom.members[socket.user.id].role, color: socket.user.color },
          docState: Array.from(Y.encodeStateAsUpdate(lr.doc)),
          roster: buildRoster(freshRoom, lr),
          files: listFiles(lr),
          spotlightUserId: lr.spotlightUserId
        });

        io.to(`room:${roomId}`).emit('roster:update', buildRoster(freshRoom, lr));
      } catch (err) {
        ack?.({ error: 'internal_error' });
        console.error('[gateway] room:join failed:', err.message);
      }
    });

    // ---- document sync (Yjs incremental updates, FR-11..FR-14, FR-19) ----
    socket.on('doc:update', async ({ roomId, update }) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !canEdit(room, member)) return; // silently dropped — client is already told it's read-only
      const lr = peekLiveRoom(roomId);
      if (!lr) return;

      const updateBytes = new Uint8Array(update);
      const breakoutActive = Boolean(room.breakout?.active);
      // Must be constructed BEFORE the transaction it needs to revert — an
      // UndoManager created only after learning a rejection is needed is a
      // silent no-op (verified against this project's installed yjs). Zero
      // extra cost for non-breakout rooms since it's only constructed here.
      const undoMgr = breakoutActive ? new Y.UndoManager(getFilesMap(lr), { trackedOrigins: new Set(['remote']) }) : null;

      const effects = withTouchedPaths(lr, () => Y.applyUpdate(lr.doc, updateBytes, 'remote'));

      if (undoMgr) {
        const forbidden = [...effects.keys()].some((path) => !canEditFile(room, member, socket.user.id, path));
        if (forbidden) undoMgr.undo();
        undoMgr.destroy();
        if (forbidden) return; // reverted on the server — not broadcast, attributed, or persisted
      }

      recordAttribution(store, roomId, socket.user.id, effects, updateBytes, 'edit');
      socket.to(`room:${roomId}`).emit('doc:update', { update });
      store.bumpEdits(roomId, socket.user.id).catch(() => {});
      schedulePersist(store, io, lr);
    });

    // Reconnection resync: client sends its state vector, server replies with only
    // the missing update (FR-37) instead of the whole document.
    socket.on('doc:sync', async ({ roomId, stateVector }, ack) => {
      const lr = peekLiveRoom(roomId);
      if (!lr) return ack?.({ update: null });
      const diff = Y.encodeStateAsUpdate(lr.doc, stateVector ? new Uint8Array(stateVector) : undefined);
      ack?.({ update: Array.from(diff) });
    });

    // ---- ephemeral awareness: cursor/selection, never persisted (FR-13) ----
    socket.on('awareness:update', ({ roomId, path, cursor, selection }) => {
      socket.to(`room:${roomId}`).emit('awareness:update', {
        userId: socket.user.id, name: socket.user.name, color: socket.user.color,
        path, cursor, selection
      });
    });

    // ---- multi-file project: create/rename/delete ride the existing canEdit gate.
    // Mutations themselves flow to clients as ordinary doc:update broadcasts (see
    // applyFileMutation); file:treeChanged is a lightweight side-channel so the file
    // tree can apply one targeted change instead of reparsing on every keystroke. ----
    socket.on('file:create', async ({ roomId, path }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canEdit(room, member)) return ack?.({ error: 'forbidden' });
      if (!isValidFilePath(path)) return ack?.({ error: 'invalid_path' });
      if (getFilesMap(lr).has(path)) return ack?.({ error: 'file_exists' });
      if (getFileOrder(lr).length >= config.limits.maxFilesPerRoom) return ack?.({ error: 'too_many_files' });

      applyFileMutation(io, store, lr, roomId, () => {
        getFilesMap(lr).set(path, new Y.Text(''));
        getFileOrder(lr).push([path]);
      }, { userId: socket.user.id, source: 'file_op' });
      io.to(`room:${roomId}`).emit('file:treeChanged', { action: 'create', path });
      ack?.({ ok: true });
    });

    socket.on('file:rename', async ({ roomId, oldPath, newPath }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canEditFile(room, member, socket.user.id, oldPath)) return ack?.({ error: 'forbidden' });
      if (!isValidFilePath(newPath)) return ack?.({ error: 'invalid_path' });
      const filesMap = getFilesMap(lr);
      if (!filesMap.has(oldPath)) return ack?.({ error: 'file_not_found' });
      if (filesMap.has(newPath)) return ack?.({ error: 'file_exists' });

      // Yjs shared types can't be re-parented once integrated, so a rename copies
      // content into a fresh Y.Text rather than moving the existing one — content
      // is preserved exactly; fine-grained undo history is not carried across.
      const content = filesMap.get(oldPath).toString();
      applyFileMutation(io, store, lr, roomId, () => {
        filesMap.set(newPath, new Y.Text(content));
        filesMap.delete(oldPath);
        const order = getFileOrder(lr);
        const idx = order.toArray().indexOf(oldPath);
        if (idx !== -1) { order.delete(idx, 1); order.insert(idx, [newPath]); }
      }, { userId: socket.user.id, source: 'file_op' });
      io.to(`room:${roomId}`).emit('file:treeChanged', { action: 'rename', path: newPath, oldPath });
      ack?.({ ok: true });
    });

    socket.on('file:delete', async ({ roomId, path }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canEditFile(room, member, socket.user.id, path)) return ack?.({ error: 'forbidden' });
      if (!getFilesMap(lr).has(path)) return ack?.({ error: 'file_not_found' });
      if (isOnlyFile(lr, path)) return ack?.({ error: 'cannot_delete_last_file' });

      applyFileMutation(io, store, lr, roomId, () => {
        getFilesMap(lr).delete(path);
        const order = getFileOrder(lr);
        const idx = order.toArray().indexOf(path);
        if (idx !== -1) order.delete(idx, 1);
      }, { userId: socket.user.id, source: 'file_op' });
      io.to(`room:${roomId}`).emit('file:treeChanged', { action: 'delete', path });
      ack?.({ ok: true });
    });

    // ---- Run button (Piston) — same permission tier as editing, not admin-gated.
    // Needs the live in-memory project (uncommitted changes), so this is a socket
    // event rather than a REST route, exactly like ai:request. ----
    socket.on('code:run', async ({ roomId, path }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canEdit(room, member)) return ack?.({ error: 'forbidden' });
      if (isRateLimited(`run:user:${socket.user.id}`, config.limits.runPerUserPerMin) ||
          isRateLimited(`run:room:${roomId}`, config.limits.runPerRoomPerMin)) {
        return ack?.({ error: 'rate_limited', message: 'Too many run requests — wait a moment and try again.' });
      }

      const files = snapshotProject(lr);
      const totalChars = files.reduce((n, f) => n + f.content.length, 0);
      if (totalChars > config.limits.maxRunProjectChars) {
        return ack?.({ error: 'project_too_large', message: 'This project is too large to run — trim it down first.' });
      }
      const entryPath = (path && files.some((f) => f.path === path)) ? path : detectEntry(files, { preferredLanguage: room.language });
      if (!entryPath) return ack?.({ error: 'no_files', message: 'There is nothing to run yet.' });

      // Piston executes one file as a standalone program — it has no browser,
      // no DOM, no CSS engine. A static HTML/CSS/JS project (the AI copilot
      // happily builds these — see buildSystemPrompt above) isn't a "program"
      // in that sense at all, so feeding index.html into e.g. the javascript
      // runtime doesn't degrade gracefully: Piston tries to run it as source
      // in that language and produces a raw, confusing stack trace instead of
      // real output (confirmed live). Detect that case up front and point at
      // the feature that actually renders it — App hosting — rather than
      // pretending Run is the right tool here.
      const entryLanguage = inferLanguageFromPath(entryPath);
      const isStaticWebProject = entryLanguage === 'html' || files.some((f) => f.path === 'index.html' || f.path.endsWith('/index.html'));
      if (isStaticWebProject) {
        return ack?.({
          error: 'not_runnable',
          message: 'This looks like a static HTML/CSS/JS project — Piston runs a single program, not a browser page. Use "App live" (top of the editor) to preview it instead.'
        });
      }

      try {
        const version = await resolveVersion(room.language);
        const result = await executeProject({ language: room.language, version, files, entryPath });
        ack?.({ ok: true, entryPath, result: { ...result.run, language: result.language, version: result.version } });
      } catch (err) {
        if (err instanceof PistonError) return ack?.({ error: err.code, message: err.message });
        console.error('[piston] unexpected error:', err.message);
        ack?.({ error: 'upstream_error', message: 'Unexpected error running this project.' });
      }
    });

    // ---- test-case grading (Piston) — admin authors test cases, any editor can
    // run them against their own work. Deliberately separate rate-limit keys
    // from code:run (see config.js comment). ----
    socket.on('admin:setTestCases', async ({ roomId, testCases }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      if (!Array.isArray(testCases) || testCases.length > config.limits.maxTestCasesPerRoom) {
        return ack?.({ error: 'invalid_test_cases' });
      }

      // Deliberately NOT sanitizeText() — it collapses whitespace to a single
      // space, which would silently mangle multi-line expected stdout. React's
      // default text-child escaping is sufficient for XSS safety here.
      const cap = config.limits.maxTestCaseFieldChars;
      const cleaned = testCases.map((tc) => ({
        id: tc.id || newId('tc'),
        input: String(tc.input ?? '').slice(0, cap),
        expected: String(tc.expected ?? '').slice(0, cap),
        description: String(tc.description ?? '').slice(0, 200),
        createdAt: tc.createdAt || Date.now()
      }));

      await store.updateRoom(roomId, { testCases: cleaned });
      io.to(`room:${roomId}`).emit('room:testCasesChanged', { testCases: cleaned });
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name, action: 'test_cases_updated', detail: `${cleaned.length} case(s)`
      });
      ack?.({ ok: true, testCases: cleaned });
    });

    socket.on('code:runTests', async ({ roomId, path }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canEdit(room, member)) return ack?.({ error: 'forbidden' });

      const testCases = room.testCases || [];
      if (testCases.length === 0) return ack?.({ error: 'no_test_cases' });

      const files = snapshotProject(lr);
      const entryPath = (path && files.some((f) => f.path === path)) ? path : detectEntry(files, { preferredLanguage: room.language });
      if (!entryPath) return ack?.({ error: 'no_files' });

      let version;
      try {
        version = await resolveVersion(room.language);
      } catch (err) {
        if (err instanceof PistonError) return ack?.({ error: err.code, message: err.message });
        return ack?.({ error: 'upstream_error', message: 'Unexpected error resolving the runtime version.' });
      }

      const results = [];
      let truncated = false;
      for (const tc of testCases) {
        if (truncated) {
          results.push({ id: tc.id, description: tc.description, pass: null, skipped: true });
          continue;
        }
        if (isRateLimited(`grading:user:${socket.user.id}`, config.limits.gradingRunsPerUserPerMin) ||
            isRateLimited(`grading:room:${roomId}`, config.limits.gradingRunsPerRoomPerMin)) {
          truncated = true;
          results.push({ id: tc.id, description: tc.description, pass: null, skipped: true });
          continue;
        }
        try {
          const result = await executeProject({ language: room.language, version, files, entryPath, stdin: tc.input });
          const actual = (result.run.stdout || '').trim();
          results.push({
            id: tc.id, description: tc.description, pass: actual === tc.expected.trim(),
            actual, expected: tc.expected, stderr: result.run.stderr, code: result.run.code
          });
        } catch (err) {
          results.push({ id: tc.id, description: tc.description, pass: false, error: err instanceof PistonError ? err.code : 'upstream_error' });
        }
      }

      ack?.({
        ok: true, entryPath, results, truncated,
        passCount: results.filter((r) => r.pass).length, total: results.length
      });
    });

    // ---- administrative governance (FR-17, FR-20..FR-23) ----
    socket.on('admin:setRole', async ({ roomId, targetUserId, role }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      if (!['admin', 'editor', 'viewer'].includes(role)) return ack?.({ error: 'invalid_role' });
      if (role !== 'admin' && soleAdmin(room, targetUserId)) return ack?.({ error: 'cannot_demote_sole_admin' });

      await store.setMember(roomId, targetUserId, { role });
      const lr = peekLiveRoom(roomId);
      const fresh = await store.findRoomById(roomId);
      if (lr) {
        io.to(`room:${roomId}`).emit('roster:update', buildRoster(fresh, lr));
        emitToUser(io, lr, targetUserId, 'you:roleChanged', { role });
      }
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name, action: 'role_change',
        targetId: targetUserId, targetName: lr?.users.get(targetUserId)?.name || targetUserId,
        detail: role
      });
      ack?.({ ok: true });
    });

    socket.on('admin:removeParticipant', async ({ roomId, targetUserId, ban = true }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      if (targetUserId === socket.user.id) return ack?.({ error: 'cannot_remove_self' });

      const lr = peekLiveRoom(roomId);
      const targetName = lr?.users.get(targetUserId)?.name || targetUserId;
      await store.removeMember(roomId, targetUserId, { ban });
      if (lr) {
        lr.voice.delete(targetUserId);
        const u = lr.users.get(targetUserId);
        if (u) { for (const sid of u.sockets) io.sockets.sockets.get(sid)?.emit('you:removed'); io.in([...u.sockets]).socketsLeave(`room:${roomId}`); }
        lr.users.delete(targetUserId);
        if (lr.spotlightUserId === targetUserId) {
          lr.spotlightUserId = null;
          io.to(`room:${roomId}`).emit('room:spotlightChanged', { userId: null });
        }
        const fresh = await store.findRoomById(roomId);
        io.to(`room:${roomId}`).emit('roster:update', buildRoster(fresh, lr));
        io.to(`room:${roomId}`).emit('voice:state', { voiceUserIds: [...lr.voice] });
      }
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name, action: 'remove_participant',
        targetId: targetUserId, targetName
      });
      ack?.({ ok: true });
    });

    // ---- spotlight / follow-me — ephemeral, live-session-only state on lr,
    // never persisted to the store (it has no meaning outside a live session). ----
    socket.on('admin:spotlight:set', async ({ roomId, targetUserId, active }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !lr || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      if (active && !lr.users.has(targetUserId)) return ack?.({ error: 'user_not_connected' });

      lr.spotlightUserId = active ? targetUserId : null;
      io.to(`room:${roomId}`).emit('room:spotlightChanged', { userId: lr.spotlightUserId });
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name,
        action: active ? 'spotlight_start' : 'spotlight_stop',
        targetId: targetUserId, targetName: lr.users.get(targetUserId)?.name || targetUserId
      });
      ack?.({ ok: true });
    });

    // ---- breakout rooms — file-level partitioning within the existing
    // multi-file project (not fully separate rooms/voice/chat). Enforcement is
    // client-side readOnly gating as the primary mechanism; the doc:update
    // handler's UndoManager check is defense-in-depth (see its comment). ----
    socket.on('admin:breakout:start', async ({ roomId, groups }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !lr || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      if (!Array.isArray(groups) || groups.length === 0 || groups.length > config.limits.maxBreakoutGroups) {
        return ack?.({ error: 'invalid_groups' });
      }

      const ext = defaultExtensionForLanguage(room.language);
      const filesMap = getFilesMap(lr);
      const built = groups.map((g, i) => {
        const slug = slugify(g.name) || `group-${i + 1}`;
        let p = `breakout/${slug}/exercise.${ext}`, n = 2;
        while (filesMap.has(p)) { p = `breakout/${slug}-${n}/exercise.${ext}`; n++; }
        return {
          id: newId('grp'), name: sanitizeText(g.name, 60) || `Group ${i + 1}`,
          memberUserIds: [...new Set(g.memberUserIds || [])].filter((uid) => room.members?.[uid]),
          path: p, createdAt: Date.now()
        };
      });

      applyFileMutation(io, store, lr, roomId, () => {
        for (const g of built) {
          filesMap.set(g.path, new Y.Text(`// ${g.name} — write your exercise here\n`));
          getFileOrder(lr).push([g.path]);
        }
      }, { userId: socket.user.id, source: 'breakout_start' });
      for (const g of built) io.to(`room:${roomId}`).emit('file:treeChanged', { action: 'create', path: g.path });

      await store.updateRoom(roomId, { breakout: { active: true, groups: built } });
      io.to(`room:${roomId}`).emit('room:breakoutChanged', { active: true, groups: built });
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name, action: 'breakout_start', detail: `${built.length} group(s)`
      });
      ack?.({ ok: true, groups: built });
    });

    socket.on('admin:breakout:end', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      const breakout = { ...(room.breakout || { groups: [] }), active: false };
      await store.updateRoom(roomId, { breakout });
      io.to(`room:${roomId}`).emit('room:breakoutChanged', { active: false, groups: breakout.groups });
      await logAdminAction(store, roomId, { actorId: socket.user.id, actorName: socket.user.name, action: 'breakout_end' });
      ack?.({ ok: true });
    });

    socket.on('admin:lockDocument', async ({ roomId, locked }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      await store.updateRoom(roomId, { docLocked: Boolean(locked) });
      io.to(`room:${roomId}`).emit('room:locked', { docLocked: Boolean(locked) });
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name,
        action: locked ? 'document_lock' : 'document_unlock'
      });
      ack?.({ ok: true });
    });

    socket.on('admin:setLanguage', async ({ roomId, language }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      if (!SUPPORTED_LANGUAGES.includes(language)) return ack?.({ error: 'invalid_language' });
      await store.updateRoom(roomId, { language });
      io.to(`room:${roomId}`).emit('room:languageChanged', { language });
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name, action: 'language_change', detail: language
      });
      ack?.({ ok: true });
    });

    socket.on('admin:setAiPolicy', async ({ roomId, enabled, allowedUserIds, autoApply }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      const aiPolicy = {
        enabled: Boolean(enabled),
        allowedUserIds: Array.isArray(allowedUserIds) ? allowedUserIds : null,
        autoApply: Boolean(autoApply)
      };
      await store.updateRoom(roomId, { aiPolicy });
      io.to(`room:${roomId}`).emit('room:aiPolicyChanged', aiPolicy);
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name, action: 'ai_policy_change',
        detail: JSON.stringify(aiPolicy)
      });
      ack?.({ ok: true });
    });

    // ---- Learning Mode — a teacher/room-admin-gated structured curriculum,
    // graded the same way test-case grading already works (real code, real
    // Piston execution, no simulation), with an AI tutor that can only ever
    // produce hints (see runTutorHint's own comment in ai.js for why that's
    // structural, not just a prompt instruction). A chapter is "mastered"
    // only once every one of its tasks has both passed real tests AND had
    // its explanation approved — never just "tests passed". ----
    socket.on('admin:setLearningMode', async ({ roomId, enabled, language }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      if (enabled && !getCurriculum(language)) {
        return ack?.({ error: 'unknown_language', message: `No curriculum is available yet for "${language}".` });
      }
      const learningMode = { enabled: Boolean(enabled), language: enabled ? language : null };
      await store.updateRoom(roomId, { learningMode });
      io.to(`room:${roomId}`).emit('room:learningModeChanged', learningMode);
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name, action: 'learning_mode_change',
        detail: JSON.stringify(learningMode)
      });
      ack?.({ ok: true, learningMode });
    });

    // Drives the teacher's language picker from what actually has a curriculum,
    // instead of the client hardcoding a list that silently drifts the moment a
    // language is added or removed server-side.
    socket.on('learning:listLanguages', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !canView(room, member)) return ack?.({ error: 'forbidden' });
      const languages = listAvailableLanguages().map((language) => {
        const curriculum = getCurriculum(language);
        return {
          language, title: curriculum.title,
          chapters: curriculum.chapters.length,
          tasks: curriculum.chapters.reduce((n, c) => n + c.tasks.length, 0)
        };
      });
      ack?.({ ok: true, languages });
    });

    socket.on('learning:getCurriculum', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !canView(room, member)) return ack?.({ error: 'forbidden' });
      const learningMode = room.learningMode;
      if (!learningMode?.enabled) return ack?.({ error: 'not_enabled' });
      const curriculum = getCurriculum(learningMode.language);
      if (!curriculum) return ack?.({ error: 'unknown_language' });

      let progress = await store.getLearningProgress(socket.user.id, learningMode.language);
      if (!progress) {
        const first = firstChapterAndTask(learningMode.language);
        progress = await store.upsertLearningProgress(socket.user.id, learningMode.language, {
          currentChapterId: first?.chapterId ?? null, currentTaskId: first?.taskId ?? null, passedTasks: []
        });
      }

      const passedTasks = progress.passedTasks || [];
      const chapters = curriculum.chapters.map((c) => ({
        id: c.id, title: c.title, taskCount: c.tasks.length,
        mastered: (progress.masteredChapters || []).includes(c.id),
        unlocked: isChapterUnlocked(learningMode.language, c.id, progress.masteredChapters),
        tasksPassed: c.tasks.filter((t) => passedTasks.includes(t.id)).length,
        // Titles only — never prompts/test cases — so the whole syllabus is
        // visible up front (including locked chapters, so a student can see
        // what's ahead) without exposing anything gradable.
        tasks: c.tasks.map((t) => ({ id: t.id, title: t.title, passed: passedTasks.includes(t.id) }))
      }));

      ack?.({
        ok: true, curriculumTitle: curriculum.title, chapters,
        progress: { currentChapterId: progress.currentChapterId, currentTaskId: progress.currentTaskId, masteredChapters: progress.masteredChapters || [] }
      });
    });

    socket.on('learning:getTask', async ({ roomId, chapterId, taskId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !canView(room, member)) return ack?.({ error: 'forbidden' });
      const learningMode = room.learningMode;
      if (!learningMode?.enabled) return ack?.({ error: 'not_enabled' });
      if (!getChapter(learningMode.language, chapterId)) return ack?.({ error: 'unknown_chapter' });

      const progress = await store.getLearningProgress(socket.user.id, learningMode.language);
      if (!isChapterUnlocked(learningMode.language, chapterId, progress?.masteredChapters)) {
        return ack?.({ error: 'locked', message: 'Finish the previous chapter first.' });
      }

      const chapter = getChapter(learningMode.language, chapterId);
      const task = getTask(learningMode.language, chapterId, taskId);
      if (!chapter || !task) return ack?.({ error: 'unknown_task' });

      ack?.({
        ok: true,
        chapter: { id: chapter.id, title: chapter.title, concept: chapter.concept },
        task: { id: task.id, title: task.title, prompt: task.prompt, starterCode: task.starterCode },
        passed: (progress?.passedTasks || []).includes(task.id)
      });
    });

    socket.on('learning:submitTask', async ({ roomId, chapterId, taskId, code }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !canView(room, member)) return ack?.({ error: 'forbidden' });
      const learningMode = room.learningMode;
      if (!learningMode?.enabled) return ack?.({ error: 'not_enabled' });
      if (isRateLimited(`learning:user:${socket.user.id}`, config.limits.gradingRunsPerUserPerMin) ||
          isRateLimited(`learning:room:${roomId}`, config.limits.gradingRunsPerRoomPerMin)) {
        return ack?.({ error: 'rate_limited', message: 'Too many submissions — wait a moment and try again.' });
      }
      const task = getTask(learningMode.language, chapterId, taskId);
      if (!task) return ack?.({ error: 'unknown_task' });
      if (typeof code !== 'string' || code.length === 0 || code.length > config.limits.maxRunProjectChars) {
        return ack?.({ error: 'invalid_code' });
      }
      // Checked before spending any Piston executions — a locked chapter's
      // tests shouldn't even run.
      const progressBefore = await store.getLearningProgress(socket.user.id, learningMode.language);
      if (!isChapterUnlocked(learningMode.language, chapterId, progressBefore?.masteredChapters)) {
        return ack?.({ error: 'locked', message: 'Finish the previous chapter first.' });
      }

      let version;
      try {
        version = await resolveVersion(learningMode.language);
      } catch (err) {
        if (err instanceof PistonError) return ack?.({ error: err.code, message: err.message });
        return ack?.({ error: 'upstream_error', message: 'Unexpected error resolving the runtime version.' });
      }

      const entryPath = `main.${defaultExtensionForLanguage(learningMode.language)}`;
      const results = [];
      for (const tc of task.testCases) {
        try {
          // A test case may carry a hidden `prefix` — for SQL, the CREATE TABLE /
          // INSERT fixture that gives the student's query something to run
          // against. Different data per test is what stops a query that just
          // hard-codes the expected rows from passing. Server-side only: the
          // student only ever sees the schema, never these rows.
          const source = tc.prefix ? `${tc.prefix}\n${code}` : code;
          const result = await executeProject({
            language: learningMode.language, version, files: [{ path: entryPath, content: source }], entryPath, stdin: tc.input || ''
          });
          const actual = (result.run.stdout || '').trim();
          results.push({ id: tc.id, pass: actual === tc.expected.trim(), actual, expected: tc.expected, stderr: result.run.stderr });
        } catch (err) {
          results.push({ id: tc.id, pass: false, error: err instanceof PistonError ? err.code : 'upstream_error' });
        }
      }
      const allPassed = results.length > 0 && results.every((r) => r.pass);

      const attemptsByTask = { ...(progressBefore?.attemptsByTask || {}) };
      attemptsByTask[taskId] = (attemptsByTask[taskId] || 0) + 1;

      // The server — not the client — is the only thing that gets to say "this
      // exact code passed every test": record a hash of it here, and
      // learning:submitExplanation refuses to count an explanation for
      // anything else. Without this, that handler would be taking the
      // client's word that grading happened at all, and a raw socket call
      // could skip straight to the explanation step with arbitrary code.
      // Cleared on a failing run of the same task so the marker can never
      // outlive the result that earned it.
      const pendingExplanation = allPassed
        ? { chapterId, taskId, codeHash: hashCode(code) }
        : (progressBefore?.pendingExplanation?.taskId === taskId ? null : (progressBefore?.pendingExplanation ?? null));
      await store.upsertLearningProgress(socket.user.id, learningMode.language, { attemptsByTask, pendingExplanation });

      // allPassed alone does NOT advance progress or unlock the next chapter —
      // that only happens once learning:submitExplanation also approves the
      // student's own explanation of their working code. See this block's
      // top comment for why that two-step gate exists.
      ack?.({ ok: true, allPassed, results, requiresExplanation: allPassed });
    });

    socket.on('learning:requestHint', async ({ roomId, chapterId, taskId, code, question }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !canView(room, member)) return ack?.({ error: 'forbidden' });
      const learningMode = room.learningMode;
      if (!learningMode?.enabled) return ack?.({ error: 'not_enabled' });
      if (isRateLimited(`user:${socket.user.id}`, config.limits.aiPerUserPerMin) ||
          isRateLimited(`room:${roomId}`, config.limits.aiPerRoomPerMin)) {
        return ack?.({ error: 'rate_limited' });
      }
      const task = getTask(learningMode.language, chapterId, taskId);
      if (!task) return ack?.({ error: 'unknown_task' });
      const progress = await store.getLearningProgress(socket.user.id, learningMode.language);
      if (!isChapterUnlocked(learningMode.language, chapterId, progress?.masteredChapters)) {
        return ack?.({ error: 'locked', message: 'Finish the previous chapter first.' });
      }

      let result;
      try {
        result = await runTutorHint({ task, studentCode: String(code || ''), question: sanitizeText(question || '', 500) });
      } catch (err) {
        if (err instanceof AiError) return ack?.({ error: err.code, message: err.message });
        console.error('[learning] unexpected error getting hint:', err.message);
        return ack?.({ error: 'upstream_error', message: 'Unexpected error getting a hint.' });
      }

      const hintsUsedByTask = { ...(progress?.hintsUsedByTask || {}) };
      hintsUsedByTask[taskId] = (hintsUsedByTask[taskId] || 0) + 1;
      await store.upsertLearningProgress(socket.user.id, learningMode.language, { hintsUsedByTask });

      ack?.({ ok: true, hint: result.hint, hintsUsedForTask: hintsUsedByTask[taskId] });
    });

    socket.on('learning:submitExplanation', async ({ roomId, chapterId, taskId, code, explanation }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !canView(room, member)) return ack?.({ error: 'forbidden' });
      const learningMode = room.learningMode;
      if (!learningMode?.enabled) return ack?.({ error: 'not_enabled' });
      if (isRateLimited(`user:${socket.user.id}`, config.limits.aiPerUserPerMin) ||
          isRateLimited(`room:${roomId}`, config.limits.aiPerRoomPerMin)) {
        return ack?.({ error: 'rate_limited' });
      }
      const task = getTask(learningMode.language, chapterId, taskId);
      if (!task) return ack?.({ error: 'unknown_task' });
      const text = sanitizeText(explanation, 2000);
      if (!text) return ack?.({ error: 'empty_explanation' });
      if (typeof code !== 'string' || code.length === 0) return ack?.({ error: 'invalid_code' });

      const progress = await store.getLearningProgress(socket.user.id, learningMode.language);
      if (!isChapterUnlocked(learningMode.language, chapterId, progress?.masteredChapters)) {
        return ack?.({ error: 'locked', message: 'Finish the previous chapter first.' });
      }
      // The explanation only counts for code this server itself watched pass
      // every test — see the pendingExplanation comment in learning:submitTask.
      // Checked before the AI call so a bypassed client can't even spend a
      // model request on code that was never graded.
      const pending = progress?.pendingExplanation;
      if (!pending || pending.taskId !== taskId || pending.codeHash !== hashCode(code)) {
        return ack?.({
          error: 'tests_not_passed',
          message: 'Pass every test with this exact code first — then explain it. If you changed your code since, run the tests again.'
        });
      }

      let checkResult;
      try {
        checkResult = await runTutorExplanationCheck({ task, studentCode: code, explanation: text });
      } catch (err) {
        if (err instanceof AiError) return ack?.({ error: err.code, message: err.message });
        console.error('[learning] unexpected error checking explanation:', err.message);
        return ack?.({ error: 'upstream_error', message: 'Unexpected error checking your explanation.' });
      }

      if (!checkResult.passed) {
        return ack?.({ ok: true, passed: false, feedback: checkResult.feedback });
      }

      const passedTasks = Array.from(new Set([...(progress?.passedTasks || []), taskId]));
      const chapterNowComplete = isChapterComplete(learningMode.language, chapterId, passedTasks);
      const masteredChapters = chapterNowComplete
        ? Array.from(new Set([...(progress?.masteredChapters || []), chapterId]))
        : (progress?.masteredChapters || []);
      // null once every task is passed — the curriculum is finished, and the
      // pointer simply stays where it was rather than pointing at nothing.
      const next = firstUnpassedTask(learningMode.language, passedTasks);

      const updated = await store.upsertLearningProgress(socket.user.id, learningMode.language, {
        passedTasks, masteredChapters,
        // Spent — one explanation approval per graded pass, not reusable.
        pendingExplanation: null,
        currentChapterId: next?.chapterId ?? progress?.currentChapterId ?? null,
        currentTaskId: next?.taskId ?? progress?.currentTaskId ?? null
      });

      ack?.({
        ok: true, passed: true, feedback: checkResult.feedback, chapterComplete: chapterNowComplete,
        curriculumComplete: next === null, next,
        progress: { currentChapterId: updated.currentChapterId, currentTaskId: updated.currentTaskId, masteredChapters: updated.masteredChapters }
      });
    });

    // Teacher-only visibility into the whole class's progress — no code
    // access, just curriculum position, same "metadata not content" spirit
    // as the platform admin console.
    socket.on('admin:learningClassProgress', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      const learningMode = room.learningMode;
      if (!learningMode?.enabled) return ack?.({ error: 'not_enabled' });

      const userIds = Object.keys(room.members || {});
      const rows = await store.listLearningProgressForUsers(userIds, learningMode.language);
      const withNames = await Promise.all(rows.map(async (r) => {
        const user = await store.findUserById(r.userId);
        return {
          userId: r.userId, userName: user?.name || 'Unknown',
          masteredChapters: r.masteredChapters || [], passedTasks: r.passedTasks || [],
          totalHints: Object.values(r.hintsUsedByTask || {}).reduce((a, b) => a + b, 0),
          totalAttempts: Object.values(r.attemptsByTask || {}).reduce((a, b) => a + b, 0)
        };
      }));

      ack?.({ ok: true, rows: withNames, curriculumTitle: getCurriculum(learningMode.language)?.title });
    });

    socket.on('admin:closeRoom', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      await closeRoomEverywhere(io, store, roomId);
      await logAdminAction(store, roomId, { actorId: socket.user.id, actorName: socket.user.name, action: 'room_closed' });
      ack?.({ ok: true });
    });

    // ---- live app hosting (admin-gated — a resource-consuming, host-level action,
    // same tier as closeRoom/lockDocument) ----
    socket.on('admin:appHost:start', async ({ roomId, installCommand, startCommand }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !lr || !isAdmin(acting)) return ack?.({ error: 'forbidden' });

      const maxLen = config.limits.maxHostCommandChars;
      const start = typeof startCommand === 'string' ? startCommand.trim().slice(0, maxLen) : '';
      const install = typeof installCommand === 'string' ? installCommand.trim().slice(0, maxLen) : '';
      // A start command replaces whatever was configured before; leaving both
      // fields blank on this call falls back to the room's already-configured
      // command (if any), then to auto-detection — see startApp/getCustomCommand.
      if (start) setCustomCommand(roomId, { start, install: install || undefined });

      try {
        const result = startApp(room, snapshotProject(lr), () => {
          io.to(`room:${roomId}`).emit('apphost:statusChanged', getStatus(roomId));
        });
        io.to(`room:${roomId}`).emit('apphost:statusChanged', getStatus(roomId));
        await logAdminAction(store, roomId, {
          actorId: socket.user.id, actorName: socket.user.name, action: 'app_host_start', detail: result.kind
        });
        ack?.({ ok: true, url: result.url });
      } catch (err) {
        if (err instanceof AppHostError) return ack?.({ error: err.code, message: err.message });
        console.error('[apphost] unexpected error:', err.message);
        ack?.({ error: 'start_failed', message: 'Unexpected error starting the hosted app.' });
      }
    });

    socket.on('admin:appHost:stop', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      stopApp(roomId);
      io.to(`room:${roomId}`).emit('apphost:statusChanged', getStatus(roomId));
      await logAdminAction(store, roomId, { actorId: socket.user.id, actorName: socket.user.name, action: 'app_host_stop' });
      ack?.({ ok: true });
    });

    // Reverts the room to auto-detection (package.json/index.html) on the next
    // start — separate from :stop, which only ends the currently running process.
    socket.on('admin:appHost:clearCustomCommand', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      clearCustomCommand(roomId);
      ack?.({ ok: true, ...getStatus(roomId) });
    });

    socket.on('appHost:status', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member) return ack?.({ error: 'forbidden' });
      ack?.({ ok: true, ...getStatus(roomId) });
    });

    // ---- integrated terminal (admin-only, including its live output — see
    // terminal.js's top-of-file security note). Deliberately uses emitToAdmins
    // rather than io.to(room:...): a raw shell can trivially reveal things (file
    // contents via cat, env vars) a boot log wouldn't, so non-admins never
    // receive terminal:data/terminal:exited at all, unlike appHost's logs. ----
    socket.on('admin:terminal:start', async ({ roomId, cols, rows }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !lr || !isAdmin(acting)) return ack?.({ error: 'forbidden' });

      try {
        const result = startTerminal(
          roomId,
          snapshotProject(lr),
          { cols, rows },
          (data) => emitToAdmins(io, room, lr, 'terminal:data', { data }),
          (exit) => emitToAdmins(io, room, lr, 'terminal:exited', exit)
        );
        await logAdminAction(store, roomId, { actorId: socket.user.id, actorName: socket.user.name, action: 'terminal_start' });
        ack?.({ ok: true, ...result });
      } catch (err) {
        if (err instanceof TerminalError) return ack?.({ error: err.code, message: err.message });
        console.error('[terminal] unexpected error:', err.message);
        ack?.({ error: 'spawn_failed', message: 'Unexpected error starting the terminal.' });
      }
    });

    socket.on('admin:terminal:input', async ({ roomId, data }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      writeToTerminal(roomId, data);
    });

    socket.on('admin:terminal:resize', async ({ roomId, cols, rows }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      resizeTerminal(roomId, cols, rows);
    });

    socket.on('admin:terminal:stop', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      stopTerminal(roomId);
      await logAdminAction(store, roomId, { actorId: socket.user.id, actorName: socket.user.name, action: 'terminal_stop' });
      ack?.({ ok: true });
    });

    // Admin-only (unlike appHost:status, which is member-level) — even the
    // existence/status of a terminal session shouldn't leak to non-admins.
    socket.on('terminal:status', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      ack?.({ ok: true, ...getTerminalStatus(roomId) });
    });

    // ---- voice moderation, enforced at the signalling layer (FR-24..FR-28) ----
    socket.on('voice:join', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr) return ack?.({ error: 'forbidden' });
      if (!canSpeak(room, member)) return ack?.({ error: 'speaking_not_permitted' });
      if (lr.voice.size >= config.limits.maxVoicePeers && !lr.voice.has(socket.user.id)) {
        return ack?.({ error: 'voice_room_full' });
      }
      lr.voice.add(socket.user.id);
      const peers = [...lr.voice].filter((id) => id !== socket.user.id);
      io.to(`room:${roomId}`).emit('voice:state', { voiceUserIds: [...lr.voice] });
      ack?.({ ok: true, peers });
    });

    socket.on('voice:leave', ({ roomId }) => {
      const lr = peekLiveRoom(roomId);
      if (!lr) return;
      lr.voice.delete(socket.user.id);
      io.to(`room:${roomId}`).emit('voice:state', { voiceUserIds: [...lr.voice] });
    });

    // WebRTC signalling relay — only forwarded between two participants who both
    // currently hold speaking rights; a revoked participant's signals are refused.
    socket.on('voice:signal', async ({ roomId, toUserId, signal }) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canSpeak(room, member)) return;
      if (!lr.voice.has(socket.user.id) || !lr.voice.has(toUserId)) return;
      const target = lr.users.get(toUserId);
      if (!target) return;
      for (const sid of target.sockets) {
        io.to(sid).emit('voice:signal', { fromUserId: socket.user.id, signal });
      }
    });

    socket.on('voice:speaking', ({ roomId, speaking }) => {
      const lr = peekLiveRoom(roomId);
      const u = lr?.users.get(socket.user.id);
      if (!u || !lr.voice.has(socket.user.id)) return;
      u.speaking = Boolean(speaking);
      socket.to(`room:${roomId}`).emit('voice:speaking', { userId: socket.user.id, speaking: u.speaking });
    });

    socket.on('voice:selfMute', ({ roomId, muted }) => {
      const lr = peekLiveRoom(roomId);
      const u = lr?.users.get(socket.user.id);
      if (!u) return;
      u.selfMuted = Boolean(muted); // FR-28: cannot be overridden by anyone else
      io.to(`room:${roomId}`).emit('roster:update:selfMute', { userId: socket.user.id, selfMuted: u.selfMuted });
    });

    socket.on('admin:setSpeaking', async ({ roomId, targetUserId, revoked, forceMuted }, ack) => {
      const room = await store.findRoomById(roomId);
      const acting = room && requireMember(room, socket.user.id);
      if (!room || !isAdmin(acting)) return ack?.({ error: 'forbidden' });
      const patch = {};
      if (typeof revoked === 'boolean') patch.voiceRevoked = revoked;
      if (typeof forceMuted === 'boolean') patch.forceMuted = forceMuted;
      await store.setMember(roomId, targetUserId, patch);

      const lr = peekLiveRoom(roomId);
      if (lr && revoked) {
        // Server refuses to maintain the media session — instruct all peers to tear
        // down the connection rather than trusting the participant's own client (FR-26).
        lr.voice.delete(targetUserId);
        io.to(`room:${roomId}`).emit('voice:forceDisconnect', { userId: targetUserId });
        io.to(`room:${roomId}`).emit('voice:state', { voiceUserIds: [...lr.voice] });
      }
      const fresh = await store.findRoomById(roomId);
      if (lr) io.to(`room:${roomId}`).emit('roster:update', buildRoster(fresh, lr));
      await logAdminAction(store, roomId, {
        actorId: socket.user.id, actorName: socket.user.name,
        action: revoked ? 'voice_revoke' : (forceMuted ? 'voice_mute' : 'voice_unmute'),
        targetId: targetUserId, targetName: lr?.users.get(targetUserId)?.name || targetUserId
      });
      ack?.({ ok: true });
    });

    // ---- AI Copilot (FR-29..FR-34) ----
    // The chatbot can read and rewrite the whole multi-file project via tool
    // calls. Whether its edits land immediately or need explicit acceptance is
    // an admin-toggleable per-room setting (aiPolicy.autoApply) — either way,
    // applying an edit always goes through the same file-mutation path as a
    // human edit, so it can never bypass canEdit.
    socket.on('ai:chat', async ({ roomId, message }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canUseAi(room, member, socket.user.id)) {
        return ack?.({ error: 'ai_not_permitted' });
      }
      const text = sanitizeText(message, 4000);
      if (!text) return ack?.({ error: 'empty_message' });
      if (isRateLimited(`user:${socket.user.id}`, config.limits.aiPerUserPerMin) ||
          isRateLimited(`room:${roomId}`, config.limits.aiPerRoomPerMin)) {
        return ack?.({ error: 'rate_limited' });
      }

      // Persisted before calling the model — durable even if the call fails.
      await store.appendChatMessage(roomId, {
        role: 'user', userId: socket.user.id, userName: socket.user.name, message: text, fileEdits: null
      });
      io.to(`room:${roomId}`).emit('ai:chat:message', {
        role: 'user', userId: socket.user.id, userName: socket.user.name, message: text
      });

      const projectFiles = Object.fromEntries(snapshotProject(lr).map((f) => [f.path, f.content]));
      const history = (await store.listChatMessages(roomId, { limit: 20 }))
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(0, -1); // drop the message we just appended — sent separately as userMessage

      let agentResult;
      try {
        agentResult = await runAgentTurn({ room, projectFiles, history, userMessage: text });
      } catch (err) {
        if (err instanceof AiError) return ack?.({ error: err.code, message: err.message });
        console.error('[ai] unexpected error:', err.message);
        return ack?.({ error: 'upstream_error', message: 'Unexpected error running the AI agent.' });
      }

      const log = await store.appendAiLog({
        roomId, userId: socket.user.id, kind: 'chat',
        inputTokens: agentResult.usage.inputTokens, outputTokens: agentResult.usage.outputTokens
      });

      const autoApplied = aiAutoApplyEnabled(room);
      if (autoApplied && agentResult.fileEdits.length > 0) {
        // Attributed to a synthetic pseudo-user, not the prompting human — lets the
        // contribution heatmap and replay log clearly distinguish AI-authored code.
        applyFileMutation(io, store, lr, roomId, () => applyEditsWithinTransaction(lr, agentResult.fileEdits), { userId: 'ai-copilot', source: 'ai' });
        broadcastFileEditTreeChanges(io, roomId, agentResult.fileEdits);
      }

      const chatMessage = await store.appendChatMessage(roomId, {
        role: 'assistant', userId: null, userName: 'AI Copilot', message: agentResult.reply,
        fileEdits: agentResult.fileEdits, applied: autoApplied ? true : null
      });
      await store.setAiOutcome(log.id, autoApplied ? true : null);

      io.to(`room:${roomId}`).emit('ai:chat:message', {
        id: chatMessage.id, role: 'assistant', userName: 'AI Copilot', message: agentResult.reply,
        fileEdits: agentResult.fileEdits, autoApplied, logId: log.id
      });
      ack?.({ ok: true });
    });

    socket.on('ai:chat:apply', async ({ roomId, messageId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      const lr = peekLiveRoom(roomId);
      if (!room || !member || !lr || !canEdit(room, member)) return ack?.({ error: 'forbidden' });

      const messages = await store.listChatMessages(roomId);
      const chatMessage = messages.find((m) => m.id === messageId);
      if (!chatMessage || !chatMessage.fileEdits) return ack?.({ error: 'not_found' });
      if (chatMessage.applied !== null) return ack?.({ error: 'already_resolved' });

      // Attributed to the AI, not the accepting human — the content's author is
      // what the contribution heatmap should reflect, not who clicked "accept".
      applyFileMutation(io, store, lr, roomId, () => applyEditsWithinTransaction(lr, chatMessage.fileEdits), { userId: 'ai-copilot', source: 'ai' });
      broadcastFileEditTreeChanges(io, roomId, chatMessage.fileEdits);

      await store.setChatOutcome(messageId, true);
      io.to(`room:${roomId}`).emit('ai:chat:resolved', { messageId, applied: true });
      ack?.({ ok: true });
    });

    socket.on('ai:chat:reject', async ({ roomId, messageId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member) return ack?.({ error: 'forbidden' });
      await store.setChatOutcome(messageId, false);
      io.to(`room:${roomId}`).emit('ai:chat:resolved', { messageId, applied: false });
      ack?.({ ok: true });
    });

    // One-shot session summary — admin-only (it's a panel feature) and still
    // subject to the room's own AI toggle, since it's still an AI-cost action.
    socket.on('ai:summary:generate', async ({ roomId }, ack) => {
      const room = await store.findRoomById(roomId);
      const member = room && requireMember(room, socket.user.id);
      if (!room || !member || !isAdmin(member) || !canUseAi(room, member, socket.user.id)) {
        return ack?.({ error: 'forbidden' });
      }
      if (isRateLimited(`summary:room:${roomId}`, config.limits.aiSummaryPerRoomPerMin)) {
        return ack?.({ error: 'rate_limited' });
      }

      const [chatMessages, auditEntries] = await Promise.all([
        store.listChatMessages(roomId, { limit: 200 }),
        store.listAudit(roomId, 200)
      ]);

      let result;
      try {
        result = await runSessionSummary({ room, chatMessages, auditEntries });
      } catch (err) {
        if (err instanceof AiError) return ack?.({ error: err.code, message: err.message });
        console.error('[ai] unexpected error generating summary:', err.message);
        return ack?.({ error: 'upstream_error', message: 'Unexpected error generating the summary.' });
      }

      const record = await store.appendAiSummary(roomId, {
        summary: result.summary, createdBy: socket.user.id,
        inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens
      });
      io.to(`room:${roomId}`).emit('room:summaryGenerated', record);
      await logAdminAction(store, roomId, { actorId: socket.user.id, actorName: socket.user.name, action: 'ai_summary_generated' });
      ack?.({ ok: true, summary: record });
    });

    // ---- lifecycle ----
    socket.on('disconnect', async () => {
      if (!currentRoomId) return;
      const roomId = currentRoomId;
      const lr = peekLiveRoom(roomId);
      if (!lr) return;
      const u = lr.users.get(socket.user.id);
      if (!u) return;
      u.sockets.delete(socket.id);
      if (u.sockets.size > 0) return; // other tab/device still connected

      lr.voice.delete(socket.user.id);
      const reconnectKey = `${roomId}:${socket.user.id}`;
      const timeout = setTimeout(async () => {
        pendingDisconnects.delete(reconnectKey);
        const stillLr = peekLiveRoom(roomId);
        if (!stillLr) return;
        stillLr.users.delete(socket.user.id);
        if (stillLr.users.size === 0) stillLr.emptySince = Date.now();
        if (stillLr.spotlightUserId === socket.user.id) {
          stillLr.spotlightUserId = null;
          io.to(`room:${roomId}`).emit('room:spotlightChanged', { userId: null });
        }
        const fresh = await store.findRoomById(roomId).catch(() => null);
        if (fresh) io.to(`room:${roomId}`).emit('roster:update', buildRoster(fresh, stillLr));
        io.to(`room:${roomId}`).emit('voice:state', { voiceUserIds: [...stillLr.voice] });
      }, RECONNECT_GRACE_MS); // FR-38: preserve role/membership across brief reconnection
      timeout.unref?.();
      pendingDisconnects.set(reconnectKey, timeout);
    });
  });

  startReaper(store, io);
  startAppReaper();
  startTerminalReaper();
  return io;
}
