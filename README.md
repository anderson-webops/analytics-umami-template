# Analytics Umami Template

Customized Umami base for the self-hosted analytics sites under `analytics.*`.

## What This Repo Is For

- shared source of truth for the analytics forks in this workspace
- site-independent Umami customization and maintenance
- direct Node 26 production builds for systemd-managed analytics services

Production deployment intentionally does not use Docker, Compose, Podman, or a
container registry. PostgreSQL runs as an operating-system service or managed
database, while the application listens only on loopback behind Nginx.

## Important Customizations

- `team-owner` users see team-owned websites in both the personal Websites view and the team view
- standalone builds repair hashed Prisma and `pg` aliases before deploy so `/api/config` and `/api/auth/verify` stay resolvable at runtime
- standalone packaging removes accidentally traced `.env*` files, copies public/static runtime assets, bundles startup validation without development dependencies, and hashes the exact deployable tree
- explicit minimal `GET`/`HEAD /healthz` and `GET`/`HEAD /readyz` probes are available for monitoring; guarded `GET /_dbinfo` remains separate from monitoring
- pre-promotion validation checks secrets, supported PostgreSQL, migrations, password hashes, roles, ownership, memberships, shares, and relational integrity; runtime startup repeats only bounded migration, schema, administrator, role, and team-owner checks
- Umami 3.4 API keys, generated API contracts, annotations, saved analytics definitions, and the optional MCP endpoint are integrated while preserving the fork's stricter session and authorization controls
- local hook and line-ending handling are normalized for repeatable commits

## Important Paths

- `src/` - Umami application source, including the production proxy middleware
- `scripts/repair-standalone.js` - fixes standalone runtime alias resolution after build
- `scripts/check-env.js` - rejects unsafe or ambiguous production configuration
- `scripts/check-db.js` - applies migrations and performs the full pre-promotion security/data audit; `--verify-only` performs bounded runtime checks
- `scripts/check-build-db.js` - performs a non-migrating build check and alone permits a development-only database skip
- `scripts/start-production.js` - checks configuration and verifies database state without migrating, then starts the loopback-only standalone server
- `scripts/runtime-artifact.mjs` - creates and verifies the independent hashed runtime manifest and staged copies
- `deploy/runtime-artifact.json` - reviewed entrypoint, dependency, native binding, asset, and writable-state contract
- `scripts/change-password.js` - rotates a user's password without exposing it as a command-line argument
- `deploy/systemd/umami@.service` - reviewed direct Node example with a distinct
  `umami-<instance>` service identity for each dedicated tenant
- `deploy/nginx/analytics.locations.conf` - same-origin reverse-proxy example
- `env.development.sample` - local development environment template with no pinned public origin
- `env.sample` - production environment template
- `DEPLOYMENT.md` - non-container deployment and rollback procedure
- `HEALTHCHECKS.md` - monitor endpoints and expected status codes
- `docs/tracking-url-privacy.md` - page/referrer URL collection policy and attribution compatibility

## Common Commands

```bash
pnpm install --frozen-lockfile
cp env.development.sample .env
pnpm dev
pnpm build:production
pnpm runtime:verify
pnpm test:runtime-artifact
pnpm start:production
```

`pnpm build:languages` fills missing country and language name assets from the
immutable revisions and per-file checksums in `scripts/name-data-sources.json`.
Existing pinned assets are verified; other existing assets must match their
committed Git blobs. An unreviewed missing locale stops the command rather
than downloading mutable upstream content. To add a locale,
review the exact upstream JSON, record its commit, byte size, SHA-256, and
upstream locale mapping, then run `pnpm test:name-data` before downloading.
The existing `ga-ES` application locale contains Galician text and maps to
upstream `gl_ES` without renaming its public file.

## Production Deployment

Use PostgreSQL 15 or newer, Node 26.13.1, pnpm 12.23.0, the supplied systemd
unit, and Nginx. Each release is built from an exact commit in its own directory
and promoted by changing the `current` symlink. Both source and packaged
production launchers and the legacy `start` aliases use guarded, verify-only
database startup checks and never apply migrations. Run the guarded source
pre-promotion database step separately before activation. Migration and
verification commands reject database skip flags regardless of the caller's
`NODE_ENV`; the separate non-migrating build check may skip its database probe
only outside production. The launchers set production mode before checks even when the
calling shell does not. The service defaults to
`127.0.0.1:3000`; production validation rejects a public bind address.

