import { transferCollectionIpLimit } from '@/lib/collection-rate-limit';
import { collectSubmission, type ResolvedSlug } from './collector';

export function recordSlugHit(request: Request, target: ResolvedSlug) {
  const headers = new Headers(request.headers);
  headers.delete('authorization');
  headers.delete('content-length');
  headers.delete('cookie');
  headers.delete('x-umami-cache');
  headers.set('content-type', 'application/json');

  const internal = new Request(request.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      type: 'event',
      payload: { url: request.url, referrer: request.headers.get('referer') || undefined },
    }),
  });
  transferCollectionIpLimit(request, internal);
  return collectSubmission(internal, target);
}
