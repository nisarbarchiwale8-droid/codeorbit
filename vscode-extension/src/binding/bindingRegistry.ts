import * as vscode from 'vscode';
import * as Y from 'yjs';
import { RoomConnection } from '../connection/roomConnection';
import { YTextDocumentBinding } from './yTextDocumentBinding';
import { CODEORBIT_SCHEME } from '../filesystem/codeOrbitFileSystemProvider';

function pathFromUri(uri: vscode.Uri): string {
  return uri.path.replace(/^\/+/, '');
}

// Owns the set of active YTextDocumentBindings, one per currently-open
// codeorbit:// TextDocument, created on open and disposed on close/delete/rename.
export class BindingRegistry implements vscode.Disposable {
  private readonly bindings = new Map<string, YTextDocumentBinding>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly roomConnection: RoomConnection,
    private readonly output: vscode.OutputChannel
  ) {
    this.disposables.push(
      vscode.workspace.onDidOpenTextDocument((doc) => this.tryBind(doc)),
      vscode.workspace.onDidCloseTextDocument((doc) => this.unbind(doc)),
      roomConnection.onFileTreeChanged((payload) => {
        if (payload.action === 'delete') this.unbindPath(payload.path);
        if (payload.action === 'rename' && payload.oldPath) this.unbindPath(payload.oldPath);
      })
    );
    // Any codeorbit:// documents already open when the room connects (e.g. a
    // reconnect after a brief disconnect) need bindings re-established too.
    for (const doc of vscode.workspace.textDocuments) this.tryBind(doc);
  }

  private tryBind(document: vscode.TextDocument): void {
    if (document.uri.scheme !== CODEORBIT_SCHEME) return;
    const key = document.uri.toString();
    if (this.bindings.has(key)) return;
    const doc = this.roomConnection.doc;
    if (!doc) return;
    const path = pathFromUri(document.uri);
    const ytext = doc.getMap('files').get(path) as Y.Text | undefined;
    if (!ytext) return;
    this.bindings.set(key, new YTextDocumentBinding(document, ytext, this.output));
  }

  private unbind(document: vscode.TextDocument): void {
    const key = document.uri.toString();
    const binding = this.bindings.get(key);
    if (binding) {
      binding.dispose();
      this.bindings.delete(key);
    }
  }

  private unbindPath(path: string): void {
    const roomId = this.roomConnection.getState()?.roomId;
    if (!roomId) return;
    const key = vscode.Uri.parse(`${CODEORBIT_SCHEME}://${roomId}/${path}`).toString();
    const binding = this.bindings.get(key);
    if (binding) {
      binding.dispose();
      this.bindings.delete(key);
    }
  }

  dispose(): void {
    for (const binding of this.bindings.values()) binding.dispose();
    this.bindings.clear();
    for (const d of this.disposables) d.dispose();
  }
}
