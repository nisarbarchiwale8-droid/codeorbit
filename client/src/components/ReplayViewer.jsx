import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { api } from '../lib/api.js';
import { inferLanguageFromPath } from '../lib/language.js';

// Read-only "time machine" for a room's history — deliberately a plain
// @monaco-editor/react <Editor value={...} readOnly> rather than wired through
// y-monaco/MonacoBinding. No live CRDT here by construction; this only ever
// shows a past snapshot, never something a user could accidentally edit.
export default function ReplayViewer({ roomId }) {
  const [timeline, setTimeline] = useState(null);
  const [scrubAt, setScrubAt] = useState(null);
  const [reconstructed, setReconstructed] = useState(null);
  const [selectedPath, setSelectedPath] = useState(null);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    api.getReplayTimeline(roomId).then((d) => {
      setTimeline(d.entries);
      const now = Date.now();
      setScrubAt(now);
    }).catch(() => {});
  }, [roomId]);

  useEffect(() => {
    if (scrubAt == null) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setLoading(true);
      api.getReplayAt(roomId, scrubAt).then((d) => {
        setReconstructed(d);
        setSelectedPath((prev) => (prev && d.files.some((f) => f.path === prev)) ? prev : d.files[0]?.path || null);
      }).finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(debounceRef.current);
  }, [roomId, scrubAt]);

  if (!timeline) return <p className="text-xs text-slate-500">Loading history…</p>;
  if (timeline.length === 0) return <p className="text-xs text-slate-500">No history recorded yet.</p>;

  const earliest = timeline[0].at;
  const now = Date.now();
  const selectedFile = reconstructed?.files.find((f) => f.path === selectedPath);

  return (
    <div className="flex flex-col gap-2 text-xs">
      <p className="text-[11px] text-slate-500">History available from {new Date(earliest).toLocaleString()}.</p>

      <input
        type="range" min={earliest} max={now} value={scrubAt ?? now}
        onChange={(e) => setScrubAt(Number(e.target.value))}
        className="w-full accent-indigo-400"
      />
      <div className="flex items-center justify-between text-slate-400">
        <span>{new Date(scrubAt ?? now).toLocaleString()}</span>
        <button onClick={() => setScrubAt(now)} className="text-indigo-300 hover:text-indigo-200">Jump to now</button>
      </div>

      {reconstructed && (
        <p className="text-slate-500">
          {reconstructed.entryCount} edit{reconstructed.entryCount === 1 ? '' : 's'} up to this point
          {loading && ' — loading…'}
        </p>
      )}

      {reconstructed && (
        <div className="flex gap-1 overflow-x-auto">
          {reconstructed.files.map((f) => (
            <button
              key={f.path} onClick={() => setSelectedPath(f.path)}
              className={`shrink-0 rounded px-2 py-1 ${f.path === selectedPath ? 'bg-indigo-500 text-white' : 'bg-white/5 text-slate-400 hover:bg-white/10'}`}
            >
              {f.path}
            </button>
          ))}
        </div>
      )}

      <div className="h-64 overflow-hidden rounded-lg border border-white/10">
        <Editor
          height="100%" theme="vs-dark"
          language={selectedPath ? inferLanguageFromPath(selectedPath) : 'plaintext'}
          value={selectedFile?.content ?? ''}
          options={{ readOnly: true, minimap: { enabled: false }, fontSize: 12, scrollBeyondLastLine: false }}
        />
      </div>
    </div>
  );
}
