import { useMemo, useState } from 'react';

// Folders have no server-side existence of their own — they're derived purely
// from '/' in file paths, so an otherwise-empty folder has nothing to derive
// from. .gitkeep is the same convention git itself uses: a real, empty file
// whose only purpose is to make the folder exist. Hidden from the tree here
// (see the isLeaf branch below) so it doesn't show up as clutter.
const FOLDER_PLACEHOLDER = '.gitkeep';

// Builds a nested tree client-side from the flat path list. Recomputed only when
// `files` changes (join + file:treeChanged), never on raw doc:update keystrokes.
function buildTree(files) {
  const root = {};
  for (const { path } of files) {
    const parts = path.split('/');
    let node = root;
    parts.forEach((part, i) => {
      const isLeaf = i === parts.length - 1;
      if (isLeaf) {
        if (part !== FOLDER_PLACEHOLDER) node[part] = { __file: path };
      } else {
        node[part] ||= { __dir: true };
        node = node[part];
      }
    });
  }
  return root;
}

function sortedEntries(node) {
  return Object.entries(node)
    .filter(([key]) => key !== '__dir' && key !== '__file')
    .sort(([, a], [, b]) => {
      const aIsDir = a.__dir && !a.__file;
      const bIsDir = b.__dir && !b.__file;
      if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
      return 0;
    });
}

export default function FileTree({ files, activePath, onOpen, editable, onCreate, onCreateFolder, onRename, onDelete, onDeleteFolder, canEditPath = () => true }) {
  const tree = useMemo(() => buildTree(files), [files]);
  const [creating, setCreating] = useState(null); // null | 'file' | 'folder'
  const [newPath, setNewPath] = useState('');

  function submitCreate(e) {
    e.preventDefault();
    const path = newPath.trim().replace(/\/+$/, '');
    if (path) (creating === 'folder' ? onCreateFolder : onCreate)(path);
    setNewPath('');
    setCreating(null);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Files</h3>
        {editable && (
          <span className="flex gap-2">
            <button onClick={() => setCreating((v) => (v === 'folder' ? null : 'folder'))} title="New folder" className="text-slate-500 hover:text-white">📁+</button>
            <button onClick={() => setCreating((v) => (v === 'file' ? null : 'file'))} title="New file" className="text-slate-500 hover:text-white">＋</button>
          </span>
        )}
      </div>
      {creating && (
        <form onSubmit={submitCreate} className="border-b border-white/10 p-2">
          <input
            autoFocus value={newPath} onChange={(e) => setNewPath(e.target.value)}
            placeholder={creating === 'folder' ? 'assets/images' : 'src/index.js'}
            onBlur={() => !newPath && setCreating(null)}
            className="w-full rounded border border-white/10 bg-white/5 px-2 py-1 text-xs text-slate-200 outline-none focus:border-indigo-400"
          />
        </form>
      )}
      <div className="flex-1 overflow-y-auto p-1.5 text-sm">
        <TreeNode node={tree} depth={0} activePath={activePath} onOpen={onOpen} canEditPath={canEditPath} onRename={onRename} onDelete={onDelete} onDeleteFolder={onDeleteFolder} />
      </div>
    </div>
  );
}

function TreeNode({ node, depth, activePath, onOpen, canEditPath, onRename, onDelete, onDeleteFolder, parentPath = '' }) {
  return (
    <>
      {sortedEntries(node).map(([name, child]) => (
        <FileOrDir key={name} name={name} node={child} depth={depth} activePath={activePath} onOpen={onOpen} canEditPath={canEditPath} onRename={onRename} onDelete={onDelete} onDeleteFolder={onDeleteFolder} parentPath={parentPath} />
      ))}
    </>
  );
}

function FileOrDir({ name, node, depth, activePath, onOpen, canEditPath, onRename, onDelete, onDeleteFolder, parentPath = '' }) {
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(node.__file || '');
  const isDir = !node.__file;
  const pad = { paddingLeft: `${depth * 14 + 8}px` };
  const dirPath = parentPath ? `${parentPath}/${name}` : name;

  if (renaming) {
    return (
      <form
        style={pad}
        onSubmit={(e) => { e.preventDefault(); if (renameValue.trim() && renameValue !== node.__file) onRename(node.__file, renameValue.trim()); setRenaming(false); }}
        className="px-1 py-0.5"
      >
        <input
          autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)}
          onBlur={() => setRenaming(false)}
          className="w-full rounded border border-indigo-400 bg-white/10 px-1 py-0.5 text-xs text-slate-100 outline-none"
        />
      </form>
    );
  }

  if (isDir) {
    return (
      <div>
        <div style={pad} className="group flex items-center rounded pr-1 hover:bg-white/5">
          <button onClick={() => setOpen((v) => !v)} className="flex flex-1 items-center gap-1 py-1 text-left text-slate-300">
            <span className="text-slate-500">{open ? '▾' : '▸'}</span> {name}
          </button>
          {onDeleteFolder && (
            <button title="Delete folder" onClick={() => onDeleteFolder(dirPath)} className="ml-1 hidden text-slate-500 hover:text-rose-400 group-hover:inline">✕</button>
          )}
        </div>
        {open && (
          <TreeNode
            node={node} depth={depth + 1} activePath={activePath} onOpen={onOpen} canEditPath={canEditPath}
            onRename={onRename} onDelete={onDelete} onDeleteFolder={onDeleteFolder} parentPath={dirPath}
          />
        )}
      </div>
    );
  }

  const path = node.__file;
  const active = path === activePath;
  return (
    <div style={pad} className={`group flex items-center rounded px-1 py-1 ${active ? 'bg-indigo-500/20 text-white' : 'text-slate-300 hover:bg-white/5'}`}>
      <button onClick={() => onOpen(path)} className="flex-1 truncate text-left">{name}</button>
      {canEditPath(path) && (
        <span className="ml-1 hidden gap-1 group-hover:flex">
          <button title="Rename" onClick={() => setRenaming(true)} className="text-slate-500 hover:text-white">✎</button>
          <button title="Delete" onClick={() => onDelete(path)} className="text-slate-500 hover:text-rose-400">✕</button>
        </span>
      )}
    </div>
  );
}
