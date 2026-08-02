import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const SOCKET_BASE = import.meta.env.VITE_SOCKET_BASE || import.meta.env.VITE_API_BASE || '';

export function useSocket() {
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const s = io(SOCKET_BASE, { transports: ['websocket', 'polling'] });
    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, []);

  return { socket, connected };
}
