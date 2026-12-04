import debug from 'debug';
import {
  API_KEY_LAST_USED_INTERVAL,
  getCanonicalApiPath,
  hashApiKey,
  isApiKey,
  isApiKeyBlockedRequest,
  isApiKeyEnabled,
} from '@/lib/api-key';
import {
  ENROLLMENT_AUTH_TOKEN_TYPE,
  ENTITY_TYPE,
  PARTIAL_AUTH_TOKEN_TYPE,
  ROLE_PERMISSIONS,
  ROLES,
  SHARE_CONTEXT_HEADER,
  SHARE_TOKEN_HEADER,
  SHARE_TOKEN_TYPE,
} from '@/lib/constants';
import { createAuthKey, hash, secret } from '@/lib/crypto';
import { isEnvEnabled } from '@/lib/env';
import { createSecureToken, parseSecureToken, parseToken } from '@/lib/jwt';
import { hasDefaultPassword } from '@/lib/password';
import prisma from '@/lib/prisma';
import redis from '@/lib/redis';
import { getAuthSessionTtlSeconds, publicSharesDisabled } from '@/lib/security';
import { getBearerToken, getSessionCookie, isSameOriginMutation } from '@/lib/session';
import { hasCurrentSessionGeneration } from '@/lib/session-generation';
import { resolveShareAccess } from '@/lib/share-access';
import { isSharedEntityApiRequestAllowed } from '@/lib/share-api-access';
import { getTwoFactorRequirement } from '@/lib/two-factor/requirement';
import { ensureArray } from '@/lib/utils';
import { getApiKeyByHash, updateApiKeyLastUsed } from '@/queries/prisma/apiKey';
import { getShare } from '@/queries/prisma/share';
import { getUser } from '@/queries/prisma/user';

const log = debug('umami:auth');

const ENROLLMENT_REQUESTS = new Set([
  'GET /api/2fa/status',
  'POST /api/2fa/setup/initiate',
  'POST /api/2fa/setup/confirm',
  'POST /api/2fa/setup/cancel',
  'POST /api/auth/verify',
  'GET /api/auth/logout',
  'POST /api/auth/logout',
]);

function isEnrollmentRequest(request: Request) {
  const path = getCanonicalApiPath(new URL(request.url).pathname);
  return ENROLLMENT_REQUESTS.has(`${request.method.toUpperCase()} ${path}`);
}

async function needsTwoFactorEnrollment(userId: string) {
  if (isEnvEnabled('CLOUD_MODE')) {
    return false;
  }

  const requirement = await getTwoFactorRequirement(userId);
  return requirement.reason !== null;
}

export async function checkApiKeyAuth(request: Request, token: string) {
  const { pathname } = new URL(request.url);

  if (isApiKeyBlockedRequest(pathname, request.method)) {
    log('API key not allowed for request', request.method, pathname);
    return null;
  }

  const keyHash = hashApiKey(token);
  const apiKey = await getApiKeyByHash(keyHash);
  if (!apiKey) {
    log('API key not found');
    return null;
  }

  const user: any = await getUser(apiKey.userId);
  if (!user?.id) {
    log('API key user not found');
    return null;
  }

  const currentApiKey = await getApiKeyByHash(keyHash);
  if (currentApiKey?.id !== apiKey.id || currentApiKey.userId !== apiKey.userId) {
    log('API key changed during authorization');
    return null;
  }

  if (await needsTwoFactorEnrollment(user.id)) {
    const authClient = '$primary' in prisma.client ? prisma.client.$primary() : prisma.client;
    const enrollment = await authClient.twoFactorAuth.findUnique({
      where: { userId: user.id },
      select: { isEnabled: true },
    });

    if (!enrollment?.isEnabled) {
      log('API key user must enroll in required 2FA');
      return null;
    }
  }

  const lastUsedAt = apiKey.lastUsedAt?.getTime() ?? 0;
  if (Date.now() - lastUsedAt > API_KEY_LAST_USED_INTERVAL) {
    updateApiKeyLastUsed(apiKey.id).catch(error => log(error));
  }

  delete user.password;
  user.isAdmin = user.role === ROLES.admin;

  return {
    token,
    user,
    source: 'bearer' as const,
    authType: 'api-key' as const,
    apiKey: { id: apiKey.id, name: apiKey.name },
  };
}

