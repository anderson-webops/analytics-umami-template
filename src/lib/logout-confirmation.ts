import { createHmac, timingSafeEqual } from 'node:crypto';
import { getAppSecret } from './app-secret';

const TTL_MS = 2 * 60 * 1000;

function signature(session: string, expiresAt: number) {
  return createHmac('sha256', getAppSecret())
    .update(JSON.stringify(['analytics.logout.confirmation.v1', session, expiresAt]))
    .digest();
}

export function createLogoutConfirmation(session: string) {
  const expiresAt = Date.now() + TTL_MS;
  return `${expiresAt}.${signature(session, expiresAt).toString('hex')}`;
}

export function verifyLogoutConfirmation(session: string, token: string) {
  const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(token);

  if (!match) {
    return false;
  }

  const expiresAt = Number(match[1]);
  const now = Date.now();

  if (expiresAt <= now || expiresAt > now + TTL_MS) {
    return false;
  }

  return timingSafeEqual(Buffer.from(match[2], 'hex'), signature(session, expiresAt));
}
