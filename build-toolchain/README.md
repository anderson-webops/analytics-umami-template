# Build-only package managers

The application uses pnpm12.23.0 on Node26.13.1. Build-time npm12.2.2 has
an independent locked graph here; the pnpm distribution has its independent
lock under `deploy/mac-build/pnpm-toolchain/`. Both graphs are excluded from
the application workspace and included in its full and production audit gates.

The pnpm graph approves only the reviewed `pnpm@12.23.0` installer under npm's
strict script policy. This replaces its shell-only placeholder with the native
binary for reliable direct subprocess execution on macOS and Linux.

The npm packaging derives from the reviewed `vitesse-nuxt-template` source
`0630d098d373924c65bb7f25bdf19e9d5430b955`. `UPSTREAM.json` binds the official
archive and417 original CLI, documentation and license files. The reproducible
npm archive changes packaging declarations only. The independent lock selects
reviewed modern library majors, including Glob14, Minimatch11 and Minipass7.
Compatibility archives retain the modern libraries' implementation, ES module
exports, types and licenses while adding reviewed CommonJS bridges.
The tar 8 bridge adapts the npm toolchain's legacy stream callers; npm uses
the unchanged tar 8 library to parse, extract and create archives. The
compatibility-input lock independently audits the original tar 8 release.
After extraction completes, the bridge drains the remaining input without
closing the caller's stream early. The locked npm suite covers cold installs
from local package archives.
Original registry archives and their integrity records remain under `compat/`.
Its minimum Node26.13.0 records the original input qualification; application,
CI and toolchain execution require the selected Node26.13.1 runtime.

Compatibility inputs retain their exact reviewed bytes for reproducible archive
generation and shared payload verification. Their scoped Biome override preserves
formatting and type-import ordering; lint and required archive, integrity and
regression checks remain enabled. The package graphs retain separate lockfiles
and audit coverage.

The maintained Picomatch input preserves the reviewed repeated-extglob guard
across the npm and application graphs. Its producer checks the original registry
archive and reproduces both patched distributions. Raw guard formatting stays
byte-identical to that shared input; lint, archive reproduction, bounded attack
cases and installed-consumer checks remain enforced.

`pnpm run check:toolchain-package` verifies the original upstream bytes.
`pnpm run test:build-toolchain` covers qualification, all13 modern-library
contracts, TypeScript declarations, compatibility-archive reproduction,
tampering, concurrent creation, failed/interrupted outcomes and the three-profile
cache cap. Every cache reuse verifies the complete locked payload and performs
fresh full, production and registry signature audits, including the original
compatibility-input graph. Unavailable audits remain failures.
The paired Node executable and any required macOS libnode copy are content-bound;
substituted executables, libraries, command links and extra code fail closed.

Local caches belong under the repository's ignored `.ai-work/` area or the
explicit Storage-backed `NPM_CONFIG_CACHE`. CI uses disposable runner storage.
The Linux builder admits only named toolchain inputs, verifies both installed
graphs and replaces the bootstrap npm before accepting its pinned commands.
Build tools remain separate from the deployed application's runtime inventory.

The locked npm initializer uses a maintained PromZard 4.0.0 build for
GHSA-fc4x-77cm-c82f. The registry has no corrected release as of December 25.
The patch accepts identifier names only and passes names separately to
Node’s function compiler. Trusted initializer scripts retain the normal
CommonJS context. The original ISC license and source archive are preserved.
The packaging check reproduces the patched archive from the pinned registry
bytes. Remove the local dependency and override when a supported upstream
release passes the same context and npm initialization tests.
