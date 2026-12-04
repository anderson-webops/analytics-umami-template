export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { recordSlugHit } from '@/app/api/send/slug-hit';
import type { Pixel } from '@/generated/prisma/client';
import { getCollectionIpLimit } from '@/lib/collection-rate-limit';
import redis from '@/lib/redis';
import { notFound, tooManyRequests } from '@/lib/response';
import { routeSlugParam } from '@/lib/schema';
import { findPixel } from '@/queries/prisma';

const image = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw', 'base64');

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  if (!routeSlugParam.safeParse(slug).success) {
    return notFound();
  }

  const collectionLimit = await getCollectionIpLimit(request);

  if (collectionLimit.blocked) {
    return tooManyRequests(collectionLimit.retryAfter);
  }

  let pixel: Pixel;

  if (redis.enabled) {
    pixel = await redis.client.fetch(
      `pixel:${slug}`,
      async () => {
        return findPixel({
          where: {
            slug,
            deletedAt: null,
          },
        });
      },
      86400,
    );

    if (!pixel) {
      return notFound();
    }
  } else {
    pixel = await findPixel({
      where: {
        slug,
        deletedAt: null,
      },
    });

    if (!pixel) {
      return notFound();
    }
  }

  await recordSlugHit(request, { kind: 'pixel', id: pixel.id });

  return new NextResponse(image, {
    headers: {
      'Content-Type': 'image/gif',
      'Content-Length': image.length.toString(),
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}
