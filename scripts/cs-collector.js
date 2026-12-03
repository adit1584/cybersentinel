// Tail a JSON-lines file and forward new lines to a generic webhook connector (Tier 3).
// Usage: node scripts/cs-collector.js --file app.log --url <webhook url> --secret <secret>
import { createHmac, randomUUID } from 'node:crypto';
import { open, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    file: { type: 'string' },
    url: { type: 'string' },
    secret: { type: 'string', default: process.env.CS_SECRET },
    once: { type: 'boolean' },
  },
});
if (!values.file || !values.url || !values.secret) {
  console.error('Usage: --file <jsonl> --url <webhook url> --secret <secret> [--once]');
  process.exit(1);
}

let offset = values.once ? 0 : (await stat(values.file)).size;
let partial = '';

async function send(events) {
  const body = JSON.stringify(events);
  const response = await fetch(values.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CS-Delivery': randomUUID(),
      'X-CS-Signature': `sha256=${createHmac('sha256', values.secret).update(body).digest('hex')}`,
    },
    body,
  });
  console.log(`sent ${events.length}: ${response.status} ${await response.text()}`);
}

async function poll() {
  const { size } = await stat(values.file);
  if (size < offset) offset = 0; // the file was rotated
  if (size === offset) return;
  const handle = await open(values.file);
  const buffer = Buffer.alloc(Math.min(size - offset, 512 * 1024));
  await handle.read(buffer, 0, buffer.length, offset);
  await handle.close();
  offset += buffer.length;
  const lines = (partial + buffer.toString('utf8')).split('\n');
  partial = lines.pop();
  const events = [];
  for (const line of lines.filter((l) => l.trim())) {
    try {
      events.push(JSON.parse(line));
    } catch {
      console.warn('skipped a line that is not JSON');
    }
  }
  for (let i = 0; i < events.length; i += 200) await send(events.slice(i, i + 200));
}

if (values.once) {
  partial = '';
  await poll();
  if (partial.trim()) await send([JSON.parse(partial)]);
} else {
  console.log(`watching ${values.file}`);
  for (;;) {
    await poll().catch((err) => console.error(err.message));
    await new Promise((r) => setTimeout(r, 1000));
  }
}
