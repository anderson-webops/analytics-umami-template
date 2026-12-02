/* eslint-disable no-console */
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import chalk from 'chalk';
import { Client } from 'pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { verifyAppliedMigrations } from './applied-migrations.mjs';
import { assertDatabaseTransport, DatabaseTransportError } from './database-transport.mjs';
import { verifyMigrationLedgerContract } from './migration-ledger-contract.mjs';

const MIN_VERSION = '15.0';
const MIN_VERSION_NUM = 150_000;
const VALID_USER_ROLES = new Set(['admin', 'user', 'view-only']);
const VALID_TEAM_ROLES = ['team-owner', 'team-manager', 'team-member', 'team-view-only'];
const SEEDED_ADMIN_ID = '41e2b680-648e-4b09-bcd7-3e2b10c06264';
const SEEDED_ADMIN_PASSWORD_HASH = '$2b$10$BUli0c.muyCW1ErNJc3jL.vFRFtFJWrT8/GcR4A.sUdCznaXiqFXa';
const SAFE_SCHEMA = /^[A-Za-z_][A-Za-z0-9_]*$/;
const isEnabled = value => ['1', 'true', 'yes', 'on'].includes(value?.trim().toLowerCase() ?? '');
const verifyOnly = process.argv.includes('--verify-only');
const migrationOnly = process.argv.includes('--migrate-only');
const scriptDirectory = path.dirname(path.resolve(process.argv[1]));

let prisma;
let expectedMigrations;
let databaseUrl;
let migrationUrl;

function success(message) {
  console.log(chalk.greenBright(`✓ ${message}`));
}

function warning(message) {
  console.log(chalk.yellowBright(`! ${message}`));
}

function failure(message) {
  console.log(chalk.redBright(`✗ ${message}`));
}

function parseDatabaseUrl(name, { required = false } = {}) {
  const value = process.env[name];

  if (!value) {
    if (required) {
      throw new Error(`${name} is not defined.`);
    }

    return null;
  }

  try {
    const url = new URL(value);

    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !url.pathname.replace(/^\//, '') ||
      (url.searchParams.get('schema') && !SAFE_SCHEMA.test(url.searchParams.get('schema')))
    ) {
      throw new Error();
    }

    assertDatabaseTransport(name, value, { requireVerifiedTlsForPublicHost: true });

    return url;
  } catch (error) {
    if (error instanceof DatabaseTransportError) {
      throw error;
    }

    throw new Error(`${name} must be a valid PostgreSQL connection URL.`);
  }
}

function databaseConnectionOptions(url) {
  const schema = url.searchParams.get('schema');
  const options = [
    url.searchParams.get('options'),
    schema ? `-c search_path=${schema}` : null,
    '-c TimeZone=UTC',
  ]
    .filter(Boolean)
    .join(' ');

  return {
    connectionString: url.toString(),
    options,
  };
}

async function initialize() {
  const modeArguments = process.argv.slice(2);
  if (
    modeArguments.length > 1 ||
    (modeArguments.length === 1 && !['--verify-only', '--migrate-only'].includes(modeArguments[0]))
  ) {
    throw new Error('Unsupported database check mode.');
  }

  if (isEnabled(process.env.SKIP_DB_CHECK)) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SKIP_DB_CHECK is not permitted in production.');
    }

    throw new Error('SKIP_DB_CHECK is not permitted for migration or verification.');
  }

  if (isEnabled(process.env.SKIP_DB_MIGRATION)) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SKIP_DB_MIGRATION is not permitted in production.');
    }

    throw new Error('SKIP_DB_MIGRATION is not permitted for migration or verification.');
  }

  databaseUrl = parseDatabaseUrl('DATABASE_URL', { required: true });
  const directUrl = parseDatabaseUrl('DIRECT_DATABASE_URL');
  migrationUrl = directUrl || databaseUrl;
  if (!verifyOnly && !isIP(migrationUrl.hostname.replace(/^\[|\]$/g, ''))) {
    throw new Error(
      'Migration target must use a numeric IP address. Set an address-pinned DIRECT_DATABASE_URL when DATABASE_URL uses a hostname.',
    );
  }
  const schema = databaseUrl.searchParams.get('schema');
  const adapter = new PrismaPg(databaseConnectionOptions(databaseUrl), { schema });

  prisma = new PrismaClient({ adapter });
  success('DATABASE_URL is defined.');

  if (process.env.REDIS_URL) {
    success('REDIS_URL is defined.');
  }
}

async function checkConnection() {
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    const [session] = await prisma.$queryRaw`SELECT current_setting('TimeZone') AS timezone`;

    if (session?.timezone !== 'UTC') {
      throw new Error('Database session timezone must be UTC.');
    }

    success('Database connection successful.');
  } catch (error) {
    throw new Error(`Unable to connect to the database: ${error.message}`);
  }
}

async function checkDatabaseVersion() {
  const result =
    await prisma.$queryRaw`SELECT current_setting('server_version_num') AS version_num`;
  const version = Number(result[0]?.version_num);

  if (!Number.isFinite(version)) {
    throw new Error('Unable to determine the PostgreSQL version.');
  }

  if (version < MIN_VERSION_NUM) {
    throw new Error(
      `PostgreSQL ${MIN_VERSION} or newer is required; this server reports ${result[0]?.version_num}.`,
    );
  }

  success('Database version check successful.');
}

