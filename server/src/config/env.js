import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const boolean = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(5000),
  CLIENT_URL: z.url().default('http://localhost:5173'),
  MONGODB_URI: z
    .string()
    .min(1)
    .default('mongodb://127.0.0.1:27017/cybersentinel?directConnection=true'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters (run `npm run setup`)'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  COOKIE_SECURE: boolean.default(false),
  // Off: after the first (admin) account, only an admin creates accounts.
  // On: anyone who can reach the app may sign up, always as an analyst.
  ALLOW_SIGNUP: boolean.default(false),
  ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, {
    message: 'ENCRYPTION_KEY must be 32 bytes, base64 encoded (run `npm run setup`)',
  }),
  GROQ_API_KEY: z.string().optional(),
  GROQ_TEXT_MODEL: z.string().default('openai/gpt-oss-120b'),
  GROQ_RPM_LIMIT: z.coerce.number().int().positive().default(30),
  GROQ_TPM_LIMIT: z.coerce.number().int().positive().default(8000),
  LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  LLM_DEV_CACHE: boolean.default(false),
  EVAL_MODE: boolean.default(false),
  EMBEDDING_MODEL: z.string().default('Xenova/all-MiniLM-L6-v2'),
  JOB_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(1),
  AUTO_INVESTIGATE: boolean.default(true),
  INVESTIGATION_SETTLE_SECONDS: z.coerce.number().min(0).max(600).default(20),
  SIMULATION_MODE: z
    .literal('true', { message: 'SIMULATION_MODE=true is the only supported value' })
    .default('true'),
});

// Treat `KEY=` (empty) the same as unset so defaults apply.
const present = Object.fromEntries(
  Object.entries(process.env).filter(([, v]) => v !== '' && !v.startsWith('#')),
);
const parsed = schema.safeParse(present);

if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}

export const env = Object.freeze(parsed.data);
