import { useMemo, useState } from 'react';
import api from '../services/api';
import { formatDuration } from '../lib/status';

const SEVERITY_TONES = {
  critical: 'bg-red-600/20 text-red-300 border-red-700',
  major: 'bg-orange-600/20 text-orange-300 border-orange-700',
  minor: 'bg-yellow-600/20 text-yellow-300 border-yellow-700',
};

function IncidentRow({ incident, children, onAction }) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);

  async function act(action) {
    setBusy(true);
    try {
      await api.patch(`/incidents/${incident._id}/${action}`);
      onAction();
    } catch (err) {
      alert(err.response?.data?.error || 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  const isResolved = incident.status === 'resolved';
  const statusTone = isResolved ? 'text-slate-400' : incident.status === 'acknowledged' ? 'text-blue-400' : 'text-red-400';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      <div className="p-4 flex items-center gap-3">
        {incident.isRootCause && <span className="text-xl" title="Root cause">🎯</span>}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-100">{incident.deviceName || 'Unknown device'}</span>
            <span className="text-xs font-mono text-slate-500">{incident.deviceIp}</span>
            {incident.isRootCause && (
              <span className="text-[10px] px-2 py-0.5 rounded border border-purple-700 bg-purple-900/30 text-purple-300">ROOT CAUSE</span>
            )}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {incident.locationName || 'Unassigned'} · detected {new Date(incident.detectedAt).toLocaleString()}
            {incident.resolvedAt && <> · resolved {new Date(incident.resolvedAt).toLocaleString()}</>}
            {incident.downtimeDurationSeconds != null && <> · downtime {formatDuration(incident.downtimeDurationSeconds)}</>}
          </div>
        </div>
        <span className={`text-xs px-2 py-1 rounded border ${SEVERITY_TONES[incident.severity] || SEVERITY_TONES.minor}`}>{incident.severity}</span>
        <span className={`text-sm font-medium ${statusTone}`}>{incident.status}</span>
        {children && children.length > 0 && (
          <button onClick={() => setExpanded(!expanded)} className="text-sm text-emerald-400 hover:text-emerald-300">
            {expanded ? '▲ collapse' : `▼ ${children.length} correlated`}
          </button>
        )}
        {!isResolved && (
          <div className="flex gap-2">
            {incident.status !== 'acknowledged' && (
              <button disabled={busy} onClick={() => act('acknowledge')} className="text-xs px-3 py-1.5 rounded bg-blue-600/80 hover:bg-blue-500 disabled:opacity-50">Acknowledge</button>
            )}
            <button disabled={busy} onClick={() => act('resolve')} className="text-xs px-3 py-1.5 rounded bg-green-600/80 hover:bg-green-500 disabled:opacity-50">Resolve</button>
          </div>
        )}
      </div>
      {children && children.length > 0 && expanded && (
        <div className="border-t border-slate-800 bg-slate-950/50 px-4 py-3 space-y-2">
          <div className="text-xs uppercase tracking-wider text-slate-500">Correlated child incidents</div>
          {children.map((c) => (
            <div key={c._id} className="flex items-center gap-3 text-sm">
              <span className="text-slate-400">—</span>
              <span className="font-medium">{c.deviceName || 'Unknown device'}</span>
              <span className="text-xs font-mono text-slate-500">{c.deviceIp}</span>
              <span className={`text-xs ${c.status === 'resolved' ? 'text-slate-500' : 'text-red-400'}`}>{c.status}</span>
              {c.downtimeDurationSeconds != null && <span className="text-xs text-slate-500">downtime {formatDuration(c.downtimeDurationSeconds)}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function IncidentList({ incidents, onAction }) {
  const grouped = useMemo(() => {
    const byId = new Map(incidents.map((i) => [i._id, i]));
    const childrenByParent = new Map();
    const roots = [];
    for (const inc of incidents) {
      if (inc.parentIncidentId) {
        const key = inc.parentIncidentId.toString();
        childrenByParent.set(key, [...(childrenByParent.get(key) || []), inc]);
      } else {
        roots.push(inc);
      }
    }
    return { byId, childrenByParent, roots };
  }, [incidents]);

  if (incidents.length === 0) {
    return <div className="text-center text-slate-500 py-16">No incidents match the current filters.</div>;
  }

  return (
    <div className="space-y-3">
      {grouped.roots.map((incident) => (
        <IncidentRow
          key={incident._id}
          incident={incident}
          children={grouped.childrenByParent.get(incident._id.toString())}
          onAction={onAction}
        />
      ))}
    </div>
  );
}
