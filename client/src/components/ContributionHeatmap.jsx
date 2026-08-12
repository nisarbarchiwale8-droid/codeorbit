// Presentational: pivots the flat {userId, path, added, removed} rows from the
// server into a per-file view — one horizontal stacked bar per file, segments
// sized by each contributor's added-character volume. Deliberately aggregate
// volume, not exact character positions (see server/src/realtime/state.js's
// withTouchedPaths) — still gives an accurate "who contributed how much" signal.
const AI_COPILOT = { name: 'AI Copilot', color: '#a78bfa' };

export default function ContributionHeatmap({ contributions, roster }) {
  if (!contributions || contributions.length === 0) {
    return <p className="text-xs text-slate-500">No edits recorded yet.</p>;
  }

  const identity = (userId) => {
    if (userId === 'ai-copilot') return AI_COPILOT;
    const r = roster?.find((p) => p.userId === userId);
    return r ? { name: r.name, color: r.color } : { name: userId, color: '#64748b' };
  };

  const byPath = new Map();
  for (const row of contributions) {
    if (!byPath.has(row.path)) byPath.set(row.path, []);
    byPath.get(row.path).push(row);
  }

  return (
    <div className="space-y-3">
      {[...byPath.entries()].map(([path, rows]) => {
        const total = rows.reduce((n, r) => n + r.added, 0) || 1;
        return (
          <div key={path}>
            <div className="mb-1 truncate text-[11px] text-slate-400" title={path}>{path}</div>
            <div className="flex h-3 overflow-hidden rounded-full bg-white/5">
              {rows.map((r) => {
                const { name, color } = identity(r.userId);
                const pct = (r.added / total) * 100;
                return (
                  <div
                    key={r.userId}
                    title={`${name}: +${r.added} / -${r.removed}`}
                    style={{ width: `${pct}%`, backgroundColor: color }}
                    className="h-full first:rounded-l-full last:rounded-r-full"
                  />
                );
              })}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
              {rows.map((r) => {
                const { name, color } = identity(r.userId);
                return (
                  <span key={r.userId} className="flex items-center gap-1 text-[10px] text-slate-500">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                    {name} <span className="text-emerald-400">+{r.added}</span>
                    {r.removed > 0 && <span className="text-rose-400">-{r.removed}</span>}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
