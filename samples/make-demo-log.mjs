// Writes samples/demo-attack.csv: a made-up account takeover with normal activity around it.
// Timestamps end a few minutes before "now", so the events show on the 24-hour Overview.
// Run again to refresh the times:  node samples/make-demo-log.mjs
// All addresses are from the documentation ranges (RFC 5737), all people are fictional.
import { writeFileSync } from 'node:fs';

const START = Date.now() - 90 * 60_000; // story starts 90 minutes ago
const at = (minutes, seconds = 0) =>
  new Date(START + minutes * 60_000 + seconds * 1000).toISOString();

const COLUMNS = [
  'time',
  'action',
  'user',
  'ip',
  'outcome',
  'country',
  'path',
  'repo',
  'target_account',
  'role',
  'bytes_out',
  'hostname',
];
const rows = [];
const add = (time, action, user, ip, outcome, country, extra = {}) =>
  rows.push({ time, action, user, ip, outcome, country, ...extra });

// Normal working activity from the office network.
const staff = [
  ['alice.moreno', '192.0.2.14', 'laptop-am'],
  ['ben.okafor', '192.0.2.27', 'laptop-bo'],
  ['chen.wei', '192.0.2.31', 'laptop-cw'],
];
for (const [i, [user, ip, host]] of staff.entries()) {
  add(at(2 + i), 'login_success', user, ip, 'success', 'GB', { hostname: host });
  add(at(6 + i), 'file_read', user, ip, 'success', 'GB', {
    path: `/docs/q4-plan-${i + 1}.md`,
    hostname: host,
  });
  add(at(12 + i * 3), 'repo_clone', user, ip, 'success', 'GB', {
    repo: 'web-frontend',
    bytes_out: 48_000_000 + i * 1_000_000,
  });
  add(at(30 + i * 4), 'file_read', user, ip, 'success', 'GB', {
    path: '/docs/onboarding.md',
    hostname: host,
  });
}

// 1. Brute force: 14 failed logins on dana.kim from an unknown address in under 4 minutes (R001).
const ATTACKER = '198.51.100.23';
for (let n = 0; n < 14; n += 1) {
  add(at(40, n * 15), 'login_failed', 'dana.kim', ATTACKER, 'failure', 'RO');
}
// 2. Then the password works (R002: success after repeated failures).
add(at(44), 'login_success', 'dana.kim', ATTACKER, 'success', 'RO');
// 3. Straight to secrets (R006: sensitive file after a suspicious login).
add(at(46), 'file_download', 'dana.kim', ATTACKER, 'success', 'RO', { path: '/infra/prod/.env' });
add(at(47), 'file_read', 'dana.kim', ATTACKER, 'success', 'RO', {
  path: '/infra/keys/deploy_private_key.pem',
});
// 4. Persistence: a new access token (R008, raised because of the suspicious login).
add(at(49), 'token_created', 'dana.kim', ATTACKER, 'success', 'RO');
// 5. A backdoor admin account (R004) and an admin role grant (R005).
add(at(52), 'user_created', 'dana.kim', ATTACKER, 'success', 'RO', {
  target_account: 'svc-backup',
  role: 'admin',
});
add(at(53), 'role_assigned', 'dana.kim', ATTACKER, 'success', 'RO', {
  target_account: 'svc-backup',
  role: 'admin',
});
// 6. A private repository made public (R009).
add(at(58), 'repo_made_public', 'dana.kim', ATTACKER, 'success', 'RO', { repo: 'infra-config' });
// 7. A 2.4 GB transfer out (R007: above the fixed limit).
add(at(63), 'data_transfer', 'dana.kim', ATTACKER, 'success', 'RO', { bytes_out: 2_400_000_000 });

// A little normal activity after the attack, so it is not the last thing in the file.
add(at(70), 'file_read', 'alice.moreno', '192.0.2.14', 'success', 'GB', {
  path: '/docs/q4-plan-1.md',
  hostname: 'laptop-am',
});
add(at(75), 'login_failed', 'ben.okafor', '192.0.2.27', 'failure', 'GB', { hostname: 'laptop-bo' });
add(at(75, 20), 'login_success', 'ben.okafor', '192.0.2.27', 'success', 'GB', {
  hostname: 'laptop-bo',
});

rows.sort((a, b) => a.time.localeCompare(b.time));
const csv = [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => r[c] ?? '').join(','))].join(
  '\n',
);
const out = new URL('./demo-attack.csv', import.meta.url);
writeFileSync(out, `${csv}\n`);
console.log(`Wrote ${rows.length} events to ${out.pathname}`);
