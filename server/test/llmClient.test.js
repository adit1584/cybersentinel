import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { LlmClient, RateLimiter } from '../src/agents/llmClient.js';

const schema = z.object({ ok: z.boolean() });
const request = { system: 's', user: 'u', schema };

const reply = (content, extra = {}) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content }, finish_reason: 'stop', ...extra }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }),
  );
const failure = (status, headers = {}, error = {}) =>
  new Response(JSON.stringify({ error }), { status, headers });

/** A client whose "network" returns the given responses in order. */
function client(responses, options = {}) {
  const calls = [];
  const sleeps = [];
  const llm = new LlmClient({
    apiKey: 'test-key',
    model: 'openai/gpt-oss-120b',
    fetchImpl: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    sleep: async (ms) => sleeps.push(ms),
    tpm: 1_000_000,
    ...options,
  });
  return { llm, calls, sleeps };
}

describe('llm client', () => {
  it('sends a deterministic JSON-mode request and reports usage', async () => {
    const { llm, calls } = client([reply('{"ok":true}')]);
    const out = await llm.json(request);
    expect(out).toMatchObject({ data: { ok: true }, tokensIn: 10, tokensOut: 5 });
    expect(calls[0].url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(calls[0].body).toMatchObject({
      temperature: 0,
      response_format: { type: 'json_object' },
      reasoning_effort: 'low',
    });
    expect(calls[0].body.max_completion_tokens).toBeGreaterThan(0);
    expect(calls[0].headers.Authorization).toBe('Bearer test-key');
  });

  it('accepts fenced JSON', async () => {
    const { llm } = client([reply('```json\n{"ok":true}\n```')]);
    expect((await llm.json(request)).data).toEqual({ ok: true });
  });

  it('asks once more when the reply does not match, then gives up', async () => {
    const retried = client([reply('nope'), reply('{"ok":true}')]);
    expect((await retried.llm.json(request)).tokensIn).toBe(20);
    expect(retried.calls[1].body.messages.at(-1).content).toMatch(/not valid JSON/);

    const hopeless = client([reply('{"ok":"x"}'), reply('{"ok":"y"}')]);
    await expect(hopeless.llm.json(request)).rejects.toMatchObject({ code: 'bad_output' });
  });

  it('treats a cut-off or JSON-validation failure as a bad reply', async () => {
    const { llm } = client([
      reply('{"ok":', { finish_reason: 'length' }),
      failure(400, {}, { code: 'json_validate_failed' }),
    ]);
    await expect(llm.json(request)).rejects.toMatchObject({ code: 'bad_output' });
  });

  it('retries rate limits and server errors, honouring retry-after', async () => {
    const { llm, sleeps } = client([
      failure(429, { 'retry-after': '7' }),
      failure(503),
      Object.assign(new Error('t'), { name: 'TimeoutError' }),
      reply('{"ok":true}'),
    ]);
    expect((await llm.json(request)).data.ok).toBe(true);
    expect(sleeps[0]).toBe(7000);
    expect(sleeps).toHaveLength(3);
  });

  it('does not retry a client error or a daily-limit wait', async () => {
    const unauthorised = client([failure(401, {}, { message: 'bad key' })]);
    await expect(unauthorised.llm.json(request)).rejects.toThrow(/401/);
    expect(unauthorised.calls).toHaveLength(1);

    const daily = client([failure(429, { 'retry-after': '3600' })]);
    await expect(daily.llm.json(request)).rejects.toMatchObject({ code: 'rate_limited' });
    expect(daily.sleeps).toHaveLength(0);
  });

  it('caches only when asked to', async () => {
    const cached = client([reply('{"ok":true}')], { cache: true });
    await cached.llm.json(request);
    expect((await cached.llm.json(request)).cached).toBe(true);
    expect(cached.calls).toHaveLength(1);

    const fresh = client([reply('{"ok":true}'), reply('{"ok":true}')]);
    await fresh.llm.json(request);
    await fresh.llm.json(request);
    expect(fresh.calls).toHaveLength(2);
  });

  it('refuses to run without a key', async () => {
    const llm = new LlmClient({ model: 'm' });
    expect(llm.configured).toBe(false);
    await expect(llm.json(request)).rejects.toMatchObject({ code: 'not_configured' });
  });
});

describe('rate limiter', () => {
  function limiter(options) {
    let time = 0;
    const waits = [];
    const instance = new RateLimiter({
      now: () => time,
      sleep: async (ms) => {
        waits.push(ms);
        time += ms;
      },
      ...options,
    });
    return { instance, waits };
  }

  it('waits for the token window to free up', async () => {
    const { instance, waits } = limiter({ rpm: 100, tpm: 100 });
    await instance.acquire(60);
    expect(waits).toHaveLength(0);
    await instance.acquire(60);
    expect(waits[0]).toBeGreaterThanOrEqual(60_000);
  });

  it('limits requests per minute and still lets an oversized request through', async () => {
    const { instance, waits } = limiter({ rpm: 2, tpm: 10 });
    await instance.acquire(500);
    expect(waits).toHaveLength(0);
    await instance.acquire(1);
    expect(waits).toHaveLength(1);
  });
});
