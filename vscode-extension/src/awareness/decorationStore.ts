import * as vscode from 'vscode';
import { AwarenessIncoming } from '../connection/protocolTypes';
import { CODEORBIT_SCHEME } from '../filesystem/codeOrbitFileSystemProvider';

interface UserDecorations {
  caret: vscode.TextEditorDecorationType;
  selection: vscode.TextEditorDecorationType;
  path: string | null;
  cursor: AwarenessIncoming['cursor'];
  selectionRange: AwarenessIncoming['selection'];
}

function withAlpha(hexColor: string, alpha: number): string {
  const alphaHex = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hexColor}${alphaHex}`;
}

// Renders remote cursors/selections via TextEditorDecorationTypes, one pair
// per userId, applied across every visible editor whose document matches that
// user's current path — handles split-view panes, which Monaco's single
// content-widget model in the web client didn't need to consider. Mirrors
// CodeEditor.jsx's renderRemoteAwareness dispose-on-path-mismatch behavior.
export class DecorationStore implements vscode.Disposable {
  private readonly users = new Map<string, UserDecorations>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor() {
    this.disposables.push(vscode.window.onDidChangeVisibleTextEditors(() => this.renderAll()));
  }

  update(payload: AwarenessIncoming): void {
    let entry = this.users.get(payload.userId);
    if (!entry) {
      entry = {
        caret: this.createCaretDecoration(payload.color, payload.name),
        selection: this.createSelectionDecoration(payload.color),
        path: null,
        cursor: null,
        selectionRange: null
      };
      this.users.set(payload.userId, entry);
    }
    entry.path = payload.path;
    entry.cursor = payload.cursor;
    entry.selectionRange = payload.selection;
    this.renderUser(payload.userId);
  }

  remove(userId: string): void {
    const entry = this.users.get(userId);
    if (!entry) return;
    entry.caret.dispose();
    entry.selection.dispose();
    this.users.delete(userId);
  }

  private renderAll(): void {
    for (const userId of this.users.keys()) this.renderUser(userId);
  }

  private renderUser(userId: string): void {
    const entry = this.users.get(userId);
    if (!entry) return;
    for (const editor of vscode.window.visibleTextEditors) {
      const matches = entry.path !== null && this.pathMatchesDocument(entry.path, editor.document);
      if (!matches) {
        editor.setDecorations(entry.caret, []);
        editor.setDecorations(entry.selection, []);
        continue;
      }

      const caretRanges: vscode.Range[] = [];
      if (entry.cursor) {
        const line = Math.max(0, entry.cursor.line - 1);
        const col = Math.max(0, entry.cursor.column - 1);
        caretRanges.push(new vscode.Range(line, col, line, col + 1));
      }
      editor.setDecorations(entry.caret, caretRanges);

      const selectionRanges: vscode.Range[] = [];
      if (entry.selectionRange) {
        const s = entry.selectionRange;
        selectionRanges.push(
          new vscode.Range(
            Math.max(0, s.startLine - 1),
            Math.max(0, s.startCol - 1),
            Math.max(0, s.endLine - 1),
            Math.max(0, s.endCol - 1)
          )
        );
      }
      editor.setDecorations(entry.selection, selectionRanges);
    }
  }

  private pathMatchesDocument(path: string, document: vscode.TextDocument): boolean {
    return document.uri.scheme === CODEORBIT_SCHEME && document.uri.path.replace(/^\/+/, '') === path;
  }

  private createCaretDecoration(color: string, name: string): vscode.TextEditorDecorationType {
    return vscode.window.createTextEditorDecorationType({
      border: `1px solid ${color}`,
      borderWidth: '0 0 0 2px',
      after: {
        contentText: ` ${name} `,
        color: '#ffffff',
        backgroundColor: color,
        margin: '0 4px 0 2px',
        fontWeight: 'bold'
      }
    });
  }

  private createSelectionDecoration(color: string): vscode.TextEditorDecorationType {
    return vscode.window.createTextEditorDecorationType({
      backgroundColor: withAlpha(color, 0.25)
    });
  }

  dispose(): void {
    for (const entry of this.users.values()) {
      entry.caret.dispose();
      entry.selection.dispose();
    }
    this.users.clear();
    for (const d of this.disposables) d.dispose();
  }
}
