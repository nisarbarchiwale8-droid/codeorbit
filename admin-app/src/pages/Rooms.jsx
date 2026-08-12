import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

export default function Rooms() {
  const [rooms, setRooms] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.listRooms(500, 0);
      setRooms(data.rooms);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function forceClose(roomId) {
    if (!confirm('Force-close this room? Every connected client will be disconnected immediately.')) return;
    setBusyId(roomId);
    try {
      await api.closeRoom(roomId);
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
        <h1 className="text-2xl font-semibold">Rooms</h1>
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
              <th className="px-4 py-3 font-medium">Title</th>
              <th className="px-4 py-3 font-medium">Code</th>
              <th className="px-4 py-3 font-medium">Owner ID</th>
              <th className="px-4 py-3 font-medium">Members</th>
              <th className="px-4 py-3 font-medium">Created</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 bg-slate-900/40">
            {rooms.map((room) => (
              <tr key={room.id}>
                <td className="px-4 py-3">{room.title}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-400">{room.code}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-500">{room.ownerId}</td>
                <td className="px-4 py-3">{Object.keys(room.members || {}).length}</td>
                <td className="px-4 py-3 text-slate-400">{new Date(room.createdAt).toLocaleString()}</td>
                <td className="px-4 py-3">
                  <span className={room.closed ? 'text-slate-500' : 'text-emerald-400'}>
                    {room.closed ? 'Closed' : 'Open'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {!room.closed && (
                    <button
                      onClick={() => forceClose(room.id)}
                      disabled={busyId === room.id}
                      className="rounded-md border border-red-800 px-2.5 py-1 text-xs text-red-300 hover:bg-red-900/40 disabled:opacity-50"
                    >
                      Force close
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!loading && rooms.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-500">No rooms yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
