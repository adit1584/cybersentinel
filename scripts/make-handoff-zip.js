// Zip a fresh clone of the repository: committed files and history only, so .env, installed
// packages and caches cannot be included. Refuses if a local secret appears anywhere in it.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (cmd, args, cwd = root) =>
  execFileSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 29 });

if (run('git', ['status', '--porcelain']).trim()) {
  console.error('Commit your changes first: only committed files go into the zip.');
  process.exit(1);
}

const secrets = existsSync(join(root, '.env'))
  ? readFileSync(join(root, '.env'), 'utf8')
      .split(/\r?\n/)
      .filter((l) => /^(GROQ_API_KEY|JWT_SECRET|ENCRYPTION_KEY)=/.test(l))
      .map((l) =>
        l
          .slice(l.indexOf('=') + 1)
          .split('#')[0]
          .trim(),
      )
      .filter((v) => v.length > 8)
  : [];
const history = run('git', ['log', '-p', '--all']);
if (secrets.some((s) => history.includes(s))) {
  console.error('A secret from .env is in the git history. Not creating the zip.');
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), 'cs-zip-'));
const out = join(root, 'cybersentinel-handoff.zip');
try {
  const clone = join(work, 'cybersentinel');
  run('git', ['clone', '--quiet', '--no-hardlinks', root, clone]);
  // The clone remembers the local path it came from; the recipient does not need it.
  run('git', ['remote', 'remove', 'origin'], clone);
  rmSync(join(clone, '.git', 'logs'), { recursive: true, force: true });
  rmSync(out, { force: true });
  if (process.platform === 'win32') {
    // Windows' own tar writes zip files; Git's tar (often first on PATH) does not.
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    run(tar, ['-a', '-c', '-f', out, 'cybersentinel'], work);
  } else {
    run('zip', ['-qr', out, 'cybersentinel'], work);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(`written ${out} (${(statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);
