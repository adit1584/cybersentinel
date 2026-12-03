// Model and runbook setup shared by the evaluation scripts. The cache is always off.
import mongoose from 'mongoose';
import { LlmClient } from '../../server/src/agents/llmClient.js';
import { env } from '../../server/src/config/env.js';
import { connectDb, MANUAL_SCHEMA } from '../../server/src/config/db.js';
import { createEmbedder } from '../../server/src/rag/embedder.js';
import { Knowledge } from '../../server/src/rag/knowledge.js';

export function modelClient(model = env.GROQ_TEXT_MODEL) {
  const llm = new LlmClient({
    apiKey: env.GROQ_API_KEY,
    model,
    rpm: env.GROQ_RPM_LIMIT,
    tpm: env.GROQ_TPM_LIMIT,
    temperature: env.LLM_TEMPERATURE,
    timeoutMs: env.LLM_TIMEOUT_MS,
    cache: false,
  });
  if (!llm.configured) throw new Error('Set GROQ_API_KEY in .env first');
  return llm;
}

const KEEP = new Set(['documents', 'chunks']);

/** Empty everything except the runbook corpus, which is slow to rebuild and never changes. */
export async function clearEventData() {
  for (const model of Object.values(mongoose.models)) {
    if (KEEP.has(model.collection.name)) continue;
    await model.collection.drop().catch((err) => {
      if (err.codeName !== 'NamespaceNotFound') throw err;
    });
    await model.createCollection();
    await model.createIndexes();
  }
}

export async function openEvalDb(name = 'cybersentinel_eval_agents') {
  if (!/^cybersentinel_(eval|test_)/.test(name)) throw new Error(`Refusing to use ${name}`);
  const host = process.env.EVAL_MONGODB_HOST ?? 'mongodb://127.0.0.1:27017';
  await connectDb(`${host}/${name}?directConnection=true`, MANUAL_SCHEMA);
  const knowledge = new Knowledge({ embed: createEmbedder(env.EMBEDDING_MODEL) });
  await clearEventData();
  await knowledge.seed();
  // The search index picks up new passages shortly after they are written.
  for (let i = 0; i < 60 && (await knowledge.retrieve(['incident'])).length === 0; i += 1) {
    await new Promise((r) => setTimeout(r, 1000));
  }
  return knowledge;
}
