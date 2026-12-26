import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const baseline = 'deploy/mac-build/qualified-source.json';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const sharedChecks = new Set([
  'test:build-toolchain',
  'test:picomatch',
  'test:legacy-clickhouse-inventory',
  'test:typescript-entrypoints',
  'test:component-dependencies',
  'test:development-launcher',
  'test:geo',
  'test:name-data',
  'test:braces',
  'test:build-tool-vendors',
  'test:selector-parser',
  'test:source-map',
]);

function fingerprint() {
  const hash = createHash('sha256');
  const inputs = { ...manifest };
  delete inputs.version;
  hash.update(JSON.stringify(inputs));
  for (const entry of git('ls-files', '--stage', '-z').split('\0')) {
    if (!entry) continue;
    const file = entry.slice(entry.indexOf('\t') + 1);
    if (file === baseline || file === 'package.json' || file.endsWith('.md')) continue;
    hash.update(entry).update('\0');
  }
  return hash.digest('hex');
}

function run(...args) {
  execFileSync('pnpm', args, { stdio: 'inherit' });
}

function validate() {
  const key = fingerprint();
  if (process.argv[2] === '--fingerprint') {
    console.log(key);
    return;
  }

  const approved = JSON.parse(readFileSync(baseline, 'utf8'));
  const postgres = process.argv[2] === '--postgres';
  const overlay = approved.profiles[key];
  const [runner, ...checks] = manifest.scripts.validate.split(' ');
  if (
    !Array.isArray(overlay) ||
    runner !== 'npm-run-all' ||
    checks.pop() !== 'test:unit' ||
    git('status', '--porcelain') !== ''
  ) {
    console.log('Full validation: no matching clean source qualification.');
    run('run', postgres ? 'test:postgres17-restore' : 'validate');
    return;
  }

  const tests = [...new Set([...approved.focus, ...overlay])];
  const tracked = new Set(git('ls-files', '-z').split('\0'));
  if (
    !tests.length ||
    tests.some(file => !tracked.has(file) || !/^src\/.+\.test\.tsx?$/.test(file))
  ) {
    throw new Error('Invalid release test selection');
  }

  console.log('Shared validation:', approved.template.commit, key);
  if (postgres) {
    const args = approved.reportDatabaseProfiles.includes(key) ? ['--report-release'] : [];
    run('run', 'test:postgres17-restore', ...args);
    return;
  }
  console.log('Reused checks:', checks.filter(check => sharedChecks.has(check)).join(' '));
  console.log('Release tests:', tests.join(' '));
  run('exec', 'npm-run-all', ...checks.filter(check => !sharedChecks.has(check)));
  run('run', 'test:unit', ...tests);
}

validate();
