import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';

const LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'c', 'cpp', 'csharp', 'go', 'rust', 'php', 'ruby', 'html', 'css', 'sql', 'markdown'];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('javascript');
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.listRooms().then((d) => setRooms(d.rooms)).catch(() => {}); }, []);

  async function createRoom(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { room } = await api.createRoom({ title: title || 'Untitled room', language });
      navigate(`/room/${room.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { room } = await api.roomByCode(joinCode.trim());
      navigate(`/room/${room.id}`);
    } catch (err) {
      setError(
        err.code === 'room_not_found' ? 'No room found with that code.' :
        err.code === 'room_full' ? 'That room is full.' :
        err.code === 'removed_from_room' ? 'You were removed from this room by its administrator.' :
        err.message
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-2 font-semibold">
          <span className="inline-block h-5 w-5 rounded-full bg-gradient-to-br from-fuchsia-400 to-indigo-400" />
          CodeOrbit
        </div>
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: user?.color }} />
            {user?.name}
          </span>
          <button onClick={logout} className="rounded-lg px-3 py-1.5 hover:bg-white/5 hover:text-white">Log out</button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <button
            onClick={() => navigate('/path')}
            className="flex w-full items-center justify-between rounded-2xl border border-indigo-400/30 bg-gradient-to-r from-indigo-500/15 to-fuchsia-500/10 p-6 text-left hover:border-indigo-300/50"
          >
            <div>
              <div className="text-lg font-semibold text-white">📘 My Study Path</div>
              <p className="mt-1 text-sm text-slate-300">
                Your VTU syllabus from semester 1 to 8, taught step by step — easy lessons, quizzes and graded coding practice.
              </p>
            </div>
            <span className="ml-4 shrink-0 text-sm text-indigo-200">Open →</span>
          </button>
          <button
            onClick={() => navigate('/career')}
            className="flex w-full items-center justify-between rounded-2xl border border-emerald-400/30 bg-gradient-to-r from-emerald-500/15 to-cyan-500/10 p-6 text-left hover:border-emerald-300/50"
          >
            <div>
              <div className="text-lg font-semibold text-white">🧭 Career guide</div>
              <p className="mt-1 text-sm text-slate-300">
                Find a track that fits you, see which VTU electives match it, and track the skills you still need.
              </p>
            </div>
            <span className="ml-4 shrink-0 text-sm text-emerald-200">Open →</span>
          </button>
          <button
            onClick={() => navigate('/learn')}
            className="flex w-full items-center justify-between rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 to-rose-500/10 p-6 text-left hover:border-amber-300/50"
          >
            <div>
              <div className="text-lg font-semibold text-white">🎯 Practice</div>
              <p className="mt-1 text-sm text-slate-300">
                Mock tests, revision cards, lab programs, viva and long-answer practice.
              </p>
            </div>
            <span className="ml-4 shrink-0 text-sm text-amber-200">Open →</span>
          </button>
          <button
            onClick={() => navigate('/placement')}
            className="flex w-full items-center justify-between rounded-2xl border border-sky-400/30 bg-gradient-to-r from-sky-500/15 to-indigo-500/10 p-6 text-left hover:border-sky-300/50"
          >
            <div>
              <div className="text-lg font-semibold text-white">🎓 Placement</div>
              <p className="mt-1 text-sm text-slate-300">
                Aptitude, DSA sheet, mock coding rounds, AI mock interviews and your public portfolio.
              </p>
            </div>
            <span className="ml-4 shrink-0 text-sm text-sky-200">Open →</span>
          </button>
        </div>
        <div className="-mt-3 mb-6 text-right">
          <button onClick={() => navigate('/classes')} className="text-sm text-slate-400 hover:text-white">👩‍🏫 Classes — join your teacher's class, or create one →</button>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-lg font-semibold text-white">Create a room</h2>
            <p className="mt-1 text-sm text-slate-400">You become the administrator.</p>
            <form onSubmit={createRoom} className="mt-4 space-y-3">
              <input
                value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Room title"
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm placeholder-slate-500 outline-none focus:border-indigo-400"
              />
              <select
                value={language} onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-indigo-400"
              >
                {LANGUAGES.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <button disabled={busy} className="w-full rounded-lg bg-indigo-500 py-2.5 text-sm font-medium hover:bg-indigo-400 disabled:opacity-50">
                Create room
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-lg font-semibold text-white">Join a room</h2>
            <p className="mt-1 text-sm text-slate-400">Enter the code shared by the administrator.</p>
            <form onSubmit={joinRoom} className="mt-4 space-y-3">
              <input
                value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ABC-DEF-GH2" className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm font-mono tracking-wider placeholder-slate-600 outline-none focus:border-indigo-400"
              />
              <button disabled={busy || !joinCode} className="w-full rounded-lg bg-white/10 py-2.5 text-sm font-medium hover:bg-white/20 disabled:opacity-50">
                Join room
              </button>
            </form>
          </section>
        </div>

        {error && <p className="mt-4 text-sm text-rose-400">{error}</p>}

        <section className="mt-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Your rooms</h2>
          <div className="mt-3 divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/5">
            {rooms.length === 0 && <p className="px-5 py-6 text-sm text-slate-500">No rooms yet — create or join one above.</p>}
            {rooms.map((r) => (
              <button key={r.id} onClick={() => navigate(`/room/${r.id}`)} className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-white/5">
                <div>
                  <div className="font-medium text-white">{r.title}</div>
                  <div className="text-xs text-slate-500">{r.language} · code {r.code}</div>
                </div>
                <span className="text-xs text-slate-500">{r.members?.[user?.id]?.role}</span>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
