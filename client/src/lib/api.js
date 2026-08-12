// Single client-side transport module: every REST call attaches the auth token
// and backend base address here, so no page constructs a request independently.
// Defaults to same-origin ('') so requests go through the Vite dev server proxy
// (see vite.config.js) — this works whether the app is viewed at localhost or
// through a tunnelled/forwarded preview URL that only exposes one port. Set
// VITE_API_URL explicitly for a real split deployment (separate client/backend hosts).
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
  register: (body) => request('/api/auth/register', { method: 'POST', body, auth: false }),
  login: (body) => request('/api/auth/login', { method: 'POST', body, auth: false }),
  refresh: (refreshToken) => request('/api/auth/refresh', { method: 'POST', body: { refreshToken }, auth: false }),
  forgotPassword: (email) => request('/api/auth/forgot-password', { method: 'POST', body: { email }, auth: false }),
  resetPassword: (token, password) => request('/api/auth/reset-password', { method: 'POST', body: { token, password }, auth: false }),

  createRoom: (body) => request('/api/rooms', { method: 'POST', body }),
  listRooms: () => request('/api/rooms'),
  roomByCode: (code) => request(`/api/rooms/by-code/${encodeURIComponent(code)}`),
  getRoom: (roomId) => request(`/api/rooms/${roomId}`),

  saveSnapshot: (roomId, name) => request(`/api/rooms/${roomId}/snapshots`, { method: 'POST', body: { name } }),
  listSnapshots: (roomId) => request(`/api/rooms/${roomId}/snapshots`),
  getSnapshot: (roomId, snapId) => request(`/api/rooms/${roomId}/snapshots/${snapId}`),

  getAudit: (roomId) => request(`/api/rooms/${roomId}/audit`),
  getStats: (roomId) => request(`/api/rooms/${roomId}/stats`),
  getChatHistory: (roomId) => request(`/api/rooms/${roomId}/chat`),
  getContributions: (roomId) => request(`/api/rooms/${roomId}/contributions`),
  getReplayTimeline: (roomId) => request(`/api/rooms/${roomId}/replay/timeline`),
  getReplayAt: (roomId, upto) => request(`/api/rooms/${roomId}/replay?upto=${upto}`),
  listSummaries: (roomId) => request(`/api/rooms/${roomId}/summaries`)
};
