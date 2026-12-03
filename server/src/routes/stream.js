// Server-Sent Events for the live feed. Authenticated by the same cookie as the REST API.
import { Router } from 'express';

const HEARTBEAT_MS = 25_000;
const MAX_PER_MESSAGE = 200;
const MAX_TIMEOUT = 2 ** 31 - 1;

const slim = ({ raw: _raw, untrustedText: _text, dedupeHash: _hash, _id, ...event }) => event;

export function streamRouter(ingestor) {
  const router = Router();

  /** Start a stream; listeners added through `listen` are removed when it closes. */
  function open(req, res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');

    const listeners = [];
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
    // The stream must not outlive the session that opened it.
    const expiry = setTimeout(
      () => res.end(),
      Math.min(Math.max(0, req.user.exp * 1000 - Date.now()), MAX_TIMEOUT),
    );
    res.on('close', () => {
      clearInterval(heartbeat);
      clearTimeout(expiry);
      for (const [name, handler] of listeners) ingestor.bus.off(name, handler);
    });
    return {
      send: (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`),
      listen: (name, handler) => {
        listeners.push([name, handler]);
        ingestor.bus.on(name, handler);
      },
    };
  }

  router.get('/events', (req, res) => {
    const { send, listen } = open(req, res);
    listen('events', (events) => send('events', events.slice(-MAX_PER_MESSAGE).map(slim)));
    listen('alerts', (alerts) => send('alerts', alerts.slice(-MAX_PER_MESSAGE)));
    listen('incidents', (ids) => send('incidents', ids));
    listen('investigation', (progress) => send('investigation', progress));
  });

  router.get('/investigations/:id', (req, res) => {
    const { send, listen } = open(req, res);
    listen('investigation', (progress) => {
      if (progress.investigationId === req.params.id) send('progress', progress);
    });
  });

  return router;
}
