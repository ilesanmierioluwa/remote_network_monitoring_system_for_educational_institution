import { useEffect, useState } from 'react';
import api from '../services/api';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import IncidentList from '../components/IncidentList';

export default function Incidents({ socket }) {
  const refreshKey = useLiveRefresh(socket);
  const [incidents, setIncidents] = useState([]);
  const [filter, setFilter] = useState('open');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const params = {};
      if (filter !== 'all') params.status = filter;
      const { data } = await api.get('/incidents', { params });
      setIncidents(data);
    } catch {
      setIncidents([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [refreshKey, filter]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold">Incidents</h1>
        <div className="flex gap-2">
          {[
            ['open', 'Open'],
            ['resolved', 'Resolved'],
            ['all', 'All'],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                filter === key ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center text-slate-500 py-16">Loading...</div>
      ) : (
        <IncidentList incidents={incidents} onAction={load} />
      )}
    </div>
  );
}