See [DEPLOYMENT.md](DEPLOYMENT.md) for installation, migration, verification,
rollback, and IPv4/IPv6-preservation requirements.
The exact artifact and clean-runtime acceptance rules are documented in
[docs/runtime-artifact-contract.md](docs/runtime-artifact-contract.md).

## Operational Notes

- New public-share URLs and explicit rotations use server-generated, URL-safe slugs with 144 random bits; callers cannot choose them. Existing links remain valid. Owners should review historical caller-chosen or predictable slugs and deliberately rotate them through the share API, which revokes the prior URL and tokens. Publishing source alone does not establish that production's legacy shares have been rotated.

- The build fallback and runtime proxy use the same CSP policy. Production allows outbound connections only to configured API, cloud, and challenge origins, and permits framing only from exact HTTPS origins in `ALLOWED_FRAME_URLS`. The runtime proxy sets `X-Frame-Options: DENY` when no framing is allowed; validate final response headers when build-time and runtime settings differ.
- A global `view-only` account can read resources it owns or belongs to, but cannot create, edit, transfer, share, delete, or self-join teams using an invitation code. An authorized team manager may still grant it membership; ordinary account self-service remains available.
- PostgreSQL 15 or newer is required. Redis and ClickHouse are optional, but readiness reports them when configured.
- Public-share analytics requests have bounded date/filter complexity and a per-share, 60-second weighted-cost and 60-request budget. Additional charges within one request do not consume extra request slots. Paginated public-share counts have a 10,000-result cap, reject pages beyond that window, and report when the cap is reached; authenticated pagination retains its existing exact-count behavior. The full date range and route-specific work are charged before querying, including comparison pageviews, realtime scans, funnel steps and join windows, journey depth, paged results, breakdown grouping dimensions, and linked-session identity discovery. Session activity reserves the identity lookup before reading links, charges its final expanded range before reading events, and rejects oversized linked histories without returning partial data. Regex and negative-regex filters cost substantially more than equality filters, including property and report filters. A single request cannot exceed the full window allowance. Overly complex requests return 400, exhausted budgets return 429, and a configured but unavailable Redis budget store returns 503. Read-only PostgreSQL and ClickHouse queries also have execution and resource limits, including both phases of paged reports.
- Authenticated analytics reads additionally reserve weighted in-flight capacity per viewer and per owning user/team, plus 60-second cost and request budgets. Saved report work, historical cohort dates, expanded linked sessions, and multi-entity charts are charged before their corresponding SQL. A rejected multi-owner chart batch does not debit any owner. The limits are shared across application instances only when Redis is configured; installations without Redis use process-local counters and must remain single-instance to retain these limits. A configured Redis outage fails these reads closed with 503. In-flight exhaustion returns 429. Breakdown queries allow up to two dimensions over five years, three to eight over one year, or nine to twenty over 31 days; larger shapes return 400 before SQL.
- A website and distinct ID can admit at most 2,000 linked sessions. ClickHouse-mode admission counts both historical ClickHouse links and new PostgreSQL reservations under a per-identity lock. New links are delivered to ClickHouse only after the PostgreSQL transaction commits, and the collector claims a link only after ClickHouse confirms it is readable. Failed delivery leaves a retryable reservation without claiming the link; reads use only ClickHouse-visible links so an unchanged retained runtime sees the same identity history after rollback. Previously accumulated oversized histories remain bounded by query-time limits rather than being deleted.
- Public board shares resolve referenced website, pixel, and link ownership in bounded batched primary-database reads. Invalid, deleted, or differently owned references do not gain share access.
- Updating references on an already shared board requires an interactive session and current share-level permission for every referenced entity inside the serializable mutation; API keys can still edit unshared boards and shared-board metadata without changing references. Public board responses omit references and components outside the current resolved share allowlist.
- Authorization-bearing entity, team, and share metadata reads use the primary database when replicas are configured, including paginated rows and counts. Replica lag must not restore access after a deletion or membership change; analytics data queries can continue using replicas where authorization is checked separately.
- Public `/api/send` ingestion reserves durable PostgreSQL byte, projected-row, and request budgets before relational, ClickHouse, or Kafka writes. Per-source limits are 100,000 rows/64 MiB per minute and 2 million rows/1 GiB per day; the owning user or team shares limits of 500,000 rows/256 MiB per minute and 10 million rows/5 GiB per day. Exhausted budgets return 429 with `Retry-After`. Failed writes remain conservatively charged, and a missing budget store fails closed. Migration `31_bound_event_ingestion` is additive but review-required: quiesce all writers, protect and rehearse the database and retained-runtime recovery before activation. A pointer-only rollback to a runtime that rejects the new ledger entry is not safe after migration.
- Public collector IP limits use Redis when configured; a Redis outage blocks collection instead of falling back to process-local counters. Verified-source request limits use the existing PostgreSQL collection budget table so a rejected client or recorder budget cannot consume the source-rate reservation in the same transaction. When Redis is configured, the source check also includes its unexpired legacy counter during the transition. Idempotent replay duplicates do not create new ingestion or consume the source quota, but each request still consumes caller-IP capacity. Without Redis, PostgreSQL also enforces the IP fixed window. The table caps new IP/source keys at 20,000 per window, uses bounded expired-row cleanup, and requires no new migration. Database failure blocks collection; configure the same window and limits on every worker. Batch requests reserve one caller-IP slot per child and stop before dispatching further children when that quota is exhausted. The response retains the original `size`, counts only attempted successes and failures, and leaves skipped trailing items out of `processed` and `errors`; source-specific failures do not suppress later independent items.
- Replay and heatmap visit budgets expire 38 days after their last accepted reservation; successful recorder writes remove expired rows in bounded batches. Migration `32_expire_replay_visit_budgets` gives historical non-expiring visit rows 38 days from migration while preserving their counters and chunk indices. It is forward-only and review-required: quiesce writers, inspect row volume, protect and rehearse the database and retained-runtime recovery before activation. A pointer-only rollback to a runtime that rejects the new ledger entry is not safe after migration.
- Production requires `APP_SECRET`, `PUBLIC_URL`, and `CLIENT_IP_HEADER`. The configured IP header must be overwritten by a trusted edge or reverse proxy; arbitrary forwarding headers are not trusted.
- Location headers are used only in `CLOUD_MODE=1` with `TRUST_LOCATION_HEADERS=1`, `TRUST_CLIENT_INFO_PAYLOAD=1`, and `LOCATION_HEADER_PROVIDER` selecting exactly one of `umami`, `cloudflare`, `vercel`, `cloudfront`, or `edgeone`. The authenticated collector must supply the matching `CLIENT_INFO_TRUST_KEY`, and its trusted edge must strip or overwrite the selected header family on every request; the key authenticates the collector, not arbitrary headers it forwards. Other provider families are ignored, and a missing selected header falls back to local GeoIP. The production configuration gate rejects trust without a selected provider. Unauthenticated public requests use local GeoIP instead of caller-supplied location headers. Client-supplied IP, user-agent, browser, OS, and device fields are used only in the cloud collector architecture with `CLOUD_MODE=1`, `TRUST_CLIENT_INFO_PAYLOAD=1`, and a matching `CLIENT_INFO_TRUST_KEY` supplied through the `x-umami-client-info-key` request header.
- Production builds fetch the GeoLite2-City database from the immutable mirror revision and source-reviewed digests in `scripts/geo-source.json`. Refresh that pin through a reviewed source update as MaxMind publishes new data; the runtime artifact contains only the verified `GeoLite2-City.mmdb`. For a custom `GEO_DATABASE_URL` or `MAXMIND_LICENSE_KEY`, set `GEO_DATABASE_SHA256` to the independently approved SHA-256 of the exact downloaded `.mmdb` or `.tar.gz` bytes. Custom archives also require an independently approved `GEO_DATABASE_MMDB_SHA256` for the extracted database. The build and final packager reject missing or mismatched digests, insecure redirects, oversized responses and archives, and `SKIP_BUILD_GEO` in `build:production`. Do not derive approval digests from the candidate during that same build.
- PostgreSQL connections outside `localhost` and IPv4/IPv6 loopback require `sslmode=verify-full` with certificate and hostname verification, including private networks, replicas and guarded migrations. Connection-identity overrides and duplicate TLS settings in URL queries are rejected. Public Redis, ClickHouse, and Kafka hosts must also use encrypted connections. `LOG_QUERY`, `DEBUG`, `ENABLE_TEST_CONSOLE`, and `SKIP_DB_CHECK` are rejected in production.
- Set `TWO_FACTOR_ENCRYPTION_KEY` to a 64-character hexadecimal value to enable two-factor authentication. Generate one with `openssl rand -hex 32`. Two-factor authentication remains unavailable and cannot be required until this key is configured.
- When 2FA is required for an unenrolled user, a fresh password login grants only a 15-minute setup session. It exposes no team memberships. Existing sessions cannot enroll a factor after the requirement changes. Confirming setup issues a new verified session; older unverified or prior-enrollment sessions stop working once 2FA is enabled. Concurrent or stale setup attempts cannot reset an enabled factor. API keys remain unavailable for users who have not enrolled in required 2FA.
- Disabling an optional factor or resetting one as an administrator rotates the user's session generation in the same database transaction as factor removal. Earlier browser, bearer, Redis-backed, and password-only sessions then fail authentication, including sessions issued before factor enrollment. Self-service disable returns a replacement session; if session storage is unavailable afterward, sign in again. An administrator's reset requires the user to sign in again. This additive migration requires database-aware, pre-traffic recovery with all writers quiesced; do not activate alongside an old runtime that does not enforce session generations or roll back to it after public writes resume.
- Cloud mode uses its configured SSO flow; the local password-login API is unavailable there. An SSO exchange accepts only a bearer session with a signed expiry and never extends that expiry; an expired or non-session credential cannot mint a replacement.
- For self-hosted password login, a site-specific Cloudflare Turnstile widget may be configured with `TURNSTILE_SITE_KEY` in the public build/runtime configuration and `TURNSTILE_SECRET_KEY` only in protected runtime configuration. Set both keys together; production rejects public test keys. Each challenge must be single-use and verified server-side for the exact `PUBLIC_URL` hostname and `login` action; missing, failed, or unavailable verification fails closed. Before looking up an account, login reserves one of four short-lived shared PostgreSQL password-work slots and a username-derived admission bucket. The keyed bucket is one of 262,144 finite buckets, independent of whether an account exists; rare username collisions share a budget. Each bucket permits at most `LOGIN_RATE_LIMIT_ACCOUNT_FAILURES` password checks within a fixed window of at most 15 minutes. At exhaustion, a valid Turnstile challenge can obtain one extra check per bucket every 30 seconds under a shared lease; without Turnstile, attempts wait for window expiry. A completed login releases its reservation after full single-factor authentication, verified 2FA, or required 2FA setup, at most once. Partial 2FA and setup-only sessions retain the reservation until completion or expiry; pre-upgrade partial sessions still release their former user-ID key. Both modes keep per-IP and account-source limits, which clear only after full authentication. A sustained attacker can still delay a named account, and a challenge does not prove account ownership. The existing settings table needs no new migration; protected `APP_SECRET` must remain consistent across workers. Do not serve mixed old and new admission workers during cutover: they use separate buckets and would each admit attempts. Rollback to the old runtime restores its former admission behavior; existing 2FA tokens remain usable, but new reservations expire rather than releasing through the old key. Bounded local counters deny new keys at capacity; when Redis is configured but unavailable, login admission fails closed instead of silently switching to process-local enforcement.
- Encrypted sessions use a versioned AES-GCM envelope with a cached, domain-separated key derived from the existing `APP_SECRET`. The former unprefixed format is rejected before decryption because unauthenticated requests could saturate the PBKDF2 worker pool. Accounts still holding legacy sessions must sign in again when this release activates; no secret rotation or database migration is required. Cloud mode requires an issuer that supplies v2 envelopes and sends rejected users back to its configured login page. Every serving worker must run the new verifier, and rolling back to a verifier that accepts legacy envelopes reopens that worker-pool path. A pre-v2 runtime also cannot read newly issued sessions.
- Set `DISABLE_LOGIN=1` to stop new self-hosted password logins, including direct API requests and completion of pending password-login 2FA or enrollment challenges. This does not revoke existing sessions, block 2FA enrollment by an already authenticated full session, or disable cloud SSO. Use session revocation separately when existing access must end.
- Password changes and optional 2FA disable share an atomic PostgreSQL-backed limit of five password checks per account per 15 minutes. The budget uses the existing settings table, so it adds no migration to a retained runtime's ledger; credential checks stop safely if the budget is unavailable. Administrators must use the current-password flow for their own account; the operator password-rotation command remains available for recovery.
- Password rotation, administrator/operator password resets, factor enrollment or removal, and effective global-role changes advance the account session generation and revoke API keys in the same database transaction. An unchanged-role update preserves current keys; promotion through provisioning does not. Prior sessions and in-flight credential creation cannot survive recovery; users must create new API keys after a credential or role change. Automatic password-hash upgrades at login do not revoke API keys. Creating an API key requires the current password and, when enrolled, a fresh one-use authenticator code. New keys expire after 90 days; migration 34 grants existing keys 30 days to rotate. Expired keys remain visible for owner review but cannot authenticate. The migration is review-required and must be rehearsed with retained-runtime recovery before production activation.
- MCP remains disabled by default. Set `MCP_ENABLED=1` only for an intentional deployment, then authenticate it with a user-bound API key created under Settings. MCP tools are read-only and retain that user's website/team permissions; enabling MCP does not weaken the normal browser-session boundary.
- API keys can read authorized team and analytics data, but cannot manage team membership, ownership, website transfers, or public shares. Team invitation codes are not returned to API keys. A website's sole public-share slug is returned only to an interactive session with current website-update authority; `shareId` is `null` for API keys, view-only users, and other non-managers. Ownership and membership checks for share readback use the primary database so a lagging replica cannot preserve revoked access. Rotate any invitation code disclosed to an API key before this restriction is deployed.
- Transferring a website to a different user or team revokes its direct public website shares in the same transaction. Existing public links and share tokens stop working; the destination manager must create new shares. A transfer to the current owner leaves shares intact.
- The legacy website `shareId` update rotates a sole active website share in one transaction, preserving its name and section restrictions while revoking the previous slug and tokens. A website with multiple active shares rejects this singular operation; manage those links through the explicit shares list and per-share API instead. Setting `shareId` to `null` revokes all website shares. A `null` readback may mean no share or multiple shares, so consult the explicit shares list when managing links.
- Session detail and activity reads cap linked identity histories before returning them: 500 rows for public shares and 2,000 for signed-in or API-key callers. Activity reads reserve a conservative linked-discovery charge before that query, then reserve any expanded date-range and activity cost before fetching events. Oversized histories return an explicit error instead of a truncated identity profile; this also bounds MCP `get_session` calls through the same API.
- Relational session deletion locks the actor, website, and applicable team authorization rows, then rechecks website-delete permission in the same serializable transaction as the deletion. Revocation that wins the lock first denies the stale request; deletion that wins first completes before the revocation.
- The direct production runtime refuses to start while the seeded administrator
  still has the known password, including after that password is rehashed.
  Rotate it before public promotion:

  ```bash
  read -s UMAMI_PASSWORD
  export UMAMI_PASSWORD
  UMAMI_USERNAME=admin pnpm change-password
  unset UMAMI_PASSWORD
  ```

- Fresh sites can be provisioned atomically after migration without placing the administrator password in process arguments:

  ```bash
  read -s UMAMI_ADMIN_PASSWORD
  export UMAMI_ADMIN_PASSWORD
  export UMAMI_WEBSITE_NAME="Example Analytics"
  export UMAMI_WEBSITE_DOMAIN="analytics.example.com"
  pnpm exec tsx scripts/provision-site.ts
  unset UMAMI_ADMIN_PASSWORD
  ```

  Existing non-admin users are never promoted implicitly. Use
  `--promote-existing-admin` only after verifying the intended account, and use
  `--update-admin-password` only for an intentional rotation of a non-default password.
  Provisioning always replaces the known seeded password when `UMAMI_ADMIN_PASSWORD`
  is supplied, and refuses to reuse it without a replacement.
- Fork repos should sync from this template first, then carry only site-specific branding and deployment differences.
