import * as vscode from 'vscode';
import { RoomConnection } from '../connection/roomConnection';
import { AckResponse } from '../connection/protocolTypes';

const TERMINAL_ERROR_MESSAGES: Record<string, string> = {
  forbidden: 'Only the room administrator can use the terminal.',
  not_configured: 'The integrated terminal is not available on this server.',
  spawn_failed: 'Could not start a shell on the server.'
};

// Wires a real VS Code terminal tab to the room's shared, admin-only remote
// shell (server/src/services/terminal.js) over the exact same admin:terminal:*
// protocol the web client's TerminalPanel.jsx uses. Same security posture: a
// real, unsandboxed shell with the server's own OS privileges — admin-only,
// and never exposed to non-admins in the first place (the server only emits
// terminal:data/exited to admin sockets via emitToAdmins, so these events
// simply never arrive here for a non-admin VS Code user).
class RoomTerminalPseudoterminal implements vscode.Pseudoterminal {
  private readonly writeEmitter = new vscode.EventEmitter<string>();
  readonly onDidWrite = this.writeEmitter.event;
  private readonly closeEmitter = new vscode.EventEmitter<number | void>();
  readonly onDidClose = this.closeEmitter.event;
  private readonly disposables: vscode.Disposable[] = [];
  private started = false;

  constructor(private readonly roomConnection: RoomConnection) {}

  open(initialDimensions?: vscode.TerminalDimensions): void {
    this.disposables.push(
      this.roomConnection.onTerminalData(({ data }) => this.writeEmitter.fire(data)),
      this.roomConnection.onTerminalExited(({ exitCode, signal }) => {
        const suffix = signal ? ` (signal ${signal})` : ` (code ${exitCode})`;
        this.writeEmitter.fire(`\r\n\x1b[90m[process exited${suffix}]\x1b[0m\r\n`);
      })
    );
    const cols = initialDimensions?.columns ?? 80;
    const rows = initialDimensions?.rows ?? 24;
    this.roomConnection.emit('admin:terminal:start', { cols, rows }, (res: AckResponse) => {
      if (res?.ok) {
        this.started = true;
        return;
      }
      // Another viewer (the web client, or a second VS Code window) may have
      // already started this room's one shared session — attach to it rather
      // than treating "already running" as a failure.
      if (res?.error === 'already_running') {
        this.started = true;
        return;
      }
      const message = TERMINAL_ERROR_MESSAGES[res?.error ?? ''] ?? res?.message ?? 'Could not start the terminal.';
      this.writeEmitter.fire(`\x1b[91m${message}\x1b[0m\r\n`);
    });
  }

  handleInput(data: string): void {
    if (!this.started) return;
    this.roomConnection.emit('admin:terminal:input', { data });
  }

  setDimensions(dims: vscode.TerminalDimensions): void {
    if (!this.started) return;
    this.roomConnection.emit('admin:terminal:resize', { cols: dims.columns, rows: dims.rows });
  }

  close(): void {
    // Deliberately does NOT stop the shared room session on tab close — other
    // admins (the web client, or another VS Code window) may still be using
    // it. codeorbit.stopTerminal exists for explicitly ending it for everyone.
    for (const d of this.disposables) d.dispose();
  }
}

let activeTerminal: vscode.Terminal | undefined;

export function openRoomTerminal(roomConnection: RoomConnection): void {
  const state = roomConnection.getState();
  if (!state) {
    vscode.window.showWarningMessage('Join a CodeOrbit room first.');
    return;
  }
  if (state.you.role !== 'admin') {
    vscode.window.showWarningMessage('Only the room administrator can use the terminal.');
    return;
  }
  if (activeTerminal) {
    activeTerminal.show();
    return;
  }
  const pty = new RoomTerminalPseudoterminal(roomConnection);
  const terminal = vscode.window.createTerminal({ name: `CodeOrbit: ${state.room.title}`, pty });
  activeTerminal = terminal;
  terminal.show();
  const disposable = vscode.window.onDidCloseTerminal((closed) => {
    if (closed === terminal) {
      activeTerminal = undefined;
      disposable.dispose();
    }
  });
}

export function stopRoomTerminal(roomConnection: RoomConnection): void {
  const state = roomConnection.getState();
  if (!state || state.you.role !== 'admin') {
    vscode.window.showWarningMessage('Only the room administrator can stop the terminal.');
    return;
  }
  roomConnection.emit('admin:terminal:stop', {}, () => {
    vscode.window.showInformationMessage('CodeOrbit terminal stopped.');
  });
  activeTerminal?.dispose();
  activeTerminal = undefined;
}
