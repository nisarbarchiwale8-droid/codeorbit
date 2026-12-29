import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

// Shared frame for the study-path pages: a header with a way back, then the page.
export default function PathLayout({ crumbs = [], children, wide = false, root = { to: '/path', label: 'Study Path' } }) {
  const { user } = useAuth();
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-6">
        <nav className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-slate-400">
          <Link to="/dashboard" className="flex items-center gap-2 font-semibold text-white">
            <span className="inline-block h-5 w-5 rounded-full bg-gradient-to-br from-fuchsia-400 to-indigo-400" />
            CodeOrbit
          </Link>
          <span className="text-slate-600">/</span>
          <Link to={root.to} className="hover:text-white">{root.label}</Link>
          {crumbs.map((c) => (
            <span key={c.label} className="flex min-w-0 items-center gap-2">
              <span className="text-slate-600">/</span>
              {c.to ? <Link to={c.to} className="max-w-[16rem] truncate hover:text-white">{c.label}</Link> : <span className="max-w-[16rem] truncate text-slate-300">{c.label}</span>}
            </span>
          ))}
        </nav>
        <span className="flex items-center gap-2 text-xs text-slate-500">
          <span className="h-2 w-2 rounded-full" style={{ background: user?.color }} />
          {user?.name}
        </span>
      </header>
      <main className={`mx-auto px-4 py-8 sm:px-6 ${wide ? 'max-w-6xl' : 'max-w-4xl'}`}>{children}</main>
    </div>
  );
}

export function Notice({ tone = 'amber', children }) {
  const tones = {
    amber: 'border-amber-400/30 bg-amber-500/10 text-amber-200',
    rose: 'border-rose-400/30 bg-rose-500/10 text-rose-200',
    indigo: 'border-indigo-400/30 bg-indigo-500/10 text-indigo-200',
    green: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
  };
  return <div className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${tones[tone]}`}>{children}</div>;
}

export function Loading({ children = 'Loading…' }) {
  return <div className="py-16 text-center text-sm text-slate-400"><span className="animate-pulse">{children}</span></div>;
}
