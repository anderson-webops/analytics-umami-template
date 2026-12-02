import { isEnvEnabled } from '@/lib/env';
import { hasConfirmedActiveLoginRecovery } from '@/lib/login-recovery';
import prisma from '@/lib/prisma';

async function run() {
  if (
    process.argv.length !== 2 ||
    process.platform !== 'linux' ||
    process.arch !== 'arm64' ||
    process.getuid?.() === 0 ||
    isEnvEnabled('CLOUD_MODE') ||
    isEnvEnabled('DISABLE_LOGIN')
  ) {
    throw new Error('Recovery readiness requires the authorized Linux ARM64 service environment.');
  }

  const client = '$primary' in prisma.client ? prisma.client.$primary() : prisma.client;
  let cursor: string | undefined;
  let total = 0;
  let ready = 0;

  while (true) {
    const users = await client.user.findMany({
      where: { deletedAt: null },
      select: { id: true, password: true },
      orderBy: { id: 'asc' },
      take: 100,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    for (const user of users) {
      total += 1;
      if (await hasConfirmedActiveLoginRecovery(client, user.id, user.password)) ready += 1;
    }
    if (users.length < 100) break;
    cursor = users.at(-1)?.id;
  }

  process.stdout.write(`${JSON.stringify({ total, ready, unready: total - ready })}\n`);
  if (total === 0 || ready !== total) process.exitCode = 1;
}

try {
  await run();
} catch {
  process.stderr.write('Recovery readiness could not be verified.\n');
  process.exitCode = 1;
} finally {
  await prisma.client.$disconnect();
}
