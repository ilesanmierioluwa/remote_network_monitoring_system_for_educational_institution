import { STATUS_COLORS, STATUS_TEXT, TYPE_LABELS } from '../lib/status';

export default function DeviceCard({ device, onOpen }) {
  const status = device.currentStatus || 'unknown';
  return (
    <button
      onClick={() => onOpen(device)}
      className="text-left bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-emerald-600/50 transition w-full"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-slate-100 truncate">{device.name}</div>
          <div className="text-xs text-slate-500 mt-0.5 font-mono">{device.ipAddress}</div>
        </div>
        <span className="shrink-0 text-xl" title={TYPE_LABELS[device.type] || device.type}>
          {device.type === 'router' ? '📡' : device.type === 'switch' ? '🔄' : device.type === 'access_point' ? '📶' : device.type === 'server' ? '🖥️' : '🔌'}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <span className={`inline-block w-2.5 h-2.5 rounded-full ${STATUS_COLORS[status]}`} />
        <span className="text-sm font-medium">{STATUS_TEXT[status]}</span>
        {device.consecutiveFailureCount > 0 && (
          <span className="text-xs text-slate-500 ml-auto">{device.consecutiveFailureCount} fail(s)</span>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
        <span>{device.locationName || 'Unassigned'}</span>
        {device.lastCheckedAt ? (
          <span>last check {new Date(device.lastCheckedAt).toLocaleTimeString()}</span>
        ) : (
          <span>never checked</span>
        )}
      </div>
      {device.checkMethods?.tcpPort ? (
        <div className="mt-1 text-[11px] text-slate-600">
          icmp={device.checkMethods.icmpEnabled ? 'on' : 'off'} · tcp:{device.checkMethods.tcpPort}
        </div>
      ) : null}
      {device.parentDeviceId && <div className="mt-1 text-[11px] text-slate-600">child device</div>}
    </button>
  );
}
