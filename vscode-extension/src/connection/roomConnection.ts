import * as vscode from 'vscode';
import { io, Socket } from 'socket.io-client';
import * as Y from 'yjs';
import { AuthManager } from '../auth/authManager';
import {
  RoomJoinAck,
  RoomJoinRoom,
  RosterEntry,
  FileEntry,
  FileTreeChangedPayload,
  AwarenessIncoming,
  AwarenessOutgoing,
  AckResponse,
  BreakoutState,
  TestCase,
  VoiceStatePayload,
  VoiceSpeakingPayload,
  VoiceSelfMutePayload,
  VoiceSignalIncoming,
  VoiceForceDisconnectPayload
} from './protocolTypes';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface RoomState {
  roomId: string;
  room: RoomJoinRoom;
  you: { userId: string; role: 'admin' | 'editor' | 'viewer'; color: string };
  roster: RosterEntry[];
  files: FileEntry[];
  spotlightUserId: string | null;
  voiceUserIds: string[];
}

// Mirrors client/src/hooks/useRoomConnection.js: owns the socket + Y.Doc for
// exactly one active room per VS Code window (matching the web client's own
// one-room-per-tab model — two rooms simultaneously means two VS Code windows,
// an explicit, deliberate scope cut, not an oversight).
export class RoomConnection implements vscode.Disposable {
  private socket: Socket | null = null;
  doc: Y.Doc | null = null;
  private state: RoomState | null = null;
  private status: ConnectionStatus = 'disconnected';
  private refreshRetried = false;

  private readonly onStatusChangedEmitter = new vscode.EventEmitter<ConnectionStatus>();
  readonly onStatusChanged = this.onStatusChangedEmitter.event;
  private readonly onStateChangedEmitter = new vscode.EventEmitter<RoomState | null>();
  readonly onStateChanged = this.onStateChangedEmitter.event;
  private readonly onFileTreeChangedEmitter = new vscode.EventEmitter<FileTreeChangedPayload>();
  readonly onFileTreeChanged = this.onFileTreeChangedEmitter.event;
  private readonly onDocUpdateAppliedEmitter = new vscode.EventEmitter<void>();
  readonly onDocUpdateApplied = this.onDocUpdateAppliedEmitter.event;
  private readonly onAwarenessEmitter = new vscode.EventEmitter<AwarenessIncoming>();
  readonly onAwareness = this.onAwarenessEmitter.event;
  private readonly onRoomClosedEmitter = new vscode.EventEmitter<string>();
  readonly onRoomClosed = this.onRoomClosedEmitter.event;
  // Admin-only, matching the server's own emitToAdmins gating (see terminal.js)
  // — these simply never fire for a non-admin socket, since the server never
  // sends them one in the first place.
  private readonly onTerminalDataEmitter = new vscode.EventEmitter<{ data: string }>();
  readonly onTerminalData = this.onTerminalDataEmitter.event;
  private readonly onTerminalExitedEmitter = new vscode.EventEmitter<{ exitCode?: number; signal?: number }>();
  readonly onTerminalExited = this.onTerminalExitedEmitter.event;
  // Genuinely stream-like (high-frequency raw SDP/ICE, and a one-shot forced
  // action) — everything else voice-related patches directly into RoomState
  // instead (voice:state, voice:speaking, roster:update:selfMute; see connect()).
  private readonly onVoiceSignalEmitter = new vscode.EventEmitter<VoiceSignalIncoming>();
  readonly onVoiceSignal = this.onVoiceSignalEmitter.event;
  private readonly onVoiceForceDisconnectEmitter = new vscode.EventEmitter<VoiceForceDisconnectPayload>();
  readonly onVoiceForceDisconnect = this.onVoiceForceDisconnectEmitter.event;

  constructor(
    private readonly authManager: AuthManager,
    private readonly output: vscode.OutputChannel
  ) {}

