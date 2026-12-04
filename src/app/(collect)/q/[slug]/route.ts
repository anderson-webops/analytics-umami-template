export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { recordSlugHit } from '@/app/api/send/slug-hit';
import { getCollectionIpLimit } from '@/lib/collection-rate-limit';
import { notFound, tooManyRequests } from '@/lib/response';
import { httpUrlParam, routeSlugParam } from '@/lib/schema';
import { findLink } from '@/queries/prisma';

function getRedirectUrl(value: unknown): string | null {
  const result = httpUrlParam.safeParse(value);
  return result.success ? new URL(result.data).toString() : null;
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (!routeSlugParam.safeParse(slug).success) {
    return notFound();
  }

  const collectionLimit = await getCollectionIpLimit(request);

  if (collectionLimit.blocked) {
    return tooManyRequests(collectionLimit.retryAfter);
  }

  const link = await findLink({ where: { slug, deletedAt: null } });

  if (!link || !getRedirectUrl(link.url)) {
    return notFound();
  }

  await recordSlugHit(request, { kind: 'link', id: link.id }).catch(() => undefined);

  const currentLink = await findLink({ where: { slug, deletedAt: null } });
  const redirectUrl = getRedirectUrl(currentLink?.url);

  if (!currentLink || currentLink.id !== link.id || !redirectUrl) {
    return notFound();
  }

  const response = NextResponse.redirect(redirectUrl);
  response.headers.set('Cache-Control', 'no-store');

  return response;
}
