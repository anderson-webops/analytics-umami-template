import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { setUser } from '@/store/app';
import { useLoginQuery } from './useLoginQuery';

const { useQuery } = vi.hoisted(() => ({ useQuery: vi.fn() }));

vi.mock('../useApi', () => ({ useApi: () => ({ useQuery }) }));

afterEach(() => setUser(null));

test('a successful sign-in supersedes the earlier anonymous session check', () => {
  const denied = Object.assign(new Error('Sign-in required'), { status: 401 });
  useQuery.mockReturnValue({ error: denied });
  const { result } = renderHook(useLoginQuery);
  expect(result.current.error).toBe(denied);
  expect(useQuery.mock.lastCall?.[0].enabled).toBe(true);

  const authenticated = { id: 'browser-fixture-user', role: 'view-only' };
  act(() => setUser(authenticated));
  expect(result.current.user).toEqual(authenticated);
  expect(result.current.error).toBeNull();
  expect(useQuery.mock.lastCall?.[0].enabled).toBe(false);

  act(() => setUser(null));
  expect(result.current.error).toBe(denied);
});
