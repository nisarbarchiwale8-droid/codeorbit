import mongoose from 'mongoose';
import { newId } from '../utils/ids.js';

// MongoDB adapter — same interface as FileStore. Loaded only when MONGODB_URI is set,
// so the app has no hard dependency on a running Mongo instance.
const { Schema } = mongoose;

const UserSchema = new Schema({
  _id: String, email: { type: String, unique: true, index: true }, name: String,
  passwordHash: String, color: String, createdAt: Number,
  resetToken: String, resetExpires: Number,
  // Platform-level (super admin), distinct from any room's members.role — see
  // server/src/realtime/permissions.js's isSuperAdmin. Explicit top-level
  // schema fields, unlike FileStore: Mongoose drops unknown top-level fields
  // silently, so these must be declared here, not just written via updateOne.
  platformRole: { type: String, default: 'user' }, suspended: { type: Boolean, default: false },
  // Encrypted at rest by the caller (server/src/utils/crypto.js) before it
  // ever reaches this store.
  githubToken: String
}, { versionKey: false });

const RoomSchema = new Schema({
  _id: String, code: { type: String, unique: true, index: true }, title: String,
  language: String, ownerId: String, createdAt: Number, closed: Boolean,
  docLocked: Boolean, aiPolicy: Schema.Types.Mixed, members: Schema.Types.Mixed,
  banned: [String], maxParticipants: Number, testCases: Schema.Types.Mixed, breakout: Schema.Types.Mixed,
  connectedRepo: Schema.Types.Mixed, learningMode: Schema.Types.Mixed
}, { versionKey: false, minimize: false });

const DocStateSchema = new Schema({ _id: String, state: Buffer, updatedAt: Number }, { versionKey: false });

const SnapshotSchema = new Schema({
  _id: String, roomId: { type: String, index: true }, name: String, files: Schema.Types.Mixed,
  createdBy: String, createdAt: Number
}, { versionKey: false });

const AuditSchema = new Schema({
  _id: String, roomId: { type: String, index: true }, at: Number, actorId: String,
  actorName: String, action: String, targetId: String, targetName: String, detail: String
}, { versionKey: false });

const AiLogSchema = new Schema({
  _id: String, roomId: { type: String, index: true }, userId: String, kind: String,
  inputTokens: Number, outputTokens: Number, accepted: Schema.Types.Mixed, at: Number
}, { versionKey: false });

const StatsSchema = new Schema({
  _id: String, editsByUser: Schema.Types.Mixed, startedAt: Number
}, { versionKey: false, minimize: false });

const ChatSchema = new Schema({
  _id: String, roomId: { type: String, index: true }, at: Number, role: String,
  userId: String, userName: String, message: String, fileEdits: Schema.Types.Mixed,
  applied: Schema.Types.Mixed
}, { versionKey: false });

const ContributionSchema = new Schema({
  roomId: { type: String, index: true }, userId: String, path: String,
  added: { type: Number, default: 0 }, removed: { type: Number, default: 0 }
}, { versionKey: false });
ContributionSchema.index({ roomId: 1, userId: 1, path: 1 }, { unique: true });

const ReplaySchema = new Schema({
  _id: String, roomId: { type: String, index: true }, at: Number, userId: String, source: String, update: Buffer
}, { versionKey: false });

const AiSummarySchema = new Schema({
  _id: String, roomId: { type: String, index: true }, at: Number, summary: String,
  createdBy: String, inputTokens: Number, outputTokens: Number
}, { versionKey: false });

// One document per (user, language) — not per room, so progress in a
// language follows a student across every room a teacher enables it in.
const LearningProgressSchema = new Schema({
  _id: String, userId: { type: String, index: true }, language: String,
  masteredChapters: [String], passedTasks: [String], currentChapterId: String, currentTaskId: String,
  hintsUsedByTask: Schema.Types.Mixed, attemptsByTask: Schema.Types.Mixed,
  // {chapterId, taskId, codeHash} — what the server last watched pass every
  // test and is still waiting on an explanation for. Declared explicitly
  // because Mongoose silently drops any field not in the schema: leaving
  // passedTasks out here (as an earlier version did) would have made every
  // chapter-completion check fail on a MongoDB deployment while passing on
  // the file store, hiding the bug entirely in local testing.
  pendingExplanation: Schema.Types.Mixed,
  startedAt: Number, updatedAt: Number
}, { versionKey: false, minimize: false });

