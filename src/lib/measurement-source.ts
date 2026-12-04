import { COLLECTION_TRUST_TIER } from '@/lib/constants';

const sources = {
  public: { tier: COLLECTION_TRUST_TIER.unverified, provenance: 'unverified_public_observations' },
  backend: {
    tier: COLLECTION_TRUST_TIER.backendAuthorized,
    provenance: 'backend_authorized_measurements',
  },
} as const;

export type MeasurementSource = keyof typeof sources;

export function getMeasurementSource(source?: MeasurementSource) {
  return source === 'backend' ? sources.backend : sources.public;
}
