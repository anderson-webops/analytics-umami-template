import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { POST as login } from '@/app/api/auth/login/route';
import {
  POST as issueRecoveryCodes,
  GET as recoveryCodeStatus,
} from '@/app/api/auth/recovery-codes/route';
import { POST as changePassword } from '@/app/api/me/password/route';
import { hash, secret } from '@/lib/crypto';
import { createSecureToken } from '@/lib/jwt';
import {
  getLoginLimit,
  releaseLoginOverflowAttempt,
  reserveLoginAccountAttempt,
  reserveLoginOverflowAttempt,
} from '@/lib/login-rate-limit';
import {
  confirmPreparedLoginRecoveryCodes,
  consumeLoginRecoveryCode,
  digestLoginRecoveryCode,
  generateLoginRecoveryCodes,
  getLoginRecoveryKeyFingerprint,
  getLoginRecoveryPreparationKeys,
  lookupLoginRecoveryCode,
  persistLoginRecoveryCodes,
  prepareLoginRecoveryCodes,
  RecoveryPreparationError,
} from '@/lib/login-recovery';
import { hashPassword } from '@/lib/password';
import prisma from '@/lib/prisma';
import {
  runCredentialRevocationMutation,
  SessionRevokedError,
} from '@/queries/prisma/authorization';
import {
  rehashPasswordIfCurrent,
  replacePasswordWithRecoveryIfCurrent,
} from '@/queries/prisma/user';

assert.equal(process.env.ALLOW_DESTRUCTIVE_MIGRATION_TEST, '1');
const databaseUrl = new URL(process.env.DATABASE_URL ?? '');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(databaseUrl.hostname));
assert.ok(['/postgres', '/umami_login_recovery_test'].includes(databaseUrl.pathname));
const siteUrl = new URL(process.env.PUBLIC_URL || 'https://analytics.example.com');
const siteOrigin = siteUrl.origin;

const client = new Client({ connectionString: databaseUrl.toString() });
const ownerId = randomUUID();
const otherId = randomUUID();
const administratorId = randomUUID();

async function recoveryRequest(token: string, password: string, userId: string) {
  return issueRecoveryCodes(
    new Request(`${siteOrigin}/api/auth/recovery-codes`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        origin: siteOrigin,
      },
      body: JSON.stringify({ action: 'prepare', password, userId }),
    }),
  );
}

async function confirmRecoveryRequest(token: string, password: string, recoveryCode: string) {
  return issueRecoveryCodes(
    new Request(`${siteOrigin}/api/auth/recovery-codes`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        origin: siteOrigin,
      },
      body: JSON.stringify({ action: 'confirm', password, recoveryCode, saved: true }),
    }),
  );
}