// Study Path: a student's profile (group, electives, per-module progress) and the
// cached AI lessons. Free-form on purpose — the shape is owned by server/src/path,
// and `strict: false` stops Mongoose silently dropping fields it wasn't told about
// (the same trap the LearningProgress comment above describes).
const PathProfileSchema = new Schema({ _id: String, userId: { type: String, index: true } }, { versionKey: false, minimize: false, strict: false });
const PathLessonSchema = new Schema({ _id: String }, { versionKey: false, minimize: false, strict: false });
// Small named collections for the learning & career features. `_id` is "<collection>:<id>";
// the field is `collectionName`, not `collection`, because Mongoose reserves `collection`.
const AppDocSchema = new Schema({ _id: String, collectionName: { type: String, index: true }, docId: String },
  { versionKey: false, minimize: false, strict: false });

export class MongoStore {
  constructor(uri) {
    this.uri = uri;
  }

  async init() {
    await mongoose.connect(this.uri);
    this.User = mongoose.model('User', UserSchema);
    this.Room = mongoose.model('Room', RoomSchema);
    this.DocState = mongoose.model('DocState', DocStateSchema);
    this.Snapshot = mongoose.model('Snapshot', SnapshotSchema);
    this.Audit = mongoose.model('Audit', AuditSchema);
    this.AiLog = mongoose.model('AiLog', AiLogSchema);
    this.Stats = mongoose.model('Stats', StatsSchema);
    this.Chat = mongoose.model('Chat', ChatSchema);
    this.Contribution = mongoose.model('Contribution', ContributionSchema);
    this.Replay = mongoose.model('Replay', ReplaySchema);
    this.AiSummary = mongoose.model('AiSummary', AiSummarySchema);
    this.LearningProgress = mongoose.model('LearningProgress', LearningProgressSchema);
    this.PathProfile = mongoose.model('PathProfile', PathProfileSchema);
    this.PathLesson = mongoose.model('PathLesson', PathLessonSchema);
    this.AppDoc = mongoose.model('AppDoc', AppDocSchema);
    console.log('[store] connected to MongoDB');
  }

  _pub(doc) {
    if (!doc) return null;
    const obj = doc.toObject ? doc.toObject() : doc;
    const { _id, ...rest } = obj;
    return { id: _id, ...rest };
  }

  // ---- users ----
  async createUser({ email, name, passwordHash, color }) {
    const doc = await this.User.create({
      _id: newId('usr'), email: email.toLowerCase(), name, passwordHash, color, createdAt: Date.now()
    });
    return this._pub(doc);
  }

  async findUserByEmail(email) {
    return this._pub(await this.User.findOne({ email: String(email).toLowerCase() }));
  }

  async findUserById(id) {
    return this._pub(await this.User.findById(id));
  }

  async setResetToken(userId, token, expiresAt) {
    await this.User.updateOne({ _id: userId }, { resetToken: token, resetExpires: expiresAt });
  }

  async findUserByResetToken(token) {
    const u = await this.User.findOne({ resetToken: token, resetExpires: { $gt: Date.now() } });
    return this._pub(u);
  }

  async updatePassword(userId, passwordHash) {
    await this.User.updateOne({ _id: userId }, { passwordHash, $unset: { resetToken: 1, resetExpires: 1 } });
  }

  // ---- platform-level (super admin) ----
  async setPlatformRole(userId, platformRole) {
    return this._pub(await this.User.findByIdAndUpdate(userId, { platformRole }, { new: true }));
  }

  async setSuspended(userId, suspended) {
    return this._pub(await this.User.findByIdAndUpdate(userId, { suspended }, { new: true }));
  }

  async setGithubToken(userId, encryptedToken) {
    await this.User.updateOne({ _id: userId }, { githubToken: encryptedToken });
  }

  async listAllUsers({ limit = 200, offset = 0 } = {}) {
    const rows = await this.User.find({}).select('-passwordHash -resetToken -githubToken')
      .sort({ createdAt: -1 }).skip(offset).limit(limit);
    return rows.map((r) => this._pub(r));
  }

  // ---- rooms ----
  async createRoom({ code, title, language, ownerId, maxParticipants }) {
    const doc = await this.Room.create({
      _id: newId('room'), code, title, language, ownerId, createdAt: Date.now(),
      closed: false, docLocked: false,
      aiPolicy: { enabled: true, allowedUserIds: null, autoApply: false },
      members: { [ownerId]: { role: 'admin', voiceRevoked: false, forceMuted: false, joinedAt: Date.now() } },
      banned: [], maxParticipants, testCases: [], breakout: { active: false, groups: [] }
    });
    return this._pub(doc);
  }

  async findRoomByCode(code) {
    return this._pub(await this.Room.findOne({ code: String(code).toUpperCase().trim() }));
  }

  async findRoomById(id) {
    return this._pub(await this.Room.findById(id));
  }

  async updateRoom(id, patch) {
    return this._pub(await this.Room.findByIdAndUpdate(id, patch, { new: true }));
  }

