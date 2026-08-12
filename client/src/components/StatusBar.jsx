const STATUS_LABEL = {
  connecting: { text: 'Connecting…', color: 'bg-amber-400' },
  connected: { text: 'Live', color: 'bg-emerald-400' },
  reconnecting: { text: 'Reconnecting…', color: 'bg-amber-400 animate-pulse' },
  disconnected: { text: 'Disconnected', color: 'bg-rose-500' },
  error: { text: 'Connection error', color: 'bg-rose-500' }
};

export default function StatusBar({ status, lastSavedAt, docLocked, you }) {
  const s = STATUS_LABEL[status] || STATUS_LABEL.disconnected;
  return (
    <div className="flex items-center gap-4 border-t border-white/10 bg-slate-900/80 px-4 py-1.5 text-[11px] text-slate-400">
      <span className="flex items-center gap-1.5">
        <span className={`h-2 w-2 rounded-full ${s.color}`} /> {s.text}
      </span>
      <span>
        {/* Distinguish "saved to the server" from merely "synchronised between clients" (NFR-4). */}
        {lastSavedAt ? `Saved ${new Date(lastSavedAt).toLocaleTimeString()}` : 'Not yet saved to server'}
      </span>
      {docLocked && <span className="text-amber-400">🔒 Document locked by administrator</span>}
      {you && <span className="ml-auto uppercase tracking-wide">{you.role}</span>}
    </div>
  );
}
