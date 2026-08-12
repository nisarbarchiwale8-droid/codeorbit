import * as vscode from 'vscode';
import { RoomConnection } from '../connection/roomConnection';
import { DecorationStore } from './decorationStore';
import { CODEORBIT_SCHEME } from '../filesystem/codeOrbitFileSystemProvider';

// Matches CodeEditor.jsx's own throttle — awareness is lower priority than doc updates.
const THROTTLE_MS = 120;

function pathFromUri(uri: vscode.Uri): string | null {
  if (uri.scheme !== CODEORBIT_SCHEME) return null;
  return uri.path.replace(/^\/+/, '');
}

// Sends the local user's cursor/selection and renders everyone else's via
// DecorationStore. VS Code's Position/Range are 0-indexed (line and
// character); the awareness protocol is 1-indexed (matching Monaco) — the ±1
// shift here is the only conversion needed, since both index UTF-16 code units.
export class AwarenessManager implements vscode.Disposable {
  private readonly decorationStore = new DecorationStore();
  private readonly disposables: vscode.Disposable[] = [];
  private lastSentAt = 0;
  private knownUserIds = new Set<string>();

  constructor(private readonly roomConnection: RoomConnection) {
    this.disposables.push(
      vscode.window.onDidChangeTextEditorSelection((e) => this.sendLocalAwareness(e.textEditor)),
      roomConnection.onAwareness((payload) => this.decorationStore.update(payload)),
      roomConnection.onStateChanged((state) => this.reconcileRoster(state?.roster.map((r) => r.userId) ?? []))
    );
  }

  private reconcileRoster(currentIds: string[]): void {
    const currentSet = new Set(currentIds);
    for (const userId of this.knownUserIds) {
      if (!currentSet.has(userId)) this.decorationStore.remove(userId);
    }
    this.knownUserIds = currentSet;
  }

  private sendLocalAwareness(editor: vscode.TextEditor): void {
    const path = pathFromUri(editor.document.uri);
    if (!path || !this.roomConnection.isConnected()) return;
    const now = Date.now();
    if (now - this.lastSentAt < THROTTLE_MS) return;
    this.lastSentAt = now;

    const pos = editor.selection.active;
    const sel = editor.selection;
    this.roomConnection.sendAwareness({
      path,
      cursor: { line: pos.line + 1, column: pos.character + 1 },
      selection: sel.isEmpty
        ? null
        : {
            startLine: sel.start.line + 1,
            startCol: sel.start.character + 1,
            endLine: sel.end.line + 1,
            endCol: sel.end.character + 1
          }
    });
  }

  dispose(): void {
    this.decorationStore.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