  async setMember(roomId, userId, memberPatch) {
    const room = await this.Room.findById(roomId);
    if (!room) return null;
    const members = room.members || {};
    members[userId] = { ...(members[userId] || { joinedAt: Date.now() }), ...memberPatch };
    room.members = members;
    room.markModified('members');
    await room.save();
    return members[userId];
  }

  async removeMember(roomId, userId, { ban = false } = {}) {
    const room = await this.Room.findById(roomId);
    if (!room) return;
    const members = room.members || {};
    delete members[userId];
    room.members = members;
    room.markModified('members');
    if (ban && !room.banned.includes(userId)) room.banned.push(userId);
    await room.save();
  }

  async listRoomsForUser(userId) {
    const rooms = await this.Room.find({ [`members.${userId}`]: { $exists: true }, closed: { $ne: true } })
      .sort({ createdAt: -1 });
    return rooms.map((r) => this._pub(r));
  }

  // Platform-wide, unlike listRoomsForUser — for the super-admin app only.
  async listAllRooms({ limit = 200, offset = 0 } = {}) {
    const rooms = await this.Room.find({}).sort({ createdAt: -1 }).skip(offset).limit(limit);
    return rooms.map((r) => this._pub(r));
  }

  // ---- document state ----
  async saveDocState(roomId, uint8) {
    await this.DocState.updateOne(
      { _id: roomId },
      { state: Buffer.from(uint8), updatedAt: Date.now() },
      { upsert: true }
    );
  }

  async getDocState(roomId) {
    const doc = await this.DocState.findById(roomId);
    return doc?.state ? new Uint8Array(doc.state) : null;
  }

  // ---- named snapshots ----
  async addSnapshot(roomId, { name, files, createdBy }) {
    const doc = await this.Snapshot.create({
      _id: newId('snap'), roomId, name, files, createdBy, createdAt: Date.now()
    });
    return this._pub(doc);
  }

  async listSnapshots(roomId) {
    const rows = await this.Snapshot.find({ roomId }).select('-files').sort({ createdAt: 1 });
    return rows.map((r) => this._pub(r));
  }

  async getSnapshot(roomId, snapId) {
    const doc = await this.Snapshot.findOne({ _id: snapId, roomId });
    return this._pub(doc);
  }

  // ---- audit log ----
  async appendAudit(roomId, entry) {
    const doc = await this.Audit.create({ _id: newId('aud'), roomId, at: Date.now(), ...entry });
    return this._pub(doc);
  }

  async listAudit(roomId, limit = 200) {
    const rows = await this.Audit.find({ roomId }).sort({ at: -1 }).limit(limit);
    return rows.map((r) => this._pub(r));
  }

  // ---- AI interaction log ----
  async appendAiLog(entry) {
    const doc = await this.AiLog.create({ _id: newId('ai'), at: Date.now(), accepted: null, ...entry });
    return this._pub(doc);
  }

  async setAiOutcome(id, accepted) {
    await this.AiLog.updateOne({ _id: id }, { accepted });
  }

