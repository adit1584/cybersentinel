// Server-Sent Events for the live feed. Authenticated by the same cookie as the REST API.
import { Router } from 'express';

const HEARTBEAT_MS = 25_000;
const MAX_PER_MESSAGE = 200;
const MAX_TIMEOUT = 2 ** 31 - 1;

const slim = ({ raw: _raw, untrustedText: _text, dedupeHash: _hash, _id, ...event }) => event;

export function streamRouter(ingestor) {
  const router = Router();

  router.get('/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');

    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    const onEvents = (events) => send('events', events.slice(-MAX_PER_MESSAGE).map(slim));
    const onAlerts = (alerts) => send('alerts', alerts.slice(-MAX_PER_MESSAGE));
    ingestor.bus.on('events', onEvents);
    ingestor.bus.on('alerts', onAlerts);
    const onIncidents = (ids) => send('incidents', ids);
    ingestor.bus.on('incidents', onIncidents);

    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
    // The stream must not outlive the session that opened it.
    const expiry = setTimeout(
      () => res.end(),
      Math.min(Math.max(0, req.user.exp * 1000 - Date.now()), MAX_TIMEOUT),
    );

    res.on('close', () => {
      clearInterval(heartbeat);
      clearTimeout(expiry);
      ingestor.bus.off('events', onEvents);
      ingestor.bus.off('alerts', onAlerts);
      ingestor.bus.off('incidents', onIncidents);
    });
  });

  return router;
}
