import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { simpleDiff } from '../lib/simpleDiff.js';

// Replaces the old one-shot complete/explain/diagnose flow: a persistent,
// shared chat where the AI can read and rewrite the whole project via tool
// calls. Whether its edits land immediately or need an editor to accept them
// is an admin-toggleable per-room setting (aiPolicy.autoApply) — either way,
// applying an edit always goes through the same server-side canEdit gate as a
// human edit (see gateway.js), never bypassing it.
export default function ChatPanel({ emit, on, roomId, myUserId, editable, aiEnabled, editorApiRef }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const historyLoadedRef = useRef(false);
  const liveBufferRef = useRef([]);
  const scrollRef = useRef(null);

  useEffect(() => {
    const offMessage = on('ai:chat:message', (msg) => {
      const normalized = { ...msg, applied: msg.autoApplied ? true : (msg.applied ?? null) };
      if (!historyLoadedRef.current) { liveBufferRef.current.push(normalized); return; }
      setMessages((prev) => [...prev, normalized]);
    });
    const offResolved = on('ai:chat:resolved', ({ messageId, applied }) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, applied } : m)));
    });

    let cancelled = false;
    api.getChatHistory(roomId).then((d) => {
      if (cancelled) return;
      historyLoadedRef.current = true;
      setMessages([...d.messages, ...liveBufferRef.current]);
      liveBufferRef.current = [];
    }).catch(() => { historyLoadedRef.current = true; });

    return () => { cancelled = true; offMessage(); offResolved(); };
  }, [on, roomId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  function send(text) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    setError('');
    emit('ai:chat', { message: trimmed }, (res) => {
      setBusy(false);
      if (res?.error) {
        setError(
          res.error === 'ai_not_permitted' ? 'The administrator has disabled AI assistance for this room, or restricted it to specific participants.' :
          res.error === 'rate_limited' ? 'Too many AI requests — wait a moment and try again.' :
          res.error === 'not_configured' ? 'The AI Copilot is not configured on this server.' :
          res.message || 'The AI request failed.'
        );
      }
    });
  }

  function onSubmit(e) {
    e.preventDefault();
    send(input);
    setInput('');
  }

  function quickAction(kind) {
    const api2 = editorApiRef.current;
    if (kind === 'explain') {
      const selection = api2 && !api2.editor.getSelection()?.isEmpty()
        ? api2.editor.getModel().getValueInRange(api2.editor.getSelection())
        : '';
      setInput(selection ? `Explain this code:\n\n${selection}` : 'Explain what the current file does.');
    } else if (kind === 'diagnose') {
      setInput('Diagnose this error: ');
    }
  }

  function accept(messageId) {
    emit('ai:chat:apply', { messageId }, (res) => { if (!res?.ok) setError(res?.message || 'Could not apply this change.'); });
  }

  function reject(messageId) {
    emit('ai:chat:reject', { messageId });
  }

  if (!aiEnabled) {
    return (
      <div className="border-t border-white/10 p-3 text-xs text-slate-500">
        AI Copilot has been disabled for this room by the administrator.
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-white/10">
      <div className="flex items-center justify-between px-3 py-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">AI Copilot</h3>
        <div className="flex gap-1">
          <button onClick={() => quickAction('explain')} className="rounded bg-white/5 px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-white/10">Explain</button>
          <button onClick={() => quickAction('diagnose')} className="rounded bg-white/5 px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-white/10">Diagnose</button>
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-2">
        {messages.length === 0 && (
          <p className="text-xs text-slate-500">Ask the AI to explain, rewrite, or build anything in this project.</p>
        )}
        {messages.map((m, i) => <ChatMessage key={m.id || i} message={m} onAccept={accept} onReject={reject} editable={editable} />)}
      </div>

      {error && <p className="px-3 pb-1 text-xs text-rose-400">{error}</p>}

      <form onSubmit={onSubmit} className="flex gap-2 border-t border-white/10 p-2">
        <input
          value={input} onChange={(e) => setInput(e.target.value)}
          placeholder="Ask the AI to do anything…" disabled={busy}
          className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-400"
        />
        <button
          type="submit" disabled={busy || !input.trim()}
          className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium hover:bg-indigo-400 disabled:opacity-50"
        >
          {busy ? '…' : 'Send'}
        </button>
      </form>
    </div>
  );
}

function ChatMessage({ message, onAccept, onReject, editable }) {
  const isUser = message.role === 'user';
  return (
    <div className={`rounded-lg px-3 py-2 text-xs ${isUser ? 'bg-white/5' : 'bg-indigo-500/10'}`}>
      <div className="mb-1 font-medium text-slate-300">{isUser ? message.userName : 'AI Copilot'}</div>
      <p className="whitespace-pre-wrap text-slate-200">{message.message}</p>

      {message.fileEdits && message.fileEdits.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {message.fileEdits.map((edit) => <FileEditPreview key={edit.path} edit={edit} />)}
          {message.applied === null && (
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => onAccept(message.id)} disabled={!editable}
                title={!editable ? 'You need edit rights to apply changes' : ''}
                className="flex-1 rounded-md bg-emerald-500 py-1 text-[11px] font-medium text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Accept all
              </button>
              <button onClick={() => onReject(message.id)} className="flex-1 rounded-md bg-white/10 py-1 text-[11px] font-medium hover:bg-white/20">
                Reject
              </button>
            </div>
          )}
          {message.applied === true && <p className="pt-0.5 text-[11px] text-emerald-400">Applied to the project.</p>}
          {message.applied === false && <p className="pt-0.5 text-[11px] text-slate-500">Rejected.</p>}
        </div>
      )}
    </div>
  );
}

function FileEditPreview({ edit }) {
  const [open, setOpen] = useState(false);
  const label = edit.op === 'delete' ? 'Deleted' : edit.before === null ? 'Created' : 'Updated';
  const { removed, added } = edit.op === 'delete' ? { removed: [], added: [] } : simpleDiff(edit.before, edit.after);
  return (
    <div className="rounded border border-white/10 bg-slate-950/60">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between px-2 py-1 text-left text-[11px]">
        <span><span className="text-slate-500">{label}</span> {edit.path}</span>
        <span className="text-slate-500">{open ? '▾' : '▸'}</span>
      </button>
      {open && edit.op !== 'delete' && (
        <pre className="max-h-40 overflow-auto border-t border-white/10 p-2 text-[10px] leading-relaxed">
          {removed.map((l, i) => <div key={`r${i}`} className="text-rose-400">- {l}</div>)}
          {added.map((l, i) => <div key={`a${i}`} className="text-emerald-400">+ {l}</div>)}
          {removed.length === 0 && added.length === 0 && <div className="text-slate-500">(no visible change)</div>}
        </pre>
      )}
    </div>
  );
}
