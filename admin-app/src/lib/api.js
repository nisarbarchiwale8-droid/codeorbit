// Same transport shape as the main client's lib/api.js — deliberately, since
// this app reuses the exact same auth endpoints and JWTs. The only new
// surface is /api/admin/*, which requires a super_admin platformRole
// server-side (requireSuperAdmin) — nothing here bypasses that.
const BASE = import.meta.env.VITE_API_URL || '';

let accessToken = null;
let onUnauthorized = () => {};

export function setAccessToken(token) { accessToken = token; }
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(`${BASE}${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  });

  if (res.status === 401 && auth) onUnauthorized();

  let data = null;
  try { data = await res.json(); } catch { /* no body */ }

  if (!res.ok) {
    const err = new Error(data?.message || data?.error || `Request failed (${res.status})`);
    err.code = data?.error || 'unknown_error';
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  base: BASE,
  login: (body) => request('/api/auth/login', { method: 'POST', body, auth: false }),
  refresh: (refreshToken) => request('/api/auth/refresh', { method: 'POST', body: { refreshToken }, auth: false }),

  getStats: () => request('/api/admin/stats'),

  listRooms: (limit = 100, offset = 0) => request(`/api/admin/rooms?limit=${limit}&offset=${offset}`),
  closeRoom: (roomId) => request(`/api/admin/rooms/${roomId}/close`, { method: 'POST' }),

  listUsers: (limit = 100, offset = 0) => request(`/api/admin/users?limit=${limit}&offset=${offset}`),
  suspendUser: (userId) => request(`/api/admin/users/${userId}/suspend`, { method: 'POST' }),
  unsuspendUser: (userId) => request(`/api/admin/users/${userId}/unsuspend`, { method: 'POST' })
};
