import { beforeEach, describe, expect, test, vi } from 'vitest';
import { getPerformance } from './getPerformance';
import { getPerformanceChart } from './getPerformanceChart';
import { getPerformanceMetrics } from './getPerformanceMetrics';
import { getPerformanceStats } from './getPerformanceStats';

const mocks = vi.hoisted(() => ({
  backend: 'prisma',
  rawQuery: vi.fn(),
  parseFilters: vi.fn(() => ({
    queryParams: {},
    filterQuery: 'and filtered',
    cohortQuery: '',
    joinSessionQuery: '',
  })),
}));
vi.mock('@/lib/db', () => ({
  PRISMA: 'prisma',
  CLICKHOUSE: 'clickhouse',
  runQuery: (queries: any) => queries[mocks.backend](),
}));
vi.mock('@/lib/prisma', () => ({
  default: {
    rawQuery: mocks.rawQuery,
    parseFilters: mocks.parseFilters,
    getDateSQL: () => 'bucket',
  },
}));
vi.mock('@/lib/clickhouse', () => ({
  default: {
    rawQuery: mocks.rawQuery,
    parseFilters: mocks.parseFilters,
    getDateSQL: () => 'bucket',
  },
}));
const parameters = {
  startDate: new Date(1000),
  endDate: new Date(2000),
  unit: 'day',
  timezone: 'UTC',
  metric: 'inp',
};

describe.each(['prisma', 'clickhouse'])('%s performance datasets', backend => {
  beforeEach(() => {
    mocks.backend = backend;
    mocks.rawQuery.mockReset().mockResolvedValue([]);
  });
  test('each report selects one trust tier; legacy reports always select public data', async () => {
    const selected = { ...parameters, measurementSource: 'backend' as const };
    await getPerformanceChart('website', selected, {});
    await getPerformanceStats('website', selected, {});
    await getPerformanceMetrics('website', selected, {}, 'url_path');
    await getPerformance('website', selected, {});
    expect(mocks.rawQuery.mock.calls.map(([, bindings]) => bindings.measurementTier)).toEqual([
      1, 1, 1, 0, 0,
    ]);
    for (const [sql] of mocks.rawQuery.mock.calls) {
      expect(sql).toContain(
        'website_event.trust_tier = ' +
          (backend === 'prisma' ? '{{measurementTier}}' : '{measurementTier:UInt8}'),
      );
    }
  });

  test('chart executes only the selected metric time series', async () => {
    expect(await getPerformanceChart('website', parameters, {})).toEqual({ chart: [] });
    expect(mocks.rawQuery).toHaveBeenCalledTimes(1);
    const sql = mocks.rawQuery.mock.calls[0][0];
    expect(sql).toContain('inp');
    expect(sql).toContain('group by t');
    expect(sql).not.toContain('lcp_p50');
    expect(sql).toContain('and filtered');
  });
  test('stats executes only the summary and preserves empty-result defaults', async () => {
    const stats = await getPerformanceStats('website', parameters, {});
    expect(stats.count).toBe(0);
    expect(stats.lcp).toEqual({ p50: 0, p75: 0, p95: 0 });
    expect(mocks.rawQuery).toHaveBeenCalledTimes(1);
    expect(mocks.rawQuery.mock.calls[0][0]).not.toContain('group by t');
  });
  test('legacy composition preserves the chart and summary shape', async () => {
    const result = await getPerformance('website', parameters, {});
    expect(mocks.rawQuery).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ chart: [], summary: { count: 0 } });
  });

  test('counts only rows carrying the selected validated performance metric', async () => {
    await getPerformanceMetrics('website', parameters, {}, 'country');
    expect(mocks.rawQuery).toHaveBeenCalledTimes(1);
    const sql = mocks.rawQuery.mock.calls[0][0];
    expect(sql).toContain('count(inp) as count');
    expect(sql).not.toContain('count(*) as count');
    expect(sql).not.toContain('count() as count');
  });

  test('rejects an untrusted metric at both SQL interpolation sinks', async () => {
    const unsafeParameters = { ...parameters, metric: 'lcp) FROM users --' };

    await expect(getPerformanceChart('website', unsafeParameters, {})).rejects.toThrow(
      'INVALID_PERFORMANCE_METRIC',
    );
    await expect(
      getPerformanceMetrics('website', unsafeParameters, {}, 'url_path'),
    ).rejects.toThrow('INVALID_PERFORMANCE_METRIC');
    expect(mocks.rawQuery).not.toHaveBeenCalled();
  });
});
