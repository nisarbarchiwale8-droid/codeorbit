import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { sanitizeText, isValidEmail } from '../utils/sanitize.js';
import { presenceColor } from '../utils/ids.js';
import { signAccess, signRefresh, verifyToken } from '../services/tokens.js';
import { sendPasswordReset } from '../services/mail.js';

export function authRouter(store) {
  const router = Router();

  // FR-1: salted hash only, never the plaintext password.
  router.post('/register', async (req, res) => {
    const { email, password, name } = req.body || {};
    if (!isValidEmail(email)) return res.status(400).json({ error: 'invalid_email' });
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'weak_password', message: 'Password must be at least 8 characters.' });
    }
    const displayName = sanitizeText(name || email.split('@')[0], 60);
    if (await store.findUserByEmail(email)) return res.status(409).json({ error: 'email_taken' });

    const passwordHash = await bcrypt.hash(password, 12); // deliberately slow KDF
    const user = await store.createUser({ email, name: displayName, passwordHash, color: presenceColor(email) });
    res.status(201).json({
      accessToken: signAccess(user), refreshToken: signRefresh(user),
      user: { id: user.id, email: user.email, name: user.name, color: user.color, platformRole: user.platformRole }
    });
  });

  router.post('/login', async (req, res) => {
    const { email, password } = req.body || {};
    const user = email && (await store.findUserByEmail(email));
    if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) {
      return res.status(401).json({ error: 'invalid_credentials' });
    }
    // Blocks the platform outright, not just this one endpoint's convenience —
    // requireAuth (middleware/auth.js) enforces the same thing on every
    // already-issued token, so a suspended user can't just keep using an
    // access token they got before being suspended.
    if (user.suspended) return res.status(403).json({ error: 'account_suspended' });
    res.json({
      accessToken: signAccess(user), refreshToken: signRefresh(user),
      user: { id: user.id, email: user.email, name: user.name, color: user.color, platformRole: user.platformRole }
    });
  });

  // FR-2: renew the session across reloads without re-prompting for credentials.
  router.post('/refresh', async (req, res) => {
    try {
      const { refreshToken } = req.body || {};
      const payload = verifyToken(refreshToken, 'refresh');
      const user = await store.findUserById(payload.sub);
      if (!user) return res.status(401).json({ error: 'unauthorized' });
      // A suspended user's refresh token might still be within its 7-day TTL —
      // without this, they could keep silently renewing access tokens forever.
      if (user.suspended) return res.status(403).json({ error: 'account_suspended' });
      res.json({ accessToken: signAccess(user) });
    } catch {
      res.status(401).json({ error: 'unauthorized' });
    }
  });

  // FR-5: single-use, time-limited reset token.
  router.post('/forgot-password', async (req, res) => {
    const { email } = req.body || {};
    const user = email && (await store.findUserByEmail(email));
    if (user) {
      const token = crypto.randomBytes(24).toString('base64url');
      await store.setResetToken(user.id, token, Date.now() + 30 * 60_000);
      await sendPasswordReset(user.email, token);
    }
    // Same response whether or not the email exists — don't leak account existence.
    res.json({ ok: true });
  });

  router.post('/reset-password', async (req, res) => {
    const { token, password } = req.body || {};
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'weak_password' });
    }
    const user = token && (await store.findUserByResetToken(token));
    if (!user) return res.status(400).json({ error: 'invalid_or_expired_token' });
    await store.updatePassword(user.id, await bcrypt.hash(password, 12));
    res.json({ ok: true });
  });

  return router;
}