export async function checkAuth(request: Request) {
  const bearerToken = getBearerToken(request);
  const cookieToken = bearerToken ? null : getSessionCookie(request);
  const token = bearerToken || cookieToken;
  const source = bearerToken ? 'bearer' : cookieToken ? 'cookie' : null;

  if (bearerToken && isApiKeyEnabled() && isApiKey(bearerToken)) {
    return checkApiKeyAuth(request, bearerToken);
  }

  const payload = await parseSecureToken(token, secret());

  if (payload?.type === PARTIAL_AUTH_TOKEN_TYPE) {
    log('Partial auth token rejected');
    return null;
  }

  const shareToken = await parseShareToken(request);

  let user = null;
  let mfaVerified = false;
  let mfaId: string | undefined;
  let enrollmentOnly = false;
  let accountAttemptId: string | undefined;
  let accountAttemptExpiresAt: string | undefined;
  let accountAttemptKeyVersion: number | undefined;
  let sessionGeneration: unknown;
  let passwordFingerprint: string | undefined;
  let passwordChangeRequired = false;
  let redisWindow: { ttl: number; expiresAt: number } | undefined;
  const { userId, authKey } = payload || {};

  if (userId) {
    mfaVerified = payload?.mfa === true;
    mfaId = typeof payload?.mfaId === 'string' ? payload.mfaId : undefined;
    enrollmentOnly = payload?.type === ENROLLMENT_AUTH_TOKEN_TYPE;
    if (enrollmentOnly) {
      accountAttemptId =
        typeof payload?.accountAttemptId === 'string' ? payload.accountAttemptId : undefined;
      accountAttemptExpiresAt =
        typeof payload?.accountAttemptExpiresAt === 'string'
          ? payload.accountAttemptExpiresAt
          : undefined;
      accountAttemptKeyVersion = payload?.accountAttemptKeyVersion === 2 ? 2 : undefined;
    }
    sessionGeneration = payload?.sessionGeneration;
    user = await getUser(userId, { includePassword: true, includeSessionGeneration: true });

    if (
      !payload.pwd ||
      !payload.role ||
      (user &&
        (hash(user.password) !== payload.pwd ||
          user.role !== payload.role ||
          !hasCurrentSessionGeneration(sessionGeneration, user.sessionGeneration)))
    ) {
      user = null;
    }
  } else if (redis.enabled && authKey) {
    const key = await redis.client.get(authKey);

    if (
      Number.isSafeInteger(key?.ttl) &&
      key.ttl > 0 &&
      key.ttl <= getAuthSessionTtlSeconds() &&
      Number.isSafeInteger(key.expiresAt) &&
      key.expiresAt === payload.exp
    ) {
      redisWindow = { ttl: key.ttl, expiresAt: key.expiresAt };
    }

    if (key?.userId) {
      mfaVerified = key.mfa === true;
      mfaId = typeof key.mfaId === 'string' ? key.mfaId : undefined;
      enrollmentOnly = key.type === ENROLLMENT_AUTH_TOKEN_TYPE;
      if (enrollmentOnly) {
        accountAttemptId =
          typeof key.accountAttemptId === 'string' ? key.accountAttemptId : undefined;
        accountAttemptExpiresAt =
          typeof key.accountAttemptExpiresAt === 'string' ? key.accountAttemptExpiresAt : undefined;
        accountAttemptKeyVersion = key.accountAttemptKeyVersion === 2 ? 2 : undefined;
      }
      sessionGeneration = key.sessionGeneration;
      user = await getUser(key.userId, { includePassword: true, includeSessionGeneration: true });

      if (
        !key.pwd ||
        !key.role ||
        (user &&
          (hash(user.password) !== key.pwd ||
            user.role !== key.role ||
            !hasCurrentSessionGeneration(sessionGeneration, user.sessionGeneration)))
      ) {
        user = null;
      }
    }
  }

  if (source === 'cookie' && !isSameOriginMutation(request)) {
    log('Rejected cross-origin cookie-authenticated mutation');
    return null;
  }

  log({
    hasToken: !!token,
    hasPayload: !!payload,
    hasAuthKey: !!authKey,
    hasShareToken: !!shareToken,
    userId: user?.id,
    source,
  });

  if (!user?.id && !shareToken) {
    log('User not authorized');
    return null;
  }

  if (!user?.id && shareToken) {
    const shareContext = request.headers.get(SHARE_CONTEXT_HEADER);
    if (!shareContext) {
      log('Share token used outside share context');
      return null;
    }
  }

  if (user) {
    if (enrollmentOnly && isEnvEnabled('CLOUD_MODE')) {
      log('Enrollment session not valid in cloud mode');
      return null;
    }

    if (!isEnvEnabled('CLOUD_MODE')) {
      const authClient = '$primary' in prisma.client ? prisma.client.$primary() : prisma.client;
      const enrollment = await authClient.twoFactorAuth.findUnique({
        where: { userId: user.id },
        select: { id: true, isEnabled: true },
      });

      if (enrollment?.isEnabled) {
        mfaVerified = mfaVerified && !!mfaId && mfaId === enrollment.id && !enrollmentOnly;
      } else {
        mfaVerified = false;
      }

      if (enrollment?.isEnabled && !mfaVerified) {
        log('Session lacks verified 2FA');
        return null;
      }

      const enrollmentRequired =
        !enrollment?.isEnabled && (await needsTwoFactorEnrollment(user.id));

      if (enrollmentRequired && !enrollmentOnly) {
        log('Fresh login required for 2FA enrollment');
        return null;
      }

      if (enrollmentOnly && (!enrollmentRequired || !isEnrollmentRequest(request))) {
        log('Session limited to required 2FA enrollment');
        return null;
      }
    }

    const currentUser = await getUser(user.id, {
      includePassword: true,
      includeSessionGeneration: true,
    });
    const currentPasswordFingerprint = currentUser ? hash(currentUser.password) : undefined;

    if (
      !currentUser ||
      currentUser.role !== user.role ||
      currentPasswordFingerprint !== hash(user.password) ||
      !hasCurrentSessionGeneration(sessionGeneration, currentUser.sessionGeneration)
    ) {
      log('Session changed during authorization');
      return null;
    }

    sessionGeneration = currentUser.sessionGeneration;
    passwordFingerprint = currentPasswordFingerprint;
    passwordChangeRequired = hasDefaultPassword(currentUser);

    if (redisWindow) {
      const remaining = redisWindow.expiresAt - Math.floor(Date.now() / 1000);
      if (remaining <= 0) {
        return null;
      }
      await redis.client
        .expire(authKey, Math.min(redisWindow.ttl, remaining))
        .catch(error => log(error));
    }

    delete user.password;
    delete user.sessionGeneration;
    user.isAdmin = user.role === ROLES.admin;
  }

  return {
    token,
    authKey,
    shareToken,
    source,
    user,
    authType: user ? ('session' as const) : ('share' as const),
    expiresAt: user && Number.isSafeInteger(payload?.exp) ? payload.exp : undefined,
    mfaVerified,
    mfaId: mfaVerified ? mfaId : undefined,
    enrollmentOnly,
    twoFactorSetupPending: enrollmentOnly,
    passwordChangeRequired,
    accountAttemptId: enrollmentOnly ? accountAttemptId : undefined,
    accountAttemptExpiresAt: enrollmentOnly ? accountAttemptExpiresAt : undefined,
    accountAttemptKeyVersion: enrollmentOnly ? accountAttemptKeyVersion : undefined,
    sessionGeneration:
      user && typeof sessionGeneration === 'number' ? sessionGeneration : undefined,
    passwordFingerprint,
  };
}

