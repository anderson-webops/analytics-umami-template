import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

process.umask(0o077);
const [checkout, tag, run, ...extra] = process.argv.slice(2);
assert(checkout && run && /^v\d+\.\d+\.\d+$/.test(tag) && extra.length === 0);
const home = os.homedir();
const root = path.join(home, 'Library/Application Support/AndersonArtifactBuilder');
assert.equal(import.meta.dirname, path.join(root, 'analytics-release-v1'));
assert.equal(process.version, 'v26.13.1');
const installed = path.join(root, 'analytics-v1');
const entry = path.join(installed, 'trusted-analytics-signer.mjs');
const { validateAnalyticsReleaseIdentity } = await import(
  pathToFileURL(path.join(installed, 'mac-artifact-transport.mjs'))
);
const { validateAnalyticsApproval, validateAnalyticsManifest, builderFingerprint } = await import(
  pathToFileURL(entry)
);
const env = { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' };
const git = (...argumentsList) =>
  execFileSync('/usr/bin/git', ['-C', checkout, ...argumentsList], { encoding: 'utf8' }).trim();
const gh = (...argumentsList) =>
  execFileSync('/opt/homebrew/bin/gh', argumentsList, {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 ** 2,
  }).trim();
const json = filename => JSON.parse(fs.readFileSync(filename));
const serialize = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const digest = data => createHash('sha256').update(data).digest('hex');
const save = (filename, data) => fs.writeFileSync(filename, data, { flag: 'wx', mode: 0o600 });
const readRun = filename => fs.readFileSync(path.join(run, filename), 'utf8');
const readSource = file => execFileSync('/usr/bin/git', ['-C', checkout, 'show', `HEAD:${file}`]);
const check = JSON.parse(execFileSync(process.execPath, [entry, 'check'], { env }));
assert.deepEqual(check, {
  installation: 'verified',
  publicKeySha256: builderFingerprint,
  privateKeyRead: false,
});

const commit = git('rev-parse', 'HEAD');
const tree = git('rev-parse', 'HEAD^{tree}');
const packageVersion = JSON.parse(readSource('package.json')).version;
const config = readSource('deploy/mac-build/public-template.json');
const { site, repository } = JSON.parse(config);
validateAnalyticsReleaseIdentity(site, repository, tag);
assert.notEqual(
  site,
  'analytics.avasan.org',
  'Avasan requires separate classroom and owner-recovery evidence',
);
assert.equal(packageVersion, tag.slice(1));
const contract = readSource('deploy/runtime-artifact.json');
assert.equal(JSON.parse(contract).deployment.applicationId, site);
const endpoint = `repos/${repository}`;
const api = (resource, ...argumentsList) =>
  JSON.parse(gh('api', ...argumentsList, `${endpoint}/${resource}`));
const tagObject = git('rev-parse', `refs/tags/${tag}`);
function verifySource() {
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(git('rev-parse', 'HEAD'), commit);
  assert.equal(api('git/ref/heads/main').object.sha, commit);
  const ref = api(`git/ref/tags/${tag}`).object;
  assert.deepEqual([ref.type, ref.sha], ['tag', tagObject]);
  const tagged = api(`git/tags/${tagObject}`);
  assert.deepEqual([tagged.tag, tagged.object.type, tagged.object.sha], [tag, 'commit', commit]);
}
verifySource();

const output = path.join(run, 'unsigned');
const input = path.join(output, 'assets');
const state = json(path.join(output, 'builder-state.json'));
assert.deepEqual(
  [state.commit, state.tree, state.status, state.exitCode],
  [commit, tree, 'finished', 0],
);
assert(state.freshVmDestroyed && state.defaultBuilderRestored && state.hostMounts === 'none');
assert(
  ['sshAgentForwarded', 'privateKeyRead', 'publicationAttempted', 'productionActivated'].every(
    field => state[field] === false,
  ),
);
assert.equal(readRun('controller.exit').trim(), '0');
assert.equal(readRun('cleanup.exit').trim(), '0');
assert.equal(readRun('context-before.txt'), readRun('context-after.txt'));
assert.equal(readRun('profiles-before.jsonl'), readRun('profiles-after.jsonl'));
assert.equal(
  git('bundle', 'list-heads', path.join(output, 'source.bundle')),
  `${commit} HEAD\n${tagObject} refs/tags/${tag}`,
);
const metrics = {};
for (const phase of ['build', 'accept', 'collect']) {
  assert.equal(json(path.join(output, `${phase}.log.metrics.json`)).exit_code, 0);
  const log = fs.readFileSync(path.join(output, `${phase}.log`));
  assert(log.length <= (phase === 'collect' ? 1024 ** 2 : 8 * 1024 ** 2));
  metrics[phase] = digest(log);
  if (phase === 'build') {
    assert.match(log.toString(), /packages have verified registry signatures/);
    assert.match(
      log.toString(),
      /PostgreSQL 17 dump\/restore, existing ledger, idempotency and bundled startup passed/,
    );
  }
  if (phase === 'accept') {
    assert.match(
      log.toString(),
      /Exact copied runtime, missing-module regression, and final hashes passed/,
    );
    assert.match(log.toString(), /using synthetic owners only/);
  }
}

const names = [
  `${site}-${tag}-linux-arm64-runtime.tar.gz`,
  'anderson-runtime-manifest.json',
  'public-build-configuration.json',
  'acceptance-receipt.json',
].sort();
const signedNames = [...names, 'anderson-runtime-manifest.sig', 'SHA256SUMS'].sort();
async function inventory(directory, expected) {
  assert.deepEqual(fs.readdirSync(directory).sort(), expected);
  const files = {};
  for (const name of expected) {
    const location = path.join(directory, name);
    const info = fs.lstatSync(location);
    assert(
      info.isFile() &&
        info.nlink === 1 &&
        info.uid === process.getuid() &&
        (info.mode & 0o022) === 0,
    );
    assert(info.size > 0 && info.size <= (name.endsWith('.tar.gz') ? 1024 ** 3 : 8 * 1024 ** 2));
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(location)) hash.update(chunk);
    files[name] = { size: info.size, sha256: hash.digest('hex') };
  }
  return files;
}
const assets = await inventory(input, names);
assert.deepEqual(json(path.join(input, 'public-build-configuration.json')), JSON.parse(config));
const source = {
  repository,
  commit,
  tree,
  mainCommit: commit,
  tag,
  tagCommit: commit,
  tagType: 'tag',
  tagObject,
  worktreeClean: true,
  packageVersion,
};
const acceptance = {
  commit,
  tag,
  target: 'linux-arm64-glibc',
  productionActivated: false,
  freshVmDestroyed: true,
  hostExchangeRestricted: true,
  isolatedUnpackedAcceptance: true,
  inventoryVerified: true,
  requiredModulesVerified: true,
  missingModuleRejected: true,
  postgresRestoreVerified: true,
  sourceChecksPassed: true,
  registrySignaturesVerified: true,
  noProviderEffects: true,
  phaseLogSha256: metrics,
};
const approval = {
  schemaVersion: 1,
  site,
  repository,
  builderId: 'jacob-m3',
  commit,
  tree,
  tag,
  sourceSha256: digest(serialize(source)),
  contractSha256: digest(contract),
  acceptanceSha256: digest(serialize(acceptance)),
  assets,
  productionActivationAuthorized: false,
};
validateAnalyticsApproval(approval, source, acceptance, contract);
const manifest = path.join(input, 'anderson-runtime-manifest.json');
validateAnalyticsManifest(
  json(manifest),
  approval,
  json(path.join(input, 'acceptance-receipt.json')),
  fs.readFileSync(path.join(input, 'public-build-configuration.json')),
  contract,
);
assert(
  !json(manifest).files.some(({ path: filename }) =>
    /(?:^|\/)(?:\.ai-work|server-instructions)(?:\/|$)|SOURCE-AI-HANDOFF|OPERATOR-RESPONSE/i.test(
      filename,
    ),
  ),
);

