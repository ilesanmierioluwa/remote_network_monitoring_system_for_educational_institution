export const STATUS_COLORS = {
  up: 'bg-green-500',
  degraded: 'bg-yellow-500',
  down: 'bg-red-500',
  flapping: 'bg-orange-500',
  maintenance: 'bg-blue-500',
  unknown: 'bg-gray-400',
};

export const STATUS_TEXT = {
  up: 'Up',
  degraded: 'Degraded',
  down: 'Down',
  flapping: 'Flapping',
  maintenance: 'Maintenance',
  unknown: 'Unknown',
};

export const TYPE_LABELS = {
  router: 'Router',
  switch: 'Switch',
  access_point: 'Access Point',
  server: 'Server',
  other: 'Other',
};

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${(seconds / 3600).toFixed(1)}h`;
}
