import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { SyntheticStream } from './connectors/syntheticStream.js';
import { requireAuth, requireCsrfHeader } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import { Ingestor } from './pipeline/ingest.js';
import { authRouter } from './routes/auth.js';
import { connectorRouter } from './routes/connectors.js';
import { eventRouter } from './routes/events.js';
import { evidenceRouter } from './routes/evidence.js';
import { healthRouter } from './routes/health.js';
import { incidentRouter } from './routes/incidents.js';
import { streamRouter } from './routes/stream.js';
import { syntheticRouter } from './routes/synthetic.js';
import { webhookRouter } from './routes/webhooks.js';

export function createApp({
  ingestor = new Ingestor(),
  synthetic = new SyntheticStream(ingestor),
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL, credentials: true }));

  // Webhooks authenticate by signature and need the raw body, so they come first.
  app.use('/api/webhooks', webhookRouter(ingestor));

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api/health', healthRouter);

  app.use('/api', requireCsrfHeader);
  app.use('/api/auth', authRouter());
  app.use('/api/connectors', requireAuth, connectorRouter(ingestor));
  app.use('/api/synthetic', requireAuth, syntheticRouter(synthetic));
  app.use('/api/evidence', requireAuth, evidenceRouter(ingestor));
  app.use('/api/stream', requireAuth, streamRouter(ingestor));
  app.use('/api/incidents', requireAuth, incidentRouter());
  app.use(['/api/events', '/api/alerts'], requireAuth);
  app.use('/api', eventRouter());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