  getState(): RoomState | null {
    return this.state;
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  isConnected(): boolean {
    return this.status === 'connected';
  }

  // Client-side mirror of the exact logic Room.jsx computes (lines 42-59) — a
  // UX hint only; the server remains the actual enforcement point (canEdit /
  // canEditFile in server/src/realtime/permissions.js).
  editable(): boolean {
    if (!this.state) return false;
    const { you, room } = this.state;
    if (you.role === 'admin') return true;
    if (room.docLocked) return false;
    return you.role === 'editor';
  }

  canEditPath(path: string): boolean {
    if (!this.editable() || !this.state) return false;
    const { you, room } = this.state;
    if (you.role === 'admin') return true;
    if (!room.breakout?.active) return true;
    const group = room.breakout.groups.find((g) => g.path === path);
    if (!group) return true;
    return group.memberUserIds.includes(this.authManager.getUser()?.id ?? '');
  }

  async connect(roomId: string): Promise<void> {
    this.disconnectSocket();
    this.setStatus('connecting');

    const socket = io(this.authManager.serverUrl, {
      auth: { token: this.authManager.getAccessToken() },
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000
    });
    this.socket = socket;

    socket.on('connect', () => {
      this.refreshRetried = false;
      this.setStatus(this.doc ? 'reconnecting' : 'connecting');
      void this.join(roomId);
    });
    socket.on('disconnect', () => this.setStatus('reconnecting'));
    socket.on('connect_error', (err: Error) => void this.handleConnectError(err));

    socket.on('doc:update', ({ update }: { update: number[] }) => {
      if (!this.doc) return;
      Y.applyUpdate(this.doc, new Uint8Array(update), 'remote');
      this.onDocUpdateAppliedEmitter.fire();
    });
    socket.on('file:treeChanged', (payload: FileTreeChangedPayload) => {
      if (this.state) {
        this.state = { ...this.state, files: this.applyTreeChange(this.state.files, payload) };
        this.onStateChangedEmitter.fire(this.state);
      }
      this.onFileTreeChangedEmitter.fire(payload);
    });
    socket.on('roster:update', (roster: RosterEntry[]) => this.patchState({ roster }));
    socket.on('room:locked', ({ docLocked }: { docLocked: boolean }) => this.patchRoom({ docLocked }));
    socket.on('room:breakoutChanged', (payload: BreakoutState) =>
      this.patchRoom({ breakout: { active: payload.active, groups: payload.groups } })
    );
    socket.on('room:testCasesChanged', ({ testCases }: { testCases: TestCase[] }) => this.patchRoom({ testCases }));
    socket.on('room:spotlightChanged', ({ userId }: { userId: string | null }) => this.patchState({ spotlightUserId: userId }));
    socket.on('room:closed', () => this.onRoomClosedEmitter.fire('room_closed'));
    socket.on('you:removed', () => this.onRoomClosedEmitter.fire('removed_from_room'));
    socket.on('you:roleChanged', ({ role }: { role: 'admin' | 'editor' | 'viewer' }) => {
      if (this.state) this.patchState({ you: { ...this.state.you, role } });
    });
    socket.on('awareness:update', (payload: AwarenessIncoming) => {
      if (payload.userId === this.authManager.getUser()?.id) return;
      this.onAwarenessEmitter.fire(payload);
    });
    socket.on('terminal:data', (payload: { data: string }) => this.onTerminalDataEmitter.fire(payload));
    socket.on('terminal:exited', (payload: { exitCode?: number; signal?: number }) => this.onTerminalExitedEmitter.fire(payload));

    socket.on('voice:state', ({ voiceUserIds }: VoiceStatePayload) => this.patchState({ voiceUserIds }));
    socket.on('voice:speaking', ({ userId, speaking }: VoiceSpeakingPayload) => this.patchRosterEntry(userId, { speaking }));
    socket.on('roster:update:selfMute', ({ userId, selfMuted }: VoiceSelfMutePayload) => this.patchRosterEntry(userId, { selfMuted }));
    socket.on('voice:signal', (payload: VoiceSignalIncoming) => this.onVoiceSignalEmitter.fire(payload));
    socket.on('voice:forceDisconnect', (payload: VoiceForceDisconnectPayload) => this.onVoiceForceDisconnectEmitter.fire(payload));

    socket.connect();
  }

  private async join(roomId: string): Promise<void> {
    if (!this.socket) return;
    const previousFiles = this.state?.files;
    const ack: RoomJoinAck = await new Promise((resolve) => {
      this.socket!.emit('room:join', { roomId }, resolve);
    });
    if (ack.error) {
      this.output.appendLine(`[codeorbit] room:join failed: ${ack.error}`);
      this.setStatus('error');
      this.onRoomClosedEmitter.fire(ack.error);
      return;
    }

    if (!this.doc) {
      const doc = new Y.Doc();
      doc.on('update', (update: Uint8Array, origin: unknown) => {
        if (origin === 'remote' || origin === 'server') return;
        this.socket?.emit('doc:update', { roomId, update: Array.from(update) });
      });
      this.doc = doc;
    }
    Y.applyUpdate(this.doc, new Uint8Array(ack.docState), 'server');

    // Only reconcile against a previous file list on reconnect — on the very
    // first join there's nothing to diff, and the state-changed event fired
    // below already carries the authoritative initial file list.
    if (previousFiles) {
      const previousPaths = new Set(previousFiles.map((f) => f.path));
      const newPaths = new Set(ack.files.map((f) => f.path));
      for (const path of previousPaths) {
        if (!newPaths.has(path)) this.onFileTreeChangedEmitter.fire({ action: 'delete', path });
      }
      for (const path of newPaths) {
        if (!previousPaths.has(path)) this.onFileTreeChangedEmitter.fire({ action: 'create', path });
      }
    }

    this.state = {
      roomId,
      room: ack.room,
      you: { userId: this.authManager.getUser()?.id ?? '', ...ack.you },
      roster: ack.roster,
      files: ack.files,
      spotlightUserId: ack.spotlightUserId,
      voiceUserIds: ack.roster.filter((r) => r.inVoice).map((r) => r.userId)
    };
    this.setStatus('connected');
    this.onStateChangedEmitter.fire(this.state);
  }

  private async handleConnectError(err: Error): Promise<void> {
    this.output.appendLine(`[codeorbit] connect_error: ${err.message}`);
    if (this.refreshRetried) {
      this.setStatus('error');
      this.onRoomClosedEmitter.fire('session_expired');
      return;
    }
    this.refreshRetried = true;
    try {
      await this.authManager.refresh();
      if (this.socket) this.socket.auth = { token: this.authManager.getAccessToken() };
      this.socket?.connect();
    } catch {
      this.setStatus('error');
      this.onRoomClosedEmitter.fire('session_expired');
    }
  }

  // Called by the proactive refresh timer (tokenRefresh.ts) so an already-open
  // socket picks up the newly-minted token on its next (re)connect.
  applyRefreshedToken(): void {
    if (this.socket) this.socket.auth = { token: this.authManager.getAccessToken() };
  }

  emit(event: string, payload: Record<string, unknown>, ack?: (res: AckResponse) => void): void {
    if (!this.socket || !this.state) return;
    this.socket.emit(event, { roomId: this.state.roomId, ...payload }, ack);
  }

  sendAwareness(payload: AwarenessOutgoing): void {
    this.emit('awareness:update', payload as unknown as Record<string, unknown>);
  }

  disconnectRoom(): void {
    this.disconnectSocket();
    this.doc?.destroy();
    this.doc = null;
    this.state = null;
    this.setStatus('disconnected');
    this.onStateChangedEmitter.fire(null);
  }

  dispose(): void {
    this.disconnectRoom();
  }

  private disconnectSocket(): void {
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.onStatusChangedEmitter.fire(status);
  }

  private patchState(patch: Partial<RoomState>): void {
    if (!this.state) return;
    this.state = { ...this.state, ...patch };
    this.onStateChangedEmitter.fire(this.state);
  }

  private patchRoom(patch: Partial<RoomJoinRoom>): void {
    if (!this.state) return;
    this.state = { ...this.state, room: { ...this.state.room, ...patch } };
    this.onStateChangedEmitter.fire(this.state);
  }

  private patchRosterEntry(userId: string, patch: Partial<RosterEntry>): void {
    if (!this.state) return;
    this.state = { ...this.state, roster: this.state.roster.map((r) => (r.userId === userId ? { ...r, ...patch } : r)) };
    this.onStateChangedEmitter.fire(this.state);
  }

  private applyTreeChange(files: FileEntry[], payload: FileTreeChangedPayload): FileEntry[] {
    if (payload.action === 'create') {
      return files.some((f) => f.path === payload.path) ? files : [...files, { path: payload.path }];
    }
    if (payload.action === 'delete') {
      return files.filter((f) => f.path !== payload.path);
    }
    return files.map((f) => (f.path === payload.oldPath ? { path: payload.path } : f));
  }
}
