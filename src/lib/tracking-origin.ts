import { isAllowedTrackingHostname } from '@/lib/security';

export function matchesHttpsTrackingContext(origin: string, referer: string | null): boolean {
  if (!origin.startsWith('https://')) return false;
  if (referer === null) return true;
  try {
    const url = new URL(referer);
    return url.protocol === 'https:' && !url.username && !url.password && url.origin === origin;
  } catch {
    return false;
  }
}

export function getAllowedTrackingOrigin(
  originHeader: string | null,
  configuredDomain: string | null | undefined,
): string | null {
  if (!originHeader || !configuredDomain) {
    return null;
  }

  try {
    const origin = new URL(originHeader);
    const configuredPort = new URL(`https://${configuredDomain}`).port;

    if (
      origin.origin !== originHeader ||
      !['http:', 'https:'].includes(origin.protocol) ||
      origin.port !== configuredPort ||
      origin.username ||
      origin.password ||
      !isAllowedTrackingHostname(configuredDomain, origin.hostname)
    ) {
      return null;
    }

    return origin.origin;
  } catch {
    return null;
  }
}
