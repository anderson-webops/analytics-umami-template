const SCOPES = new Set(['event', 'identity', 'revenue', 'recorder', 'performance']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const PUBLIC_KEY = /^[A-Za-z0-9_-]{43}$/;

function isPublicSigningKey(value) {
  return (
    typeof value === 'string' &&
    PUBLIC_KEY.test(value) &&
    Buffer.from(value, 'base64url').toString('base64url') === value
  );
}

export function parseCollectionProvenancePolicies(configured) {
  if (typeof configured !== 'string' || !configured || configured.length > 16_384) return null;

  let rules;
  try {
    rules = JSON.parse(configured);
  } catch {
    return null;
  }
  if (!Array.isArray(rules) || rules.length > 100) return null;

  const modes = new Map();
  for (const rule of rules) {
    if (
      !rule ||
      typeof rule !== 'object' ||
      Object.keys(rule).length !== 2 ||
      typeof rule.websiteId !== 'string' ||
      !UUID.test(rule.websiteId) ||
      ![
        'compatibility',
        'browser-origin',
        'backend-only',
        'signed-browser-origin',
        'signed-backend-only',
      ].includes(rule.mode) ||
      modes.has(rule.websiteId)
    ) {
      return null;
    }
    modes.set(rule.websiteId, rule.mode);
  }
  return modes;
}

export function parseCollectionServerKeys(configured) {
  if (typeof configured !== 'string' || !configured || configured.length > 16_384) {
    return null;
  }

  let parsed;

  try {
    parsed = JSON.parse(configured);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }

  const entries = Object.entries(parsed);
  const digests = new Set();
  const signingKeys = new Set();

  if (entries.length > 100) {
    return null;
  }

  for (const [websiteId, keys] of entries) {
    if (!UUID.test(websiteId) || !Array.isArray(keys) || keys.length > 8) {
      return null;
    }

    for (const key of keys) {
      if (
        !key ||
        typeof key !== 'object' ||
        Array.isArray(key) ||
        Object.keys(key).length !== (key.signingPublicKey === undefined ? 5 : 6) ||
        typeof key.sha256 !== 'string' ||
        !DIGEST.test(key.sha256) ||
        !['user', 'team'].includes(key.ownerType) ||
        typeof key.ownerId !== 'string' ||
        !UUID.test(key.ownerId) ||
        !Number.isSafeInteger(key.generation) ||
        key.generation < 0 ||
        key.generation > 2_147_483_647 ||
        !Array.isArray(key.scopes) ||
        key.scopes.length === 0 ||
        key.scopes.length > SCOPES.size ||
        !key.scopes.every(scope => typeof scope === 'string' && SCOPES.has(scope)) ||
        new Set(key.scopes).size !== key.scopes.length ||
        digests.has(key.sha256) ||
        (key.signingPublicKey !== undefined &&
          (!isPublicSigningKey(key.signingPublicKey) || signingKeys.has(key.signingPublicKey)))
      ) {
        return null;
      }

      digests.add(key.sha256);
      if (key.signingPublicKey) signingKeys.add(key.signingPublicKey);
    }
  }

  return parsed;
}
