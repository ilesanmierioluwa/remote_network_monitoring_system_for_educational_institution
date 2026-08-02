import { useEffect, useState } from 'react';
import api from '../services/api';

export default function DeviceForm({ locations, onClose, onCreated }) {
  const [form, setForm] = useState({
    name: '',
    type: 'router',
    ipAddress: '',
    macAddress: '',
    locationId: '',
    parentDeviceId: '',
    icmpEnabled: true,
    tcpPort: '',
    checkIntervalSeconds: 60,
    consecutiveFailuresForIncident: 3,
    consecutiveSuccessesForResolve: 2,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.post('/devices', form);
      onCreated();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to register device');
    } finally {
      setSaving(false);
    }
  }

  const inputCls =
    'w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Register Device</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1">Name *</label>
              <input required className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Core Router 1" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Type</label>
              <select className={inputCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="router">Router</option>
                <option value="switch">Switch</option>
                <option value="access_point">Access Point</option>
                <option value="server">Server</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">IP Address *</label>
              <input required className={inputCls} value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} placeholder="192.168.x.x" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">MAC Address</label>
              <input className={inputCls} value={form.macAddress} onChange={(e) => setForm({ ...form, macAddress: e.target.value })} placeholder="(optional)" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Location</label>
              <select className={inputCls} value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })}>
                <option value="">— Unassigned —</option>
                {locations.map((l) => (
                  <option key={l._id} value={l._id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Parent Device</label>
              <input className={inputCls} value={form.parentDeviceId} onChange={(e) => setForm({ ...form, parentDeviceId: e.target.value })} placeholder="(device _id, optional)" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Check Interval (sec)</label>
              <input type="number" min="5" className={inputCls} value={form.checkIntervalSeconds} onChange={(e) => setForm({ ...form, checkIntervalSeconds: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">TCP Fallback Port</label>
              <input className={inputCls} value={form.tcpPort} onChange={(e) => setForm({ ...form, tcpPort: e.target.value })} placeholder="e.g. 443 (optional)" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" checked={form.icmpEnabled} onChange={(e) => setForm({ ...form, icmpEnabled: e.target.checked })} className="accent-emerald-500" />
            Enable ICMP ping check
          </label>
          {error && <div className="text-sm text-red-400 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</div>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-slate-300 hover:bg-slate-800">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50">
              {saving ? 'Saving...' : 'Register'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
