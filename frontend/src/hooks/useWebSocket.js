import { useEffect, useRef, useState } from 'react';
import { ReconnectingWebSocket } from '../services/wsClient';

export function useWebSocket(path, { enabled = true, onMessage, autoReconnect = true } = {}) {
  const [status, setStatus] = useState('disconnected');
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    if (!enabled || !path) {
      setStatus('disconnected');
      return undefined;
    }

    const client = new ReconnectingWebSocket(path, {
      autoReconnect,
      onMessage: (data) => onMessageRef.current?.(data),
      onStatusChange: (nextStatus) => setStatus(nextStatus),
    });

    client.connect();
    return () => {
      client.close();
    };
  }, [path, enabled, autoReconnect]);

  return { status };
}
