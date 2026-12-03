import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectTestDb, dropAndDisconnect } from './helpers/db.js';

describe('health and error shape', () => {
  const app = createApp();
  beforeAll(() => connectTestDb('health'));
  afterAll(dropAndDisconnect);

  it('reports ok with a connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'connected' });
  });

  it('uses the standard error shape for unknown routes and bad JSON', async () => {
    const missing = await request(app).get('/api/nope');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('not_found');

    const bad = await request(app)
      .post('/api/nope')
      .set('Content-Type', 'application/json')
      .send('{not json');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('invalid_json');
  });
});
