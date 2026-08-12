// Builds a nested tree from CodeOrbit's flat {path} list — the same algorithm
// as client/src/components/FileTree.jsx's buildTree, just typed for reuse by
// both the FileSystemProvider's readDirectory/stat and the sidebar TreeDataProvider,
// so there is exactly one implementation of "how do these flat paths nest".

export interface DirNode {
  kind: 'dir';
  children: Map<string, TreeNode>;
}

export interface FileNode {
  kind: 'file';
  path: string;
}

export type TreeNode = DirNode | FileNode;

export function buildPathTree(paths: string[]): DirNode {
  const root: DirNode = { kind: 'dir', children: new Map() };
  for (const path of paths) {
    const parts = path.split('/').filter(Boolean);
    let node = root;
    parts.forEach((part, i) => {
      const isLeaf = i === parts.length - 1;
      if (isLeaf) {
        node.children.set(part, { kind: 'file', path });
        return;
      }
      let child = node.children.get(part);
      if (!child || child.kind !== 'dir') {
        child = { kind: 'dir', children: new Map() };
        node.children.set(part, child);
      }
      node = child;
    });
  }
  return root;
}

// Resolves a slash-separated relative path (empty string = root) to the
// directory node at that location, or null if it doesn't exist / isn't a dir.
export function resolveDir(root: DirNode, relativePath: string): DirNode | null {
  if (!relativePath) return root;
  let node: TreeNode = root;
  for (const part of relativePath.split('/').filter(Boolean)) {
    if (node.kind !== 'dir') return null;
    const child = node.children.get(part);
    if (!child) return null;
    node = child;
  }
  return node.kind === 'dir' ? node : null;
}

// Looks up a single file node by its full path.
export function resolveFile(root: DirNode, fullPath: string): FileNode | null {
  const parts = fullPath.split('/').filter(Boolean);
  if (parts.length === 0) return null;
  const fileName = parts[parts.length - 1];
  const dirPath = parts.slice(0, -1).join('/');
  const dir = resolveDir(root, dirPath);
  if (!dir) return null;
  const node = dir.children.get(fileName);
  return node && node.kind === 'file' ? node : null;
}

// Sorted, stable listing of a directory's immediate children — directories
// before files, then alphabetical within each group (matches FileTree.jsx's
// sortedEntries ordering).
export function listDir(dir: DirNode): Array<[string, TreeNode]> {
  return [...dir.children.entries()].sort(([nameA, a], [nameB, b]) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
    return nameA.localeCompare(nameB);
  });
}
