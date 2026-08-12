import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function signAccess(user) {
  return jwt.sign({ sub: user.id, name: user.name, typ: 'access' }, config.jwtSecret, {
    expiresIn: config.accessTokenTtl
  });
}

export function signRefresh(user) {
  return jwt.sign({ sub: user.id, typ: 'refresh' }, config.jwtSecret, {
    expiresIn: config.refreshTokenTtl
  });
}

// Throws on absent/malformed/expired tokens (FR-4). Callers translate to 401 / socket rejection.
export function verifyToken(token, typ = 'access') {
  if (!token) throw new Error('missing token');
  const payload = jwt.verify(token, config.jwtSecret);
  if (payload.typ !== typ) throw new Error('wrong token type');
  return payload;
}
