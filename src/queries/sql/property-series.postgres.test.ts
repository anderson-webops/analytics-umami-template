import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, test } from 'vitest';

const integrationTest = process.env.POSTGRES_EVENT_SERIES_TEST_URL ? test : test.skip;

integrationTest(
  'PostgreSQL bounds filtered property and array values without losing selected buckets',
  async () => {
    const url = process.env.POSTGRES_EVENT_SERIES_TEST_URL;
    expect(process.env.DATABASE_URL).toBe(url);

    const client = new Client({ connectionString: url });
    const websiteId = '4a147eee-7e6d-4d73-b4a0-f50d06a50000';
    const firstDay = new Date('2026-09-01T12:00:00Z');
    const secondDay = new Date('2026-09-02T12:00:00Z');
    const filters = {
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2026-09-03T00:00:00Z'),
      timezone: 'UTC',
      unit: 'day',
    };

    await client.connect();

    try {
      await client.query(`CREATE TABLE website_event (
      event_id UUID PRIMARY KEY,
      website_id UUID NOT NULL,
      session_id UUID NOT NULL,
      event_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      event_type INTEGER NOT NULL,
      trust_tier SMALLINT NOT NULL DEFAULT 0
    )`);
      await client.query(`CREATE TABLE event_data (
      website_event_id UUID NOT NULL,
      website_id UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      data_key TEXT NOT NULL,
      data_type INTEGER NOT NULL,
      string_value VARCHAR(500),
      trust_tier SMALLINT NOT NULL DEFAULT 0
    )`);
      await client.query(`CREATE TABLE session_data (
      session_id UUID NOT NULL,
      website_id UUID NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      data_key TEXT NOT NULL,
      data_type INTEGER NOT NULL,
      string_value VARCHAR(500),
      trust_tier SMALLINT NOT NULL DEFAULT 0
    )`);

      const names = Array.from(
        { length: 60 },
        (_, index) => `name_${String(index).padStart(2, '0')}`,
      );
      const rows = [
        ...names.map(value => ({ value, createdAt: firstDay })),
        { value: names[0], createdAt: secondDay },
        { value: null, createdAt: firstDay },
        { value: null, createdAt: secondDay },
      ];
      const events = rows.map(({ value, createdAt }) => ({
        event_id: randomUUID(),
        session_id: randomUUID(),
        created_at: createdAt,
        value,
      }));
      const properties = events.flatMap(({ value, ...event }) =>
        (
          [
            ['plan', 1, value],
            ['tags', 5, JSON.stringify([value])],
          ] as const
        ).map(([data_key, data_type, string_value]) => ({
          ...event,
          data_key,
          data_type,
          string_value,
        })),
      );

      await client.query(
        `INSERT INTO website_event
          (event_id, website_id, session_id, event_name, created_at, event_type, trust_tier)
         SELECT event_id, $1, session_id, 'signup', created_at, 2, 1
         FROM json_to_recordset($2::json)
           AS fixture(event_id uuid, session_id uuid, created_at timestamptz)`,
        [websiteId, JSON.stringify(events)],
      );
      await client.query(
        `INSERT INTO event_data
          (website_event_id, website_id, created_at, data_key, data_type, string_value, trust_tier)
         SELECT event_id, $1, created_at, data_key, data_type, string_value, 1
         FROM json_to_recordset($2::json)
           AS fixture(event_id uuid, created_at timestamptz, data_key text, data_type integer, string_value text)`,
        [websiteId, JSON.stringify(properties)],
      );
      await client.query(
        `INSERT INTO session_data
          (session_id, website_id, created_at, data_key, data_type, string_value, trust_tier)
         SELECT session_id, $1, created_at, data_key, data_type, string_value, 1
         FROM json_to_recordset($2::json)
           AS fixture(session_id uuid, created_at timestamptz, data_key text, data_type integer, string_value text)`,
        [websiteId, JSON.stringify(properties)],
      );

      await client.query('INSERT INTO session_data VALUES ($1, $2, $3, $4, 1, $5, 1)', [
        events[0].session_id,
        websiteId,
        new Date('2026-08-01T12:00:00Z'),
        'plan',
        'out-of-range',
      ]);

      const legacySessionId = randomUUID();
      await client.query(
        `INSERT INTO website_event
          (event_id, website_id, session_id, event_name, created_at, event_type)
         VALUES ($1, $2, $3, $4, $5, 1)`,
        [randomUUID(), websiteId, legacySessionId, 'pageview', firstDay],
      );
      await client.query('INSERT INTO session_data VALUES ($1, $2, $3, $4, 1, $5)', [
        legacySessionId,
        websiteId,
        firstDay,
        'plan',
        'legacy-only',
      ]);
      await client.query('INSERT INTO session_data VALUES ($1, $2, $3, $4, 5, $5)', [
        legacySessionId,
        websiteId,
        firstDay,
        'tags',
        '["legacy-only"]',
      ]);

      const { getEventDataPropertySeries } = await import('./events/getEventDataPropertySeries');
      const { getEventDataArraySeries } = await import('./events/getEventDataArraySeries');
      const { getSessionDataPropertySeries } = await import(
        './sessions/getSessionDataPropertySeries'
      );
      const { getSessionDataArraySeries } = await import('./sessions/getSessionDataArraySeries');
      const results = await Promise.all([
        getEventDataPropertySeries(websiteId, 'signup', 'plan', filters),
        getEventDataArraySeries(websiteId, 'signup', 'tags', filters),
        getSessionDataPropertySeries(websiteId, 'plan', filters),
        getSessionDataArraySeries(websiteId, 'tags', filters),
      ]);

      for (const series of results) {
        expect(new Set(series.map(row => row.x)).size).toBe(50);
        expect(series.filter(row => row.x === names[0])).toHaveLength(2);
        expect(series.some(row => row.x === names[59])).toBe(false);
        expect(series.some(row => row.x === 'out-of-range')).toBe(false);
        expect(series.some(row => row.x === 'legacy-only')).toBe(false);
      }
      for (const series of results) {
        expect(series.filter(row => row.x === null)).toHaveLength(2);
      }
    } finally {
      await client.query('DROP TABLE IF EXISTS session_data');
      await client.query('DROP TABLE IF EXISTS event_data');
      await client.query('DROP TABLE IF EXISTS website_event');
      await client.end();
    }
  },
);
