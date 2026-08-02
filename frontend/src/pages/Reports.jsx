import { useEffect, useState } from 'react';
import api from '../services/api';
import { formatDuration } from '../lib/status';

const RANGES = [
  ['24h', 'Last 24 hours'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
];

export default function Reports() {
  const [range, setRange] = useState('7d');
  const [uptime, setUptime] = useState(null);
  const [mttr, setMttr] = useState(null);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      const [uptimeRes, mttrRes] = await Promise.all([
        api.get('/reports/uptime', { params: { range } }),
        api.get('/reports/mttr', { params: { range } }),
      ]);
      setUptime(uptimeRes.data);
      setMttr(mttrRes.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load reports');
    }
  }

  useEffect(() => {
    load();
  }, [range]);

  const uptimeTone = (p) => (p === null || p === undefined ? 'text-slate-500' : p >= 99 ? 'text-green-400' : p >= 90 ? 'text-yellow-400' : 'text-red-400');

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold">Reports</h1>
        <div className="flex gap-2">
          {RANGES.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setRange(key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                range === key ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="mb-4 text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</div>}

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="font-semibold mb-1">Uptime by Device</h2>
          <p className="text-xs text-slate-500 mb-4">Availability based on check sampling over the selected period.</p>
          <div className="space-y-2">
            {uptime?.byDevice.map((d) => (
              <div key={d.deviceId} className="flex items-center justify-between text-sm">
                <span className="truncate">{d.name} <span className="text-slate-500 text-xs">{d.locationName || 'Unassigned'}</span></span>
                <span className={`font-mono ${uptimeTone(d.uptimePercent)}`}>{d.uptimePercent === null || d.uptimePercent === undefined ? '—' : `${d.uptimePercent}%`} <span className="text-slate-500 text-xs">({d.checkCount} checks)</span></span>
              </div>
            ))}
            {uptime?.byDevice.length === 0 && <div className="text-sm text-slate-500">No check data in this period.</div>}
          </div>
        </section>

        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="font-semibold mb-1">MTTR by Device</h2>
          <p className="text-xs text-slate-500 mb-4">Mean time to repair: average downtime per resolved incident.</p>
          <div className="space-y-2">
            {mttr?.byDevice.map((d) => (
              <div key={d.deviceId} className="flex items-center justify-between text-sm">
                <span className="truncate">{d.name} <span className="text-slate-500 text-xs">{d.locationName || 'Unassigned'}</span></span>
                <span className="font-mono text-slate-200">{formatDuration(d.mttrSeconds)} <span className="text-slate-500 text-xs">({d.incidentCount} incident(s))</span></span>
              </div>
            ))}
            {mttr?.byDevice.length === 0 && <div className="text-sm text-slate-500">No resolved incidents in this period.</div>}
          </div>
        </section>

        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 lg:col-span-2">
          <h2 className="font-semibold mb-1">Location Summary</h2>
          <p className="text-xs text-slate-500 mb-4">Aggregated uptime and MTTR per campus location.</p>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs uppercase tracking-wider text-slate-500">Uptime</div>
              {uptime?.byLocation.map((l) => (
                <div key={l.locationId || 'unassigned'} className="flex items-center justify-between text-sm">
                  <span>{l.locationName}</span>
                  <span className={`font-mono ${uptimeTone(l.uptimePercent)}`}>{l.uptimePercent === null || l.uptimePercent === undefined ? '—' : `${l.uptimePercent}%`}</span>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <div className="text-xs uppercase tracking-wider text-slate-500">MTTR</div>
              {mttr?.byLocation.map((l) => (
                <div key={l.locationId || 'unassigned'} className="flex items-center justify-between text-sm">
                  <span>{l.locationName}</span>
                  <span className="font-mono text-slate-200">{formatDuration(l.mttrSeconds)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
