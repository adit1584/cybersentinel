import { useEffect, useRef, useState } from 'react';

/** Subscribe to named server-sent events. The browser reconnects on its own after drops. */
export function useSSE(url, handlers) {
  const [connected, setConnected] = useState(false);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const source = new EventSource(url, { withCredentials: true });
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    for (const type of Object.keys(latest.current)) {
      source.addEventListener(type, (message) => latest.current[type]?.(JSON.parse(message.data)));
    }
    return () => source.close();
  }, [url]);

  return connected;
}