const existing = () =>
  api('releases?per_page=100', '--paginate', '--slurp')
    .flat()
    .filter(release => release.tag_name === tag);
const releases = existing();
assert(
  releases.length === 0 ||
    (releases.length === 1 && releases[0].draft && !releases[0].assets.length),
  'Only an empty draft can receive its first signed bundle',
);
const prefix = path.join(installed, 'approvals', `${site}-${commit}`);
const destination = path.join(installed, 'releases', site, tag);
assert(!fs.existsSync(destination), 'Reconcile the existing signed output before retrying');
const documents = {
  '.source.json': serialize(source),
  '.contract.json': contract,
  '.acceptance.json': serialize(acceptance),
  '.json': serialize(approval),
};
assert(Object.keys(documents).every(extension => !fs.existsSync(prefix + extension)));
verifySource();
for (const [extension, data] of Object.entries(documents)) save(prefix + extension, data);
const signed = JSON.parse(
  execFileSync(process.execPath, [entry, 'sign', `${path.basename(prefix)}.json`, input], {
    env,
    timeout: 300000,
    encoding: 'utf8',
  }),
);
assert.deepEqual(
  [signed.output, signed.commit, signed.tag, signed.productionActivated],
  [destination, commit, tag, false],
);
const originals = await inventory(destination, signedNames);
for (const name of names) assert.deepEqual(originals[name], assets[name]);
const publicKey = createPublicKey(fs.readFileSync(path.join(root, 'public-key.pem')));
assert.equal(digest(publicKey.export({ type: 'spki', format: 'der' })), builderFingerprint);
assert(
  verify(
    null,
    fs.readFileSync(manifest),
    publicKey,
    fs.readFileSync(path.join(destination, 'anderson-runtime-manifest.sig')),
  ),
);
verifySource();
const files = signedNames.map(name => path.join(destination, name));
if (releases.length) {
  assert.deepEqual(
    existing().map(({ id, draft, assets: attached }) => [id, draft, attached.length]),
    [[releases[0].id, true, 0]],
  );
  gh('release', 'upload', tag, '-R', repository, ...files);
} else {
  assert.equal(existing().length, 0);
  gh(
    'release',
    'create',
    tag,
    '-R',
    repository,
    '--verify-tag',
    '--draft',
    '--title',
    tag,
    '--notes',
    `Verified Linux ARM64 bundle for \`${commit}\`.\n\nProduction activation is separate.`,
    ...files,
  );
}
const [draft] = existing();
assert(draft?.draft && draft.assets.length === signedNames.length);
assert(
  draft.assets.every(
    asset =>
      asset.state === 'uploaded' && asset.digest === `sha256:${originals[asset.name]?.sha256}`,
  ),
);
const readback = fs.mkdtempSync(path.join(run, 'draft-readback-'));
gh('release', 'download', tag, '-R', repository, '--dir', readback);
assert.deepEqual(await inventory(readback, signedNames), originals);
const receipt = {
  repository,
  tag,
  commit,
  tree,
  releaseId: draft.id,
  url: draft.html_url,
  assets: originals,
  draft: true,
};
save(path.join(run, 'signed-draft.json'), serialize(receipt));
console.log(JSON.stringify(receipt));
