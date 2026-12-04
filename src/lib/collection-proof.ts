import { createHash, timingSafeEqual } from 'node:crypto';
import {
  parseCollectionProvenancePolicies,
  parseCollectionServerKeys,
} from '../../scripts/collection-key-config.mjs';
import { type CollectorSignaturePurpose, verifyCollectionSignature } from './collection-signature';

export type CollectionScope = 'event' | 'identity' | 'revenue' | 'recorder' | 'performance';

type CollectionProvenanceMode =
  | 'compatibility'
  | 'browser-origin'
  | 'backend-only'
  | 'signed-browser-origin'
  | 'signed-backend-only';
let provenanceCache:
  | { configured: string; modes: Map<string, CollectionProvenanceMode> | null }
  | undefined;

export function getCollectionProvenanceMode(websiteId: string): CollectionProvenanceMode {
  const configured = process.env.COLLECTION_PROVENANCE_JSON;
  if (configured === undefined) return 'browser-origin';
  if (provenanceCache?.configured !== configured) {
    provenanceCache = { configured, modes: parseCollectionProvenancePolicies(configured) };
  }
  if (!provenanceCache.modes) throw new Error('Invalid collection provenance configuration.');
  return provenanceCache.modes.get(websiteId) ?? 'browser-origin';
}

export function requiresSignedCollection(mode: CollectionProvenanceMode | null) {
  return mode === 'signed-browser-origin' || mode === 'signed-backend-only';
}

export type CollectionKeyBinding = {
  keyDigest: string;
  ownerType: 'user' | 'team';
  ownerId: string;
  generation: number;
  signingPublicKey?: string;
};

type CollectionKey = Omit<CollectionKeyBinding, 'keyDigest'> & {
  sha256: string;
  scopes: CollectionScope[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CREDENTIAL = /^[A-Za-z0-9_-]{43,128}$/;
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_TIMESTAMP = /^[0-9]{10}$/;

export interface BackendCollectionRequest extends CollectionKeyBinding {
  requestId: string;
}

export class CollectionRequestReplayError extends Error {
  constructor() {
    super('COLLECTION_REQUEST_REPLAYED');
  }
}

function getConfiguredKeys(websiteId: string): CollectionKey[] {
  const configured = process.env.COLLECTION_SERVER_KEYS_JSON;

  if (!configured) {
    return [];
  }

  const parsed = parseCollectionServerKeys(configured) as Record<string, CollectionKey[]> | null;

  return parsed?.[websiteId] ?? [];
}

function getMatchingKey(
  request: Request,
  websiteId: string,
  requiredScopes: CollectionScope[],
): CollectionKey | null {
  const authorization = request.headers.get('authorization');
  const credential = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';

  if (!CREDENTIAL.test(credential) || !UUID.test(websiteId) || !requiredScopes.length) {
    return null;
  }

  const digest = createHash('sha256').update(credential).digest();

  for (const key of getConfiguredKeys(websiteId)) {
    if (
      requiredScopes.every(scope => key.scopes.includes(scope)) &&
      timingSafeEqual(digest, Buffer.from(key.sha256, 'hex'))
    ) {
      return key;
    }
  }

  return null;
}

export function getBackendCollectionProof(
  request: Request,
  websiteId: string,
  requiredScopes: CollectionScope[],
): string | null {
  const key = getMatchingKey(request, websiteId, requiredScopes);
  return key &&
    !key.signingPublicKey &&
    !requiresSignedCollection(getCollectionProvenanceMode(websiteId))
    ? key.sha256
    : null;
}

export function getBackendCollectionRequest(
  request: Request,
  websiteId: string,
  requiredScopes: CollectionScope[],
  purpose: CollectorSignaturePurpose,
): BackendCollectionRequest | null {
  const key = getMatchingKey(request, websiteId, requiredScopes);
  const requestId = request.headers.get('x-umami-request-id');
  const timestamp = request.headers.get('x-umami-request-timestamp');

  if (
    !key ||
    !requestId ||
    !REQUEST_ID.test(requestId) ||
    !timestamp ||
    !REQUEST_TIMESTAMP.test(timestamp) ||
    Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300
  ) {
    return null;
  }

  const nonce = requestId.toLowerCase();
  if (
    (requiresSignedCollection(getCollectionProvenanceMode(websiteId)) && !key.signingPublicKey) ||
    (!key.signingPublicKey && request.headers.has('x-umami-signature')) ||
    (key.signingPublicKey &&
      !verifyCollectionSignature(
        request,
        websiteId,
        purpose,
        timestamp,
        nonce,
        key.signingPublicKey,
      ))
  ) {
    return null;
  }

  return {
    keyDigest: key.sha256,
    ownerType: key.ownerType,
    ownerId: key.ownerId,
    generation: key.generation,
    ...(key.signingPublicKey ? { signingPublicKey: key.signingPublicKey } : {}),
    requestId: nonce,
  };
}

export function hasActiveCollectionKey(
  websiteId: string,
  binding: CollectionKeyBinding,
  scope: CollectionScope,
) {
  if (
    requiresSignedCollection(getCollectionProvenanceMode(websiteId)) &&
    !binding.signingPublicKey
  ) {
    return false;
  }
  return getConfiguredKeys(websiteId).some(
    key =>
      key.sha256 === binding.keyDigest &&
      key.ownerType === binding.ownerType &&
      key.ownerId === binding.ownerId &&
      key.generation === binding.generation &&
      key.signingPublicKey === binding.signingPublicKey &&
      key.scopes.includes(scope),
  );
}

export function matchesCollectionOwner(
  binding: CollectionKeyBinding,
  source: { userId: string | null; teamId: string | null; collectionGeneration: number } | null,
) {
  return (
    !!source &&
    source.collectionGeneration === binding.generation &&
    (binding.ownerType === 'team'
      ? source.teamId === binding.ownerId && source.userId === null
      : source.userId === binding.ownerId && source.teamId === null)
  );
}
