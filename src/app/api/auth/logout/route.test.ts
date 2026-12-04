import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createLogoutConfirmation } from '@/lib/logout-confirmation';
import redis from '@/lib/redis';
import { parseRequest } from '@/lib/request';
import { runCredentialRevocationMutation } from '@/queries/prisma/authorization';
import { revokeStatelessSessions } from '@/queries/prisma/user';
import { GET, POST } from './route';

vi.mock('@/lib/redis', () => ({
  default: {
    enabled: true,
    client: {
      del: vi.fn(),
    },
  },
}));

vi.mock('@/lib/request', () => ({
  parseRequest: vi.fn(),
}));

vi.mock('@/queries/prisma/user', () => ({
  revokeStatelessSessions: vi.fn(),
}));
vi.mock('@/queries/prisma/authorization', () => ({
  runCredentialRevocationMutation: vi.fn(),
}));

const redisMock = redis as unknown as {
  enabled: boolean;
  client: {
    del: ReturnType<typeof vi.fn>;
  };
};
const parseRequestMock = vi.mocked(parseRequest);
const revokeStatelessSessionsMock = vi.mocked(revokeStatelessSessions);
const runRevocationMock = vi.mocked(runCredentialRevocationMutation);
const logoutUrl = 'http://localhost/api/auth/logout';

function mockSession(fields = {}, confirmationToken = createLogoutConfirmation('secure-token')) {
  parseRequestMock.mockResolvedValue({
    auth: { authType: 'session', user: { id: 'user-1' }, ...fields },
    body: { confirmationToken },
  });
}

function sessionRequest(method: 'GET' | 'POST', session = 'secure-token') {
  return new Request(logoutUrl, { method, headers: { authorization: `Bearer ${session}` } });
}

beforeEach(() => {
  vi.stubEnv('APP_SECRET', 'synthetic-logout-confirmation-test-key');
  redisMock.enabled = true;
  redisMock.client.del.mockReset();
  parseRequestMock.mockReset();
  revokeStatelessSessionsMock.mockReset();
  runRevocationMock.mockReset().mockImplementation(callback => callback({} as never));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test('GET issues an uncached confirmation without revoking or clearing the session', async () => {
  mockSession({ authKey: 'auth:session-key' });
  const challenge = await GET(sessionRequest('GET'));
  const { confirmationToken } = await challenge.json();

  expect(challenge.status).toBe(200);
  expect(challenge.headers.get('cache-control')).toBe('private, no-store');
  expect(challenge.headers.get('set-cookie')).toBeNull();
  expect(redisMock.client.del).not.toHaveBeenCalled();
  expect(revokeStatelessSessionsMock).not.toHaveBeenCalled();

  mockSession({ authKey: 'auth:session-key' }, confirmationToken);
  const response = await POST(sessionRequest('POST'));
  expect(redisMock.client.del).toHaveBeenCalledTimes(1);
  expect(redisMock.client.del).toHaveBeenCalledWith('auth:session-key');
  expect(redisMock.client.del).not.toHaveBeenCalledWith('secure-token');
  expect(runRevocationMock).toHaveBeenCalledOnce();
  expect(revokeStatelessSessionsMock).not.toHaveBeenCalled();
  expect(response.status).toBe(200);
  expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
});

test.each([false, true])(
  'POST revokes stateless sessions without an active Redis key (Redis %s)',
  async enabled => {
    redisMock.enabled = enabled;
    mockSession({ sessionGeneration: 3 });
    const response = await POST(sessionRequest('POST'));

    expect(revokeStatelessSessionsMock).toHaveBeenCalledExactlyOnceWith('user-1', 3);
    expect(redisMock.client.del).not.toHaveBeenCalled();
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  },
);

test('POST fails closed when stateless revocation cannot complete', async () => {
  redisMock.enabled = false;
  revokeStatelessSessionsMock.mockRejectedValueOnce(new Error('Database unavailable'));
  mockSession({ sessionGeneration: 3 });

  await expect(POST(sessionRequest('POST'))).rejects.toThrow('Database unavailable');
});

test('POST revokes legacy stateless tokens without a generation field', async () => {
  redisMock.enabled = false;
  mockSession();

  const response = await POST(sessionRequest('POST'));

  expect(revokeStatelessSessionsMock).toHaveBeenCalledExactlyOnceWith('user-1', 0);
  expect(response.status).toBe(200);
});

test('POST rejects share tokens without revoking another account', async () => {
  redisMock.enabled = false;
  parseRequestMock.mockResolvedValue({
    auth: { authType: 'share', user: null },
    error: undefined,
  });

  expect((await GET(sessionRequest('GET'))).status).toBe(401);
  const response = await POST(sessionRequest('POST'));

  expect(response.status).toBe(401);
  expect(revokeStatelessSessionsMock).not.toHaveBeenCalled();
});

test('POST neither revokes auth nor clears cookies for a rejected cross-origin request', async () => {
  parseRequestMock.mockResolvedValue({
    auth: null,
    error: () => new Response(null, { status: 401 }),
  });

  const response = await POST(
    new Request('http://localhost/api/auth/logout', {
      method: 'POST',
      headers: {
        origin: 'https://attacker.example',
        cookie: 'analytics-session=opaque-session',
      },
    }),
  );

  expect(redisMock.client.del).not.toHaveBeenCalled();
  expect(response.status).toBe(401);
  expect(response.headers.get('set-cookie')).toBeNull();
});

test('POST leaves cookies intact when confirmation is missing', async () => {
  parseRequestMock.mockResolvedValue({
    error: () => new Response(null, { status: 400 }),
  });

  const response = await POST(
    new Request('http://localhost/api/auth/logout', {
      method: 'POST',
      headers: { origin: 'http://localhost' },
    }),
  );

  expect(redisMock.client.del).not.toHaveBeenCalled();
  expect(revokeStatelessSessionsMock).not.toHaveBeenCalled();
  expect(response.status).toBe(400);
  expect(response.headers.get('set-cookie')).toBeNull();
});

test('POST rejects a confirmation from another session or an expired confirmation', async () => {
  vi.useFakeTimers();
  mockSession({ authKey: 'auth:session-key' });

  const otherSession = await POST(sessionRequest('POST', 'another-session'));
  vi.advanceTimersByTime(120_000);
  const expired = await POST(sessionRequest('POST'));

  for (const response of [otherSession, expired]) {
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
  }
  expect(redisMock.client.del).not.toHaveBeenCalled();
  expect(revokeStatelessSessionsMock).not.toHaveBeenCalled();
});
