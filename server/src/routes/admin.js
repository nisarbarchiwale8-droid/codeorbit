import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { disconnectUserEverywhere, closeRoomEverywhere } from '../realtime/gateway.js';

// Platform-wide oversight for a super admin — rooms/users/stats, suspend
// accounts, force-close rooms. Deliberately never reads file/document content:
// every handler here is built only on room/user *metadata* (store.findRoomById,
// listAllRooms, listAllUsers, updateRoom's closed flag) — nothing here calls
// getDocState, snapshotProject, or anything in replay.js. See
// permissions.js's isSuperAdmin for why: platform oversight, not code
// visibility, is the explicit boundary this whole surface is built to respect.
export function adminRouter(store, io) {
  const router = Router();
  router.use(requireAuth(store), requireSuperAdmin);

  router.get('/stats', async (req, res) => {
    const [rooms, users] = await Promise.all([
      store.listAllRooms({ limit: 100_000 }),
      store.listAllUsers({ limit: 100_000 })
    ]);
    res.json({
      roomCount: rooms.length,
      activeRoomCount: rooms.filter((r) => !r.closed).length,
      userCount: users.length,
      suspendedUserCount: users.filter((u) => u.suspended).length
    });
  });

  router.get('/rooms', async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const offset = Number(req.query.offset) || 0;
    res.json({ rooms: await store.listAllRooms({ limit, offset }) });
  });

  router.post('/rooms/:roomId/close', async (req, res) => {
    const room = await store.findRoomById(req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    if (room.closed) return res.status(400).json({ error: 'already_closed' });
    await closeRoomEverywhere(io, store, req.params.roomId);
    res.json({ ok: true });
  });

  router.get('/users', async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const offset = Number(req.query.offset) || 0;
    res.json({ users: await store.listAllUsers({ limit, offset }) });
  });

  router.post('/users/:userId/suspend', async (req, res) => {
    const user = await store.findUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'not_found' });
    if (user.id === req.user.id) return res.status(400).json({ error: 'cannot_suspend_self' });
    await store.setSuspended(req.params.userId, true);
    disconnectUserEverywhere(io, req.params.userId); // takes effect immediately, not just on their next login
    res.json({ ok: true });
  });

  router.post('/users/:userId/unsuspend', async (req, res) => {
    const user = await store.findUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'not_found' });
    await store.setSuspended(req.params.userId, false);
    res.json({ ok: true });
  });

  // The very first super admin is granted via server/scripts/promote-super-admin.js
  // (run manually, once) — promoting via this endpoint requires already being
  // one, which is the point.
  router.post('/users/:userId/promote', async (req, res) => {
    const user = await store.findUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'not_found' });
    await store.setPlatformRole(req.params.userId, 'super_admin');
    res.json({ ok: true });
  });

  router.post('/users/:userId/demote', async (req, res) => {
    const user = await store.findUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'not_found' });
    if (user.id === req.user.id) return res.status(400).json({ error: 'cannot_demote_self' });
    await store.setPlatformRole(req.params.userId, 'user');
    res.json({ ok: true });
  });

  return router;
}