async function readDatabaseIdentity(url, name) {
  const client = new Client(databaseConnectionOptions(url));

  try {
    await client.connect();
    const result = await client.query(`
      SELECT
        system_identifier::text,
        current_database() AS database_name,
        current_schema() AS schema_name
      FROM pg_control_system()
    `);
    const identity = result.rows[0];

    if (!identity?.system_identifier || !identity.database_name || !identity.schema_name) {
      throw new Error('the server did not return a complete identity');
    }

    return identity;
  } catch (error) {
    throw new Error(`Unable to verify ${name} database identity: ${error.message}`);
  } finally {
    await client.end().catch(() => {});
  }
}

async function checkMigrationTargetIdentity() {
  if (verifyOnly) {
    return;
  }

  if (databaseUrl.toString() === migrationUrl.toString()) {
    success('Migration target matches the preflight database.');
    return;
  }

  const [primaryIdentity, migrationIdentity] = await Promise.all([
    readDatabaseIdentity(databaseUrl, 'DATABASE_URL'),
    readDatabaseIdentity(migrationUrl, 'DIRECT_DATABASE_URL'),
  ]);

  if (
    primaryIdentity.system_identifier !== migrationIdentity.system_identifier ||
    primaryIdentity.database_name !== migrationIdentity.database_name ||
    primaryIdentity.schema_name !== migrationIdentity.schema_name
  ) {
    throw new Error(
      'DIRECT_DATABASE_URL must identify the same PostgreSQL cluster, database, and schema as DATABASE_URL before migrations can run.',
    );
  }

  success('Migration target identity matches the preflight database.');
}

