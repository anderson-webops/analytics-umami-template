export async function confirmFixtureLoginRecovery(userId: string) {
  const database = new URL(process.env.DATABASE_URL ?? '');

  if (
    !['postgres:', 'postgresql:'].includes(database.protocol) ||
    database.hostname !== '127.0.0.1' ||
    database.pathname !== '/umami_browser_e2e' ||
    database.username !== 'umami_browser_e2e' ||
    database.search ||
    !process.env.APP_SECRET?.startsWith('test-')
  ) {
    throw new Error('Browser recovery fixtures require the dedicated loopback test database.');
  }

  const [
    { default: prisma },
    { confirmPreparedLoginRecoveryCodes, generateLoginRecoveryCodes, prepareLoginRecoveryCodes },
    { runCredentialRevocationMutation },
  ] = await Promise.all([
    import('@/lib/prisma'),
    import('@/lib/login-recovery'),
    import('@/queries/prisma/authorization'),
  ]);

  try {
    const credentials = generateLoginRecoveryCodes();
    await runCredentialRevocationMutation(async transaction => {
      await prepareLoginRecoveryCodes(transaction, userId, credentials);
      await confirmPreparedLoginRecoveryCodes(transaction, userId, credentials[0].code, {
        requirePending: true,
      });
    });
  } finally {
    await prisma.client.$disconnect();
  }
}
