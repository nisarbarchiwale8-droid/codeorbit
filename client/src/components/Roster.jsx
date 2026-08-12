const ROLE_LABEL = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer' };

export default function Roster({ roster, you, myUserId, onSetRole, onRemove, spotlightUserId, onSetSpotlight }) {
  const isAdmin = you?.role === 'admin';
  return (
    <div className="flex flex-col gap-1 overflow-y-auto p-3">
      {roster.map((p) => (
        <div key={p.userId} className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5 ${p.userId === spotlightUserId ? 'bg-indigo-500/10' : ''}`}>
          <span className="relative h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }}>
            {p.inVoice && (
              <span className={`absolute -inset-1 rounded-full ${p.speaking ? 'animate-ping bg-emerald-400/60' : ''}`} />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 truncate text-sm text-slate-200">
              <span className="truncate">{p.name}{p.userId === myUserId ? ' (you)' : ''}</span>
              {p.forceMuted && <span title="Muted by administrator">🔇</span>}
              {p.selfMuted && !p.forceMuted && <span title="Self-muted">🔈</span>}
              {p.voiceRevoked && <span title="Speaking rights revoked">🚫</span>}
              {p.userId === spotlightUserId && <span title="Spotlighted">👁</span>}
            </div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">{ROLE_LABEL[p.role]}</div>
          </div>

          {isAdmin && p.userId !== myUserId && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                title={p.userId === spotlightUserId ? 'Stop spotlighting' : 'Spotlight this participant'}
                onClick={() => onSetSpotlight(p.userId, p.userId !== spotlightUserId)}
                className={`rounded px-1.5 py-0.5 text-xs ${p.userId === spotlightUserId ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:bg-indigo-500/10 hover:text-indigo-300'}`}
              >👁</button>
              <select
                value={p.role}
                onChange={(e) => onSetRole(p.userId, e.target.value)}
                className="rounded border border-white/10 bg-slate-800 px-1 py-0.5 text-[11px] text-slate-300"
              >
                <option value="admin">Admin</option>
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
              <button
                title="Remove from room" onClick={() => onRemove(p.userId)}
                className="rounded px-1.5 py-0.5 text-xs text-rose-400 hover:bg-rose-500/10"
              >✕</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
