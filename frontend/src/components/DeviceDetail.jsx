import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import api from '../services/api';
import { STATUS_COLORS, STATUS_TEXT, formatDuration } from '../lib/status';

export default function DeviceDetail({ device, userRole, onClose }) {
  const [checks, setChecks] = useState([]);
  const [stats, setStats] = useState(null);
  const [windows, setWindows] = useState([]);
  const [maintenanceForm, setMaintenanceForm] = useState({ startAt: '', endAt: '', reason: '' });
  const [error, setError] = useState('');
  const [range, setRange] = useState('24h');

  async function load() {
    const [checksRes, statsRes, windowsRes] = await Promise.all([
      api.get(`/devices/${device._id}/checks?range=${range}`),
      api.get(`/devices/${device._id}/stats?range=30d`),
      api.get(`/devices/${device._id}/maintenance-windows`),
    ]);
    const chartData = checksRes.data
      .slice()
      .sort((a, b) => new Date(a.checkedAt) - new Date(b.checkedAt))
      .map((c) => ({
        time: new Date(c.checkedAt).toLocaleTimeString(),
        responseTimeMs: c.responseTimeMs,
        success: c.success ? 1 : 0,
      }));
    setChecks(chartData);
    setStats(statsRes.data);
    setWindows(windowsRes.data);
  }

  useEffect(() => {
    load().catch((err) => setError(err.response?.data?.error || 'Failed to load device data'));
  }, [device._id, range]);

  async function scheduleWindow(e) {
    e.preventDefault();
    setError('');
    try {
      await api.post(`/devices/${device._id}/maintenance-windows`, {
        startAt: new Date(maintenanceForm.startAt).toISOString(),
        endAt: new Date(maintenanceForm.endAt).toISOString(),
        reason: maintenanceForm.reason,
      });
      setMaintenanceForm({ startAt: '', endAt: '', reason: '' });
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to schedule maintenance window');
    }
  }

  async function deleteDevice() {
    if (!window.confirm(`Delete device "${device.name}"?`)) return;
    try {
      await api.delete(`/devices/${device._id}`);
      onClose('deleted');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete device');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={() => onClose()}>
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-semibold">{device.name}</h2>
              <span className="flex items-center gap-1.5 text-sm">
                <span className={`inline-block w-2.5 h-2.5 rounded-full ${STATUS_COLORS[device.currentStatus] || STATUS_COLORS.unknown}`} />
                {STATUS_TEXT[device.currentStatus] || 'Unknown'}
              </span>
            </div>
            <div className="text-sm text-slate-400 mt-1 font-mono">{device.ipAddress} · {device.locationName || 'Unassigned'}</div>
            <div className="text-xs text-slate-500 mt-0.5">
              icmp={device.checkMethods?.icmpEnabled ? 'on' : 'off'}
              {device.checkMethods?.tcpPort ? ` · tcp:${device.checkMethods.tcpPort}` : ''} · interval {device.checkIntervalSeconds}s · failures→incident {device.consecutiveFailuresForIncident}
            </div>
          </div>
          <button onClick={() => onClose()} className="text-slate-400 hover:text-white">✕</button>
        </div>

        {error && <div className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2 mb-4">{error}</div>}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <div className="bg-slate-800 rounded-lg p-3">
            <div className="text-xs text-slate-400">Uptime (30d)</div>
            <div className="text-xl font-bold">{stats?.uptimePercent === null || stats?.uptimePercent === undefined ? '—' : `${stats.uptimePercent}%`}</div>
          </div>
          <div className="bg-slate-800 rounded-lg p-3">
            <div className="text-xs text-slate-400">Avg response</div>
            <div className="text-xl font-bold">{stats?.avgResponseTimeMs == null ? '—' : `${stats.avgResponseTimeMs}ms`}</div>
          </div>
          <div className="bg-slate-800 rounded-lg p-3">
            <div className="text-xs text-slate-400">MTTR</div>
            <div className="text-xl font-bold">{formatDuration(stats?.mttrSeconds)}</div>
          </div>
          <div className="bg-slate-800 rounded-lg p-3">
            <div className="text-xs text-slate-400">Incidents</div>
            <div className="text-xl font-bold">{stats?.incidentCount ?? '—'}</div>
          </div>
        </div>

        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold">Response Time</h3>
          <select value={range} onChange={(e) => setRange(e.target.value)} className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm">
            <option value="6h">6h</option>
            <option value="24h">24h</option>
            <option value="7d">7d</option>
          </select>
        </div>
        <div className="h-56 bg-slate-800/50 rounded-lg p-2 mb-6">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={checks}>
              <defs>
                <linearGradient id="rt" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.6} />
                  <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
              <XAxis dataKey="time" stroke="#64748b" fontSize={11} />
              <YAxis stroke="#64748b" fontSize={11} />
              <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155' }} />
              <Area type="monotone" dataKey="responseTimeMs" stroke="#10b981" fill="url(#rt)" name="ms" connectNulls />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <h3 className="font-semibold mb-2">Maintenance Windows</h3>
        <form onSubmit={scheduleWindow} className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-3">
          <input type="datetime-local" required className="bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-300" value={maintenanceForm.startAt} onChange={(e) => setMaintenanceForm({ ...maintenanceForm, startAt: e.target.value })} />
          <input type="datetime-local" required className="bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-300" value={maintenanceForm.endAt} onChange={(e) => setMaintenanceForm({ ...maintenanceForm, endAt: e.target.value })} />
          <input className="bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-sm text-slate-300 col-span-2" placeholder="Reason (e.g. planned reboot)" value={maintenanceForm.reason} onChange={(e) => setMaintenanceForm({ ...maintenanceForm, reason: e.target.value })} />
          <button type="submit" className="bg-blue-600 hover:bg-blue-500 rounded px-3 py-1.5 text-sm font-medium">Schedule</button>
        </form>
        {windows.length === 0 ? (
          <p className="text-sm text-slate-500 mb-4">No maintenance windows scheduled.</p>
        ) : (
          <ul className="space-y-1.5 mb-4">
            {windows.map((w) => (
              <li key={w._id} className="text-sm bg-slate-800/60 rounded px-3 py-2">
                <span className="text-slate-300">{new Date(w.startAt).toLocaleString()} → {new Date(w.endAt).toLocaleString()}</span>
                <span className="ml-2 text-slate-500">{w.reason}</span>
              </li>
            ))}
          </ul>
        )}

        {userRole === 'admin' && (
          <div className="flex justify-end mt-4 pt-4 border-t border-slate-800">
            <button onClick={deleteDevice} className="px-4 py-2 rounded-lg bg-red-600/80 hover:bg-red-500 text-white text-sm font-medium">
              Delete device
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
