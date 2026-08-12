import crypto from 'node:crypto';

// No 0/O/1/I so codes are unambiguous when read aloud. 32^9 ≈ 3.5e13 combinations,
// which makes enumeration impractical (FR-7).
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode() {
  const bytes = crypto.randomBytes(9);
  let raw = '';
  for (let i = 0; i < 9; i++) raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${raw.slice(0, 3)}-${raw.slice(3, 6)}-${raw.slice(6, 9)}`;
}

export function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
}

const PRESENCE_COLORS = [
  '#f472b6', '#60a5fa', '#4ade80', '#facc15', '#c084fc',
  '#fb923c', '#2dd4bf', '#f87171', '#a3e635', '#38bdf8'
];

// Stable per-user colour derived from the user id (FR-3).
export function presenceColor(seed) {
  const h = crypto.createHash('sha1').update(String(seed)).digest();
  return PRESENCE_COLORS[h[0] % PRESENCE_COLORS.length];
}
