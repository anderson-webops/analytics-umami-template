import type { ApiClient } from './client';
import { test as apiTest, expect } from './fixtures';
import { CACHE_HEADER, UNKNOWN_UUID } from './helpers/constants';
import { dateRange } from './helpers/dates';
import { uniqueName } from './helpers/entities';
import { getTestBackendCollectionHeaders } from './seed/collection-keys';
import { HOSTNAME, PERSONAS } from './seed/dataset';
import { SEED_WEBSITES } from './seed/ids';

const persona = PERSONAS[0];
const origin = `https://${HOSTNAME}`;
const test = apiTest.extend({
  api: async ({ api }, use) => use(api.with({ origin })),
});

async function recordingHeaders(
  api: ApiClient,
  websiteId: string,
  cache: string,
  feature: 'record' | 'heatmap',
) {
  const response = await api.post(
    '/api/collection-permit',
    { website: websiteId, feature, origin, consent: true },
    {
      headers: {
        ...getTestBackendCollectionHeaders(websiteId),
        [CACHE_HEADER]: cache,
      },
    },
  );

  expect(response.status).toBe(200);
  expect(response.body.permit).toEqual(expect.any(String));

  return { [CACHE_HEADER]: cache, 'x-umami-permit': response.body.permit, origin };
}

function pageview(website: string, extra: Record<string, unknown> = {}) {
  return {
    type: 'event',
    payload: {
      website,
      hostname: HOSTNAME,
      language: persona.language,
      screen: persona.screen,
      userAgent: persona.userAgent,
      // Private IP: the test image has no GeoLite database.
      ip: '10.0.9.1',
      url: '/collection-spec',
      title: 'Collection spec',
      ...extra,
    },
  };
}

