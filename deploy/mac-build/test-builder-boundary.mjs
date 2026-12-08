import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { toolchainInputNames } from '../../scripts/build-toolchain-state.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));

test('registry body timeouts retry within the limit and a bad signature still fails', () => {
  const source = fs.readFileSync(path.join(directory, 'container-phase.sh'), 'utf8');
  const signatureCheck = source.match(/^verify_package_signatures\(\) \{[\s\S]*?^\}/m)?.[0];
  assert.ok(signatureCheck);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'signature-retry-'));
  const timeout =
    'Failed to request the packument endpoint (at registry): error decoding response body for url (registry): request or response body error: operation timed out';
  const fixture = [
    signatureCheck,
    'attempts=0',
    'sleep() { :; }',
    'success_at="$1"; diagnostic="$2"',
    'pnpm() { attempts=$((attempts + 1)); test "$attempts" -eq "$success_at" && return 0; printf "%s\\n" "$diagnostic"; return 1; }',
    'verify_package_signatures; result=$?; printf "%s\\n" "$attempts"; exit "$result"',
  ].join('\n');

  try {
    for (const [successAt, diagnostic, status, attempts] of [
      ['2', timeout, 0, '2'],
      ['4', timeout, 1, '3'],
      ['2', 'Signature does not match the package integrity', 1, '1'],
    ]) {
      const result = spawnSync('bash', ['-c', fixture, 'fixture', successAt, diagnostic], {
        encoding: 'utf8',
        env: { PATH: process.env.PATH, TMPDIR: scratch },
      });
      assert.equal(result.status, status, result.stderr);
      assert.equal(result.stdout.trim(), attempts);
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('Linux builder installs system certificate roots before package bootstrapping', () => {
  const source = fs.readFileSync(path.join(directory, 'Dockerfile'), 'utf8');
  const certificates = source.indexOf('ca-certificates=');
  const bootstrap = source.indexOf(
    'npm ci --prefix /opt/analytics-builder-profile/build-toolchain',
  );

  assert.ok(certificates >= 0 && certificates < bootstrap);
  assert.match(source, /ca-certificates=\d{8}(?:[+~]deb\d+u\d+)?\s/);
  assert.match(source, /test -s \/etc\/ssl\/certs\/ca-certificates\.crt/);
  assert.doesNotMatch(source, /strict-ssl=false|NODE_TLS_REJECT_UNAUTHORIZED=0|--insecure/);
});

test('Linux builder installs and verifies independently locked npm and pnpm graphs', () => {
  const source = fs.readFileSync(path.join(directory, 'Dockerfile'), 'utf8');
  const npm = JSON.parse(
    fs.readFileSync(path.join(directory, '../../build-toolchain/UPSTREAM.json')),
  );
  const pnpm = JSON.parse(
    fs.readFileSync(path.join(directory, 'pnpm-toolchain/package-lock.json')),
  );
  const root = JSON.parse(fs.readFileSync(path.join(directory, '../../package.json')));

  assert.equal(npm.npm, '12.2.2');
  assert.equal(pnpm.packages['node_modules/pnpm'].version, '12.23.0');
  assert.equal(root.packageManager, 'pnpm@12.23.0');
  const pnpmManifest = JSON.parse(
    fs.readFileSync(path.join(directory, 'pnpm-toolchain/package.json')),
  );
  assert.deepEqual(pnpmManifest.allowScripts, { 'pnpm@12.23.0': true });
  assert.match(source, /pnpm-toolchain --workspaces=false --strict-allow-scripts/);
  assert.match(source, /npm ci --prefix \/opt\/analytics-builder-profile\/build-toolchain/);
  assert.match(
    source,
    /npm ci --prefix \/opt\/analytics-builder-profile\/deploy\/mac-build\/pnpm-toolchain/,
  );
  assert.match(source, /rm -rf \/usr\/local\/lib\/node_modules\/npm/);
  assert.match(
    source,
    /node \/opt\/analytics-builder-profile\/deploy\/mac-build\/verify-toolchain\.mjs/,
  );
  assert.doesNotMatch(source, /npm install --global/);
});

test('Linux builder context admits only the reviewed toolchain inputs', () => {
  const source = fs.readFileSync(path.join(directory, 'Dockerfile.dockerignore'), 'utf8');
  assert.match(source, /^\*\*$/m);
  assert.match(source, /^!build-toolchain\/package-lock\.json$/m);
  assert.match(source, /^!deploy\/mac-build\/pnpm-toolchain\/package-lock\.json$/m);
  assert.doesNotMatch(source, /^!.*(?:node_modules|\.ai-work|\.env)/m);
  for (const pattern of [
    'build-toolchain/**',
    'scripts/**',
    'deploy/**',
    'deploy/mac-build/**',
    'deploy/mac-build/pnpm-toolchain/**',
    '**/node_modules',
    '**/.ai-work',
    '**/.env*',
  ])
    assert.ok(source.split('\n').includes(pattern), `Missing closed context rule: ${pattern}`);
  const files = [
    ...toolchainInputNames.map(name => `build-toolchain/${name}`),
    'scripts/build-toolchain-state.mjs',
    'scripts/build-toolchain-cache.mjs',
    'deploy/mac-build/Dockerfile',
    'deploy/mac-build/Dockerfile.dockerignore',
    'deploy/mac-build/verify-toolchain.mjs',
    'deploy/mac-build/pnpm-toolchain/package.json',
    'deploy/mac-build/pnpm-toolchain/.npmrc',
    'deploy/mac-build/pnpm-toolchain/package-lock.json',
  ];
  const admittedFiles = source
    .split('\n')
    .filter(line => line.startsWith('!') && !line.endsWith('/'))
    .map(line => line.slice(1));
  assert.deepEqual(admittedFiles.sort(), files.sort());
  for (const filename of files) {
    assert.ok(fs.statSync(path.join(directory, '../..', filename)).isFile(), filename);
  }
});

test('installed builder retains full and production audits for the compatibility-input graph', () => {
  const source = fs.readFileSync(path.join(directory, 'verify-toolchain.mjs'), 'utf8');
  assert.match(source, /path\.join\(npmPrefix, 'compat'\)/);
  assert.match(source, /for \(const argumentsList of \[\[\], \['--omit=dev'\]\]\)/);
  assert.match(source, /'--audit-level=low'/);
  assert.doesNotMatch(source, /--audit-level=(?:high|critical)|--no-audit/);
});

test('release qualification uses fresh dependency inputs rather than restoring package-manager caches', () => {
  const source = fs.readFileSync(path.join(directory, '../../.github/workflows/cd.yml'), 'utf8');
  assert.match(source, /package-manager-cache: false/);
  assert.doesNotMatch(source, /^\s*cache:\s*pnpm\s*$/m);
  assert.doesNotMatch(source, /uses:\s*actions\/cache(?:\/restore)?@/);
  assert.match(source, /pnpm install --frozen-lockfile/);
  assert.match(source, /pnpm run audit:all/);
  assert.match(source, /pnpm run audit:prod/);
});

test('isolated acceptance generates an ephemeral administrator password for each build', () => {
  const source = fs.readFileSync(path.join(directory, 'container-phase.sh'), 'utf8');
  assert.match(source, /randomBytes\(24\)\.toString\('hex'\)/);
  assert.match(source, /UMAMI_PASSWORD="\$fixture_admin_password"/);
  assert.match(source, /unset fixture_admin_password/);
  assert.doesNotMatch(source, /UMAMI_PASSWORD=[a-zA-Z0-9_-]/);
});

for (const script of ['release.sh', 'publish.sh']) {
  for (const argumentsList of [
    [],
    ['v4.2.185', 'config.json', 'jacob-m3', 'key.pem', '--publish'],
  ]) {
    test(`legacy ${script} stops before all operations: ${argumentsList.length} arguments`, () => {
      const result = spawnSync('/bin/bash', [path.join(directory, script), ...argumentsList], {
        encoding: 'utf8',
        env: { PATH: '/usr/bin:/bin' },
      });
      assert.equal(result.status, 78);
      assert.match(result.stderr, /retired/);
      assert.equal(result.stdout, '');
    });
  }
}

test('unsigned controller cannot run from a checkout', () => {
  const result = spawnSync('/bin/bash', [path.join(directory, 'build-unsigned.sh'), 'check'], {
    encoding: 'utf8',
    env: { HOME: process.env.HOME, PATH: '/usr/bin:/bin' },
  });
  assert.equal(result.status, 78);
  assert.match(result.stderr, /reviewed installed/);
});

test('legacy transport signing rejects a key path before touching it', () => {
  const result = spawnSync(
    process.execPath,
    [
      path.join(directory, '../../scripts/mac-artifact-transport.mjs'),
      'sign',
      '--output',
      '/unavailable/candidate-output',
      '--key',
      '/unavailable/private-key',
    ],
    { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Checkout-controlled signing is retired/);
  assert.doesNotMatch(result.stderr, /ENOENT|private-key/);
  assert.equal(result.stdout, '');
});

test('unsigned builder uses its installed policy to bind the exact application and release line', () => {
  const source = fs.readFileSync(path.join(directory, 'build-unsigned.sh'), 'utf8');
  assert.match(
    source,
    /"\$installed_root\/deploy\/mac-build\/public-environment\.mjs" "\$configuration" release-identity "\$tag"/,
  );
  assert.ok(source.indexOf('release-identity') < source.indexOf('bundle create'));
});

test('public release identity command admits only the exact Avasan profile and v5 tag', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'classroom-release-identity-'));
  const filename = path.join(root, 'configuration.json');
  const configuration = {
    schema_version: 1,
    site: 'analytics.avasan.org',
    repository: 'anderson-webops/analytics.avasan.org',
    environment: {
      PUBLIC_URL: 'https://analytics.avasan.org',
      CLIENT_IP_HEADER: 'x-real-ip',
      CLASSROOM_MODE: '1',
      PRIVATE_MODE: '1',
      DISABLE_PUBLIC_SHARES: '1',
      DISABLE_TELEMETRY: '1',
      NEXT_TELEMETRY_DISABLED: '1',
      DISABLE_UPDATES: '1',
      ENABLE_UPDATE_CHECKS: '0',
      MCP_ENABLED: '0',
      SKIP_BUILD_GEO: '1',
    },
  };
  try {
    fs.writeFileSync(filename, JSON.stringify(configuration));
    for (const [tag, accepted] of [
      ['v5.0.1', true],
      ['v4.2.188', false],
      ['v6.0.0', false],
      ['v5.0.1\n', false],
    ]) {
      const result = spawnSync(
        process.execPath,
        [path.join(directory, 'public-environment.mjs'), filename, 'release-identity', tag],
        {
          encoding: 'utf8',
          env: { PATH: '/usr/bin:/bin' },
        },
      );
      assert.equal(result.status, accepted ? 0 : 1);
      assert.equal(
        result.stdout,
        accepted ? `${configuration.site}\n${configuration.repository}\n` : '',
      );
    }
    configuration.environment.MCP_ENABLED = '1';
    fs.writeFileSync(filename, JSON.stringify(configuration));
    const result = spawnSync(
      process.execPath,
      [path.join(directory, 'public-environment.mjs'), filename, 'release-identity', 'v5.0.1'],
      {
        encoding: 'utf8',
        env: { PATH: '/usr/bin:/bin' },
      },
    );
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /classroom privacy profile/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('unsigned builder retains the disposable guest and independent signature boundary', () => {
  const source = fs.readFileSync(path.join(directory, 'build-unsigned.sh'), 'utf8');
  assert.match(source, /--mount none/);
  assert.match(source, /--ssh-agent=false/);
  assert.match(source, /--network none --user 0:0 --privileged/);
  assert.match(source, /colima --profile "\$profile" delete --force --data/);
  assert.match(source, /--save-config=false --activate=false --ssh-config=false/);
  assert.match(source, /type=volume,src=\$volume,dst=\/work,volume-nocopy/);
  assert.match(source, /refs\/remotes\/origin\/main/);
  assert.doesNotMatch(
    source,
    /type=bind|docker\.sock|private-key\.pem|publish\.sh|gh release|transport\.mjs["']? sign/,
  );
  assert.ok(source.indexOf('--mount none') < source.indexOf('container-phase.sh build'));
});

test('every supervised phase stays within the existing time and output bounds', () => {
  const source = fs.readFileSync(path.join(directory, 'build-unsigned.sh'), 'utf8');
  const phases = [...source.matchAll(/run-bounded\.mjs" "\$output\/([^"\n]+)" (\d+) (\d+)/g)];
  assert.deepEqual(
    phases.map(([, name]) => name),
    ['build.log', 'classroom.log', 'accept.log', 'collect.log'],
  );
  for (const [, , seconds, bytes] of phases) {
    assert.ok(Number(seconds) >= 1 && Number(seconds) <= 7200);
    assert.ok(Number(bytes) >= 1 && Number(bytes) <= 8 * 1024 * 1024);
  }
  assert.match(source, /freshVmDestroyed:destroyed==='true'/);
  assert.match(source, /defaultBuilderRestored:restored==='true'/);
});

test('bounded single-file Docker logs explicitly disable incompatible compression', () => {
  const source = fs.readFileSync(path.join(directory, 'build-unsigned.sh'), 'utf8');
  const logging = [...source.matchAll(/--log-driver local[^\n]+/g)];
  assert.equal(logging.length, 3);
  for (const [options] of logging) {
    assert.match(options, /--log-opt max-size=8m/);
    assert.match(options, /--log-opt max-file=1/);
    assert.match(options, /--log-opt compress=false/);
  }
});
