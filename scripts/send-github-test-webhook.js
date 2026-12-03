// Signs a sample GitHub delivery and posts it, exactly as GitHub would.
// Usage: node scripts/send-github-test-webhook.js --url <url> --secret <secret> [--event member]
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { signBody } from '../server/src/connectors/github.js';

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    secret: { type: 'string', default: process.env.GITHUB_TEST_SECRET },
    event: { type: 'string', default: 'member' },
  },
});

const base = {
  sender: { login: 'octo-admin', id: 1, type: 'User' },
  repository: { full_name: 'acme/infra', default_branch: 'main' },
};
const samples = {
  member: {
    action: 'added',
    member: { login: 'new-collaborator' },
    changes: { permission: { to: 'admin' } },
  },
  deploy_key: { action: 'created', key: { title: 'ci-deploy', read_only: false } },
  push: { ref: 'refs/heads/main', commits: [{ message: 'Update config' }] },
  public: {},
};

if (!values.url || !values.secret || !samples[values.event]) {
  console.error(
    `Usage: --url <webhook url> --secret <secret> [--event ${Object.keys(samples).join('|')}]`,
  );
  process.exit(1);
}

const body = JSON.stringify({ ...base, ...samples[values.event] });
const response = await fetch(values.url, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-GitHub-Event': values.event,
    'X-GitHub-Delivery': randomUUID(),
    'X-Hub-Signature-256': signBody(body, values.secret),
  },
  body,
});
console.log(response.status, await response.text());
process.exitCode = response.ok ? 0 : 1;
