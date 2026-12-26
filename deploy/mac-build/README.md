# Mac-built Linux ARM64 artifacts

Build, acceptance, signing and publication are separate trust boundaries.
Production activation remains a protected host operation.

## Reviewed local tools

The legacy checkout-controlled `release.sh`, `publish.sh` and transport `sign`
entrypoints fail
closed. Build through a separately reviewed, owner-only installation of
`build-unsigned.sh` under
`~/Library/Application Support/AndersonArtifactBuilder/analytics-builder-v1/`.
Its hash inventory includes the launcher and its source-independent helpers.
Its installation metadata pins the fixed Node 26.13.1/npm 12.2.2/pnpm 12.23.0/
PostgreSQL 17 Linux ARM64 toolchain archive.

Invoke the installed tool from a fresh environment containing only `HOME`,
`USER`, `LOGNAME`, `PATH` and `LANG`:

```sh
env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" \
  PATH=/usr/bin:/bin:/usr/sbin:/sbin LANG=en_US.UTF-8 \
  /bin/bash "$HOME/Library/Application Support/AndersonArtifactBuilder/analytics-builder-v1/build-unsigned.sh" \
  build /absolute/clean/source v4.x.y /absolute/public-config.json /absolute/new-run-directory
```

The source must be clean, match its annotated tag and local origin/main, and
have aligned package/tag versions. The public configuration identifies exactly
one application and repository. The reviewed builder scope currently covers the
template example host and the v4 sites listed in the release identity check,
including Powell’s Art for Humans.
The Avasan identity policy admits only its own repository on v5 and retains its
closed classroom configuration. Cross-application identities and crossed major
lines are rejected by the same installed policy used for signing.

Avasan signing additionally requires independently approved classroom privacy,
current two-factor and sole-owner provisioning acceptance, plus its classroom,
database-recovery and isolated-finalization host capabilities. Generic fixture
results do not satisfy those fields. Its classroom-specific runtime acceptance,
Node 26 migration and host-adapter compatibility require separate exact-artifact
validation; the identity policy does not establish that acceptance or alter the
existing host finalizer. The generic production GeoIP requirement remains intact.

## Disposable build and acceptance

The builder holds the shared build/GC lock and preserves the existing local
builder configuration. Each release uses a new four-CPU, eight-GiB ARM64 VM
with no host-directory mounts, SSH agent or forwarded ports. Source and public
configuration enter through a Git bundle and Docker stdin. Containers receive
only explicit release identifiers and synthetic database credentials.

The unprivileged build has a seven-GiB memory limit, 1,024-PID limit and bounded
output/time. It verifies frozen dependencies, registry signatures, full and
production audits, source tests, migration/restore regressions, production
compilation and native bindings. Fresh per-VM dependency volumes demonstrate a
cache-free build; existing useful caches remain intact.

Release validation reuses the full signed template result recorded in
`qualified-source.json` only for reviewed input fingerprints. Version numbers
and Markdown are independent of this test selection. The fingerprint covers
the remaining package manifest, tracked source, file modes, dependencies,
migrations, tests and build scripts. Each matching fork exercises the report
and startup paths plus its changed test files. A dirty checkout or unknown
fingerprint uses the full suite. Ordinary `pnpm run validate` remains full.

Only reviewed forks with matching database inputs appear in
`reportDatabaseProfiles`. They exercise migration paths, PostgreSQL restore,
login recovery, heatmap budgets and replay retention. Unrelated database
scenarios use the shared result. A different migration ledger requires the
full database suite. The production build supplies the API client and MCP
package types before validation, including on a clean builder.

Refresh a profile only after verifying a full template result and comparing
the fork against it and its retained release. Include every overlay test and
the affected behavior. Record the template commit and archive digest and the
output of `node deploy/mac-build/validate-source.mjs --fingerprint`. The
fingerprint selects tests; it grants no signing or publication authority.
Every package still needs fresh installation, both audits, native, migration,
runtime and signature checks.

Network-disabled artifact acceptance uses nested Bubblewrap inside that fresh
VM. Its privileged container has no host share, Docker socket, signing key or
GitHub authority. Acceptance exercises the exact sealed runtime, packaged
migration tool, required modules and missing-module rejection. Only the four
bounded unsigned transport assets leave the VM. The VM and its volumes are
destroyed before a successful builder receipt is returned, then the previously
running default local builder is restored.

Raw phase logs, metrics, source bundle and builder state stay in the local run
directory. They are not release assets. A failed phase or unverified cleanup
leaves signing blocked.

## Tag-to-draft release workflow

After source checks pass, push the clean default branch and an annotated
`vMAJOR.MINOR.PATCH` tag at that commit. Its version must match
`package.json`. The installed Mac release task looks for that exact tag,
qualifies the ARM64 bundle, signs it outside the build environment, and
stages or fills an empty GitHub draft. Review its notes and publish the
draft in GitHub when ready. The task never publishes or deploys the draft.

The task runs from the owner-controlled `analytics-release-v1` installation
while the Mac is signed in and Storage is mounted. Allow Storage access
for the **Analytics Release Drafts** app when macOS requests it. The task
uses the existing GitHub session and enrolled signing key. Fork source
never receives either.
The task handles one release at a time. A failed or interrupted build keeps
its run and worktree under the owning repository's ignored `.ai-work/`
for review before retrying. Existing published releases and drafts with
assets are preserved. The installed `build-tag-draft.sh` can prepare
Avasan's exact unsigned bundle on request. Its isolated builder also
records the private-classroom browser test with synthetic accounts before
the regular sealed-runtime checks and export. Avasan remains outside
automatic draft staging and retains its site-specific acceptance gates.

## Artifact verification and publication

The separately installed `scripts/trusted-analytics-signer.mjs` verifies an
owner-only record binding the exact main commit/tree, annotated tag, clean
source, contract and independently checked acceptance. The installed release
task writes that exact-release record after the build and acceptance pass.
The signer copies bounded
unsigned assets to private intake and verifies inventory, contained links,
native bindings, modes and configuration before using the existing enrolled
Ed25519 key. Candidate code never receives that key or a publishing credential.

The immutable transport contains exactly:

- `<site>-<tag>-linux-arm64-runtime.tar.gz`
- `anderson-runtime-manifest.json`
- `anderson-runtime-manifest.sig`
- `public-build-configuration.json`
- `acceptance-receipt.json`
- `SHA256SUMS`

Publish those retained signed bytes using trusted GitHub tooling outside the
checkout and disposable VM. Compare downloaded assets with the approved
originals before publishing the release. Existing tags, releases and assets
retain their identities. Source publication, exact-artifact acceptance and
protected activation have independent completion criteria.

## Storage and measurements

VM state, images, dependencies, temporary files and artifacts stay on Storage;
the existing signing key stays on its encrypted Mac volume. The builder
refuses an unavailable mount or a workspace alias pointing elsewhere.

`cache-maintenance.sh` remains a separately reviewed, exact-volume maintenance
tool under the same lock. This disposable release route does not prune
existing caches. Report cold/warm measurements only for comparable runs;
cgroup peak memory, network receive bytes, phase durations and archive sizes
are evidence, not inferred performance claims.
