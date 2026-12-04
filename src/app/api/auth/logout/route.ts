import { z } from 'zod';
import { createLogoutConfirmation, verifyLogoutConfirmation } from '@/lib/logout-confirmation';
import redis from '@/lib/redis';
import { parseRequest } from '@/lib/request';
import { forbidden, json, ok, unauthorized } from '@/lib/response';
import { clearSessionCookies, getBearerToken, getSessionCookie } from '@/lib/session';
import { runCredentialRevocationMutation } from '@/queries/prisma/authorization';
import { revokeStatelessSessions } from '@/queries/prisma/user';

const schema = z.object({ confirmationToken: z.string().min(1).max(78) });

export async function GET(request: Request) {
  const { auth, error } = await parseRequest(request, null, { allowTwoFactorSetup: true });

  if (error) {
    return error();
  }

  const session = getBearerToken(request) ?? getSessionCookie(request);

  if (auth?.authType !== 'session' || !auth.user?.id || !session) {
    return unauthorized();
  }

  return json(
    { confirmationToken: createLogoutConfirmation(session) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function POST(request: Request) {
  const { auth, body, error } = await parseRequest(request, schema, {
    allowTwoFactorSetup: true,
    maxBodyBytes: 512,
  });

  if (error) {
    return error();
  }

  const session = getBearerToken(request) ?? getSessionCookie(request);

  if (auth?.authType !== 'session' || !auth.user?.id || !session) {
    return unauthorized();
  }

  if (!verifyLogoutConfirmation(session, body.confirmationToken)) {
    return forbidden({ message: 'A valid logout confirmation is required.' });
  }

  const sessionGeneration = auth.sessionGeneration ?? 0;

  if (redis.enabled && auth.authKey) {
    await runCredentialRevocationMutation(async () => {
      await redis.client.del(auth.authKey);
    });
  } else if (Number.isSafeInteger(sessionGeneration) && sessionGeneration >= 0) {
    await revokeStatelessSessions(auth.user.id, sessionGeneration);
  } else {
    return unauthorized();
  }

  return clearSessionCookies(ok());
}
