// In-process job runner; the queue is Investigation.status in the database (spec §4).
import { investigate } from '../agents/investigate.js';
import { Incident } from '../models/Incident.js';
import { ACTIVE_STATUSES, Investigation } from '../models/Investigation.js';
import { AppError } from '../middleware/error.js';

export class InvestigationRunner {
  #queue = [];
  #active = 0;
  #timers = new Map();
  #claimed = new Set();
  #idle = [];
  #stopped = false;

  constructor({ llm, knowledge, bus, concurrency = 1, auto = true, settleMs = 20_000 }) {
    Object.assign(this, { llm, knowledge, bus, concurrency, auto, settleMs });
  }

  /**
   * Called when incidents change. Waits for a quiet spell first, so an attack still in progress is
   * investigated once rather than on its first two alerts. Never re-runs on its own.
   */
  schedule(incidentIds) {
    if (!this.auto || !this.llm.configured || this.#stopped) return;
    for (const incidentId of incidentIds) {
      const pending = this.#timers.get(incidentId);
      const since = pending?.since ?? Date.now();
      // Continuous activity cannot postpone it for ever.
      if (pending && Date.now() - since > this.settleMs * 5) continue;
      clearTimeout(pending?.timer);
      const timer = setTimeout(() => this.#autoStart(incidentId), this.settleMs);
      this.#timers.set(incidentId, { timer, since });
    }
  }

  async #autoStart(incidentId) {
    this.#timers.delete(incidentId);
    try {
      const incident = await Incident.findOne({ incidentId }).lean();
      if (incident?.eligible && !incident.investigationId && incident.status === 'new') {
        await this.enqueue(incidentId);
      }
    } catch (err) {
      if (err.code !== 'already_running') console.error('Auto investigation:', err.message);
    }
  }

  async enqueue(incidentId) {
    if (!this.llm.configured) {
      throw new AppError(503, 'llm_not_configured', 'Set GROQ_API_KEY in .env and restart');
    }
    // Claimed before any await so two requests cannot both start one.
    if (this.#claimed.has(incidentId)) {
      throw new AppError(409, 'already_running', 'This incident is already being investigated');
    }
    this.#claimed.add(incidentId);
    try {
      if (!(await Incident.exists({ incidentId }))) {
        throw new AppError(404, 'not_found', 'Incident not found');
      }
      if (await Investigation.exists({ incidentId, status: { $in: ACTIVE_STATUSES } })) {
        throw new AppError(409, 'already_running', 'This incident is already being investigated');
      }
      const { investigationId } = await Investigation.create({ incidentId });
      await Incident.updateOne({ incidentId }, { investigationId, status: 'investigating' });
      this.#push(investigationId, incidentId);
      return investigationId;
    } catch (err) {
      this.#claimed.delete(incidentId);
      throw err;
    }
  }

  #push(investigationId, incidentId) {
    this.#claimed.add(incidentId);
    this.#queue.push({ investigationId, incidentId });
    this.#pump();
  }

  #pump() {
    while (!this.#stopped && this.#active < this.concurrency && this.#queue.length) {
      this.#active += 1;
      this.#run(this.#queue.shift());
    }
  }

  async #run({ investigationId, incidentId }) {
    const emit = (progress) => this.bus?.emit('investigation', progress);
    try {
      await investigate(investigationId, { llm: this.llm, knowledge: this.knowledge, emit });
    } catch (err) {
      console.error(`Investigation ${investigationId} failed:`, err);
      await this.#fail(investigationId, incidentId, 'The investigation stopped unexpectedly');
    }
    this.#active -= 1;
    this.#claimed.delete(incidentId);
    emit({ investigationId, incidentId, agent: null, status: 'finished' });
    this.bus?.emit('incidents', [incidentId]);
    this.#pump();
    if (this.#active === 0 && this.#queue.length === 0) {
      this.#idle.splice(0).forEach((resolve) => resolve());
    }
  }

  async #fail(investigationId, incidentId, error) {
    await Investigation.updateOne(
      { investigationId },
      { status: 'failed', error, finishedAt: new Date() },
    );
    await Incident.updateOne({ incidentId, status: 'investigating' }, { status: 'new' });
  }

  /** After a restart: runs that were mid-way are marked failed; queued ones are queued again. */
  async recover() {
    for (const run of await Investigation.find({ status: 'running' }).lean()) {
      await this.#fail(run.investigationId, run.incidentId, 'Server restarted during the run');
    }
    const queued = await Investigation.find({ status: 'queued' }).sort({ createdAt: 1 }).lean();
    for (const run of queued) {
      if (this.llm.configured) this.#push(run.investigationId, run.incidentId);
      else await this.#fail(run.investigationId, run.incidentId, 'No model is configured');
    }
  }

  whenIdle() {
    if (this.#active === 0 && this.#queue.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.#idle.push(resolve));
  }

  stop() {
    this.#stopped = true;
    for (const { timer } of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
  }
}
