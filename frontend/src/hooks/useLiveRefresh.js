import { useEffect, useState } from 'react';

const LIVE_EVENTS = [
  'check:result',
  'device:statusChanged',
  'incident:opened',
  'incident:resolved',
  'incident:correlated',
];

export function useLiveRefresh(socket) {
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!socket) return undefined;
    const handler = () => setRefreshKey((k) => k + 1);
    LIVE_EVENTS.forEach((event) => socket.on(event, handler));
    return () => LIVE_EVENTS.forEach((event) => socket.off(event, handler));
  }, [socket]);

  return refreshKey;
}
