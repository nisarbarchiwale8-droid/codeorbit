import * as vscode from 'vscode';
import * as Y from 'yjs';
import { RoomConnection } from '../connection/roomConnection';
import { buildPathTree, resolveDir, resolveFile, listDir } from './pathTree';
import { FileTreeChangedPayload, AckResponse } from '../connection/protocolTypes';

export const CODEORBIT_SCHEME = 'codeorbit';

function pathFromUri(uri: vscode.Uri): string {
  return uri.path.replace(/^\/+/, '');
}

const FILE_ERROR_MESSAGES: Record<string, string> = {
  forbidden: 'You do not have edit rights in this room.',
  invalid_path: 'That is not a valid file path.',
  file_exists: 'A file already exists at that path.',
  file_not_found: 'That file no longer exists.',
  too_many_files: 'This room has reached its file limit.',
  cannot_delete_last_file: 'A project must have at least one file.'
};



// A virtual workspace over the room's Yjs-backed files — never touches the
// user's real disk, never conflicts with local files. Content is always read
// live from the current Yjs state (see readFile): there is no cache, so an
// already-open document's content is entirely owned by yTextDocumentBinding.ts,
// not by this provider.
export class CodeOrbitFileSystemProvider implements vscode.FileSystemProvider {
  private readonly onDidChangeFileEmitter = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  readonly onDidChangeFile = this.onDidChangeFileEmitter.event;
  private readonly joinedAtMs = Date.now();
  private readonly mtimes = new Map<string, number>();

  constructor(private readonly roomConnection: RoomConnection) {
    roomConnection.onFileTreeChanged((payload) => this.handleTreeChanged(payload));
    roomConnection.onStateChanged((state) => {
      // Room-level flags (docLocked, breakout) can flip who may edit a file
      // without that file itself changing — re-stat every known file so VS
      // Code re-evaluates read-only status live rather than only on next open.
      if (!state) return;
      const events = state.files.map((f) => ({
        type: vscode.FileChangeType.Changed,
        uri: this.uriFor(state.roomId, f.path)
      }));
      if (events.length > 0) this.onDidChangeFileEmitter.fire(events);
    });
  }

  uriFor(roomId: string, path: string): vscode.Uri {
    return vscode.Uri.parse(`${CODEORBIT_SCHEME}://${roomId}/${path}`);
  }

  watch(): vscode.Disposable {
    // No per-URI cache to invalidate (see class doc) — onDidChangeFile fires
    // globally for structural changes regardless of what's individually watched.
    return new vscode.Disposable(() => {});
  }

  stat(uri: vscode.Uri): vscode.FileStat {
    const path = pathFromUri(uri);
    const state = this.roomConnection.getState();
    if (!state) throw vscode.FileSystemError.Unavailable('Not connected to a CodeOrbit room.');

    if (path === '') {
      return { type: vscode.FileType.Directory, ctime: this.joinedAtMs, mtime: this.joinedAtMs, size: 0 };
    }

    const tree = buildPathTree(state.files.map((f) => f.path));
    const dir = resolveDir(tree, path);
    if (dir) {
      return { type: vscode.FileType.Directory, ctime: this.joinedAtMs, mtime: this.mtimes.get(path) ?? this.joinedAtMs, size: 0 };
    }
    const file = resolveFile(tree, path);
    if (!file) throw vscode.FileSystemError.FileNotFound(uri);

    const ytext = this.roomConnection.doc?.getMap('files').get(path) as Y.Text | undefined;
    const size = ytext ? Buffer.byteLength(ytext.toString(), 'utf8') : 0;
    const editable = this.roomConnection.canEditPath(path);
    return {
      type: vscode.FileType.File,
      ctime: this.joinedAtMs,
      mtime: this.mtimes.get(path) ?? this.joinedAtMs,
      size,
      permissions: editable ? undefined : vscode.FilePermission.Readonly
    };
  }

  readDirectory(uri: vscode.Uri): [string, vscode.FileType][] {
    const path = pathFromUri(uri);
    const state = this.roomConnection.getState();
    if (!state) return [];
    const tree = buildPathTree(state.files.map((f) => f.path));
    const dir = resolveDir(tree, path);
    if (!dir) throw vscode.FileSystemError.FileNotFound(uri);
    return listDir(dir).map(([name, node]) => [name, node.kind === 'dir' ? vscode.FileType.Directory : vscode.FileType.File]);
  }

  createDirectory(): void {
    // Directories are implicit (derived from '/' in paths) — there is no
    // server-side concept of an empty directory, matching the web client's
    // own limitation. A no-op here is correct, not a missing feature.
  }

