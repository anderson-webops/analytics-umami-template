import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { findWebsite } from '@/queries/prisma';
import { GET, OPTIONS } from './route';

vi.mock('@/queries/prisma', () => ({
  findWebsite: vi.fn(),
}));

const findWebsiteMock = vi.mocked(findWebsite);
const WEBSITE_ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('recorder config route CORS', () => {
  test('handles preflight requests', async () => {
    const response = OPTIONS();

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('x-umami-cache');
  });

  test('allows the configured tracking origin on config responses', async () => {
    findWebsiteMock.mockResolvedValue({
      id: WEBSITE_ID,
      domain: 'example.com',
      recorderEnabled: false,
    } as any);

    const response = await GET(
      new Request(`http://localhost/api/websites/${WEBSITE_ID}/recorder`, {
        headers: { Origin: 'https://example.com' },
      }),
      {
        params: Promise.resolve({ websiteId: WEBSITE_ID }),
      },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://example.com');
    expect(response.headers.get('Cache-Control')).toContain('max-age=60');
  });

  test('does not expose configuration to an unrelated origin', async () => {
    findWebsiteMock.mockResolvedValue({
      id: WEBSITE_ID,
      domain: 'example.com',
      recorderEnabled: true,
      replayConfig: {},
    } as any);

    const response = await GET(
      new Request(`http://localhost/api/websites/${WEBSITE_ID}/recorder`, {
        headers: { Origin: 'https://attacker.example' },
      }),
      {
        params: Promise.resolve({ websiteId: WEBSITE_ID }),
      },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  test('advertises the protected replay format only for the configured website', async () => {
    findWebsiteMock.mockResolvedValue({
      id: WEBSITE_ID,
      domain: 'example.com',
      recorderEnabled: true,
      replayConfig: { replayEnabled: true, maskLevel: 'strict' },
    } as any);
    const request = () =>
      GET(
        new Request(`http://localhost/api/websites/${WEBSITE_ID}/recorder`, {
          headers: { Origin: 'https://example.com' },
        }),
        { params: Promise.resolve({ websiteId: WEBSITE_ID }) },
      );
    expect((await request()).headers.get('X-Umami-Replay-Grammar')).toBeNull();
    vi.stubEnv(
      'COLLECTION_PROVENANCE_JSON',
      JSON.stringify([{ websiteId: WEBSITE_ID, mode: 'signed-browser-origin' }]),
    );
    const response = await request();
    expect(response.headers.get('X-Umami-Replay-Grammar')).toBe('rrweb-2.2-masked-v1');
    expect(response.headers.get('X-Umami-Recorder-Sequence-Limit')).toBe('32');
    expect(response.headers.get('Access-Control-Expose-Headers')).toContain(
      'X-Umami-Replay-Grammar',
    );
    expect(response.headers.get('Access-Control-Expose-Headers')).toContain(
      'X-Umami-Recorder-Sequence-Limit',
    );
  });
});
