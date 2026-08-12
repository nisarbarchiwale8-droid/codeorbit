// Local-only tab strip — which files are "open" is a per-client UI convenience,
// not shared/CRDT state. Closing a tab never deletes the file.
export default function FileTabs({ openPaths, activePath, onSelect, onClose }) {
  if (openPaths.length === 0) return null;
  return (
    <div className="flex items-center overflow-x-auto border-b border-white/10 bg-slate-900/60">
      {openPaths.map((path) => {
        const active = path === activePath;
        const name = path.split('/').pop();
        return (
          <div
            key={path}
            onClick={() => onSelect(path)}
            className={`group flex shrink-0 cursor-pointer items-center gap-2 border-r border-white/10 px-3 py-1.5 text-xs ${
              active ? 'bg-slate-950 text-white' : 'text-slate-400 hover:bg-white/5'
            }`}
          >
            <span className="max-w-[160px] truncate">{name}</span>
            <button
              onClick={(e) => { e.stopPropagation(); onClose(path); }}
              className="text-slate-500 opacity-0 group-hover:opacity-100 hover:text-white"
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
}