async function applyMigration() {
  if (verifyOnly) {
    success('Migration execution is reserved for the pre-promotion deployment step.');
    return;
  }

  const packaged = path.basename(scriptDirectory) === 'runtime-scripts';
  const root = path.join(scriptDirectory, '..');
  const toolRoot = packaged ? path.join(root, 'migration-tool') : root;
  const prismaCli = path.join(toolRoot, 'node_modules', 'prisma', 'build', 'index.js');
  const argumentsList = [prismaCli, 'migrate', 'deploy'];

  if (packaged) {
    argumentsList.push('--config', path.join(toolRoot, 'prisma.config.ts'));
  }

  try {
    await fs.access(prismaCli);
  } catch {
    throw new Error('The pinned Prisma migration tool is missing from this release.');
  }

  try {
    const output = execFileSync(process.execPath, argumentsList, {
      cwd: toolRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        DATABASE_URL: migrationUrl.toString(),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    if (output.trim()) {
      console.log(output.trim());
    }
  } catch (error) {
    const detail =
      error?.stderr?.toString().trim() ||
      error?.stdout?.toString().trim() ||
      error?.message ||
      'unknown migration error';

    throw new Error(`Unable to apply database migrations: ${detail}`);
  }

  success('Database is up to date.');
}

async function loadExpectedMigrations() {
  if (expectedMigrations) {
    return expectedMigrations;
  }

  await verifyMigrationLedgerContract(path.join(scriptDirectory, '..'));
  const migrationsDirectory = path.join(scriptDirectory, '..', 'prisma', 'migrations');
  const entries = await fs.readdir(migrationsDirectory, { withFileTypes: true });
  expectedMigrations = new Map();

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const migrationPath = path.join(migrationsDirectory, entry.name, 'migration.sql');
    const contents = await fs.readFile(migrationPath);

    expectedMigrations.set(entry.name, crypto.createHash('sha256').update(contents).digest('hex'));
  }

  if (expectedMigrations.size === 0) {
    throw new Error('The release contains no database migrations.');
  }

  return expectedMigrations;
}

async function readAppliedMigrations() {
  const [migrationTable] = await prisma.$queryRaw`
    SELECT to_regclass(format('%I.%I', current_schema(), '_prisma_migrations')) IS NOT NULL AS present
  `;

  if (!migrationTable?.present) {
    return [];
  }

  return prisma.$queryRaw`
    SELECT migration_name, checksum, finished_at, rolled_back_at
    FROM "_prisma_migrations"
  `;
}

async function checkMigrationSource() {
  const releaseMigrations = await loadExpectedMigrations();

  success(`Verified ${releaseMigrations.size} release migration files before database mutation.`);
}

async function checkExistingMigrationState() {
  if (verifyOnly) {
    return;
  }

  const releaseMigrations = await loadExpectedMigrations();
  const appliedMigrations = await readAppliedMigrations();

  verifyAppliedMigrations(releaseMigrations, appliedMigrations, {
    requireAll: false,
  });

  success(
    `Verified ${appliedMigrations.length} existing database migration records before applying pending migrations.`,
  );
}

async function checkMigrationState() {
  const releaseMigrations = await loadExpectedMigrations();
  const appliedMigrations = await readAppliedMigrations();

  verifyAppliedMigrations(releaseMigrations, appliedMigrations, {
    requireAll: true,
  });

  success(`Verified ${releaseMigrations.size} release database migrations.`);
}

async function checkSchemaCompatibility() {
  const result = await prisma.$queryRaw`
    SELECT
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'website'
          AND column_name = 'recorder_enabled'
      ) AS recorder_enabled,
      (
        EXISTS (
          SELECT 1
          FROM pg_attribute attribute_definition
          JOIN pg_attrdef default_definition
            ON default_definition.adrelid = attribute_definition.attrelid
           AND default_definition.adnum = attribute_definition.attnum
          WHERE attribute_definition.attrelid = to_regclass(
              format('%I.%I', current_schema(), 'website')
            )
            AND attribute_definition.attname = 'collection_generation'
            AND attribute_definition.atttypid = 'pg_catalog.int4'::regtype
            AND attribute_definition.attnotnull
            AND NOT attribute_definition.attisdropped
            AND pg_get_expr(default_definition.adbin, default_definition.adrelid) = '0'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'website')
            )
            AND constraint_definition.conname = 'website_collection_generation_check'
            AND constraint_definition.contype = 'c'
            AND constraint_definition.convalidated
            AND pg_get_constraintdef(constraint_definition.oid, true)
              = 'CHECK (collection_generation >= 0)'
        )
      ) AS website_collection_generation,
      (
        EXISTS (
          SELECT 1
          FROM pg_class tombstone_table
          JOIN pg_namespace tombstone_schema
            ON tombstone_schema.oid = tombstone_table.relnamespace
          JOIN pg_attribute website_column
            ON website_column.attrelid = tombstone_table.oid
           AND website_column.attname = 'website_id'
          JOIN pg_attribute generation_column
            ON generation_column.attrelid = tombstone_table.oid
           AND generation_column.attname = 'next_generation'
          WHERE tombstone_schema.nspname = current_schema()
            AND tombstone_table.relname = 'website_collection_tombstone'
            AND tombstone_table.relkind = 'r'
            AND website_column.atttypid = 'pg_catalog.uuid'::regtype
            AND website_column.attnotnull
            AND NOT website_column.attisdropped
            AND generation_column.atttypid = 'pg_catalog.int4'::regtype
            AND generation_column.attnotnull
            AND NOT generation_column.attisdropped
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'website_collection_tombstone')
            )
            AND constraint_definition.contype = 'p'
            AND constraint_definition.convalidated
            AND pg_get_constraintdef(constraint_definition.oid, true)
              = 'PRIMARY KEY (website_id)'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'website_collection_tombstone')
            )
            AND constraint_definition.conname = 'website_collection_tombstone_generation_check'
            AND constraint_definition.contype = 'c'
            AND constraint_definition.convalidated
            AND pg_get_constraintdef(constraint_definition.oid, true)
              = 'CHECK (next_generation > 0)'
        )
      ) AS website_collection_tombstone,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'user'
          AND column_name = 'session_generation'
          AND data_type = 'integer'
          AND is_nullable = 'NO'
          AND column_default = '0'
      ) AS user_session_generation,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'website'
          AND column_name = 'replay_config'
      ) AS replay_config,
      EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name = 'session_replay'
      ) AS session_replay,
      EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name = 'session_replay_saved'
      ) AS session_replay_saved,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'session_replay'
          AND column_name = 'retention_expires_at'
          AND data_type = 'timestamp with time zone'
          AND is_nullable = 'YES'
          AND column_default = '(CURRENT_TIMESTAMP + ''30 days''::interval)'
      ) AS replay_retention,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'session_replay_saved'
          AND column_name = 'retention_expires_at'
          AND data_type = 'timestamp with time zone'
          AND is_nullable = 'YES'
          AND column_default IS NULL
      ) AS saved_replay_retention,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'session_replay_retention_expires_at_idx')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'session_replay')
          )
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 1
          AND index_definition.indexprs IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'retention_expires_at'
          AND pg_get_expr(index_definition.indpred, index_definition.indrelid)
            = '(retention_expires_at IS NOT NULL)'
      ) AS replay_retention_index,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'session_replay_saved_retention_expires_at_idx')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'session_replay_saved')
          )
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 1
          AND index_definition.indexprs IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'retention_expires_at'
          AND pg_get_expr(index_definition.indpred, index_definition.indrelid)
            = '(retention_expires_at IS NOT NULL)'
      ) AS saved_replay_retention_index,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'replay_ingest_budget_pkey')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'replay_ingest_budget')
          )
          AND index_definition.indisunique
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 3
          AND index_definition.indnatts = 3
          AND index_definition.indexprs IS NULL
          AND index_definition.indpred IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'website_id'
          AND pg_get_indexdef(index_definition.indexrelid, 2, true) = 'scope'
          AND pg_get_indexdef(index_definition.indexrelid, 3, true) = 'scope_key'
      ) AS replay_ingest_budget,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'collection_ingest_budget_pkey')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'collection_ingest_budget')
          )
          AND index_definition.indisunique
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 4
          AND index_definition.indnatts = 4
          AND index_definition.indexprs IS NULL
          AND index_definition.indpred IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'subject_type'
          AND pg_get_indexdef(index_definition.indexrelid, 2, true) = 'subject_key'
          AND pg_get_indexdef(index_definition.indexrelid, 3, true) = 'scope'
          AND pg_get_indexdef(index_definition.indexrelid, 4, true) = 'window_start'
      ) AS collection_ingest_budget,
      EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name = 'heatmap_event'
      ) AS heatmap_event,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'heatmap_event'
          AND column_name = 'retention_expires_at'
          AND data_type = 'timestamp with time zone'
          AND is_nullable = 'YES'
          AND column_default = '(CURRENT_TIMESTAMP + ''30 days''::interval)'
      ) AS heatmap_retention,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'heatmap_event_retention_expires_at_idx')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'heatmap_event')
          )
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 1
          AND index_definition.indexprs IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'retention_expires_at'
          AND pg_get_expr(index_definition.indpred, index_definition.indrelid)
            = '(retention_expires_at IS NOT NULL)'
      ) AS heatmap_retention_index,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'session_data_session_id_data_key_key')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'session_data')
          )
          AND index_definition.indisunique
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 2
          AND index_definition.indnatts = 2
          AND index_definition.indexprs IS NULL
          AND index_definition.indpred IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'session_id'
          AND pg_get_indexdef(index_definition.indexrelid, 2, true) = 'data_key'
      ) AS session_data_unique_index,
      (
        EXISTS (
          SELECT 1
          FROM pg_attribute attribute_definition
          JOIN pg_attrdef default_definition
            ON default_definition.adrelid = attribute_definition.attrelid
           AND default_definition.adnum = attribute_definition.attnum
          WHERE attribute_definition.attrelid = to_regclass(
              format('%I.%I', current_schema(), 'session_link')
            )
            AND attribute_definition.attname = 'trust_tier'
            AND attribute_definition.atttypid = 'pg_catalog.int2'::regtype
            AND attribute_definition.attnotnull
            AND NOT attribute_definition.attisdropped
            AND pg_get_expr(default_definition.adbin, default_definition.adrelid) = '0'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'session_link')
            )
            AND constraint_definition.conname = 'session_link_trust_tier_check'
            AND constraint_definition.contype = 'c'
            AND constraint_definition.convalidated
            AND pg_get_constraintdef(constraint_definition.oid, true)
              = 'CHECK (trust_tier = ANY (ARRAY[0, 1]))'
        )
      ) AS session_link_trust_tier,
      (
        EXISTS (
          SELECT 1
          FROM pg_attribute attribute_definition
          JOIN pg_attrdef default_definition
            ON default_definition.adrelid = attribute_definition.attrelid
           AND default_definition.adnum = attribute_definition.attnum
          WHERE attribute_definition.attrelid = to_regclass(
              format('%I.%I', current_schema(), 'session_data')
            )
            AND attribute_definition.attname = 'trust_tier'
            AND attribute_definition.atttypid = 'pg_catalog.int2'::regtype
            AND attribute_definition.attnotnull
            AND NOT attribute_definition.attisdropped
            AND pg_get_expr(default_definition.adbin, default_definition.adrelid) = '0'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'session_data')
            )
            AND constraint_definition.conname = 'session_data_trust_tier_check'
            AND constraint_definition.contype = 'c'
            AND constraint_definition.convalidated
            AND pg_get_constraintdef(constraint_definition.oid, true)
              = 'CHECK (trust_tier = ANY (ARRAY[0, 1]))'
        )
      ) AS session_data_trust_tier,
      (
        EXISTS (
          SELECT 1
          FROM pg_attribute attribute_definition
          JOIN pg_attrdef default_definition
            ON default_definition.adrelid = attribute_definition.attrelid
           AND default_definition.adnum = attribute_definition.attnum
          WHERE attribute_definition.attrelid = to_regclass(
              format('%I.%I', current_schema(), 'website_event')
            )
            AND attribute_definition.attname = 'trust_tier'
            AND attribute_definition.atttypid = 'pg_catalog.int2'::regtype
            AND attribute_definition.attnotnull
            AND NOT attribute_definition.attisdropped
            AND pg_get_expr(default_definition.adbin, default_definition.adrelid) = '0'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'website_event')
            )
            AND constraint_definition.conname = 'website_event_trust_tier_check'
            AND constraint_definition.contype = 'c'
            AND constraint_definition.convalidated
            AND pg_get_constraintdef(constraint_definition.oid, true)
              = 'CHECK (trust_tier = ANY (ARRAY[0, 1]))'
        )
      ) AS website_event_trust_tier,
      (
        EXISTS (
          SELECT 1
          FROM pg_attribute attribute_definition
          JOIN pg_attrdef default_definition
            ON default_definition.adrelid = attribute_definition.attrelid
           AND default_definition.adnum = attribute_definition.attnum
          WHERE attribute_definition.attrelid = to_regclass(
              format('%I.%I', current_schema(), 'event_data')
            )
            AND attribute_definition.attname = 'trust_tier'
            AND attribute_definition.atttypid = 'pg_catalog.int2'::regtype
            AND attribute_definition.attnotnull
            AND NOT attribute_definition.attisdropped
            AND pg_get_expr(default_definition.adbin, default_definition.adrelid) = '0'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'event_data')
            )
            AND constraint_definition.conname = 'event_data_trust_tier_check'
            AND constraint_definition.contype = 'c'
            AND constraint_definition.convalidated
            AND pg_get_constraintdef(constraint_definition.oid, true)
              = 'CHECK (trust_tier = ANY (ARRAY[0, 1]))'
        )
      ) AS event_data_trust_tier,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'team_user_team_id_user_id_key')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'team_user')
          )
          AND index_definition.indisunique
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 2
          AND index_definition.indnatts = 2
          AND index_definition.indexprs IS NULL
          AND index_definition.indpred IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'team_id'
          AND pg_get_indexdef(index_definition.indexrelid, 2, true) = 'user_id'
      ) AS authorization_membership_unique_index,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'team_user_one_owner_per_team_key')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'team_user')
          )
          AND index_definition.indisunique
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 1
          AND index_definition.indnatts = 1
          AND index_definition.indexprs IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'team_id'
          AND pg_get_expr(index_definition.indpred, index_definition.indrelid)
            = '((role)::text = ''team-owner''::text)'
      ) AS authorization_owner_unique_index,
      EXISTS (
        SELECT 1
        FROM pg_index index_definition
        WHERE index_definition.indexrelid = to_regclass(
            format('%I.%I', current_schema(), 'user_username_normalized_key')
          )
          AND index_definition.indrelid = to_regclass(
            format('%I.%I', current_schema(), 'user')
          )
          AND index_definition.indisunique
          AND index_definition.indisvalid
          AND index_definition.indisready
          AND index_definition.indnkeyatts = 1
          AND index_definition.indnatts = 1
          AND index_definition.indexprs IS NOT NULL
          AND index_definition.indpred IS NULL
          AND pg_get_indexdef(index_definition.indexrelid, 1, true)
            = 'lower(btrim(username::text))'
      ) AS authorization_username_unique_index,
      NOT EXISTS (
        SELECT 1
        FROM (
          VALUES
            (
              'user_role_check',
              'user',
              ARRAY[
                'CHECK (role::text = ANY (ARRAY[''admin''::character varying, ''user''::character varying, ''view-only''::character varying]::text[]))',
                'CHECK (role::text = ANY (ARRAY[''admin''::character varying::text, ''user''::character varying::text, ''view-only''::character varying::text]))'
              ]
            ),
            (
              'team_user_role_check',
              'team_user',
              ARRAY[
                'CHECK (role::text = ANY (ARRAY[''team-owner''::character varying, ''team-manager''::character varying, ''team-member''::character varying, ''team-view-only''::character varying]::text[]))',
                'CHECK (role::text = ANY (ARRAY[''team-owner''::character varying::text, ''team-manager''::character varying::text, ''team-member''::character varying::text, ''team-view-only''::character varying::text]))'
              ]
            ),
            ('website_owner_check', 'website', ARRAY['CHECK ((user_id IS NULL) <> (team_id IS NULL))']),
            ('link_owner_check', 'link', ARRAY['CHECK ((user_id IS NULL) <> (team_id IS NULL))']),
            ('pixel_owner_check', 'pixel', ARRAY['CHECK ((user_id IS NULL) <> (team_id IS NULL))']),
            ('board_owner_check', 'board', ARRAY['CHECK ((user_id IS NULL) <> (team_id IS NULL))']),
            ('share_type_check', 'share', ARRAY['CHECK (share_type = ANY (ARRAY[1, 2, 3, 4]))'])
        ) AS required(name, table_name, definitions)
        LEFT JOIN pg_constraint constraint_definition
          ON constraint_definition.connamespace = current_schema()::regnamespace
          AND constraint_definition.conname = required.name
          AND constraint_definition.conrelid = to_regclass(
            format('%I.%I', current_schema(), required.table_name)
          )
          AND constraint_definition.contype = 'c'
          AND constraint_definition.convalidated
          AND pg_get_constraintdef(constraint_definition.oid, true) = ANY(required.definitions)
        WHERE constraint_definition.oid IS NULL
      ) AS authorization_check_constraints,
      (
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'login_recovery_credential'
            AND column_name = 'password_fingerprint'
            AND character_maximum_length = 128
            AND is_nullable = 'NO'
        )
        AND EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = current_schema()
            AND table_name = 'login_recovery_credential'
            AND column_name = 'key_fingerprint'
            AND character_maximum_length = 64
            AND is_nullable = 'NO'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_index index_definition
          WHERE index_definition.indexrelid = to_regclass(
              format('%I.%I', current_schema(), 'login_recovery_credential_code_digest_key')
            )
            AND index_definition.indrelid = to_regclass(
              format('%I.%I', current_schema(), 'login_recovery_credential')
            )
            AND index_definition.indisunique
            AND index_definition.indisvalid
            AND index_definition.indisready
            AND pg_get_indexdef(index_definition.indexrelid, 1, true) = 'code_digest'
        )
        AND EXISTS (
          SELECT 1
          FROM pg_constraint constraint_definition
          WHERE constraint_definition.conrelid = to_regclass(
              format('%I.%I', current_schema(), 'login_recovery_credential')
            )
            AND constraint_definition.confrelid = to_regclass(
              format('%I.%I', current_schema(), 'user')
            )
            AND constraint_definition.conname = 'login_recovery_credential_user_id_fkey'
            AND constraint_definition.contype = 'f'
            AND constraint_definition.confdeltype = 'c'
            AND constraint_definition.convalidated
        )
      ) AS login_recovery_credential,
      NOT EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE schemaname = current_schema()
          AND indexname = 'board_board_id_key'
      ) AS redundant_board_index_removed
  `;
  const schema = result[0];

  if (
    !schema?.recorder_enabled ||
    !schema?.website_collection_generation ||
    !schema?.website_collection_tombstone ||
    !schema?.user_session_generation ||
    !schema?.replay_config ||
    !schema?.session_replay ||
    !schema?.session_replay_saved ||
    !schema?.replay_retention ||
    !schema?.saved_replay_retention ||
    !schema?.replay_retention_index ||
    !schema?.saved_replay_retention_index ||
    !schema?.replay_ingest_budget ||
    !schema?.collection_ingest_budget ||
    !schema?.heatmap_event ||
    !schema?.heatmap_retention ||
    !schema?.heatmap_retention_index ||
    !schema?.session_data_unique_index ||
    !schema?.session_link_trust_tier ||
    !schema?.session_data_trust_tier ||
    !schema?.website_event_trust_tier ||
    !schema?.event_data_trust_tier ||
    !schema?.authorization_membership_unique_index ||
    !schema?.authorization_owner_unique_index ||
    !schema?.authorization_username_unique_index ||
    !schema?.authorization_check_constraints ||
    !schema?.login_recovery_credential ||
    !schema?.redundant_board_index_removed
  ) {
    throw new Error(
      'Database schema is incomplete after migration. Ensure every committed Prisma migration is available and can be applied before starting the service.',
    );
  }

  success('Database schema compatibility check successful.');
}

async function checkUsers() {
  const activeUsers = await prisma.user.findMany({
    where: {
      deletedAt: null,
    },
    select: {
      username: true,
      password: true,
      role: true,
    },
  });
  const admins = activeUsers.filter(user => user.role === 'admin');

  if (admins.length === 0) {
    throw new Error('No active administrator exists.');
  }

  const normalizedUsernames = new Set();

  for (const user of activeUsers) {
    const normalizedUsername = user.username.trim().toLowerCase();

    if (!normalizedUsername) {
      throw new Error('An active user has an empty normalized username.');
    }

    if (normalizedUsernames.has(normalizedUsername)) {
      throw new Error(
        'Multiple active users normalize to the same username. Resolve the account ambiguity before starting the service.',
      );
    }

    normalizedUsernames.add(normalizedUsername);

    if (!VALID_USER_ROLES.has(user.role)) {
      throw new Error('An active user has an unsupported global role.');
    }

    let rounds;

    try {
      rounds = bcrypt.getRounds(user.password);
    } catch {
      throw new Error('An active user has an invalid password hash.');
    }

    if (!rounds) {
      throw new Error('An active user has an invalid password hash.');
    }

    if (await bcrypt.compare('umami', user.password)) {
      throw new Error(
        'An active user still uses the known default password. Rotate it before starting the service.',
      );
    }

    if (rounds < 12) {
      warning(
        'An active user uses an older password work factor and will be upgraded after the next successful login.',
      );
    }
  }
}

async function checkTeams() {
  const teams = await prisma.team.findMany({
    where: {
      deletedAt: null,
    },
    select: {
      members: {
        where: {
          role: 'team-owner',
          user: {
            deletedAt: null,
          },
        },
        select: {
          id: true,
        },
      },
    },
  });
  const invalidTeams = teams.filter(team => team.members.length !== 1);

  if (invalidTeams.length > 0) {
    throw new Error(
      `Team ownership invariant failed for ${invalidTeams.length} team(s). Each active team must have exactly one active owner.`,
    );
  }

  const invalidTeamRoles = await prisma.teamUser.count({
    where: {
      role: {
        notIn: VALID_TEAM_ROLES,
      },
    },
  });

  if (invalidTeamRoles > 0) {
    throw new Error(
      `${invalidTeamRoles} team membership(s) use unsupported roles. Repair them before starting the service.`,
    );
  }
}

async function checkRuntimeSecurityState() {
  const activeAdmins = await prisma.user.count({
    where: {
      deletedAt: null,
      role: 'admin',
    },
  });

  if (activeAdmins === 0) {
    throw new Error('No active administrator exists.');
  }

  const knownDefaultHash = await prisma.user.findFirst({
    where: { deletedAt: null, password: SEEDED_ADMIN_PASSWORD_HASH },
    select: { id: true },
  });
  const seededAdmin = await prisma.user.findUnique({
    where: { id: SEEDED_ADMIN_ID },
    select: { password: true, deletedAt: true },
  });

  if (
    knownDefaultHash ||
    (seededAdmin && !seededAdmin.deletedAt && (await bcrypt.compare('umami', seededAdmin.password)))
  ) {
    throw new Error(
      'An active user still uses the known default password. Rotate it before starting the service.',
    );
  }

  const invalidUserRoles = await prisma.user.count({
    where: {
      deletedAt: null,
      role: {
        notIn: [...VALID_USER_ROLES],
      },
    },
  });

  if (invalidUserRoles > 0) {
    throw new Error(
      `${invalidUserRoles} active user(s) use unsupported global roles. Repair them before starting the service.`,
    );
  }

  const invalidTeamRoles = await prisma.teamUser.count({
    where: {
      role: {
        notIn: VALID_TEAM_ROLES,
      },
    },
  });

  if (invalidTeamRoles > 0) {
    throw new Error(
      `${invalidTeamRoles} team membership(s) use unsupported roles. Repair them before starting the service.`,
    );
  }

  const invalidTeamOwners = await prisma.$queryRaw`
    SELECT t.team_id
    FROM team t
    LEFT JOIN team_user tu
      ON tu.team_id = t.team_id
      AND tu.role = 'team-owner'
    LEFT JOIN "user" u
      ON u.user_id = tu.user_id
      AND u.deleted_at IS NULL
    WHERE t.deleted_at IS NULL
    GROUP BY t.team_id
    HAVING COUNT(u.user_id) <> 1
    LIMIT 1
  `;

  if (invalidTeamOwners.length > 0) {
    throw new Error(
      'Team ownership invariant failed. Each active team must have exactly one active owner.',
    );
  }

  success('Bounded runtime authentication, role, and ownership checks passed.');
}

async function checkUniquenessAndOwnership() {
  const duplicateMemberships = await prisma.$queryRaw`
    SELECT team_id, user_id
    FROM team_user
    GROUP BY team_id, user_id
    HAVING COUNT(*) > 1
    LIMIT 1
  `;

  if (duplicateMemberships.length > 0) {
    throw new Error('Duplicate memberships exist for the same user and team.');
  }

  const duplicateSessionData = await prisma.$queryRaw`
    SELECT session_id, data_key
    FROM session_data
    GROUP BY session_id, data_key
    HAVING COUNT(*) > 1
    LIMIT 1
  `;

  if (duplicateSessionData.length > 0) {
    throw new Error('Duplicate session-data keys exist for the same session.');
  }

  const duplicateEntityIds = await prisma.$queryRaw`
    SELECT entity_id
    FROM (
      SELECT website_id::text AS entity_id FROM website WHERE deleted_at IS NULL
      UNION ALL
      SELECT link_id::text AS entity_id FROM link WHERE deleted_at IS NULL
      UNION ALL
      SELECT pixel_id::text AS entity_id FROM pixel WHERE deleted_at IS NULL
      UNION ALL
      SELECT board_id::text AS entity_id FROM board
    ) entities
    GROUP BY entity_id
    HAVING COUNT(*) > 1
    LIMIT 1
  `;

  if (duplicateEntityIds.length > 0) {
    throw new Error(
      'An active website, link, pixel, or board shares an entity ID with another entity type.',
    );
  }

  const invalidEntityOwnership = await prisma.$queryRaw`
    SELECT entity_type, entity_id
    FROM (
      SELECT 'website' AS entity_type, website_id::text AS entity_id, user_id, team_id
      FROM website
      UNION ALL
      SELECT 'link' AS entity_type, link_id::text AS entity_id, user_id, team_id
      FROM link
      UNION ALL
      SELECT 'pixel' AS entity_type, pixel_id::text AS entity_id, user_id, team_id
      FROM pixel
      UNION ALL
      SELECT 'board' AS entity_type, board_id::text AS entity_id, user_id, team_id
      FROM board
    ) entities
    WHERE (user_id IS NULL) = (team_id IS NULL)
    LIMIT 1
  `;

  if (invalidEntityOwnership.length > 0) {
    throw new Error(
      'A website, link, pixel, or board does not have exactly one user or team owner.',
    );
  }

  const invalidShareTypes = await prisma.share.count({
    where: {
      shareType: {
        notIn: [1, 2, 3, 4],
      },
    },
  });

  if (invalidShareTypes > 0) {
    throw new Error(`${invalidShareTypes} share(s) use unsupported entity types.`);
  }
}

async function checkRelationshipIntegrity() {
  const brokenReferences = await prisma.$queryRaw`
    SELECT issue
    FROM (
      SELECT 'team-membership' AS issue
      FROM team_user tu
      LEFT JOIN team t ON t.team_id = tu.team_id
      LEFT JOIN "user" u ON u.user_id = tu.user_id
      WHERE
        t.team_id IS NULL
        OR t.deleted_at IS NOT NULL
        OR u.user_id IS NULL
        OR u.deleted_at IS NOT NULL

      UNION ALL

      SELECT 'active-website-owner'
      FROM website e
      LEFT JOIN "user" u ON u.user_id = e.user_id
      LEFT JOIN team t ON t.team_id = e.team_id
      WHERE e.deleted_at IS NULL
        AND (
          (e.user_id IS NOT NULL AND (u.user_id IS NULL OR u.deleted_at IS NOT NULL))
          OR
          (e.team_id IS NOT NULL AND (t.team_id IS NULL OR t.deleted_at IS NOT NULL))
        )

      UNION ALL

      SELECT 'active-link-owner'
      FROM link e
      LEFT JOIN "user" u ON u.user_id = e.user_id
      LEFT JOIN team t ON t.team_id = e.team_id
      WHERE e.deleted_at IS NULL
        AND (
          (e.user_id IS NOT NULL AND (u.user_id IS NULL OR u.deleted_at IS NOT NULL))
          OR
          (e.team_id IS NOT NULL AND (t.team_id IS NULL OR t.deleted_at IS NOT NULL))
        )

      UNION ALL

      SELECT 'active-pixel-owner'
      FROM pixel e
      LEFT JOIN "user" u ON u.user_id = e.user_id
      LEFT JOIN team t ON t.team_id = e.team_id
      WHERE e.deleted_at IS NULL
        AND (
          (e.user_id IS NOT NULL AND (u.user_id IS NULL OR u.deleted_at IS NOT NULL))
          OR
          (e.team_id IS NOT NULL AND (t.team_id IS NULL OR t.deleted_at IS NOT NULL))
        )

      UNION ALL

      SELECT 'board-owner'
      FROM board e
      LEFT JOIN "user" u ON u.user_id = e.user_id
      LEFT JOIN team t ON t.team_id = e.team_id
      WHERE
        (e.user_id IS NOT NULL AND (u.user_id IS NULL OR u.deleted_at IS NOT NULL))
        OR
        (e.team_id IS NOT NULL AND (t.team_id IS NULL OR t.deleted_at IS NOT NULL))

      UNION ALL

      SELECT 'report-owner'
      FROM report r
      LEFT JOIN "user" u ON u.user_id = r.user_id AND u.deleted_at IS NULL
      LEFT JOIN website w ON w.website_id = r.website_id AND w.deleted_at IS NULL
      WHERE u.user_id IS NULL OR w.website_id IS NULL

      UNION ALL

      SELECT 'segment-website'
      FROM segment s
      LEFT JOIN website w ON w.website_id = s.website_id AND w.deleted_at IS NULL
      WHERE w.website_id IS NULL

      UNION ALL

      SELECT 'session-source'
      FROM "session" s
      LEFT JOIN website w ON w.website_id = s.website_id AND w.deleted_at IS NULL
      LEFT JOIN link l ON l.link_id = s.website_id AND l.deleted_at IS NULL
      LEFT JOIN pixel p ON p.pixel_id = s.website_id AND p.deleted_at IS NULL
      WHERE w.website_id IS NULL AND l.link_id IS NULL AND p.pixel_id IS NULL

      UNION ALL

      SELECT 'event-session'
      FROM website_event e
      LEFT JOIN "session" s ON s.session_id = e.session_id
      WHERE s.session_id IS NULL OR s.website_id <> e.website_id

      UNION ALL

      SELECT 'event-data'
      FROM event_data d
      LEFT JOIN website_event e ON e.event_id = d.website_event_id
      WHERE e.event_id IS NULL OR e.website_id <> d.website_id

      UNION ALL

      SELECT 'session-data'
      FROM session_data d
      LEFT JOIN "session" s ON s.session_id = d.session_id
      WHERE s.session_id IS NULL OR s.website_id <> d.website_id

      UNION ALL

      SELECT 'revenue-event'
      FROM revenue r
      LEFT JOIN "session" s ON s.session_id = r.session_id
      LEFT JOIN website_event e ON e.event_id = r.event_id
      WHERE
        s.session_id IS NULL
        OR e.event_id IS NULL
        OR s.website_id <> r.website_id
        OR e.website_id <> r.website_id
        OR e.session_id <> r.session_id

      UNION ALL

      SELECT 'replay-session'
      FROM session_replay r
      LEFT JOIN website w ON w.website_id = r.website_id AND w.deleted_at IS NULL
      LEFT JOIN "session" s ON s.session_id = r.session_id
      WHERE
        w.website_id IS NULL
        OR s.session_id IS NULL
        OR s.website_id <> r.website_id

      UNION ALL

      SELECT 'saved-replay-website'
      FROM session_replay_saved r
      LEFT JOIN website w ON w.website_id = r.website_id AND w.deleted_at IS NULL
      WHERE w.website_id IS NULL

      UNION ALL

      SELECT 'heatmap-session'
      FROM heatmap_event h
      LEFT JOIN website w ON w.website_id = h.website_id AND w.deleted_at IS NULL
      LEFT JOIN "session" s ON s.session_id = h.session_id
      WHERE
        w.website_id IS NULL
        OR s.session_id IS NULL
        OR s.website_id <> h.website_id

      UNION ALL

      SELECT 'share-entity'
      FROM share s
      LEFT JOIN website w
        ON s.share_type = 1 AND w.website_id = s.entity_id AND w.deleted_at IS NULL
      LEFT JOIN link l
        ON s.share_type = 2 AND l.link_id = s.entity_id AND l.deleted_at IS NULL
      LEFT JOIN pixel p
        ON s.share_type = 3 AND p.pixel_id = s.entity_id AND p.deleted_at IS NULL
      LEFT JOIN board b ON s.share_type = 4 AND b.board_id = s.entity_id
      WHERE
        (s.share_type = 1 AND w.website_id IS NULL)
        OR (s.share_type = 2 AND l.link_id IS NULL)
        OR (s.share_type = 3 AND p.pixel_id IS NULL)
        OR (s.share_type = 4 AND b.board_id IS NULL)
    ) integrity_issues
    LIMIT 1
  `;

  if (brokenReferences.length > 0) {
    throw new Error(
      `Database relationship integrity failed (${brokenReferences[0].issue}). Repair the affected records before starting the service.`,
    );
  }
}

async function checkSecurityState() {
  await checkUsers();
  await checkTeams();
  await checkUniquenessAndOwnership();
  await checkRelationshipIntegrity();
  success('Authentication, authorization, ownership, and data-integrity checks passed.');
}

async function run() {
  const checks = [
    initialize,
    checkConnection,
    checkDatabaseVersion,
    checkMigrationTargetIdentity,
    checkMigrationSource,
    checkExistingMigrationState,
    applyMigration,
    checkMigrationState,
    checkSchemaCompatibility,
    ...(migrationOnly ? [] : [verifyOnly ? checkRuntimeSecurityState : checkSecurityState]),
  ];

  try {
    for (const check of checks) {
      await check();
    }
  } catch (error) {
    failure(error instanceof Error ? error.message : 'Database check failed.');
    process.exitCode = 1;
  } finally {
    await prisma?.$disconnect();
  }
}

run();
