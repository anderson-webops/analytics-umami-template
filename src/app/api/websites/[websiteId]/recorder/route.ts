import { z } from 'zod';
import { getCollectionProvenanceMode, requiresSignedCollection } from '@/lib/collection-proof';
import { corsPreflight } from '@/lib/cors';
import { getRecorderConfig } from '@/lib/recorder';
import { isAllowedTrackingHostname } from '@/lib/security';
import { findWebsite } from '@/queries/prisma';
import { REPLAY_GRAMMAR_HEADER, REPLAY_GRAMMAR_VERSION } from '@/recorder/grammar';
import { RECORDER_SEQUENCE_LIMIT, RECORDER_SEQUENCE_LIMIT_HEADER } from '@/recorder/sequences';

function getTrackingOrigin(request: Request): URL | null {
  const value = request.headers.get('origin') || request.headers.get('referer');

  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);

    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}

function unavailable() {
  return Response.json(
    { enabled: false },
    {
      status: 404,
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}

export function OPTIONS() {
  return corsPreflight();
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { websiteId } = await params;
  const origin = getTrackingOrigin(request);

  if (!z.uuid().safeParse(websiteId).success || !origin) {
    return unavailable();
  }

  const website = await findWebsite({
    where: {
      id: websiteId,
      deletedAt: null,
    },
  });

  if (!website || !isAllowedTrackingHostname(website.domain, origin.hostname, origin.toString())) {
    return unavailable();
  }

  const headers = {
    'Access-Control-Allow-Origin': origin.origin,
    'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    Vary: 'Origin',
    ...(requiresSignedCollection(getCollectionProvenanceMode(websiteId.toLowerCase()))
      ? {
          'Access-Control-Expose-Headers': `${REPLAY_GRAMMAR_HEADER}, ${RECORDER_SEQUENCE_LIMIT_HEADER}`,
          [REPLAY_GRAMMAR_HEADER]: REPLAY_GRAMMAR_VERSION,
          [RECORDER_SEQUENCE_LIMIT_HEADER]: String(RECORDER_SEQUENCE_LIMIT),
        }
      : {}),
  };

  if (!website.recorderEnabled) {
    return Response.json({ enabled: false }, { headers });
  }

  const config = getRecorderConfig(website.replayConfig);

  return Response.json(
    {
      enabled: true,
      replayEnabled: config.replayEnabled === true,
      heatmapEnabled: config.heatmapEnabled === true,
      sampleRate: config.sampleRate ?? 0.15,
      heatmapSampleRate: config.heatmapSampleRate ?? 0.15,
      maskLevel: config.maskLevel ?? 'moderate',
      maxDuration: config.maxDuration ?? 300_000,
      blockSelector: config.blockSelector ?? '',
    },
    { headers },
  );
}
