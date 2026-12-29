import crypto from 'node:crypto';
import { config } from '../config.js';

// Encrypts secrets that must be stored and later retrieved in usable form (a
// GitHub PAT, here) — unlike passwordHash, which only ever needs comparison,
// never recovery. AES-256-GCM: a random IV per call, the auth tag catches any
// tampering/corruption at decrypt time rather than silently returning garbage.
// iv + authTag + ciphertext are concatenated and base64-encoded into one
// opaque string, so callers store/read a single field.

function key() {
  if (!config.encryptionKey) {
    throw new Error('ENCRYPTION_KEY is not configured on this server.');
  }
  // Preferred form: 64 hex characters (`openssl rand -hex 32`), used as-is.
  if (/^[0-9a-fA-F]{64}$/.test(config.encryptionKey)) return Buffer.from(config.encryptionKey, 'hex');
  // Any other long random string (e.g. Render's generateValue, which is not hex)
  // is stretched to 32 bytes with SHA-256 rather than rejected.
  if (config.encryptionKey.length >= 32) return crypto.createHash('sha256').update(config.encryptionKey).digest();
  throw new Error('ENCRYPTION_KEY must be 64 hex characters (e.g. `openssl rand -hex 32`) or another random string of at least 32 characters.');
}

export function encrypt(plaintext) {
  const iv = crypto.randomBytes(12); // 96-bit IV, the GCM-recommended size
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString('base64');
}

export function decrypt(encoded) {
  const raw = Buffer.from(encoded, 'base64');
  const iv = raw.subarray(0, 12);
  const authTag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function encryptionConfigured() {
  return Boolean(config.encryptionKey);
}