  async aiStatsForRoom(roomId) {
    const rows = await this.AiLog.find({ roomId });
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

  // ---- session stats ----
  async bumpEdits(roomId, userId, n = 1) {
    await this.Stats.updateOne(
      { _id: roomId },
      { $inc: { [`editsByUser.${userId}`]: n }, $setOnInsert: { startedAt: Date.now() } },
      { upsert: true }
    );
  }

  async getStats(roomId) {
    const doc = await this.Stats.findById(roomId);
    return doc ? this._pub(doc) : { editsByUser: {}, startedAt: null };
  }

  // ---- AI chat log (shared per room, chronological) ----
  async appendChatMessage(roomId, entry) {
    const doc = await this.Chat.create({ _id: newId('chat'), roomId, at: Date.now(), applied: null, ...entry });
    return this._pub(doc);
  }

  async listChatMessages(roomId, { limit = 200 } = {}) {
    const rows = await this.Chat.find({ roomId }).sort({ at: 1 }).limit(limit);
    return rows.map((r) => this._pub(r));
  }

  async setChatOutcome(id, applied) {
    await this.Chat.updateOne({ _id: id }, { applied });
  }

  // ---- per-user/per-file contribution volume (character counts, not positions) ----
  async bumpContribution(roomId, userId, path, added, removed) {
    await this.Contribution.findOneAndUpdate(
      { roomId, userId, path },
      { $inc: { added, removed } },
      { upsert: true }
    );
  }

  async getContributions(roomId) {
    const rows = await this.Contribution.find({ roomId });
    return rows.map((r) => ({ userId: r.userId, path: r.path, added: r.added, removed: r.removed }));
  }

  // ---- session replay log (raw Yjs update bytes, chronological) ----
  async appendReplayUpdate(roomId, { userId, update, source = 'edit' }) {
    const doc = await this.Replay.create({
      _id: newId('rep'), roomId, at: Date.now(), userId, source, update: Buffer.from(update)
    });
    return this._pub(doc);
  }

  async listReplayUpdates(roomId, { upto } = {}) {
    const filter = upto ? { roomId, at: { $lte: upto } } : { roomId };
    const rows = await this.Replay.find(filter).sort({ at: 1 });
    return rows.map((r) => this._pub(r));
  }

  async hasReplayHistory(roomId) {
    return (await this.Replay.countDocuments({ roomId })) > 0;
  }

  async pruneReplayLog(roomId, cap) {
    const count = await this.Replay.countDocuments({ roomId });
    if (count <= cap) return;
    const overflow = count - cap;
    const oldest = await this.Replay.find({ roomId }).sort({ at: 1 }).limit(overflow).select('_id');
    await this.Replay.deleteMany({ _id: { $in: oldest.map((d) => d._id) } });
  }

  // ---- AI session summaries ----
  async appendAiSummary(roomId, { summary, createdBy, inputTokens, outputTokens }) {
    const doc = await this.AiSummary.create({
      _id: newId('sum'), roomId, at: Date.now(), summary, createdBy, inputTokens, outputTokens
    });
    return this._pub(doc);
  }

  async listAiSummaries(roomId, { limit = 20 } = {}) {
    const rows = await this.AiSummary.find({ roomId }).sort({ at: -1 }).limit(limit);
    return rows.map((r) => this._pub(r));
  }

  // ---- Learning Mode progress ----
  _learningKey(userId, language) {
    return `${userId}:${language}`;
  }

  async getLearningProgress(userId, language) {
    return this._pub(await this.LearningProgress.findById(this._learningKey(userId, language)));
  }

  async upsertLearningProgress(userId, language, patch) {
    const _id = this._learningKey(userId, language);
    const doc = await this.LearningProgress.findOneAndUpdate(
      { _id },
      {
        $set: { ...patch, userId, language, updatedAt: Date.now() },
        $setOnInsert: { startedAt: Date.now() }
      },
      { upsert: true, new: true }
    );
    return this._pub(doc);
  }

  // Batched for a teacher's class-progress view — one query, not N.
  async listLearningProgressForUsers(userIds, language) {
    const rows = await this.LearningProgress.find({ userId: { $in: userIds }, language });
    return rows.map((r) => this._pub(r));
  }

  // ---- Study Path ----
  async getPathProfile(userId) {
    return this._pub(await this.PathProfile.findById(userId));
  }

  async upsertPathProfile(userId, patch) {
    const doc = await this.PathProfile.findOneAndUpdate(
      { _id: userId },
      { $set: { ...patch, userId, updatedAt: Date.now() }, $setOnInsert: { createdAt: Date.now() } },
      { upsert: true, new: true }
    );
    return this._pub(doc);
  }

  async getPathLesson(key) {
    // `key` is returned alongside `id`, as the file store does, so callers can use doc.key on either store.
    const doc = this._pub(await this.PathLesson.findById(key));
    return doc ? { ...doc, key: doc.id } : null;
  }

  async listPathLessons() {
    const rows = await this.PathLesson.find({});
    return rows.map((r) => { const o = this._pub(r); return { ...o, key: o.id }; });
  }

  async putPathLesson(key, doc) {
    const { id, key: _k, ...rest } = doc;
    const saved = await this.PathLesson.findOneAndUpdate(
      { _id: key }, { $set: { ...rest, updatedAt: Date.now() } }, { upsert: true, new: true }
    );
    return { ...this._pub(saved), key };
  }

  // ---- small named collections (see AppDocSchema) ----
  _appDoc(row) {
    if (!row) return null;
    const { _id, collectionName, docId, ...rest } = row.toObject ? row.toObject() : row;
    return { ...rest, id: docId };
  }

  async getDoc(collection, id) {
    return this._appDoc(await this.AppDoc.findById(`${collection}:${id}`));
  }

  async listDocs(collection) {
    const rows = await this.AppDoc.find({ collectionName: collection });
    return rows.map((r) => this._appDoc(r));
  }

  async putDoc(collection, id, doc) {
    const { id: _ignored, ...rest } = doc;
    const saved = await this.AppDoc.findOneAndUpdate(
      { _id: `${collection}:${id}` },
      { $set: { ...rest, collectionName: collection, docId: id, updatedAt: Date.now() } },
      { upsert: true, new: true }
    );
    return this._appDoc(saved);
  }

  async deleteDoc(collection, id) {
    const out = await this.AppDoc.deleteOne({ _id: `${collection}:${id}` });
    return out.deletedCount > 0;
  }
}
