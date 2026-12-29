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
  listSummaries: (roomId) => request(`/api/rooms/${roomId}/summaries`),

  // Study Path (first-year VTU)
  pathProgram: () => request('/api/path/program'),
  pathPlan: (group) => request(`/api/path/plan/${group}`),
  pathMe: () => request('/api/path/me'),
  pathSaveMe: (body) => request('/api/path/me', { method: 'PUT', body }),
  pathSaveBranch: (body) => request('/api/path/me/branch', { method: 'PUT', body }),
  pathCourse: (code) => request(`/api/path/courses/${code}`),
  pathModule: (code, n) => request(`/api/path/courses/${code}/modules/${n}`),
  pathUnit: (code, n, u) => request(`/api/path/courses/${code}/modules/${n}/units/${u}`),
  pathQuiz: (code, n, u, answers) => request(`/api/path/courses/${code}/modules/${n}/units/${u}/quiz`, { method: 'POST', body: { answers } }),
  pathAsk: (code, n, u, question, history) => request(`/api/path/courses/${code}/modules/${n}/units/${u}/ask`, { method: 'POST', body: { question, history } }),
  pathReport: (code, n, u, note) => request(`/api/path/courses/${code}/modules/${n}/units/${u}/report`, { method: 'POST', body: { note } }),
  pathPractice: (code) => request('/api/path/practice', { method: 'POST', body: { code } }),
  // Lesson review (platform super admins)
  pathReviewList: () => request('/api/path/review/lessons'),
  pathReviewGet: (key) => request(`/api/path/review/lessons/${encodeURIComponent(key)}`),
  pathReviewSave: (key, body) => request(`/api/path/review/lessons/${encodeURIComponent(key)}`, { method: 'PUT', body }),
  pathReviewRegenerate: (key) => request(`/api/path/review/lessons/${encodeURIComponent(key)}/regenerate`, { method: 'POST', body: {} }),

  // Career guide
  careerMeta: () => request('/api/career/meta'),
  careerMe: () => request('/api/career/me'),
  careerSaveMe: (body) => request('/api/career/me', { method: 'PUT', body }),
  careerTrack: (id, branch) => request(`/api/career/tracks/${id}${branch ? `?branch=${branch}` : ''}`),
  careerAddFact: (body) => request('/api/career/facts', { method: 'POST', body }),
  careerDeleteFact: (id) => request(`/api/career/facts/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Study tools
  learnCourses: () => request('/api/learn/courses'),
  mockInfo: (code) => request(`/api/learn/mock/${code}`),
  mockStart: (code) => request(`/api/learn/mock/${code}/start`, { method: 'POST', body: {} }),
  mockSubmit: (testId, answers) => request(`/api/learn/mock/tests/${testId}/submit`, { method: 'POST', body: { answers } }),
  mockHistory: () => request('/api/learn/mock-history'),
  revision: () => request('/api/learn/revision'),
  revisionReview: (cardId, result) => request('/api/learn/revision/review', { method: 'POST', body: { cardId, result } }),
  labs: (code) => request(`/api/learn/labs/${code}`),
  labOpen: (code, i) => request(`/api/learn/labs/${code}/${i}/open`, { method: 'POST', body: {} }),
  vivaSet: (code, source, index) => request('/api/learn/viva/set', { method: 'POST', body: { code, source, index } }),
  vivaAnswer: (setId, i, answer) => request('/api/learn/viva/answer', { method: 'POST', body: { setId, i, answer } }),
  longInfo: (code, n) => request(`/api/learn/long/${code}/${n}`),
  longSuggest: (code, n) => request(`/api/learn/long/${code}/${n}/suggest`, { method: 'POST', body: {} }),
  longFeedback: (code, n, body) => request(`/api/learn/long/${code}/${n}/feedback`, { method: 'POST', body }),
  translate: (body) => request('/api/learn/translate', { method: 'POST', body }),
  pyqAdd: (body) => request('/api/learn/pyq', { method: 'POST', body }),
  pyqDelete: (id) => request(`/api/learn/pyq/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Studying together
  studyRoom: (body) => request('/api/together/study-room', { method: 'POST', body }),
  forumList: (code, n, u) => request(`/api/together/forum/lesson/${code}/${n}/${u}`),
  forumPost: (code, n, u, text) => request(`/api/together/forum/lesson/${code}/${n}/${u}`, { method: 'POST', body: { text } }),
  forumAnswer: (postId, text) => request(`/api/together/forum/posts/${postId}/answers`, { method: 'POST', body: { text } }),
  forumVote: (postId, answerId) => request(`/api/together/forum/posts/${postId}/answers/${answerId}/vote`, { method: 'POST', body: {} }),
  forumAccept: (postId, answerId) => request(`/api/together/forum/posts/${postId}/answers/${answerId}/accept`, { method: 'POST', body: {} }),
  forumDelete: (postId) => request(`/api/together/forum/posts/${postId}`, { method: 'DELETE' }),

  // Classes
  classesList: () => request('/api/classes'),
  classCatalog: () => request('/api/classes/catalog'),
  classCreate: (name) => request('/api/classes', { method: 'POST', body: { name } }),
  classJoin: (code) => request('/api/classes/join', { method: 'POST', body: { code } }),
  classGet: (id) => request(`/api/classes/${id}`),
  classAssign: (id, body) => request(`/api/classes/${id}/assignments`, { method: 'POST', body }),
  classUnassign: (id, aid) => request(`/api/classes/${id}/assignments/${aid}`, { method: 'DELETE' }),
  classRemoveMember: (id, userId) => request(`/api/classes/${id}/members/${userId}`, { method: 'DELETE' }),
  classDelete: (id) => request(`/api/classes/${id}`, { method: 'DELETE' }),

  // Placement
  aptitude: () => request('/api/placement/aptitude'),
  aptitudeSet: (topic) => request(`/api/placement/aptitude/${topic}/set`, { method: 'POST', body: {} }),
  aptitudeSubmit: (topic, answers) => request(`/api/placement/aptitude/${topic}/submit`, { method: 'POST', body: { answers } }),
  dsa: () => request('/api/placement/dsa'),
  dsaMark: (id, solved) => request(`/api/placement/dsa/${id}`, { method: 'PUT', body: { solved } }),
  codingInfo: () => request('/api/placement/coding'),
  codingStart: (body) => request('/api/placement/coding/start', { method: 'POST', body }),
  interviewStart: (body) => request('/api/placement/interview/start', { method: 'POST', body }),
  interviewAnswer: (id, answer) => request(`/api/placement/interview/${id}/answer`, { method: 'POST', body: { answer } }),
  portfolioMe: () => request('/api/placement/portfolio/me'),
  portfolioSave: (body) => request('/api/placement/portfolio/me', { method: 'PUT', body }),
  publicPortfolio: (slug) => request(`/api/public/portfolio/${encodeURIComponent(slug)}`, { auth: false })
};
