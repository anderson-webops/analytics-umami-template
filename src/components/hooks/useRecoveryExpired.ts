import { useEffect, useState } from 'react';

export function useRecoveryExpired(expiresAt?: number | null) {
  const [expiredAt, setExpiredAt] = useState<number>();

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(
      () => setExpiredAt(expiresAt),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  return expiresAt != null && (expiredAt === expiresAt || expiresAt <= Date.now());
}
