import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { sanitizeText } from '../utils/sanitize.js';
import { generateRoomCode } from '../utils/ids.js';
import { config, SUPPORTED_LANGUAGES } from '../config.js';
import { isAdmin } from '../realtime/permissions.js';
import { peekLiveRoom, snapshotProject } from '../realtime/state.js';
import { logAdminAction } from '../realtime/audit.js';
import { reconstructProjectAt, listReplayTimeline } from '../realtime/replay.js';
import { isRateLimited } from '../utils/rateLimiter.js';
import { encrypt, decrypt, encryptionConfigured } from '../utils/crypto.js';
import { planCommits } from '../services/gitExport.js';
import { exportRoomToGitHub, GitHubError } from '../services/github.js';

export function roomsRouter(store) {
  const router = Router();
  router.use(requireAuth(store));

  // FR-6/FR-7: create a room with a non-guessable code; creator becomes admin.
  router.post('/', async (req, res) => {
    const title = sanitizeText(req.body?.title || 'Untitled room', 80);
    const language = SUPPORTED_LANGUAGES.includes(req.body?.language) ? req.body.language : 'javascript';
    let code;
    do { code = generateRoomCode(); } while (await store.findRoomByCode(code));
    const room = await store.createRoom({
      code, title, language, ownerId: req.user.id, maxParticipants: config.limits.maxParticipantsPerRoom
    });
    res.status(201).json({ room });
  });

  router.get('/', async (req, res) => {
    res.json({ rooms: await store.listRoomsForUser(req.user.id) });
  });

  // FR-7: join by code, distinguishing "no such room" from other failures.
  router.get('/by-code/:code', async (req, res) => {
    const room = await store.findRoomByCode(req.params.code);
    if (!room || room.closed) return res.status(404).json({ error: 'room_not_found' });
    if (room.banned?.includes(req.user.id)) return res.status(403).json({ error: 'removed_from_room' });
    const connectedCount = Object.keys(room.members || {}).length;
    if (!room.members?.[req.user.id] && connectedCount >= room.maxParticipants) {
      return res.status(409).json({ error: 'room_full' }); // FR-10: distinguishable from a generic failure
    }
    res.json({ room: { id: room.id, code: room.code, title: room.title, language: room.language } });
  });

  router.get('/:roomId', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !room.members?.[req.user.id]) return res.status(404).json({ error: 'not_found' });
    res.json({ room });
  });

  // Named snapshot save/restore (FR-36) — admin only.
  router.post('/:roomId/snapshots', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    const lr = peekLiveRoom(req.params.roomId);
    const files = lr ? snapshotProject(lr) : [];
    const name = sanitizeText(req.body?.name || `Snapshot ${new Date().toISOString()}`, 100);
    const snap = await store.addSnapshot(req.params.roomId, { name, files, createdBy: req.user.id });
    await logAdminAction(store, req.params.roomId, {
      actorId: req.user.id, actorName: req.user.name, action: 'snapshot_saved', detail: name
    });
    res.status(201).json({ snapshot: { id: snap.id, name: snap.name, createdAt: snap.createdAt } });
  });

  router.get('/:roomId/snapshots', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !room.members?.[req.user.id]) return res.status(403).json({ error: 'forbidden' });
    res.json({ snapshots: await store.listSnapshots(req.params.roomId) });
  });

  router.get('/:roomId/snapshots/:snapId', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    const snap = await store.getSnapshot(req.params.roomId, req.params.snapId);
    if (!snap) return res.status(404).json({ error: 'not_found' });
    res.json({ snapshot: snap });
  });

  // AI chat log is shared/visible to any room member, not admin-only.
  router.get('/:roomId/chat', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !room.members?.[req.user.id]) return res.status(403).json({ error: 'forbidden' });
    res.json({ messages: await store.listChatMessages(req.params.roomId) });
  });

  // FR-41: audit log visible only to a room's administrator.
  router.get('/:roomId/audit', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    res.json({ entries: await store.listAudit(req.params.roomId) });
  });

  // FR-42: session statistics for the administrator.
  router.get('/:roomId/stats', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    const lr = peekLiveRoom(req.params.roomId);
    const [editStats, aiStats] = await Promise.all([
      store.getStats(req.params.roomId),
      store.aiStatsForRoom(req.params.roomId)
    ]);
    res.json({
      participantCount: Object.keys(room.members || {}).length,
      connectedCount: lr ? lr.users.size : 0,
      sessionDurationMs: editStats.startedAt ? Date.now() - editStats.startedAt : 0,
      editsByUser: editStats.editsByUser,
      ai: aiStats
    });
  });

  // Per-user/per-file contribution volume for the admin's heatmap.
  router.get('/:roomId/contributions', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    res.json({ contributions: await store.getContributions(req.params.roomId) });
  });

  // Session replay — reveals full historical file content, so admin-only like
  // /audit and /stats. Timeline is metadata-only (never update bytes) so it
  // stays small regardless of how much history a room has accumulated.
  router.get('/:roomId/replay/timeline', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    res.json({ entries: await listReplayTimeline(store, req.params.roomId) });
  });

  router.get('/:roomId/replay', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    const upto = req.query.upto ? Number(req.query.upto) : Date.now();
    if (!Number.isFinite(upto)) return res.status(400).json({ error: 'invalid_upto' });
    res.json(await reconstructProjectAt(store, req.params.roomId, upto));
  });

  router.get('/:roomId/summaries', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    res.json({ summaries: await store.listAiSummaries(req.params.roomId) });
  });

  // ---- GitHub export: reconstructs a real commit history from the replay
  // log and pushes it to a repo the admin connects. The token is stored
  // encrypted on the *user* record (never the room, never returned to any
  // client after storing) — see server/src/utils/crypto.js.
  router.post('/:roomId/github/connect', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    if (!encryptionConfigured()) {
      return res.status(503).json({ error: 'not_configured', message: 'GitHub export is not configured on this server.' });
    }
    const { token, owner, repo, defaultBranch } = req.body || {};
    if (!token || !owner || !repo) return res.status(400).json({ error: 'missing_fields' });
    await store.setGithubToken(req.user.id, encrypt(token));
    await store.updateRoom(req.params.roomId, {
      connectedRepo: { owner, repo, defaultBranch: defaultBranch || 'main', connectedBy: req.user.id, connectedAt: Date.now() }
    });
    await logAdminAction(store, req.params.roomId, {
      actorId: req.user.id, actorName: req.user.name, action: 'github_connected', detail: `${owner}/${repo}`
    });
    res.json({ ok: true });
  });

  router.get('/:roomId/github/status', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !room.members?.[req.user.id]) return res.status(403).json({ error: 'forbidden' });
    res.json({ connectedRepo: room.connectedRepo || null });
  });

  router.post('/:roomId/github/export', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room || !isAdmin(room.members?.[req.user.id])) return res.status(403).json({ error: 'forbidden' });
    if (!room.connectedRepo) return res.status(400).json({ error: 'not_connected' });
    if (isRateLimited(`github-export:${req.params.roomId}`, config.limits.gitExportPerRoomPerMin)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    const user = await store.findUserById(req.user.id);
    if (!user?.githubToken) return res.status(400).json({ error: 'not_connected' });

    let token;
    try {
      token = decrypt(user.githubToken);
    } catch (err) {
      return res.status(503).json({ error: 'not_configured', message: err.message });
    }

    try {
      const commits = await planCommits(store, req.params.roomId);
      const result = await exportRoomToGitHub(req.params.roomId, commits, {
        owner: room.connectedRepo.owner, repo: room.connectedRepo.repo,
        defaultBranch: room.connectedRepo.defaultBranch, token, force: Boolean(req.body?.force)
      });
      await logAdminAction(store, req.params.roomId, {
        actorId: req.user.id, actorName: req.user.name, action: 'github_export', detail: `${result.commitCount} commits`
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err instanceof GitHubError) return res.status(502).json({ error: err.code, message: err.message });
      console.error('[github-export] unexpected error:', err.message);
      res.status(500).json({ error: 'internal_error' });
    }
  });

  return router;
}
