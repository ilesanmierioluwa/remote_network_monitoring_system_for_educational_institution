import { useEffect, useMemo, useState } from 'react';
import api, { getUser } from '../services/api';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import DeviceCard from '../components/DeviceCard';
import DeviceForm from '../components/DeviceForm';
import DeviceDetail from '../components/DeviceDetail';
import { STATUS_TEXT } from '../lib/status';

export default function Devices({ socket }) {
  const refreshKey = useLiveRefresh(socket);
  const [devices, setDevices] = useState([]);
  const [locations, setLocations] = useState([]);
  const [filters, setFilters] = useState({ locationId: '', type: '', status: '' });
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState(null);
  const [importMessage, setImportMessage] = useState('');
  const userRole = getUser()?.role;

  async function load() {
    const [devicesRes, locationsRes] = await Promise.all([
      api.get('/devices'),
      api.get('/locations'),
    ]);
    setDevices(devicesRes.data);
    setLocations(locationsRes.data);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [refreshKey]);

  const filtered = useMemo(
    () =>
      devices.filter(
        (d) =>
          (!filters.locationId || d.locationId === filters.locationId) &&
          (!filters.type || d.type === filters.type) &&
          (!filters.status || d.currentStatus === filters.status)
      ),
    [devices, filters]
  );

  async function onImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    setImportMessage('');
    try {
      const { data } = await api.post('/devices/bulk-import', form);
      setImportMessage(`Imported ${data.imported} device(s), ${data.failed} failed.`);
      load();
    } catch (err) {
      setImportMessage(err.response?.data?.error || 'Import failed');
    }
    e.target.value = '';
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-bold">Device Inventory</h1>
        <div className="flex items-center gap-2">
          <label className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium cursor-pointer">
            📄 Import CSV
            <input type="file" accept=".csv" onChange={onImport} className="hidden" />
          </label>
          <button onClick={() => setShowForm(true)} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold">
            + Register Device
          </button>
        </div>
      </div>

      {importMessage && (
        <div className="mb-4 text-sm bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-200">{importMessage}</div>
      )}

      <div className="flex flex-wrap gap-3 mb-6">
        <select value={filters.locationId} onChange={(e) => setFilters({ ...filters, locationId: e.target.value })} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm">
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l._id} value={l._id}>{l.name}</option>
          ))}
        </select>
        <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm">
          <option value="">All types</option>
          <option value="router">Router</option>
          <option value="switch">Switch</option>
          <option value="access_point">Access Point</option>
          <option value="server">Server</option>
          <option value="other">Other</option>
        </select>
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm">
          <option value="">All statuses</option>
          {Object.entries(STATUS_TEXT).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        <span className="text-sm text-slate-500 self-center">{filtered.length} device(s)</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filtered.map((d) => (
          <DeviceCard key={d._id} device={d} onOpen={setSelected} />
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center text-slate-500 py-16">No devices match the current filters.</div>
      )}

      {showForm && (
        <DeviceForm
          locations={locations}
          onClose={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false);
            load();
          }}
        />
      )}

      {selected && (
        <DeviceDetail device={selected} userRole={userRole} onClose={(action) => { setSelected(null); if (action === 'deleted') load(); }} />
      )}
    </div>
  );
}