async function loginRequest(
  username: string,
  password: string,
  recoveryCode?: string,
  captchaToken?: string,
) {
  return login(
    new Request(`${siteOrigin}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: siteOrigin,
      },
      body: JSON.stringify({ username, password, recoveryCode, captchaToken }),
    }),
  );
}

async function waitForRecoveryCredentialLock() {
  for (let attempt = 0; attempt < 250; attempt += 1) {
    const result = await client.query<{ waiting: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND query LIKE '%"login_recovery_credential"%'
      ) AS waiting`,
    );
    if (result.rows[0].waiting) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.fail('Recovery credential operation did not reach the expected database lock');
}

async function confirmBehindConsumption(userId: string, code: string, proof: string) {
  const contender = new Client({ connectionString: databaseUrl.toString() });
  let transactionOpen = false;
  let pending: Promise<{ error?: unknown }> | undefined;
  try {
    await contender.connect();
    await contender.query('BEGIN');
    transactionOpen = true;
    const consumed = await contender.query(
      `UPDATE login_recovery_credential SET consumed_at = clock_timestamp()
       WHERE user_id = $1 AND code_digest = $2 AND consumed_at IS NULL`,
      [userId, digestLoginRecoveryCode(code)],
    );
    assert.equal(consumed.rowCount, 1);
    pending = runCredentialRevocationMutation(transaction =>
      confirmPreparedLoginRecoveryCodes(transaction, userId, proof),
    ).then(
      () => ({}),
      error => ({ error }),
    );
    await waitForRecoveryCredentialLock();
    await contender.query('COMMIT');
    transactionOpen = false;
    const result = await pending;
    if (result.error) throw result.error;
  } finally {
    if (transactionOpen) await contender.query('ROLLBACK');
    await pending;
    await contender.end();
  }
}

try {
  await client.connect();
  const migration = await client.query<{ migration_name: string }>(
    `SELECT migration_name FROM "_prisma_migrations"
     WHERE migration_name = '41_add_login_recovery_credentials' AND finished_at IS NOT NULL`,
  );
  assert.equal(migration.rows.length, 1);
  await client.query(
    `INSERT INTO "user" (user_id, username, password, role)
     VALUES ($1, $2, $3, 'user'), ($4, $5, $6, 'user')`,
    [ownerId, 'alice', 'old-hash', otherId, 'bob', 'other-hash'],
  );

  const [first, second] = generateLoginRecoveryCodes();
  await prisma.client.loginRecoveryCredential.createMany({
    data: [first, second].map(({ digest }) => ({
      userId: ownerId,
      codeDigest: digest,
      passwordFingerprint: hash('old-hash'),
      keyFingerprint: getLoginRecoveryKeyFingerprint(),
    })),
  });

  const stored = await client.query<{ code_digest: string }>(
    'SELECT code_digest FROM login_recovery_credential WHERE user_id = $1',
    [ownerId],
  );
  assert.equal(stored.rows.length, 2);
  assert.ok(
    stored.rows.every(({ code_digest }) => ![first.code, second.code].includes(code_digest)),
  );
  assert.equal(await lookupLoginRecoveryCode('bob', first.code), null);
  const firstMatch = await lookupLoginRecoveryCode(' ALICE ', first.code);
  assert.deepEqual(firstMatch, { userId: ownerId, passwordHash: 'old-hash' });
  assert.ok(firstMatch);

  const attempts = await Promise.all(
    Array.from({ length: 12 }, () => consumeLoginRecoveryCode('alice', first.code, firstMatch)),
  );
  assert.equal(attempts.filter(userId => userId === ownerId).length, 1);
  assert.equal(await lookupLoginRecoveryCode('alice', first.code), null);

  await client.query('UPDATE "user" SET session_generation = 1 WHERE user_id = $1', [ownerId]);
  const secondMatch = await lookupLoginRecoveryCode('alice', second.code);
  assert.deepEqual(secondMatch, { userId: ownerId, passwordHash: 'old-hash' });
  assert.ok(secondMatch);
  const prepared = generateLoginRecoveryCodes();
  await runCredentialRevocationMutation(transaction =>
    prepareLoginRecoveryCodes(transaction, ownerId, prepared),
  );
  assert.ok(await lookupLoginRecoveryCode('alice', second.code));
  assert.ok(await lookupLoginRecoveryCode('alice', prepared[0].code));
  const pendingMatch = await lookupLoginRecoveryCode('alice', prepared[2].code);
  assert.ok(pendingMatch);
  const pendingAttempts = await Promise.all(
    Array.from({ length: 24 }, () =>
      consumeLoginRecoveryCode('alice', prepared[2].code, pendingMatch),
    ),
  );
  assert.equal(pendingAttempts.filter(userId => userId === ownerId).length, 1);
  await rehashPasswordIfCurrent(ownerId, 'old-hash', 'rehash-hash', 1);
  assert.deepEqual(await lookupLoginRecoveryCode('alice', second.code), {
    userId: ownerId,
    passwordHash: 'rehash-hash',
  });
  await assert.rejects(
    runCredentialRevocationMutation(async transaction => {
      await confirmPreparedLoginRecoveryCodes(transaction, ownerId, prepared[0].code);
      throw new Error('synthetic interrupted confirmation transaction');
    }),
    /synthetic interrupted confirmation transaction/,
  );
  assert.ok(await lookupLoginRecoveryCode('alice', second.code));
  assert.ok(await lookupLoginRecoveryCode('alice', prepared[1].code));
  assert.equal(await lookupLoginRecoveryCode('alice', prepared[2].code), null);
  await runCredentialRevocationMutation(transaction =>
    confirmPreparedLoginRecoveryCodes(transaction, ownerId, prepared[0].code),
  );
  const preparationKeys = getLoginRecoveryPreparationKeys(ownerId);
  const confirmationReceipt = await prisma.client.appSetting.findUniqueOrThrow({
    where: { key: preparationKeys.confirmed },
  });
  assert.equal(JSON.parse(confirmationReceipt.value).passwordFingerprint, hash('rehash-hash'));
  assert.equal(
    await prisma.client.appSetting.findUnique({ where: { key: preparationKeys.pending } }),
    null,
  );
  assert.equal(await lookupLoginRecoveryCode('alice', prepared[0].code), null);
  assert.ok(await lookupLoginRecoveryCode('alice', prepared[1].code));
  assert.equal(await lookupLoginRecoveryCode('alice', prepared[2].code), null);
  for (let race = 0; race < 4; race += 1) {
    const batch = generateLoginRecoveryCodes();
    await runCredentialRevocationMutation(transaction =>
      prepareLoginRecoveryCodes(transaction, ownerId.toUpperCase(), batch),
    );
    const match = await lookupLoginRecoveryCode('alice', batch[1].code);
    assert.ok(match);
    const [consumed] = await Promise.all([
      consumeLoginRecoveryCode('alice', batch[1].code, match),
      runCredentialRevocationMutation(transaction =>
        confirmPreparedLoginRecoveryCodes(transaction, ownerId, batch[0].code),
      ),
    ]);
    const afterRace = await lookupLoginRecoveryCode('alice', batch[1].code);
    if (consumed === ownerId) assert.equal(afterRace, null);
    else assert.ok(afterRace);
  }
  const transitionBatch = generateLoginRecoveryCodes();
  const transitionAuth = {
    authType: 'session' as const,
    user: { id: ownerId, username: 'alice', role: 'user', isAdmin: false },
    passwordFingerprint: hash('rehash-hash'),
    sessionGeneration: 1,
  };
  await runCredentialRevocationMutation(transaction =>
    prepareLoginRecoveryCodes(transaction, ownerId, transitionBatch),
  );
  await prisma.client.user.update({ where: { id: ownerId }, data: { twoFactorRequired: true } });
  await assert.rejects(
    replacePasswordWithRecoveryIfCurrent(
      transitionAuth,
      'rehash-hash',
      'policy-race-hash',
      transitionBatch[0].code,
    ),
    /ENTITY_ACTOR_NOT_AUTHORIZED/,
  );
  assert.equal(
    (await prisma.client.user.findUniqueOrThrow({ where: { id: ownerId } })).password,
    'rehash-hash',
  );
  assert.ok(await lookupLoginRecoveryCode('alice', transitionBatch[0].code));
  await prisma.client.user.update({ where: { id: ownerId }, data: { twoFactorRequired: false } });
  await assert.rejects(
    replacePasswordWithRecoveryIfCurrent(
      transitionAuth,
      'stale-hash',
      'transition-hash',
      transitionBatch[0].code,
    ),
    /USER_CREDENTIALS_CHANGED/,
  );
  assert.ok(await lookupLoginRecoveryCode('alice', transitionBatch[0].code));
  assert.equal(
    (await prisma.client.user.findUniqueOrThrow({ where: { id: ownerId } })).password,
    'rehash-hash',
  );
  const rotated = await replacePasswordWithRecoveryIfCurrent(
    transitionAuth,
    'rehash-hash',
    'transition-hash',
    transitionBatch[0].code,
  );
  assert.equal(rotated?.sessionGeneration, 2);
  assert.equal(await lookupLoginRecoveryCode('alice', transitionBatch[0].code), null);
  assert.deepEqual(await lookupLoginRecoveryCode('alice', transitionBatch[1].code), {
    userId: ownerId,
    passwordHash: 'transition-hash',
  });
  assert.equal(
    JSON.parse(
      (
        await prisma.client.appSetting.findUniqueOrThrow({
          where: { key: preparationKeys.confirmed },
        })
      ).value,
    ).passwordFingerprint,
    hash('transition-hash'),
  );
  await assert.rejects(
    replacePasswordWithRecoveryIfCurrent(
      transitionAuth,
      'rehash-hash',
      'stale-transition',
      transitionBatch[1].code,
    ),
    SessionRevokedError,
  );
  const currentTransitionAuth = {
    ...transitionAuth,
    passwordFingerprint: hash('transition-hash'),
    sessionGeneration: 2,
  };
  await assert.rejects(
    replacePasswordWithRecoveryIfCurrent(
      currentTransitionAuth,
      'transition-hash',
      'receipt-replay',
      transitionBatch[0].code,
    ),
    RecoveryPreparationError,
  );
  let transitionPassword = 'transition-hash';
  let transitionGeneration = 2;
  for (let race = 0; race < 4; race += 1) {
    const batch = generateLoginRecoveryCodes();
    await runCredentialRevocationMutation(transaction =>
      prepareLoginRecoveryCodes(transaction, ownerId, batch),
    );
    const match = await lookupLoginRecoveryCode('alice', batch[1].code);
    assert.ok(match);
    const nextPassword = `transition-race-${race}`;
    const [consumed, changed] = await Promise.all([
      consumeLoginRecoveryCode('alice', batch[1].code, match),
      replacePasswordWithRecoveryIfCurrent(
        {
          ...transitionAuth,
          passwordFingerprint: hash(transitionPassword),
          sessionGeneration: transitionGeneration,
        },
        transitionPassword,
        nextPassword,
        batch[0].code,
      ),
    ]);
    transitionGeneration += 1;
    assert.equal(changed?.sessionGeneration, transitionGeneration);
    assert.equal(await lookupLoginRecoveryCode('alice', batch[0].code), null);
    const afterRace = await lookupLoginRecoveryCode('alice', batch[1].code);
    if (consumed === ownerId) assert.equal(afterRace, null);
    else assert.deepEqual(afterRace, { userId: ownerId, passwordHash: nextPassword });
    transitionPassword = nextPassword;
  }
  await client.query('UPDATE "user" SET password = $2, session_generation = 1 WHERE user_id = $1', [
    ownerId,
    'rehash-hash',
  ]);
  const abandoned = generateLoginRecoveryCodes();
  await runCredentialRevocationMutation(transaction =>
    prepareLoginRecoveryCodes(transaction, ownerId, abandoned),
  );
  await runCredentialRevocationMutation(transaction =>
    persistLoginRecoveryCodes(transaction, ownerId.toUpperCase(), generateLoginRecoveryCodes()),
  );
  assert.equal(await lookupLoginRecoveryCode('alice', abandoned[0].code), null);
  assert.equal(
    await prisma.client.appSetting.findUnique({ where: { key: preparationKeys.pending } }),
    null,
  );
  assert.equal(
    await prisma.client.appSetting.findUnique({ where: { key: preparationKeys.confirmed } }),
    null,
  );
  await client.query('UPDATE "user" SET password = $2 WHERE user_id = $1', [ownerId, 'new-hash']);
  assert.equal(await lookupLoginRecoveryCode('alice', second.code), null);
  assert.equal(await consumeLoginRecoveryCode('alice', second.code, secondMatch), null);

  const [current] = generateLoginRecoveryCodes();
  await prisma.client.loginRecoveryCredential.create({
    data: {
      userId: ownerId,
      codeDigest: current.digest,
      passwordFingerprint: hash('new-hash'),
      keyFingerprint: getLoginRecoveryKeyFingerprint(),
    },
  });
  const currentMatch = await lookupLoginRecoveryCode('alice', current.code);
  assert.deepEqual(currentMatch, { userId: ownerId, passwordHash: 'new-hash' });
  assert.ok(currentMatch);
  await client.query('UPDATE "user" SET deleted_at = CURRENT_TIMESTAMP WHERE user_id = $1', [
    ownerId,
  ]);
  assert.equal(await lookupLoginRecoveryCode('alice', current.code), null);
  assert.equal(await consumeLoginRecoveryCode('alice', current.code, currentMatch), null);

  await client.query('DELETE FROM "user" WHERE user_id = $1', [ownerId]);
  const afterDelete = await client.query<{ count: string }>(
    'SELECT count(*) FROM login_recovery_credential WHERE user_id = $1',
    [ownerId],
  );
  assert.equal(afterDelete.rows[0].count, '0');

  const issuedBatch = generateLoginRecoveryCodes();
  const issuedKeys = getLoginRecoveryPreparationKeys(otherId);
  await runCredentialRevocationMutation(transaction =>
    persistLoginRecoveryCodes(transaction, otherId, issuedBatch),
  );
  const issuedDigests = await client.query<{ code_digest: string }>(
    'SELECT code_digest FROM login_recovery_credential WHERE user_id = $1 ORDER BY code_digest',
    [otherId],
  );
  await assert.rejects(
    runCredentialRevocationMutation(async transaction => {
      await confirmPreparedLoginRecoveryCodes(transaction, otherId, issuedBatch[0].code);
      throw new Error('synthetic interrupted issued-batch confirmation');
    }),
    /synthetic interrupted issued-batch confirmation/,
  );
  assert.ok(await lookupLoginRecoveryCode('bob', issuedBatch[0].code));
  assert.equal(
    await prisma.client.appSetting.findUnique({ where: { key: issuedKeys.confirmed } }),
    null,
  );
  await assert.rejects(
    runCredentialRevocationMutation(transaction =>
      confirmPreparedLoginRecoveryCodes(transaction, otherId, issuedBatch[0].code, {
        requirePending: true,
      }),
    ),
    RecoveryPreparationError,
  );
  await Promise.all(
    Array.from({ length: 12 }, () =>
      runCredentialRevocationMutation(transaction =>
        confirmPreparedLoginRecoveryCodes(transaction, otherId, issuedBatch[0].code),
      ),
    ),
  );
  const adoptedRows = await client.query<{ code_digest: string; consumed_at: Date | null }>(
    'SELECT code_digest, consumed_at FROM login_recovery_credential WHERE user_id = $1 ORDER BY code_digest',
    [otherId],
  );
  assert.deepEqual(
    adoptedRows.rows.map(row => row.code_digest),
    issuedDigests.rows.map(row => row.code_digest),
  );
  assert.equal(adoptedRows.rows.filter(row => row.consumed_at !== null).length, 1);
  assert.equal(await lookupLoginRecoveryCode('bob', issuedBatch[0].code), null);
  const adoptedReceipt = await prisma.client.appSetting.findUniqueOrThrow({
    where: { key: issuedKeys.confirmed },
  });
  for (const credential of issuedBatch.slice(1)) {
    const match = await lookupLoginRecoveryCode('bob', credential.code);
    assert.ok(match);
    assert.equal(await consumeLoginRecoveryCode('bob', credential.code, match), otherId);
  }
  await assert.rejects(
    runCredentialRevocationMutation(transaction =>
      confirmPreparedLoginRecoveryCodes(transaction, otherId, issuedBatch[0].code),
    ),
    RecoveryPreparationError,
  );
  assert.equal(
    (await prisma.client.appSetting.findUniqueOrThrow({ where: { key: issuedKeys.confirmed } }))
      .value,
    adoptedReceipt.value,
  );
  await runCredentialRevocationMutation(transaction =>
    persistLoginRecoveryCodes(transaction, otherId, [issuedBatch[0]]),
  );
  await assert.rejects(
    runCredentialRevocationMutation(transaction =>
      confirmPreparedLoginRecoveryCodes(transaction, otherId, issuedBatch[0].code),
    ),
    RecoveryPreparationError,
  );
  assert.ok(await lookupLoginRecoveryCode('bob', issuedBatch[0].code));

  for (const scenario of ['proof-consumption', 'final-code-consumption']) {
    const raced = generateLoginRecoveryCodes().slice(0, 2);
    await runCredentialRevocationMutation(transaction =>
      persistLoginRecoveryCodes(transaction, otherId, raced),
    );
    if (scenario === 'final-code-consumption') {
      await runCredentialRevocationMutation(transaction =>
        confirmPreparedLoginRecoveryCodes(transaction, otherId, raced[0].code),
      );
    }
    const previousReceipt = await prisma.client.appSetting.findUnique({
      where: { key: issuedKeys.confirmed },
    });
    await assert.rejects(
      confirmBehindConsumption(
        otherId,
        raced[scenario === 'proof-consumption' ? 0 : 1].code,
        raced[0].code,
      ),
      RecoveryPreparationError,
    );
    assert.equal(
      (await prisma.client.appSetting.findUnique({ where: { key: issuedKeys.confirmed } }))?.value,
      previousReceipt?.value,
    );
  }

  const contested = generateLoginRecoveryCodes();
  await runCredentialRevocationMutation(transaction =>
    persistLoginRecoveryCodes(transaction, otherId, contested),
  );
  const contestedMatch = await lookupLoginRecoveryCode('bob', contested[0].code);
  assert.ok(contestedMatch);
  let releaseConfirmation: () => void = () => undefined;
  let notifyConfirmation: () => void = () => undefined;
  const confirmationReady = new Promise<void>(resolve => {
    notifyConfirmation = resolve;
  });
  const release = new Promise<void>(resolve => {
    releaseConfirmation = resolve;
  });
  const confirming = runCredentialRevocationMutation(async transaction => {
    await confirmPreparedLoginRecoveryCodes(transaction, otherId, contested[0].code);
    notifyConfirmation();
    await release;
  });
  const confirmationOutcome = confirming.then(
    () => ({}),
    error => ({ error }),
  );
  let consumptionOutcome: Promise<{ userId: string | null } | { error: unknown }> | undefined;
  try {
    await Promise.race([confirmationReady, confirming]);
    consumptionOutcome = consumeLoginRecoveryCode('bob', contested[0].code, contestedMatch).then(
      userId => ({ userId }),
      error => ({ error }),
    );
    await waitForRecoveryCredentialLock();
  } finally {
    releaseConfirmation();
    await confirmationOutcome;
    await consumptionOutcome;
  }
  const confirmationResult = await confirmationOutcome;
  if ('error' in confirmationResult) throw confirmationResult.error;
  const consumptionResult = await consumptionOutcome;
  assert.ok(consumptionResult);
  if ('error' in consumptionResult) throw consumptionResult.error;
  assert.equal(consumptionResult.userId, null);
  assert.ok(await lookupLoginRecoveryCode('bob', contested[1].code));

  const administratorPassword = 'synthetic-admin-password-000000000000';
  const administratorHash = await hashPassword(administratorPassword);
  const targetPassword = 'synthetic-target-password-000000000000';
  const targetHash = await hashPassword(targetPassword);
  await prisma.client.user.create({
    data: {
      id: administratorId,
      username: 'recovery-administrator',
      password: administratorHash,
      role: 'admin',
    },
  });
  await client.query('UPDATE "user" SET password = $2 WHERE user_id = $1', [otherId, targetHash]);
  const administratorToken = await createSecureToken(
    {
      userId: administratorId,
      role: 'admin',
      pwd: hash(administratorHash),
      sessionGeneration: 0,
    },
    secret(),
    { expiresIn: '5m' },
  );
  const targetToken = await createSecureToken(
    { userId: otherId, role: 'user', pwd: hash(targetHash), sessionGeneration: 0 },
    secret(),
    { expiresIn: '5m' },
  );

  const statusRequest = (token: string) =>
    new Request(`${siteOrigin}/api/auth/recovery-codes`, {
      headers: { authorization: `Bearer ${token}` },
    });
  const issuedHttpOwner = randomUUID();
  await prisma.client.user.create({
    data: { id: issuedHttpOwner, username: 'issued-owner', password: targetHash, role: 'user' },
  });
  const issuedHttpCodes = generateLoginRecoveryCodes();
  await runCredentialRevocationMutation(transaction =>
    persistLoginRecoveryCodes(transaction, issuedHttpOwner, issuedHttpCodes),
  );
  const issuedHttpToken = await createSecureToken(
    { userId: issuedHttpOwner, role: 'user', pwd: hash(targetHash), sessionGeneration: 0 },
    secret(),
    { expiresIn: '5m' },
  );
  await prisma.client.user.update({
    where: { id: issuedHttpOwner },
    data: { twoFactorRequired: true },
  });
  assert.equal(
    (await confirmRecoveryRequest(issuedHttpToken, targetPassword, issuedHttpCodes[0].code)).status,
    401,
  );
  await prisma.client.user.update({
    where: { id: issuedHttpOwner },
    data: { twoFactorRequired: false },
  });
  const revokedHttpToken = await createSecureToken(
    { userId: issuedHttpOwner, role: 'user', pwd: hash(targetHash), sessionGeneration: 1 },
    secret(),
    { expiresIn: '5m' },
  );
  assert.equal(
    (await confirmRecoveryRequest(revokedHttpToken, targetPassword, issuedHttpCodes[0].code))
      .status,
    401,
  );
  assert.deepEqual(await (await recoveryCodeStatus(statusRequest(issuedHttpToken))).json(), {
    remaining: 8,
    confirmed: false,
    canConfirm: true,
    pendingExpiresAt: null,
  });
  const adoptedHttpResponse = await confirmRecoveryRequest(
    issuedHttpToken,
    targetPassword,
    issuedHttpCodes[0].code,
  );
  assert.equal(adoptedHttpResponse.status, 200);
  assert.equal(adoptedHttpResponse.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await adoptedHttpResponse.json(), { confirmed: true });
  assert.deepEqual(await (await recoveryCodeStatus(statusRequest(issuedHttpToken))).json(), {
    remaining: 7,
    confirmed: true,
    canConfirm: false,
    pendingExpiresAt: null,
  });
  for (const credential of issuedHttpCodes.slice(1)) {
    const match = await lookupLoginRecoveryCode('issued-owner', credential.code);
    assert.ok(match);
    assert.equal(
      await consumeLoginRecoveryCode('issued-owner', credential.code, match),
      issuedHttpOwner,
    );
  }
  assert.equal(
    (await confirmRecoveryRequest(issuedHttpToken, targetPassword, issuedHttpCodes[0].code)).status,
    400,
  );

  const forbiddenResponse = await recoveryRequest(targetToken, targetPassword, administratorId);
  assert.equal(forbiddenResponse.status, 403);
  const badPasswordResponse = await recoveryRequest(administratorToken, 'wrong-password', otherId);
  assert.equal(badPasswordResponse.status, 400);

  const priorCodes = generateLoginRecoveryCodes();
  await runCredentialRevocationMutation(transaction =>
    persistLoginRecoveryCodes(transaction, otherId, priorCodes),
  );

  const issuedResponse = await recoveryRequest(
    administratorToken,
    administratorPassword,
    otherId.toUpperCase(),
  );
  assert.equal(issuedResponse.status, 200);
  assert.equal(issuedResponse.headers.get('Cache-Control'), 'no-store');
  const { recoveryCodes, pendingExpiresAt } = (await issuedResponse.json()) as {
    recoveryCodes: string[];
    pendingExpiresAt: number;
  };
  assert.ok(pendingExpiresAt > Date.now());
  assert.deepEqual(await (await recoveryCodeStatus(statusRequest(targetToken))).json(), {
    remaining: 8,
    confirmed: false,
    canConfirm: true,
    pendingExpiresAt,
  });
  assert.equal(recoveryCodes.length, 8);
  assert.equal(new Set(recoveryCodes).size, recoveryCodes.length);
  const interruptedCodes = await client.query<{ code_digest: string }>(
    'SELECT code_digest FROM login_recovery_credential WHERE user_id = $1',
    [otherId],
  );
  assert.equal(interruptedCodes.rows.length, 8);
  assert.ok(
    interruptedCodes.rows.every(row => priorCodes.some(code => code.digest === row.code_digest)),
  );
  assert.ok(await lookupLoginRecoveryCode('bob', recoveryCodes[0]));
  const pendingLogin = await loginRequest('bob', targetPassword, recoveryCodes[6]);
  assert.equal(pendingLogin.status, 200);
  assert.ok(await lookupLoginRecoveryCode('bob', priorCodes[0].code));
  assert.equal(
    (await confirmRecoveryRequest(administratorToken, administratorPassword, recoveryCodes[7]))
      .status,
    400,
  );
  const confirmations = await Promise.all(
    Array.from({ length: 3 }, () =>
      confirmRecoveryRequest(targetToken, targetPassword, recoveryCodes[7]),
    ),
  );
  assert.ok(confirmations.every(response => response.status === 200));
  const storedTargetCodes = await client.query<{ code_digest: string }>(
    'SELECT code_digest FROM login_recovery_credential WHERE user_id = $1 ORDER BY code_digest',
    [otherId],
  );
  assert.equal(storedTargetCodes.rows.length, 6);
  assert.ok(storedTargetCodes.rows.every(row => !recoveryCodes.includes(row.code_digest)));
  assert.equal(await lookupLoginRecoveryCode('bob', priorCodes[0].code), null);
  assert.equal(await lookupLoginRecoveryCode('bob', recoveryCodes[7]), null);
  assert.equal(await lookupLoginRecoveryCode('bob', recoveryCodes[6]), null);
  assert.deepEqual(await lookupLoginRecoveryCode('bob', recoveryCodes[0]), {
    userId: otherId,
    passwordHash: targetHash,
  });
  assert.equal(await lookupLoginRecoveryCode('recovery-administrator', recoveryCodes[0]), null);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal((await reserveLoginAccountAttempt('bob')).blocked, false);
  }
  assert.equal((await reserveLoginAccountAttempt('bob')).blocked, true);
  assert.equal((await loginRequest('bob', targetPassword)).status, 401);
  const sourceRequest = new Request(`${siteOrigin}/api/auth/login`);
  for (let attempt = 0; attempt < 11; attempt += 1) {
    await getLoginLimit(sourceRequest, 'bob');
  }
  assert.equal((await loginRequest('bob', targetPassword)).status, 429);
  const ownerRecoveryResponse = await loginRequest('bob', targetPassword, recoveryCodes[0]);
  assert.equal(ownerRecoveryResponse.status, 200);
  assert.ok(ownerRecoveryResponse.headers.get('Set-Cookie')?.includes('analytics-session='));
  assert.equal(await lookupLoginRecoveryCode('bob', recoveryCodes[0]), null);
  assert.equal((await loginRequest('bob', targetPassword, recoveryCodes[0])).status, 401);
  assert.equal((await loginRequest('bob', 'wrong-password', recoveryCodes[1])).status, 401);
  assert.equal(await lookupLoginRecoveryCode('bob', recoveryCodes[1]), null);

  const overflow = await reserveLoginOverflowAttempt('bob');
  assert.equal(overflow.blocked, false);
  if (!overflow.blocked) {
    await releaseLoginOverflowAttempt('bob', overflow.windowExpiresAt, overflow.leaseId);
  }

  const originalFetch = globalThis.fetch;
  const originalPublicUrl = process.env.PUBLIC_URL;
  process.env.TURNSTILE_SITE_KEY = 'synthetic-local-site-key';
  process.env.TURNSTILE_SECRET_KEY = 'synthetic-local-secret-key';
  process.env.PUBLIC_URL = siteOrigin;
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(init?.method, 'POST');
    assert.ok(init?.body instanceof URLSearchParams);
    assert.equal(init.body.get('secret'), 'synthetic-local-secret-key');
    assert.ok(['challenge-1', 'challenge-2'].includes(init.body.get('response') ?? ''));
    return Response.json({ success: true, action: 'login', hostname: siteUrl.hostname });
  };
  try {
    assert.equal((await loginRequest('bob', targetPassword, undefined, 'challenge-1')).status, 401);
    assert.equal((await loginRequest('bob', targetPassword, recoveryCodes[2])).status, 401);
    const challengedRecovery = await loginRequest(
      'bob',
      targetPassword,
      recoveryCodes[2],
      'challenge-2',
    );
    assert.equal(challengedRecovery.status, 200);
    assert.equal(await lookupLoginRecoveryCode('bob', recoveryCodes[2]), null);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.TURNSTILE_SITE_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    if (originalPublicUrl === undefined) {
      delete process.env.PUBLIC_URL;
    } else {
      process.env.PUBLIC_URL = originalPublicUrl;
    }
  }

  await client.query('UPDATE "user" SET role = $2 WHERE user_id = $1', [administratorId, 'user']);
  const downgradedResponse = await recoveryRequest(
    administratorToken,
    administratorPassword,
    otherId,
  );
  assert.equal(downgradedResponse.status, 401);
  const retainedCodes = await client.query<{ code_digest: string }>(
    'SELECT code_digest FROM login_recovery_credential WHERE user_id = $1 ORDER BY code_digest',
    [otherId],
  );
  assert.deepEqual(retainedCodes.rows, storedTargetCodes.rows);

  await client.query('UPDATE "user" SET role = $2 WHERE user_id = $1', [administratorId, 'admin']);
  const bootstrapCodes = generateLoginRecoveryCodes();
  await runCredentialRevocationMutation(transaction =>
    persistLoginRecoveryCodes(transaction, administratorId, bootstrapCodes),
  );
  assert.deepEqual(
    await lookupLoginRecoveryCode('recovery-administrator', bootstrapCodes[0].code),
    { userId: administratorId, passwordHash: administratorHash },
  );
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal((await reserveLoginAccountAttempt('recovery-administrator')).blocked, false);
  }
  const bootstrapResponse = await loginRequest(
    'recovery-administrator',
    administratorPassword,
    bootstrapCodes[0].code,
  );
  assert.equal(bootstrapResponse.status, 200);
  assert.equal(
    await lookupLoginRecoveryCode('recovery-administrator', bootstrapCodes[0].code),
    null,
  );

  const passwordChangePreparation = await recoveryRequest(targetToken, targetPassword, otherId);
  assert.equal(passwordChangePreparation.status, 200);
  const passwordChangeCodes = (await passwordChangePreparation.json()).recoveryCodes as string[];
  const passwordChangeKeyId = randomUUID();
  await prisma.client.apiKey.create({
    data: {
      id: passwordChangeKeyId,
      userId: otherId,
      name: 'synthetic password-change key',
      keyHash: 'b'.repeat(128),
      keyPrefix: 'umami_synthetic',
    },
  });
  const nextTargetPassword = 'Changed-target-password-2026-A9!';
  const passwordChangeResponse = await changePassword(
    new Request(`${siteOrigin}/api/me/password`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${targetToken}`,
        'content-type': 'application/json',
        origin: siteOrigin,
      },
      body: JSON.stringify({
        currentPassword: targetPassword,
        newPassword: nextTargetPassword,
        recoveryCode: passwordChangeCodes[0],
        saved: true,
      }),
    }),
  );
  assert.equal(passwordChangeResponse.status, 200);
  assert.ok(passwordChangeResponse.headers.get('Set-Cookie')?.includes('analytics-session='));
  const replacementSession = (await passwordChangeResponse.json()).token as string;
  assert.equal((await recoveryCodeStatus(statusRequest(targetToken))).status, 401);
  const replacementStatus = await recoveryCodeStatus(statusRequest(replacementSession));
  assert.equal(replacementStatus.status, 200);
  assert.deepEqual(await replacementStatus.json(), {
    remaining: 7,
    confirmed: true,
    canConfirm: false,
    pendingExpiresAt: null,
  });
  assert.equal(await prisma.client.apiKey.findUnique({ where: { id: passwordChangeKeyId } }), null);
  assert.equal(await lookupLoginRecoveryCode('bob', recoveryCodes[3]), null);
  assert.equal(await lookupLoginRecoveryCode('bob', passwordChangeCodes[0]), null);
  assert.equal((await loginRequest('bob', nextTargetPassword)).status, 401);
  for (let attempt = 0; attempt < 11; attempt += 1) {
    await getLoginLimit(sourceRequest, 'bob');
  }
  assert.equal((await loginRequest('bob', nextTargetPassword)).status, 429);
  assert.equal((await loginRequest('bob', nextTargetPassword, passwordChangeCodes[1])).status, 200);
  assert.equal(await lookupLoginRecoveryCode('bob', passwordChangeCodes[1]), null);

  console.log(
    'Disposable PostgreSQL login recovery, password-transition rollback/concurrency, targeted lockout, and administrator route passed.',
  );
} finally {
  await prisma.client.$disconnect();
  await client.end();
}
