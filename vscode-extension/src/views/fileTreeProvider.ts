import * as vscode from 'vscode';
import { RoomConnection } from '../connection/roomConnection';
import { buildPathTree, resolveDir, listDir } from '../filesystem/pathTree';
import { CODEORBIT_SCHEME } from '../filesystem/codeOrbitFileSystemProvider';

export type FileTreeElement =
  | { kind: 'dir'; relativePath: string; name: string }
  | { kind: 'file'; path: string; name: string };

// Sourced from the same pathTree.ts nesting logic the FileSystemProvider's
// readDirectory uses — one shared implementation of "how flat paths nest",
// not duplicated. New/Rename/Delete commands route through
// vscode.workspace.fs.* against codeorbit:// URIs (commands/index.ts) rather
// than emitting file:* socket events directly, so there is exactly one code
// path that mutates room files.
export class FileTreeProvider implements vscode.TreeDataProvider<FileTreeElement> {
  private readonly onDidChangeTreeDataEmitter = new vscode.EventEmitter<FileTreeElement | undefined | void>();
  readonly onDidChangeTreeData = this.onDidChangeTreeDataEmitter.event;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly roomConnection: RoomConnection) {
    this.disposables.push(
      roomConnection.onStateChanged(() => this.onDidChangeTreeDataEmitter.fire()),
      roomConnection.onFileTreeChanged(() => this.onDidChangeTreeDataEmitter.fire())
    );
  }

  getTreeItem(element: FileTreeElement): vscode.TreeItem {
    if (element.kind === 'dir') {
      const item = new vscode.TreeItem(element.name, vscode.TreeItemCollapsibleState.Collapsed);
      item.contextValue = 'directory';
      return item;
    }
    const state = this.roomConnection.getState();
    const item = new vscode.TreeItem(element.name, vscode.TreeItemCollapsibleState.None);
    item.contextValue = 'file';
    if (state) {
      const uri = vscode.Uri.parse(`${CODEORBIT_SCHEME}://${state.roomId}/${element.path}`);
      item.resourceUri = uri;
      item.command = { command: 'vscode.open', title: 'Open', arguments: [uri] };
    }
    return item;
  }

  getChildren(element?: FileTreeElement): FileTreeElement[] {
    const state = this.roomConnection.getState();
    if (!state) return [];
    const tree = buildPathTree(state.files.map((f) => f.path));
    const relativePath = element?.kind === 'dir' ? element.relativePath : '';
    const dir = resolveDir(tree, relativePath);
    if (!dir) return [];
    // .gitkeep is plumbing that makes an otherwise-empty folder exist (see
    // codeorbit.newFolder) — hidden here the same way FileTree.jsx hides it,
    // so an empty folder just looks like an empty, expandable folder.
    return listDir(dir)
      .filter(([name]) => name !== '.gitkeep')
      .map(([name, node]) =>
        node.kind === 'dir'
          ? { kind: 'dir' as const, relativePath: relativePath ? `${relativePath}/${name}` : name, name }
          : { kind: 'file' as const, path: node.path, name }
      );
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
