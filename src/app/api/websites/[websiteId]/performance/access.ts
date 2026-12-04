import { getMeasurementSource, type MeasurementSource } from '@/lib/measurement-source';
import { json } from '@/lib/response';
import type { Auth } from '@/lib/types';
import { canViewWebsiteSection } from '@/permissions';

export function canReadMeasurements(auth: Auth, websiteId: string, source?: MeasurementSource) {
  return canViewWebsiteSection(
    source === 'backend' ? { user: auth?.user } : auth,
    websiteId,
    'performance',
  );
}

export function measurementResponse(data: Parameters<typeof json>[0], source?: MeasurementSource) {
  return json(data, {
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Metric-Provenance': getMeasurementSource(source).provenance,
    },
  });
}
