function retryDelay(error: unknown) {
  if (
    error instanceof Error &&
    'status' in error &&
    error.status === 429 &&
    'retryAfter' in error &&
    typeof error.retryAfter === 'string' &&
    /^[1-5]$/.test(error.retryAfter)
  ) {
    return Number(error.retryAfter) * 1000;
  }

  return 0;
}

export const dashboardReadRetry = {
  retry: (failureCount: number, error: unknown) => failureCount === 0 && retryDelay(error) > 0,
  retryDelay: (_failureCount: number, error: unknown) => retryDelay(error),
};
