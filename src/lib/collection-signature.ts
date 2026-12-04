import { createHash, createPublicKey, verify } from 'node:crypto';
import { getRequestBodyDigest } from './request-body';

export type CollectorSignaturePurpose =
  | 'collect'
  | 'browser-session'
  | 'recording-permit'
  | 'revenue-movement';

export function verifyCollectionSignature(
  request: Request,
  websiteId: string,
  purpose: CollectorSignaturePurpose,
  timestamp: string,
  nonce: string,
  publicKey: string,
) {
  const signature = request.headers.get('x-umami-signature');
  const bodyDigest = getRequestBodyDigest(request);

  if (!signature || !/^[A-Za-z0-9_-]{86}$/.test(signature) || !bodyDigest) return false;

  try {
    const signatureBytes = Buffer.from(signature, 'base64url');
    if (signatureBytes.toString('base64url') !== signature) return false;

    const contextHeader =
      purpose === 'recording-permit'
        ? 'x-umami-cache'
        : purpose === 'browser-session'
          ? 'origin'
          : null;
    const contextDigest = contextHeader
      ? createHash('sha256')
          .update(request.headers.get(contextHeader) ?? '')
          .digest('hex')
      : '';
    const message = JSON.stringify([
      'umami-collector-ed25519-v1',
      websiteId,
      purpose,
      timestamp,
      nonce,
      bodyDigest,
      contextDigest,
    ]);
    const key = createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: publicKey },
      format: 'jwk',
    });
    return verify(null, Buffer.from(message, 'utf8'), key, signatureBytes);
  } catch {
    return false;
  }
}
