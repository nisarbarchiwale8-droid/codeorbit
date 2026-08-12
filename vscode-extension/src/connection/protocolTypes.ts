// Mirrors the exact wire shapes exposed by server/src/realtime/gateway.js and
// server/src/routes/{auth,rooms}.js — kept as one file so every other module
// gets compile-time checking against the real protocol, not a guess at it.

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  color: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface RoomByCodeResponse {
  room: {
    id: string;
    code: string;
    title: string;
    language: string;
  };
}

export interface AiPolicy {
  enabled: boolean;
  allowedUserIds: string[] | null;
  autoApply: boolean;
}

export interface TestCase {
  id: string;
  input: string;
  expected: string;
  description: string;
  createdAt: number;
}

export interface BreakoutGroup {
  id: string;
  name: string;
  memberUserIds: string[];
  path: string;
  createdAt: number;
}

export interface BreakoutState {
  active: boolean;
  groups: BreakoutGroup[];
}

export interface RoomJoinRoom {
  id: string;
  code: string;
  title: string;
  language: string;
  docLocked: boolean;
  aiPolicy: AiPolicy;
  ownerId: string;
  testCases: TestCase[];
  breakout: BreakoutState;
}

export interface RosterEntry {
  userId: string;
  name: string;
  color: string;
  role: 'admin' | 'editor' | 'viewer';
  voiceRevoked: boolean;
  forceMuted: boolean;
  selfMuted: boolean;
  speaking: boolean;
  inVoice: boolean;
}

export interface FileEntry {
  path: string;
}

export interface RoomJoinAck {
  error?: string;
  room: RoomJoinRoom;
  you: { role: 'admin' | 'editor' | 'viewer'; color: string };
  docState: number[];
  roster: RosterEntry[];
  files: FileEntry[];
  spotlightUserId: string | null;
}

export interface DocUpdatePayload {
  update: number[];
}

export interface FileTreeChangedPayload {
  action: 'create' | 'rename' | 'delete';
  path: string;
  oldPath?: string;
}

export interface AwarenessCursor {
  line: number; // 1-indexed, matching Monaco
  column: number; // 1-indexed
}

export interface AwarenessSelection {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
}

export interface AwarenessOutgoing {
  path: string | null;
  cursor: AwarenessCursor | null;
  selection: AwarenessSelection | null;
}

export interface AwarenessIncoming extends AwarenessOutgoing {
  userId: string;
  name: string;
  color: string;
}

export interface AckResponse {
  ok?: boolean;
  error?: string;
  message?: string;
}

export interface VoiceStatePayload {
  voiceUserIds: string[];
}

export interface VoiceSpeakingPayload {
  userId: string;
  speaking: boolean;
}

export interface VoiceSelfMutePayload {
  userId: string;
  selfMuted: boolean;
}

export interface VoiceForceDisconnectPayload {
  userId: string;
}

export interface VoiceSignalIncoming {
  fromUserId: string;
  signal: unknown; // opaque SDP/ICE payload — the server never inspects it, neither do we
}

export interface VoiceJoinAck {
  ok?: boolean;
  error?: string;
  peers?: string[];
}

// The webview (media/voicePanel.js) is a plain, unbundled browser script — it
// cannot import these types, so keep both sides manually in sync if this
// shape ever changes.
export type VoiceHostMessage =
  | { type: 'state'; connected: boolean; myUserId: string | null; roster: RosterEntry[]; voiceUserIds: string[] }
  | { type: 'signal'; fromUserId: string; signal: unknown }
  | { type: 'forceDisconnect'; userId: string }
  | { type: 'joinResult'; ok: boolean; error?: string; peers?: string[] };

export type VoiceWebviewMessage =
  | { type: 'ready' }
  | { type: 'join' }
  | { type: 'leave' }
  | { type: 'signal'; toUserId: string; signal: unknown }
  | { type: 'speaking'; speaking: boolean }
  | { type: 'selfMute'; muted: boolean }
  | { type: 'log'; level: 'info' | 'error'; message: string };
