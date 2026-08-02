import { formatDuration } from '../lib/status';

function Card({ label, value, sub, tone = 'text-slate-100' }) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
      <div className="text-xs uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div>
      {sub && <div className="text-xs text-slate-500 mt-1">{sub}</div>}
    </div>
  );
}

export default function SummaryCards({ summary }) {
  if (!summary) return null;
  const byStatus = summary.deviceCounts?.byStatus || {};
  const active = summary.deviceCounts?.active || 0;

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-6">
      <Card
        label="Overall Health"
        value={summary.overallHealthPercent === null || summary.overallHealthPercent === undefined ? '—' : `${summary.overallHealthPercent}%`}
        tone={summary.overallHealthPercent >= 90 ? 'text-green-400' : summary.overallHealthPercent >= 70 ? 'text-yellow-400' : 'text-red-400'}
        sub={`of ${active} active device(s)`}
      />
      <Card label="Up" value={byStatus.up || 0} tone="text-green-400" sub="reachable & fast" />
      <Card label="Degraded" value={byStatus.degraded || 0} tone="text-yellow-400" sub="slow response" />
      <Card label="Down" value={(byStatus.down || 0) + (byStatus.flapping || 0)} tone="text-red-400" sub={`${byStatus.down || 0} down · ${byStatus.flapping || 0} flapping`} />
      <Card label="Maintenance" value={byStatus.maintenance || 0} tone="text-blue-400" sub="scheduled windows" />
      <Card label="Open Incidents" value={summary.openIncidents ?? 0} tone="text-orange-400" sub={`MTTR ${formatDuration(summary.overallMttrSeconds)}`} />
    </div>
  );
}
