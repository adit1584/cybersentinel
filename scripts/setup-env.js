// Creates .env from .env.example with freshly generated local secrets. Never overwrites.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
const examplePath = fileURLToPath(new URL('../.env.example', import.meta.url));

if (existsSync(envPath)) {
  console.log('.env already exists; leaving it untouched.');
} else {
  const secrets = {
    JWT_SECRET: randomBytes(48).toString('base64url'),
    ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  };
  const content = readFileSync(examplePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => {
      const [key] = line.split('=');
      return secrets[key] ? `${key}=${secrets[key]}` : line;
    })
    .join('\n');
  writeFileSync(envPath, content, { flag: 'wx' });
  console.log('Created .env with generated JWT_SECRET and ENCRYPTION_KEY.');
}
