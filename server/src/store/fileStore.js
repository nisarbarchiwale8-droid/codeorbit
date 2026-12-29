import fs from 'node:fs';
import path from 'node:path';
import { newId } from '../utils/ids.js';

// Zero-dependency persistence used when MONGODB_URI is not set. Same interface as
// MongoStore. Doc states are Yjs binary updates kept as base64.
export class FileStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'db.json');
    this.data = {
      users: {}, rooms: {}, docStates: {}, snapshots: {},
      audit: {}, aiLog: [], stats: {}, chat: {},
      contributions: {}, replayLog: {}, aiSummaries: {}, learningProgress: {}, pathProfiles: {}, pathLessons: {},
      docs: {}
    };
    fs.mkdirSync(dataDir, { recursive: true });
    if (fs.existsSync(this.file)) {
      try {
        this.data = { ...this.data, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) };
      } catch {
        // corrupt db file — start fresh rather than crash
      }
    }
    this._timer = null;
  }

  async init() {}

  _save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      fs.writeFile(this.file, JSON.stringify(this.data), (err) => {
        if (err) console.error('[store] persist failed:', err.message);
      });
    }, 300);
    this._timer.unref?.();
  }

  // Forces the pending debounced write to disk immediately. The long-running
  // server never needs this (it stays up long enough for the 300ms debounce
  // to fire on its own) — but a short-lived one-off script (e.g.
  // scripts/promote-super-admin.js) that mutates the store and then calls
  // process.exit() would otherwise race the debounce and lose the write.
  flush() {
    clearTimeout(this._timer);
    fs.writeFileSync(this.file, JSON.stringify(this.data));
  }

  // ---- users ----
  async createUser({ email, name, passwordHash, color }) {
    const id = newId('usr');
    const user = {
      id, email: email.toLowerCase(), name, passwordHash, color, createdAt: Date.now(),
      platformRole: 'user', suspended: false
    };
    this.data.users[id] = user;
    this._save();
    return user;
  }

  async findUserByEmail(email) {
    const needle = String(email).toLowerCase();
    return Object.values(this.data.users).find((u) => u.email === needle) || null;
  }

  async findUserById(id) {
    return this.data.users[id] || null;
  }

  async setResetToken(userId, token, expiresAt) {
    const u = this.data.users[userId];
    if (u) { u.resetToken = token; u.resetExpires = expiresAt; this._save(); }
  }

  async findUserByResetToken(token) {
    const u = Object.values(this.data.users).find((x) => x.resetToken === token);
    if (!u || !u.resetExpires || u.resetExpires < Date.now()) return null;
    return u;
  }

  async updatePassword(userId, passwordHash) {
    const u = this.data.users[userId];
    if (u) { u.passwordHash = passwordHash; delete u.resetToken; delete u.resetExpires; this._save(); }
  }

  // ---- platform-level (super admin) ----
  async setPlatformRole(userId, platformRole) {
    const u = this.data.users[userId];
    if (u) { u.platformRole = platformRole; this._save(); }
    return u || null;
  }

  async setSuspended(userId, suspended) {
    const u = this.data.users[userId];
    if (u) { u.suspended = suspended; this._save(); }
    return u || null;
  }

  // Encrypted at rest by the caller (server/src/utils/crypto.js) — this store
  // just persists whatever opaque string it's given.
  async setGithubToken(userId, encryptedToken) {
    const u = this.data.users[userId];
    if (u) { u.githubToken = encryptedToken; this._save(); }
  }

  async listAllUsers({ limit = 200, offset = 0 } = {}) {
    return Object.values(this.data.users)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(offset, offset + limit)
      .map(({ passwordHash, resetToken, githubToken, ...pub }) => pub);
  }

  // ---- rooms ----
  async createRoom({ code, title, language, ownerId, maxParticipants }) {
    const id = newId('room');
    const room = {
      id, code, title, language, ownerId,
      createdAt: Date.now(), closed: false, docLocked: false,
      aiPolicy: { enabled: true, allowedUserIds: null, autoApply: false },
      members: { [ownerId]: { role: 'admin', voiceRevoked: false, forceMuted: false, joinedAt: Date.now() } },
      banned: [],
      maxParticipants,
      testCases: [],
      breakout: { active: false, groups: [] }
    };
    this.data.rooms[id] = room;
    this._save();
    return room;
  }

  async findRoomByCode(code) {
    const needle = String(code).toUpperCase().trim();
    return Object.values(this.data.rooms).find((r) => r.code === needle) || null;
  }

  async findRoomById(id) {
    return this.data.rooms[id] || null;
  }

  async updateRoom(id, patch) {
    const room = this.data.rooms[id];
    if (!room) return null;
    Object.assign(room, patch);
    this._save();
    return room;
  }

  async setMember(roomId, userId, memberPatch) {
    const room = this.data.rooms[roomId];
    if (!room) return null;
    room.members[userId] = { ...(room.members[userId] || { joinedAt: Date.now() }), ...memberPatch };
    this._save();
    return room.members[userId];
  }

  async removeMember(roomId, userId, { ban = false } = {}) {
    const room = this.data.rooms[roomId];
    if (!room) return;
    delete room.members[userId];
    if (ban && !room.banned.includes(userId)) room.banned.push(userId);
    this._save();
  }

  async listRoomsForUser(userId) {
    return Object.values(this.data.rooms)
      .filter((r) => r.members[userId] && !r.closed)
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  // Platform-wide, unlike listRoomsForUser — for the super-admin app only.
  // Returns metadata, never file/document content (there is none on the room
  // record itself; that lives in docStates, which this deliberately doesn't touch).
  async listAllRooms({ limit = 200, offset = 0 } = {}) {
    return Object.values(this.data.rooms)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(offset, offset + limit);
  }

  // ---- document state ----
  async saveDocState(roomId, uint8) {
    this.data.docStates[roomId] = Buffer.from(uint8).toString('base64');
    this._save();
  }

  async getDocState(roomId) {
    const b64 = this.data.docStates[roomId];
    return b64 ? new Uint8Array(Buffer.from(b64, 'base64')) : null;
  }

  // ---- named snapshots ----
  async addSnapshot(roomId, { name, files, createdBy }) {
    const snap = { id: newId('snap'), roomId, name, files, createdBy, createdAt: Date.now() };
    (this.data.snapshots[roomId] ||= []).push(snap);
    this._save();
    return snap;
  }

  async listSnapshots(roomId) {
    return (this.data.snapshots[roomId] || []).map(({ files, ...meta }) => meta);
  }

  async getSnapshot(roomId, snapId) {
    return (this.data.snapshots[roomId] || []).find((s) => s.id === snapId) || null;
  }

  // ---- audit log (append-only) ----
  async appendAudit(roomId, entry) {
    const record = { id: newId('aud'), at: Date.now(), ...entry };
    (this.data.audit[roomId] ||= []).push(record);
    this._save();
    return record;
  }

  async listAudit(roomId, limit = 200) {
    return (this.data.audit[roomId] || []).slice(-limit).reverse();
  }

  // ---- AI interaction log ----
  async appendAiLog(entry) {
    const record = { id: newId('ai'), at: Date.now(), accepted: null, ...entry };
    this.data.aiLog.push(record);
    this._save();
    return record;
  }

  async setAiOutcome(id, accepted) {
    const rec = this.data.aiLog.find((r) => r.id === id);
    if (rec) { rec.accepted = accepted; this._save(); }
  }

  async aiStatsForRoom(roomId) {
    const rows = this.data.aiLog.filter((r) => r.roomId === roomId);
    const accepted = rows.filter((r) => r.accepted === true).length;
    return {
      requests: rows.length,
      accepted,
      rejected: rows.filter((r) => r.accepted === false).length,
      inputTokens: rows.reduce((n, r) => n + (r.inputTokens || 0), 0),
      outputTokens: rows.reduce((n, r) => n + (r.outputTokens || 0), 0),
      byUser: rows.reduce((acc, r) => { acc[r.userId] = (acc[r.userId] || 0) + 1; return acc; }, {})
    };
  }

  // ---- AI chat log (shared per room, chronological) ----
  async appendChatMessage(roomId, entry) {
    const record = { id: newId('chat'), roomId, at: Date.now(), applied: null, ...entry };
    (this.data.chat[roomId] ||= []).push(record);
    this._save();
    return record;
  }

  async listChatMessages(roomId, { limit = 200 } = {}) {
    return (this.data.chat[roomId] || []).slice(-limit);
  }

  async setChatOutcome(id, applied) {
    for (const messages of Object.values(this.data.chat)) {
      const rec = messages.find((m) => m.id === id);
      if (rec) { rec.applied = applied; this._save(); return; }
    }
  }

  // ---- session stats ----
  async bumpEdits(roomId, userId, n = 1) {
    const s = (this.data.stats[roomId] ||= { editsByUser: {}, startedAt: Date.now() });
    s.editsByUser[userId] = (s.editsByUser[userId] || 0) + n;
    this._save();
  }

  async getStats(roomId) {
    return this.data.stats[roomId] || { editsByUser: {}, startedAt: null };
  }

  // ---- per-user/per-file contribution volume (character counts, not positions) ----
  async bumpContribution(roomId, userId, path, added, removed) {
    const room = (this.data.contributions[roomId] ||= {});
    const user = (room[userId] ||= {});
    const entry = (user[path] ||= { added: 0, removed: 0 });
    entry.added += added;
    entry.removed += removed;
    this._save();
  }

  async getContributions(roomId) {
    const room = this.data.contributions[roomId] || {};
    const out = [];
    for (const [userId, byPath] of Object.entries(room)) {
      for (const [path, { added, removed }] of Object.entries(byPath)) {
        out.push({ userId, path, added, removed });
      }
    }
    return out;
  }

  // ---- session replay log (raw Yjs update bytes, chronological) ----
  async appendReplayUpdate(roomId, { userId, update, source = 'edit' }) {
    const entry = {
      id: newId('rep'), roomId, at: Date.now(), userId, source,
      update: Buffer.from(update).toString('base64')
    };
    (this.data.replayLog[roomId] ||= []).push(entry);
    this._save();
    return entry;
  }

  async listReplayUpdates(roomId, { upto } = {}) {
    const all = this.data.replayLog[roomId] || [];
    return upto ? all.filter((e) => e.at <= upto) : all;
  }

  async hasReplayHistory(roomId) {
    return (this.data.replayLog[roomId] || []).length > 0;
  }

  async pruneReplayLog(roomId, cap) {
    const all = this.data.replayLog[roomId];
    if (!all || all.length <= cap) return;
    this.data.replayLog[roomId] = all.slice(all.length - cap);
    this._save();
  }

  // ---- AI session summaries ----
  async appendAiSummary(roomId, { summary, createdBy, inputTokens, outputTokens }) {
    const record = { id: newId('sum'), roomId, at: Date.now(), summary, createdBy, inputTokens, outputTokens };
    (this.data.aiSummaries[roomId] ||= []).push(record);
    this._save();
    return record;
  }

  async listAiSummaries(roomId, { limit = 20 } = {}) {
    return (this.data.aiSummaries[roomId] || []).slice(-limit).reverse();
  }

  // ---- Learning Mode progress (per user, per language — not per room, so
  // progress in a language follows a student across every room a teacher
  // enables it in, rather than resetting each time) ----
  _learningKey(userId, language) {
    return `${userId}:${language}`;
  }

  async getLearningProgress(userId, language) {
    return this.data.learningProgress?.[this._learningKey(userId, language)] || null;
  }

  async upsertLearningProgress(userId, language, patch) {
    this.data.learningProgress ||= {};
    const key = this._learningKey(userId, language);
    const existing = this.data.learningProgress[key] || {
      userId, language, masteredChapters: [], currentChapterId: null, currentTaskId: null,
      hintsUsedByTask: {}, attemptsByTask: {}, startedAt: Date.now()
    };
    const updated = { ...existing, ...patch, updatedAt: Date.now() };
    this.data.learningProgress[key] = updated;
    this._save();
    return updated;
  }

  // Batched for a teacher's class-progress view — one call, not N.
  async listLearningProgressForUsers(userIds, language) {
    return userIds
      .map((id) => this.data.learningProgress?.[this._learningKey(id, language)])
      .filter(Boolean);
  }

  // ---- Study Path: one profile per student (chosen branch group, electives,
  // module progress) and one cached AI lesson per course module. Lessons are
  // shared by every student, so each is generated once and reused. ----
  async getPathProfile(userId) {
    return this.data.pathProfiles?.[userId] || null;
  }

  async upsertPathProfile(userId, patch) {
    this.data.pathProfiles ||= {};
    const existing = this.data.pathProfiles[userId] || { userId, progress: {}, createdAt: Date.now() };
    const updated = { ...existing, ...patch, userId, updatedAt: Date.now() };
    this.data.pathProfiles[userId] = updated;
    this._save();
    return updated;
  }

  async getPathLesson(key) {
    return this.data.pathLessons?.[key] || null;
  }

  async listPathLessons() {
    return Object.values(this.data.pathLessons || {});
  }

  async putPathLesson(key, doc) {
    this.data.pathLessons ||= {};
    this.data.pathLessons[key] = { ...doc, key, updatedAt: Date.now() };
    this._save();
    return this.data.pathLessons[key];
  }

  // ---- small named collections for the learning & career features (sourced job facts,
  // forum posts, classes, revision cards …). Each feature owns its document shape; the
  // store only keeps them by collection and id. Same interface as MongoStore. ----
  async getDoc(collection, id) {
    return this.data.docs?.[collection]?.[id] || null;
  }

  async listDocs(collection) {
    return Object.values(this.data.docs?.[collection] || {});
  }

  async putDoc(collection, id, doc) {
    this.data.docs ||= {};
    const bucket = (this.data.docs[collection] ||= {});
    const saved = { ...doc, id, updatedAt: Date.now() };
    bucket[id] = saved;
    this._save();
    return saved;
  }

  async deleteDoc(collection, id) {
    const bucket = this.data.docs?.[collection];
    if (!bucket?.[id]) return false;
    delete bucket[id];
    this._save();
    return true;
  }
}
