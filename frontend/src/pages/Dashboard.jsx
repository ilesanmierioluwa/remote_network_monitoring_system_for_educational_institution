import { useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import SummaryCards from '../components/SummaryCards';
import DeviceCard from '../components/DeviceCard';
import DeviceDetail from '../components/DeviceDetail';
import { STATUS_TEXT } from '../lib/status';

export default function Dashboard({ socket }) {
  const refreshKey = useLiveRefresh(socket);
  const [summary, setSummary] = useState(null);
  const [devices, setDevices] = useState([]);
  const [locations, setLocations] = useState([]);
  const [locationFilter, setLocationFilter] = useState('');
  const [selected, setSelected] = useState(null);

  async function load() {
    const [summaryRes, devicesRes, locationsRes] = await Promise.all([
      api.get('/dashboard/summary'),
      api.get('/devices'),
      api.get('/locations'),
    ]);
    setSummary(summaryRes.data);
    setDevices(devicesRes.data);
    setLocations(locationsRes.data);
  }

  useEffect(() => {
    load().catch(() => {});
  }, [refreshKey]);

  const filtered = useMemo(() => {
    let list = devices;
    if (locationFilter) list = list.filter((d) => d.locationId === locationFilter);
    const groups = new Map();
    for (const d of list) {
      const key = d.locationId ? d.locationId : 'unassigned';
      if (!groups.has(key)) {
        groups.set(key, { locationId: d.locationId, locationName: d.locationName || 'Unassigned', devices: [] });
      }
      groups.get(key).devices.push(d);
    }
    return [...groups.values()];
  }, [devices, locationFilter]);

  const DeviceDetailModal = DeviceDetail;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Campus Network Overview</h1>
        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm"
        >
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l._id} value={l._id}>{l.name}</option>
          ))}
        </select>
      </div>

      <SummaryCards summary={summary} />

      {filtered.map((group) => (
        <section key={group.locationId || 'unassigned'} className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <h2 className="text-lg font-semibold text-slate-200">{group.locationName}</h2>
            <span className="text-xs text-slate-500">{group.devices.length} device(s)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {group.devices.map((d) => (
              <DeviceCard key={d._id} device={d} onOpen={setSelected} />
            ))}
          </div>
        </section>
      ))}

      {filtered.length === 0 && (
        <div className="text-center text-slate-500 py-16">No devices registered yet.</div>
      )}

      {selected && (
        <DeviceDetailModal device={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
