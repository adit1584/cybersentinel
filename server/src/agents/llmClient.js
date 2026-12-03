// The one door to the model (spec §13.5): rate limiting, retries, timeouts, validated JSON,
// token counting. Groq's OpenAI-compatible chat completions API.
import { sha256 } from '../utils/hash.js';

const URL = 'https://api.groq.com/openai/v1/chat/completions';
const MINUTE = 60_000;
const MAX_RETRIES = 3;

export class LlmError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const estimateTokens = (text) => Math.ceil(text.length / 4);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sliding one-minute window over requests and tokens. */
export class RateLimiter {
  #used = [];
  #queue = Promise.resolve();

  constructor({ rpm, tpm, now = Date.now, sleep = wait }) {
    Object.assign(this, { rpm, tpm, now, sleep });
  }

  /** Resolves when the request fits. Returns the entry so real usage can replace the estimate. */
  acquire(tokens) {
    const turn = this.#queue.then(async () => {
      for (;;) {
        const cutoff = this.now() - MINUTE;
        this.#used = this.#used.filter((e) => e.at > cutoff);
        const spent = this.#used.reduce((n, e) => n + e.tokens, 0);
        // A single request larger than the budget goes through once the window is empty.
        const fits = this.#used.length < this.rpm && spent + tokens <= this.tpm;
        if (fits || this.#used.length === 0) break;
        await this.sleep(this.#used[0].at + MINUTE - this.now() + 10);
      }
      const entry = { at: this.now(), tokens };
      this.#used.push(entry);
      return entry;
    });
    this.#queue = turn.catch(() => {});
    return turn;
  }
}

function parseJson(text) {
  const body = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(body);
}

export class LlmClient {
  #cache = new Map();

  constructor({
    apiKey,
    model,
    rpm = 30,
    tpm = 8000,
    temperature = 0,
    timeoutMs = 60_000,
    cache = false,
    fetchImpl = fetch,
    sleep = wait,
    now = Date.now,
  }) {
    Object.assign(this, { apiKey, model, temperature, timeoutMs, cache, fetchImpl, sleep });
    this.limiter = new RateLimiter({ rpm, tpm, sleep, now });
  }

  get configured() {
    return Boolean(this.apiKey && this.model);
  }

  /**
   * Ask for JSON matching `schema`. One extra attempt is made if the reply does not validate.
   * @returns {{ data, tokensIn, tokensOut, latencyMs, model, cached }}
   */
  async json({ system, user, schema, maxTokens = 2500 }) {
    if (!this.configured) throw new LlmError('not_configured', 'GROQ_API_KEY is not set');
    const messages = [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];
    const key = sha256(JSON.stringify([this.model, this.temperature, messages]));
    if (this.cache && this.#cache.has(key)) {
      return { ...this.#cache.get(key), tokensIn: 0, tokensOut: 0, latencyMs: 0, cached: true };
    }

    const started = Date.now();
    let tokensIn = 0;
    let tokensOut = 0;
    let problem = '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const reply = await this.#send(
        problem
          ? [
              ...messages,
              {
                role: 'user',
                content: `Your previous reply was not usable (${problem}). Reply again with one JSON object in the requested shape and nothing else.`,
              },
            ]
          : messages,
        maxTokens,
      );
      tokensIn += reply.tokensIn;
      tokensOut += reply.tokensOut;
      if (reply.invalid) {
        problem = reply.invalid;
        continue;
      }
      let value;
      try {
        value = parseJson(reply.content);
      } catch {
        problem = 'it was not valid JSON';
        continue;
      }
      const parsed = schema.safeParse(value);
      if (!parsed.success) {
        const [issue] = parsed.error.issues;
        problem = `${issue.path.join('.') || 'root'}: ${issue.message}`;
        continue;
      }
      const result = { data: parsed.data, model: this.model };
      if (this.cache) this.#cache.set(key, result);
      return { ...result, tokensIn, tokensOut, latencyMs: Date.now() - started, cached: false };
    }
    throw new LlmError('bad_output', `Model reply did not validate: ${problem}`);
  }

  async #send(messages, maxTokens) {
    const body = {
      model: this.model,
      messages,
      temperature: this.temperature,
      max_completion_tokens: maxTokens,
      response_format: { type: 'json_object' },
      // Reasoning uses up the output budget, so keep it short on models that support the knob.
      ...(this.model.includes('gpt-oss') && { reasoning_effort: 'low' }),
    };
    const estimate = estimateTokens(messages.map((m) => m.content).join('')) + maxTokens;

    for (let attempt = 0; ; attempt += 1) {
      const entry = await this.limiter.acquire(estimate);
      let response;
      let failure;
      try {
        response = await this.fetchImpl(URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          // Applies to the request itself, not to time spent waiting for rate-limit room.
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        failure = new LlmError(
          err.name === 'TimeoutError' ? 'timeout' : 'network',
          err.name === 'TimeoutError' ? 'Model request timed out' : 'Could not reach the model API',
        );
      }

      if (response?.ok) {
        const data = await response.json();
        const choice = data.choices?.[0];
        const usage = {
          tokensIn: data.usage?.prompt_tokens ?? 0,
          tokensOut: data.usage?.completion_tokens ?? 0,
        };
        entry.tokens = usage.tokensIn + usage.tokensOut || estimate;
        if (choice?.finish_reason === 'length') {
          return { ...usage, invalid: 'it was cut off; be more concise' };
        }
        return { ...usage, content: choice?.message?.content ?? '' };
      }

      if (response) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 400 && data.error?.code === 'json_validate_failed') {
          return { tokensIn: 0, tokensOut: 0, invalid: 'it was not valid JSON' };
        }
        const code = response.status === 429 ? 'rate_limited' : 'http_error';
        failure = new LlmError(code, `Model API ${response.status}: ${data.error?.message ?? ''}`);
        if (response.status !== 429 && response.status < 500) throw failure;
      }

      if (attempt >= MAX_RETRIES) throw failure;
      const retryAfter = Number(response?.headers.get('retry-after'));
      // A very long retry-after means a daily limit: waiting will not help this run.
      if (retryAfter > 120) throw failure;
      await this.sleep(
        retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt + Math.random() * 250,
      );
    }
  }
}
