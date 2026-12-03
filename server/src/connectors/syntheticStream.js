// Replays a scenario through the real ingest pipeline (spec §7.2).
//
// Event timestamps are shifted by ONE constant offset so the scenario ends "now". Speed changes
// only how fast events are delivered, never the spacing that detection sees.
import { randomUUID } from 'node:crypto';
import { loadScenarios, toNormalized } from '../scenarios/loader.js';

const TICK_MS = 250;
const NOISE_FACTOR = { none: 0, low: 0.5, high: 2 };

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function planReplay(scenario, { now, speed, noise = 'none', runId, seed = 1 }) {
  const times = scenario.events.map((e) => e.timestamp.getTime());
  const first = Math.min(...times);
  const last = Math.max(...times);
  const offset = now - last;

  // Noise is copies of ordinary baseline activity at new times.
  const rand = seeded(seed);
  const ordinary = scenario.baseline_events.filter((e) => e.outcome !== 'failure');
  const count = ordinary.length ? Math.round(scenario.events.length * NOISE_FACTOR[noise]) : 0;
  const extra = Array.from({ length: count }, (_, i) => ({
    ...ordinary[Math.floor(rand() * ordinary.length)],
    id: `noise${i}`,
    timestamp: new Date(first + Math.floor(rand() * (last - first))),
  }));

  const shift = (event) =>
    toNormalized(
      { ...event, timestamp: new Date(event.timestamp.getTime() + offset) },
      scenario.id,
      `${runId}:`,
    );

  const steps = [];
  for (const event of [...scenario.events, ...extra].sort((a, b) => a.timestamp - b.timestamp)) {
    const atMs = Math.floor((event.timestamp - first) / speed / TICK_MS) * TICK_MS;
    if (steps.at(-1)?.atMs !== atMs) steps.push({ atMs, events: [] });
    steps.at(-1).events.push(shift(event));
  }
  return { history: scenario.baseline_events.map(shift), steps };
}

export class SyntheticStream {
  #ingestor;
  #timer = null;
  #run = null;

  constructor(ingestor) {
    this.#ingestor = ingestor;
  }

  /** Only the dev split: the held-out test scenarios must not be looked at while building. */
  async scenarios() {
    const all = await loadScenarios('dev');
    return all.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      events: s.events.length,
    }));
  }

  status() {
    if (!this.#run) return { running: false };
    const { stopped: _stopped, ...state } = this.#run;
    return state;
  }

  /** @returns status, null if already running, or undefined if there is no such scenario. */
  async start({ scenarioId, speed = 120, noise = 'none' }) {
    if (this.#run?.running) return null;
    const previous = this.#run;
    // Claim the slot before any await so two starts cannot both proceed.
    const run = {
      running: true,
      stopped: false,
      scenarioId,
      speed,
      noise,
      emitted: 0,
      total: 0,
      startedAt: new Date().toISOString(),
      error: null,
    };
    this.#run = run;

    let plan;
    try {
      const scenario = (await loadScenarios('dev')).find((s) => s.id === scenarioId);
      if (!scenario) {
        this.#run = previous;
        return undefined;
      }
      plan = planReplay(scenario, {
        now: Date.now(),
        speed,
        noise,
        runId: randomUUID().slice(0, 8),
      });
      run.total = plan.steps.reduce((n, s) => n + s.events.length, 0);
      await this.#ingestor.ingest(plan.history);
    } catch (err) {
      this.#run = previous;
      throw err;
    }

    const began = Date.now();
    const next = (index) => {
      if (run.stopped) return;
      const step = plan.steps[index];
      if (!step) {
        run.running = false;
        return;
      }
      this.#timer = setTimeout(
        async () => {
          try {
            await this.#ingestor.ingest(step.events);
            run.emitted += step.events.length;
            next(index + 1);
          } catch (err) {
            console.error('Synthetic stream stopped:', err);
            run.running = false;
            run.error = 'Ingest failed; see server log';
          }
        },
        Math.max(0, began + step.atMs - Date.now()),
      );
    };
    next(0);
    return this.status();
  }

  stop() {
    clearTimeout(this.#timer);
    if (this.#run) {
      this.#run.stopped = true;
      this.#run.running = false;
    }
    return this.status();
  }
}
