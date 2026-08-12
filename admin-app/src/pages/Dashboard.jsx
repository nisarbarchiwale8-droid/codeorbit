import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

function StatCard({ label, value }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-2 text-3xl font-semibold">{value ?? '—'}</p>
    </div>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStats(await api.getStats());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <button
          onClick={load}
          disabled={loading}
          className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Total rooms" value={stats?.roomCount} />
        <StatCard label="Active rooms" value={stats?.activeRoomCount} />
        <StatCard label="Total users" value={stats?.userCount} />
        <StatCard label="Suspended users" value={stats?.suspendedUserCount} />
      </div>
      <p className="mt-8 text-sm text-slate-500">
        This view shows platform-wide metadata only — room and user counts, and account state. It never reads a
        room's actual files or edit history.
      </p>
    </div>
  );
}