  readFile(uri: vscode.Uri): Uint8Array {
    const path = pathFromUri(uri);
    const doc = this.roomConnection.doc;
    if (!doc) throw vscode.FileSystemError.Unavailable('Not connected to a CodeOrbit room.');
    const ytext = doc.getMap('files').get(path) as Y.Text | undefined;
    if (!ytext) throw vscode.FileSystemError.FileNotFound(uri);
    return Buffer.from(ytext.toString(), 'utf8');
  }

  async writeFile(uri: vscode.Uri, _content: Uint8Array, options: { create: boolean; overwrite: boolean }): Promise<void> {
    const path = pathFromUri(uri);
    const doc = this.roomConnection.doc;
    if (!doc) throw vscode.FileSystemError.Unavailable('Not connected to a CodeOrbit room.');
    const exists = doc.getMap('files').has(path);

    if (!exists) {
      if (!options.create) throw vscode.FileSystemError.FileNotFound(uri);
      const res = await this.emitAck('file:create', { path });
      if (!res.ok) throw this.toFileSystemError(uri, res.error);
      return;
    }
    // Content is deliberately ignored for an already-open file — the Yjs
    // binding is the sole source of truth, already fully synced live. This
    // call exists only so Ctrl+S clears VS Code's dirty flag (see
    // yTextDocumentBinding.ts's debounced-save mitigation).
  }

  async rename(oldUri: vscode.Uri, newUri: vscode.Uri): Promise<void> {
    const oldPath = pathFromUri(oldUri);
    const newPath = pathFromUri(newUri);
    const res = await this.emitAck('file:rename', { oldPath, newPath });
    if (!res.ok) throw this.toFileSystemError(newUri, res.error);
  }

  // A directory has no existence of its own to delete (see the class doc) —
  // deleting one means deleting every file whose path falls under it. VS
  // Code's own Explorer calls this with { recursive: true } when the target
  // is a folder, which is how a real folder-delete reaches here too, not just
  // codeorbit.deleteFolder.
  async delete(uri: vscode.Uri, options: { recursive: boolean }): Promise<void> {
    const path = pathFromUri(uri);
    const state = this.roomConnection.getState();
    if (options.recursive && state) {
      const tree = buildPathTree(state.files.map((f) => f.path));
      if (resolveDir(tree, path)) {
        const paths = state.files.map((f) => f.path).filter((p) => p === path || p.startsWith(`${path}/`));
        for (const filePath of paths) {
          const res = await this.emitAck('file:delete', { path: filePath });
          if (!res.ok) throw this.toFileSystemError(uri, res.error);
        }
        return;
      }
    }
    const res = await this.emitAck('file:delete', { path });
    if (!res.ok) throw this.toFileSystemError(uri, res.error);
  }

  private emitAck(event: string, payload: Record<string, unknown>): Promise<AckResponse> {
    return new Promise((resolve) => {
      this.roomConnection.emit(event, payload, resolve);
    });
  }

  private toFileSystemError(uri: vscode.Uri, code?: string): vscode.FileSystemError {
    const message = FILE_ERROR_MESSAGES[code ?? ''] ?? 'CodeOrbit rejected this file operation.';
    if (code === 'forbidden') return vscode.FileSystemError.NoPermissions(message);
    if (code === 'file_not_found') return vscode.FileSystemError.FileNotFound(uri);
    if (code === 'file_exists') return vscode.FileSystemError.FileExists(uri);
    return vscode.FileSystemError.Unavailable(message);
  }

  private handleTreeChanged(payload: FileTreeChangedPayload): void {
    const state = this.roomConnection.getState();
    if (!state) return;
    const events: vscode.FileChangeEvent[] = [];
    if (payload.action === 'create') {
      events.push({ type: vscode.FileChangeType.Created, uri: this.uriFor(state.roomId, payload.path) });
    } else if (payload.action === 'delete') {
      events.push({ type: vscode.FileChangeType.Deleted, uri: this.uriFor(state.roomId, payload.path) });
    } else {
      events.push({ type: vscode.FileChangeType.Deleted, uri: this.uriFor(state.roomId, payload.oldPath!) });
      events.push({ type: vscode.FileChangeType.Created, uri: this.uriFor(state.roomId, payload.path) });
    }
    this.mtimes.set(payload.path, Date.now());
    const parent = payload.path.includes('/') ? payload.path.slice(0, payload.path.lastIndexOf('/')) : '';
    events.push({ type: vscode.FileChangeType.Changed, uri: this.uriFor(state.roomId, parent) });
    this.onDidChangeFileEmitter.fire(events);
  }
}