test.describe('Collection', () => {
  test.describe.configure({ mode: 'serial' });

  test('POST /api/revenue/movements preserves the disabled intake boundary', async ({
    api,
    admin,
  }) => {
    const path = '/api/revenue/movements';
    const anonymous = await api.post(path, {});
    const authenticated = await admin.post(path, {});

    for (const response of [anonymous, authenticated]) {
      expect(response.status).toBe(403);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body.error.message).toBe('Attested revenue intake is not enabled.');
    }
  });

  test('POST /api/send records a pageview and returns a cache token', async ({ api, seed }) => {
    const originless = await api.post('/api/send', pageview(seed.website.id), {
      headers: { origin: '' },
    });
    expect(originless.status).toBe(403);
    expect(originless.body.cache).toBeUndefined();

    const response = await api.post('/api/send', pageview(seed.website.id));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ cache: expect.stringMatching(/^c1\./) });
  });

  test('POST /api/send continues the visit when the cache token is sent', async ({
    api,
    admin,
    seed,
  }) => {
    const url = `/${uniqueName('cache-visit')}`;
    const browser = api.with({ 'user-agent': persona.userAgent });
    const first = await browser.post('/api/send', pageview(seed.website.id, { url }));
    const second = await browser.post('/api/send', pageview(seed.website.id, { url }), {
      headers: { [CACHE_HEADER]: first.body.cache },
    });
    const events = await admin.get(`/api/websites/${seed.website.id}/events`, {
      params: dateRange(seed, { search: url, eventType: 1, pageSize: 10 }),
    });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ cache: expect.stringMatching(/^c1\./) });
    expect(events.status).toBe(200);
    expect(events.body.data).toHaveLength(2);
    expect(events.body.data[0].sessionId).toBe(events.body.data[1].sessionId);

    const session = await admin.get(
      `/api/websites/${seed.website.id}/sessions/${events.body.data[0].sessionId}`,
    );
    expect(session.status).toBe(200);
    expect(Number(session.body.views)).toBe(2);
    expect(Number(session.body.visits)).toBe(1);
  });

  test('POST /api/send records custom, identify and performance payloads', async ({
    api,
    seed,
  }) => {
    const backend = api.with({ 'user-agent': persona.userAgent });
    const customPayload = pageview(seed.website.id, {
      name: 'spec-event',
      data: { value: 1, label: 'spec' },
    });
    const identifyPayload = {
      type: 'identify',
      payload: { ...pageview(seed.website.id).payload, id: 'spec-user', data: { plan: 'spec' } },
    };
    const deniedCustom = await api.post('/api/send', customPayload);
    const deniedIdentify = await api.post('/api/send', identifyPayload);
    const custom = await backend.post('/api/send', customPayload, {
      headers: getTestBackendCollectionHeaders(seed.website.id),
    });
    const identify = await backend.post('/api/send', identifyPayload, {
      headers: getTestBackendCollectionHeaders(seed.website.id),
    });
    const performance = await api.post('/api/send', {
      type: 'performance',
      payload: {
        ...pageview(seed.website.id).payload,
        lcp: 1500,
        inp: 100,
        cls: 0.1,
        fcp: 800,
        ttfb: 200,
      },
    });

    expect(deniedCustom.status).toBe(403);
    expect(deniedIdentify.status).toBe(403);
    expect(custom.status).toBe(200);
    expect(identify.status).toBe(200);
    expect(performance.status).toBe(200);
  });

  test('public slug hits return their redirect and image', async ({ api, seed }) => {
    const browser = api.with({ 'user-agent': persona.userAgent });
    const link = await browser.get(`/q/${seed.link.slug}`, { maxRedirects: 0 });
    const pixel = await browser.get(`/p/${seed.pixel.slug}`);

    expect(link.status).toBe(307);
    expect(link.headers.location).toBe(seed.link.url);
    expect(pixel.status).toBe(200);
    expect(pixel.headers['content-type']).toBe('image/gif');
  });

  test('POST /api/send rejects an unknown website', async ({ api }) => {
    const response = await api.post('/api/send', pageview(UNKNOWN_UUID));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      message: 'Tracking source not found.',
      status: 400,
    });
  });

  test('POST /api/send requires exactly one of website, link or pixel', async ({ api, seed }) => {
    const none = await api.post('/api/send', { type: 'event', payload: { url: '/' } });
    const two = await api.post('/api/send', pageview(seed.website.id, { link: seed.link.id }));

    expect(none.status).toBe(400);
    expect(two.status).toBe(400);
    expect(two.body.error.code).toBe('bad-request');
  });

  test('POST /api/send rejects invalid payloads', async ({ api, seed }) => {
    const formula = await api.post('/api/send', pageview(seed.website.id, { name: '=cmd()' }));
    const vitals = await api.post('/api/send', {
      type: 'performance',
      payload: { ...pageview(seed.website.id).payload, lcp: -1 },
    });
    const type = await api.post('/api/send', {
      type: 'bogus',
      payload: { website: seed.website.id },
    });

    expect(formula.status).toBe(400);
    expect(vitals.status).toBe(400);
    expect(type.status).toBe(400);
  });

  test('POST /api/batch processes each payload and reports per-item errors', async ({
    api,
    seed,
  }) => {
    const response = await api.post('/api/batch', [
      pageview(seed.website.id, { url: '/batch-1' }),
      pageview(UNKNOWN_UUID, { url: '/batch-2' }),
      pageview(seed.website.id, { url: '/batch-3' }),
      pageview(seed.website.id, { url: '/batch-4', name: 'batch-event' }),
    ]);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      size: 4,
      processed: 2,
      errors: 2,
      cache: expect.any(String),
    });
    expect(response.body.details.map((detail: { index: number }) => detail.index)).toEqual([1, 3]);
  });

  test('POST /api/batch validates the body', async ({ api, seed }) => {
    const object = await api.post('/api/batch', pageview(seed.website.id));
    const tooMany = await api.post(
      '/api/batch',
      Array.from({ length: 501 }, () => ({})),
    );

    expect(object.status).toBe(400);
    expect(tooMany.status).toBe(400);
  });

  test('POST /api/record stores replay and heatmap events for a recorded visit', async ({
    api,
    seed,
  }) => {
    const visit = await api.post('/api/send', pageview(seed.website.id));
    const replayHeaders = await recordingHeaders(api, seed.website.id, visit.body.cache, 'record');
    const heatmapHeaders = await recordingHeaders(
      api,
      seed.website.id,
      visit.body.cache,
      'heatmap',
    );
    const now = Date.now();

    const replay = await api.post(
      '/api/record',
      {
        type: 'record',
        payload: {
          website: seed.website.id,
          events: [
            {
              type: 4,
              data: { href: `https://${HOSTNAME}/`, width: 1280, height: 800 },
              timestamp: now,
            },
            { type: 2, data: { node: { type: 0, childNodes: [] } }, timestamp: now + 10 },
          ],
        },
      },
      { headers: replayHeaders },
    );
    const heatmap = await api.post(
      '/api/record',
      {
        type: 'heatmap',
        payload: {
          website: seed.website.id,
          events: [
            { type: 'click', url: `https://${HOSTNAME}/`, x: 1, y: 2, timestamp: now },
            { type: 'scroll', url: `https://${HOSTNAME}/`, scrollPct: 50, timestamp: now },
          ],
        },
      },
      { headers: heatmapHeaders },
    );

    expect(replay.status).toBe(200);
    expect(replay.body).toEqual({ ok: true });
    expect(heatmap.status).toBe(200);
    expect(heatmap.body).toEqual({ ok: true });
  });

  test('POST /api/record does not accept a permit for another recording feature', async ({
    api,
    seed,
  }) => {
    const visit = await api.post('/api/send', pageview(seed.website.id));
    expect(visit.status).toBe(200);

    const replayHeaders = await recordingHeaders(api, seed.website.id, visit.body.cache, 'record');
    const heatmapHeaders = await recordingHeaders(
      api,
      seed.website.id,
      visit.body.cache,
      'heatmap',
    );
    const now = Date.now();
    const replay = await api.post(
      '/api/record',
      {
        type: 'record',
        payload: {
          website: seed.website.id,
          events: [{ type: 4, data: { width: 100, height: 100 }, timestamp: now }],
        },
      },
      { headers: heatmapHeaders },
    );
    const heatmap = await api.post(
      '/api/record',
      {
        type: 'heatmap',
        payload: {
          website: seed.website.id,
          events: [{ type: 'click', url: `https://${HOSTNAME}/`, x: 1, y: 2, timestamp: now }],
        },
      },
      { headers: replayHeaders },
    );

    expect(replay.status).toBe(403);
    expect(heatmap.status).toBe(403);
  });

  test('POST /api/record deduplicates a retried replay chunk', async ({ api, admin, seed }) => {
    const url = `/${uniqueName('replay-retry')}`;
    const visit = await api
      .with({ 'user-agent': persona.userAgent })
      .post('/api/send', pageview(seed.website.id, { url }));
    const chunkIndex = Math.floor(Date.now() / 1000);
    const payload = {
      type: 'record',
      payload: {
        website: seed.website.id,
        timestamp: chunkIndex,
        events: [{ type: 4, timestamp: Date.now(), data: { width: 100, height: 100 } }],
      },
    };
    const headers = await recordingHeaders(api, seed.website.id, visit.body.cache, 'record');

    expect((await api.post('/api/record', payload, { headers })).status).toBe(200);
    expect((await api.post('/api/record', payload, { headers })).status).toBe(200);

    const events = await admin.get(`/api/websites/${seed.website.id}/events`, {
      params: dateRange(seed, { search: url, eventType: 1, pageSize: 10 }),
    });
    expect(events.status).toBe(200);
    expect(events.body.data).toHaveLength(1);
    const listed = await admin.get(
      `/api/websites/${seed.website.id}/sessions/${events.body.data[0].sessionId}/replays`,
      { params: dateRange(seed) },
    );
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    const replay = await admin.get(
      `/api/websites/${seed.website.id}/replays/${listed.body.data[0].id}`,
    );

    expect(replay.status).toBe(200);
    expect(replay.body.chunkCount).toBe(1);
    expect(replay.body.eventCount).toBe(1);
  });

  test('POST /api/record rejects a cumulative oversized visit', async ({ api, admin, seed }) => {
    const url = `/${uniqueName('replay-budget')}`;
    const visit = await api
      .with({ 'user-agent': persona.userAgent })
      .post('/api/send', pageview(seed.website.id, { url }));
    const headers = await recordingHeaders(api, seed.website.id, visit.body.cache, 'record');
    const chunkIndex = Math.floor(Date.now() / 1000);
    const eventData = 'x'.repeat(950_000);

    for (let index = 0; index < 8; index++) {
      const response = await api.post(
        '/api/record',
        {
          type: 'record',
          payload: {
            website: seed.website.id,
            timestamp: chunkIndex + index,
            events: [{ type: 3, timestamp: Date.now(), data: { value: eventData } }],
          },
        },
        { headers },
      );

      expect(response.status).toBe(200);
    }

    const rejected = await api.post(
      '/api/record',
      {
        type: 'record',
        payload: {
          website: seed.website.id,
          timestamp: chunkIndex + 8,
          events: [{ type: 3, timestamp: Date.now(), data: { value: eventData } }],
        },
      },
      { headers },
    );
    const events = await admin.get(`/api/websites/${seed.website.id}/events`, {
      params: dateRange(seed, { search: url, eventType: 1, pageSize: 10 }),
    });
    expect(events.status).toBe(200);
    expect(events.body.data).toHaveLength(1);
    const listed = await admin.get(
      `/api/websites/${seed.website.id}/sessions/${events.body.data[0].sessionId}/replays`,
      { params: dateRange(seed) },
    );
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    const replay = await admin.get(
      `/api/websites/${seed.website.id}/replays/${listed.body.data[0].id}`,
    );

    expect(rejected.status).toBe(413);
    expect(rejected.body.error.code).toBe('payload-too-large');
    expect(replay.status).toBe(200);
    expect(replay.body.chunkCount).toBe(8);
    expect(replay.body.eventCount).toBe(0);
  });

  test('POST /api/record requires a session token', async ({ api, seed }) => {
    const response = await api.post('/api/record', {
      type: 'record',
      payload: { website: seed.website.id, events: [{ type: 2 }] },
    });

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Missing session token.');
  });

  test('POST /api/record reports when the recorder is disabled', async ({ api, seed }) => {
    const visit = await api.post(
      '/api/send',
      pageview(seed.website2.id, { hostname: SEED_WEBSITES.secondary.domain }),
      { headers: { origin: `https://${SEED_WEBSITES.secondary.domain}` } },
    );
    expect(visit.status).toBe(200);
    const permit = await api.post(
      '/api/collection-permit',
      {
        website: seed.website2.id,
        feature: 'record',
        origin: `https://${SEED_WEBSITES.secondary.domain}`,
        consent: true,
      },
      {
        headers: {
          ...getTestBackendCollectionHeaders(seed.website2.id),
          [CACHE_HEADER]: visit.body.cache,
        },
      },
    );
    const response = await api.post(
      '/api/record',
      { type: 'record', payload: { website: seed.website2.id, events: [{ type: 2 }] } },
      {
        headers: {
          [CACHE_HEADER]: visit.body.cache,
          origin: `https://${SEED_WEBSITES.secondary.domain}`,
        },
      },
    );

    expect(permit.status).toBe(400);
    expect(response.status).toBe(403);
  });

  test('POST /api/record rejects invalid and oversized payloads', async ({ api, seed }) => {
    const invalid = await api.post('/api/record', { type: 'bogus', payload: {} });
    const oversized = await api.post(
      '/api/record',
      JSON.stringify({
        type: 'record',
        payload: { website: seed.website.id, events: [{ type: 2, data: 'x'.repeat(1_100_000) }] },
      }),
      { headers: { 'content-type': 'application/json' } },
    );

    expect(invalid.status).toBe(400);
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe('payload-too-large');
  });
});
