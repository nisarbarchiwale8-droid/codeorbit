import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const FEATURES = [
  { title: 'CRDT-based editing', body: 'Every keystroke merges deterministically via Yjs — no lost updates, no central arbiter.' },
  { title: 'Governed, not just shared', body: 'Roles are enforced on the server for every event, not just hidden in the UI.' },
  { title: 'Built-in voice channel', body: 'Grant, mute, and revoke speaking rights — enforced at the signalling layer.' },
  { title: 'AI Copilot, advisory only', body: 'Context-aware completions and diagnosis. Nothing touches the document without explicit acceptance.' }
];

export default function Landing() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-950 to-indigo-950 text-slate-100">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <span className="inline-block h-6 w-6 rounded-full bg-gradient-to-br from-fuchsia-400 to-indigo-400" />
          CodeOrbit
        </div>
        <div className="flex gap-3">
          {user ? (
            <Link to="/dashboard" className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium hover:bg-indigo-400">
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="rounded-lg px-4 py-2 text-sm font-medium text-slate-300 hover:text-white">Log in</Link>
              <Link to="/register" className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium hover:bg-indigo-400">Sign up</Link>
            </>
          )}
        </div>
      </nav>

      <header className="mx-auto max-w-4xl px-6 pb-16 pt-12 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
          Real-time collaborative coding,{' '}
          <span className="bg-gradient-to-r from-fuchsia-400 via-indigo-400 to-cyan-300 bg-clip-text text-transparent">
            actually governed.
          </span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-400">
          Edit together, talk together, and get AI assistance — inside one authenticated room
          where the administrator's authority is enforced by the server, not just shown in the UI.
        </p>
        <div className="mt-8 flex justify-center gap-4">
          <Link to={user ? '/dashboard' : '/register'} className="rounded-xl bg-indigo-500 px-6 py-3 text-base font-semibold shadow-lg shadow-indigo-500/30 hover:bg-indigo-400">
            {user ? 'Open dashboard' : 'Get started free'}
          </Link>
        </div>
      </header>

      <section className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-6 pb-24 sm:grid-cols-2">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-2xl border border-white/10 bg-white/5 p-6 backdrop-blur">
            <h3 className="text-base font-semibold text-white">{f.title}</h3>
            <p className="mt-2 text-sm text-slate-400">{f.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