export async function saveAuth(
  data: any,
  expire = getAuthSessionTtlSeconds(),
  absoluteExpiresAt?: number,
) {
  const now = Math.floor(Date.now() / 1000);
  const ttl = absoluteExpiresAt === undefined ? expire : Math.min(expire, absoluteExpiresAt - now);
  const expiresAt = now + ttl;

  if (
    !Number.isSafeInteger(ttl) ||
    ttl <= 0 ||
    (absoluteExpiresAt !== undefined && !Number.isSafeInteger(absoluteExpiresAt))
  ) {
    throw new Error('Invalid session expiration.');
  }

  const authKey = `auth:${createAuthKey()}`;

  if (redis.enabled) {
    await redis.client.set(authKey, { ...data, ttl, expiresAt }, ttl);
  }

  return createSecureToken({ authKey, exp: expiresAt }, secret());
}

export async function hasPermission(role: string, permission: string | string[]) {
  return ensureArray(permission).some(e => ROLE_PERMISSIONS[role]?.includes(e));
}

export async function parseShareToken(request: Request) {
  if (publicSharesDisabled()) {
    return null;
  }

  try {
    const token: any = parseToken(request.headers.get(SHARE_TOKEN_HEADER), secret());

    if (token?.type !== SHARE_TOKEN_TYPE || typeof token.shareId !== 'string') {
      return null;
    }

    const share = await getShare(token.shareId);

    const entityId = token.boardId ?? token.websiteId;

    if (
      !share ||
      share.shareType !== token.shareType ||
      typeof entityId !== 'string' ||
      share.entityId !== entityId
    ) {
      return null;
    }

    const access = await resolveShareAccess(share);

    const scopedApiAccess = Boolean(
      access &&
        share.shareType !== ENTITY_TYPE.website &&
        isSharedEntityApiRequestAllowed(request, share.shareType, access.entity, access.data),
    );

    if (access && share.shareType !== ENTITY_TYPE.website && !scopedApiAccess) {
      return null;
    }

    return access ? { ...access.data, scopedApiAccess, type: SHARE_TOKEN_TYPE } : null;
  } catch {
    log('Unable to parse share token');
    return null;
  }
}
