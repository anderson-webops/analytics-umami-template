import { expect, test } from 'vitest';
import { dashboardReadRetry } from './dashboardReadRetry';

test('retries one briefly deferred read after the exact requested delay', () => {
  const error = Object.assign(new Error(), { status: 429, retryAfter: '2' });
  expect(dashboardReadRetry.retry(0, error)).toBe(true);
  expect(dashboardReadRetry.retryDelay(0, error)).toBe(2000);
  expect(dashboardReadRetry.retry(1, error)).toBe(false);
});

test.each([
  [401, '2'],
  [503, '2'],
  [429, null],
  [429, '0'],
  [429, '60'],
  [429, '2.5'],
])('does not retry HTTP %s with Retry-After %s', (status, retryAfter) => {
  const error = Object.assign(new Error(), { status, retryAfter });
  expect(dashboardReadRetry.retry(0, error)).toBe(false);
});
