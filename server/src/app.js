import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { SyntheticStream } from './connectors/syntheticStream.js';
import { requireAuth, requireCsrfHeader } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import { createServices } from './services.js';
import { analyticsRouter } from './routes/analytics.js';
import { authRouter } from './routes/auth.js';
import { connectorRouter } from './routes/connectors.js';
import { eventRouter } from './routes/events.js';
import { evidenceRouter } from './routes/evidence.js';
import { healthRouter } from './routes/health.js';
import { incidentRouter } from './routes/incidents.js';
import { investigationRouter } from './routes/investigations.js';
import { reportRouter } from './routes/reports.js';
import { settingsRouter } from './routes/settings.js';
import { streamRouter } from './routes/stream.js';
import { syntheticRouter } from './routes/synthetic.js';
import { webhookRouter } from './routes/webhooks.js';

export function createApp({
  services = createServices(),
  synthetic = new SyntheticStream(services.ingestor),
  allowSignup = env.ALLOW_SIGNUP,
} = {}) {
  const { ingestor, knowledge, runner } = services;
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL, credentials: true }));

  // Webhooks authenticate by signature and need the raw body, so they come first.
  app.use('/api/webhooks', webhookRouter(ingestor));

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api/health', healthRouter);

  // A generous ceiling for signed-in use; login and webhooks have tighter ones of their own.
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: 1200,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: { code: 'rate_limited', message: 'Too many requests' } },
    }),
  );
  app.use('/api', requireCsrfHeader);
  app.use('/api/auth', authRouter({ allowSignup }));
  app.use('/api/connectors', requireAuth, connectorRouter(ingestor));
  app.use('/api/synthetic', requireAuth, syntheticRouter(synthetic, ingestor));
  app.use('/api/reports', requireAuth, reportRouter());
  app.use('/api/analytics', requireAuth, analyticsRouter());
  app.use('/api/settings', requireAuth, settingsRouter(ingestor));
  app.use('/api/evidence', requireAuth, evidenceRouter(ingestor, knowledge));
  app.use('/api/stream', requireAuth, streamRouter(ingestor));
  app.use('/api/incidents', requireAuth, incidentRouter());
  app.use(
    [
      '/api/events',
      '/api/alerts',
      '/api/investigations',
      '/api/actions',
      '/api/documents',
      '/api/chunks',
    ],
    requireAuth,
  );
  app.use('/api', eventRouter());
  app.use('/api', investigationRouter(runner));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
