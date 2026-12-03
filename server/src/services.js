// Wires the long-lived pieces together from the environment.
import { LlmClient } from './agents/llmClient.js';
import { env } from './config/env.js';
import { InvestigationRunner } from './jobs/runner.js';
import { Ingestor } from './pipeline/ingest.js';
import { createEmbedder } from './rag/embedder.js';
import { Knowledge } from './rag/knowledge.js';

export function createServices({
  ingestor = new Ingestor(),
  llm = new LlmClient({
    apiKey: env.GROQ_API_KEY,
    model: env.GROQ_TEXT_MODEL,
    rpm: env.GROQ_RPM_LIMIT,
    tpm: env.GROQ_TPM_LIMIT,
    temperature: env.LLM_TEMPERATURE,
    timeoutMs: env.LLM_TIMEOUT_MS,
    cache: env.LLM_DEV_CACHE && !env.EVAL_MODE,
  }),
  knowledge = new Knowledge({ embed: createEmbedder(env.EMBEDDING_MODEL) }),
  runner,
} = {}) {
  const jobs =
    runner ??
    new InvestigationRunner({
      llm,
      knowledge,
      bus: ingestor.bus,
      concurrency: env.JOB_CONCURRENCY,
      auto: env.AUTO_INVESTIGATE,
      settleMs: env.INVESTIGATION_SETTLE_SECONDS * 1000,
    });
  ingestor.bus.on('incidents', (ids) => jobs.schedule(ids));
  return { ingestor, llm, knowledge, runner: jobs };
}
