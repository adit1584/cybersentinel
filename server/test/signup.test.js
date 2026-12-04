// Open signup (ALLOW_SIGNUP): off keeps admin-only account creation; on allows analysts only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createServices } from '../src/services.js';
import { Ingestor } from '../src/pipeline/ingest.js';
import { connectTestDb, dropAndDisconnect } from './helpers/db.js';

const CSRF = { 'X-CS-Request': '1' };
const admin = { email: 'root@example.test', password: 'correct-horse-battery' };

let open;
let closed;
const servers = [];

beforeAll(async () => {
  await connectTestDb('signup');
  const services = createServices({ ingestor: new Ingestor() });
  open = createApp({ services, allowSignup: true }).listen(0);
  closed = createApp({ services, allowSignup: false }).listen(0);
  servers.push(open, closed);
  await request(open).post('/api/auth/register').set(CSRF).send(admin).expect(201);
});

afterAll(async () => {
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
  await dropAndDisconnect();
});

describe('signup', () => {
  it('reports whether signup is open', async () => {
    expect((await request(open).get('/api/auth/status')).body).toEqual({
      needsSetup: false,
      signupOpen: true,
    });
    expect((await request(closed).get('/api/auth/status')).body.signupOpen).toBe(false);
  });

  it('refuses self-signup when it is off', async () => {
    const person = { email: 'nope@example.test', password: 'long-enough-password' };
    await request(closed).post('/api/auth/register').set(CSRF).send(person).expect(403);
  });

  it('creates a signed-in analyst when it is on, and never an admin', async () => {
    const agent = request.agent(open);
    const person = { email: 'new@example.test', password: 'long-enough-password' };
    const res = await agent.post('/api/auth/register').set(CSRF).send(person).expect(201);
    expect(res.body.user.role).toBe('analyst');
    expect((await agent.get('/api/auth/me').expect(200)).body.user.email).toBe(person.email);

    await request(open)
      .post('/api/auth/register')
      .set(CSRF)
      .send({ email: 'boss@example.test', password: 'long-enough-password', role: 'admin' })
      .expect(403);
    await request(open).post('/api/auth/register').set(CSRF).send(person).expect(409);
  });
});
