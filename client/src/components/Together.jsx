import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { Inline } from './RichText.jsx';

// Opens (or reopens) a CodeOrbit room for this lesson: the notes, voice and the room's AI. Friends join with the code.
export function StudyTogetherButton({ code, n, u, className = '' }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function open() {
    setBusy(true); setError('');
    try {
      const r = await api.studyRoom({ code, n, u });
      navigate(`/room/${r.roomId}`);
    } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <span className={className}>
      <button onClick={open} disabled={busy} className="rounded-xl bg-emerald-500/20 px-3 py-1.5 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-40">
        {busy ? 'Opening…' : '👥 Study with friends'}
      </button>
      {error && <span className="ml-2 text-xs text-rose-300">{error}</span>}
    </span>
  );
}

function when(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString();
}

// Doubts students ask each other about one lesson. Anyone can answer and upvote; a teacher marks the right answer.
export function Discussion({ code, n, u }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [replies, setReplies] = useState({});
  const [busy, setBusy] = useState('');

  const load = useCallback(() => api.forumList(code, n, u).then(setData).catch((e) => setError(e.message)), [code, n, u]);
  useEffect(() => { load(); }, [load]);

  const replace = (post) => setData((d) => ({ ...d, posts: d.posts.map((p) => (p.id === post.id ? post : p)) }));
  async function run(key, fn) {
    setBusy(key); setError('');
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(''); }
  }

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-white">Discussion</h3>
        <StudyTogetherButton code={code} n={n} u={u} />
      </div>
      <p className="mt-1 text-xs text-slate-400">Ask your classmates. Answers marked ✓ were checked by a teacher; everything else is students helping students.</p>

      <div className="mt-3 flex gap-2">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Ask a doubt about this lesson…"
          className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-indigo-400" />
        <button disabled={busy === 'post' || text.trim().length < 8}
          onClick={() => run('post', async () => { const r = await api.forumPost(code, n, u, text); setData((d) => ({ ...d, posts: [r.post, ...d.posts] })); setText(''); })}
          className="self-end rounded-lg bg-indigo-500 px-3 py-2 text-sm font-medium hover:bg-indigo-400 disabled:opacity-40">Post</button>
      </div>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}

      {!data ? <p className="mt-4 animate-pulse text-sm text-slate-500">Loading…</p> : data.posts.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No questions yet — be the first to ask.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {data.posts.map((p) => (
            <li key={p.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="text-[11px] text-slate-500">{p.userName} · {when(p.createdAt)}</div>
              <p className="mt-1 whitespace-pre-line text-sm text-white">{p.text}</p>
              {p.mine && <button onClick={() => run(`del-${p.id}`, async () => { await api.forumDelete(p.id); setData((d) => ({ ...d, posts: d.posts.filter((x) => x.id !== p.id) })); })} className="mt-1 text-[11px] text-slate-500 hover:text-rose-300">Delete</button>}
              <ul className="mt-3 space-y-2 border-l border-white/10 pl-3">
                {p.answers.map((a) => (
                  <li key={a.id} className={`rounded-lg px-3 py-2 ${a.accepted ? 'bg-emerald-500/10 ring-1 ring-emerald-400/40' : 'bg-black/20'}`}>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{a.userName} · {when(a.createdAt)}</span>
                      {a.accepted && <span className="text-emerald-300">✓ marked correct{a.acceptedBy ? ` by ${a.acceptedBy}` : ''}</span>}
                    </div>
                    <p className="mt-0.5 whitespace-pre-line text-sm text-slate-200"><Inline text={a.text} /></p>
                    <div className="mt-1 flex gap-3 text-[11px]">
                      {!a.mine && <button onClick={() => run(`v-${a.id}`, async () => replace((await api.forumVote(p.id, a.id)).post))} className={a.voted ? 'text-indigo-300' : 'text-slate-400 hover:text-white'}>▲ {a.votes}</button>}
                      {a.mine && <span className="text-slate-500">▲ {a.votes}</span>}
                      {data.canAccept && <button onClick={() => run(`a-${a.id}`, async () => replace((await api.forumAccept(p.id, a.id)).post))} className="text-emerald-300 hover:text-emerald-200">{a.accepted ? 'Unmark' : '✓ Mark correct'}</button>}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <input value={replies[p.id] || ''} onChange={(e) => setReplies({ ...replies, [p.id]: e.target.value })} placeholder="Write an answer…"
                  className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm placeholder-slate-500 outline-none focus:border-indigo-400" />
                <button disabled={!replies[p.id]?.trim() || busy === `r-${p.id}`}
                  onClick={() => run(`r-${p.id}`, async () => { replace((await api.forumAnswer(p.id, replies[p.id])).post); setReplies({ ...replies, [p.id]: '' }); })}
                  className="rounded-lg bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20 disabled:opacity-40">Answer</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
