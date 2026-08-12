import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';

export default function Users() {
  const { user: self } = useAuth();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listUsers(500, 0);
      setUsers(data.users);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleSuspend(u) {
    setBusyId(u.id);
    try {
      if (u.suspended) await api.unsuspendUser(u.id);
      else await api.suspendUser(u.id);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Users</h1>
        <button
          onClick={load}
          disabled={loading}
          className="rounded-md border border-slate-700 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {error && <p className="mb-4 text-sm text-red-400">{error}</p>}
      <div className="overflow-hidden rounded-xl border border-slate-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-900 text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Created</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-900/40">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">{u.name}</td>
                <td className="px-4 py-3 text-slate-400">{u.email}</td>
                <td className="px-4 py-3">
                  {u.platformRole === 'super_admin' ? (
                    <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-xs text-indigo-300">
                      super admin
                    </span>
                  ) : (
                    <span className="text-slate-500">user</span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-400">{new Date(u.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className={u.suspended ? 'text-red-400' : 'text-emerald-400'}>
                    {u.suspended ? 'Suspended' : 'Active'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {u.id !== self?.id && (
                    <button
                      onClick={() => toggleSuspend(u)}
                      disabled={busyId === u.id}
                      className={`rounded-md border px-2.5 py-1 text-xs disabled:opacity-50 ${
                        u.suspended
                          ? 'border-emerald-800 text-emerald-300 hover:bg-emerald-900/40'
                          : 'border-red-800 text-red-300 hover:bg-red-900/40'
                      }`}
                    >
                      {u.suspended ? 'Unsuspend' : 'Suspend'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!loading && users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">No users yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
