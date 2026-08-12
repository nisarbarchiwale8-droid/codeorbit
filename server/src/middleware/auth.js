import { verifyToken } from '../services/tokens.js';
import { isSuperAdmin } from '../realtime/permissions.js';

// Authenticates the REST layer the same way the socket layer does — every request
// is re-checked; nothing is trusted purely because the client UI hid a button.
export function requireAuth(store) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : null;
      const payload = verifyToken(token, 'access');
      const user = await store.findUserById(payload.sub);
      if (!user) return res.status(401).json({ error: 'unauthorized' });
      // Takes effect immediately, not just on next login — an already-issued
      // access token (up to 15m TTL) would otherwise keep working for a
      // suspended user until it naturally expired.
      if (user.suspended) return res.status(403).json({ error: 'account_suspended' });
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'unauthorized' });
    }
  };
}

// Chains after requireAuth (needs req.user already set) — the REST-layer
// mirror of a room's isAdmin gate, just platform-scoped. See permissions.js's
// isSuperAdmin for why this checks the fresh user record, never a cached role.
export function requireSuperAdmin(req, res, next) {
  if (!isSuperAdmin(req.user)) return res.status(403).json({ error: 'forbidden' });
  next();
}
