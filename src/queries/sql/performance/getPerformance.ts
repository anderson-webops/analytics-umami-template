import type { MeasurementSource } from '@/lib/measurement-source';
import type { QueryFilters } from '@/lib/types';
import { getPerformanceChart } from './getPerformanceChart';
import { getPerformanceStats } from './getPerformanceStats';

export interface PerformanceParameters {
  measurementSource?: MeasurementSource;
  startDate: Date;
  endDate: Date;
  unit: string;
  timezone: string;
  metric: string;
}

export interface PerformanceResult {
  chart: { t: string; p50: number; p75: number; p95: number }[];
  summary: {
    lcp: { p50: number; p75: number; p95: number };
    inp: { p50: number; p75: number; p95: number };
    cls: { p50: number; p75: number; p95: number };
    fcp: { p50: number; p75: number; p95: number };
    ttfb: { p50: number; p75: number; p95: number };
    count: number;
  };
}

// Compatibility composition for the legacy report endpoint.
export async function getPerformance(
  websiteId: string,
  parameters: PerformanceParameters,
  filters: QueryFilters,
): Promise<PerformanceResult> {
  const publicParameters = { ...parameters, measurementSource: 'public' as const };
  const [{ chart }, summary] = await Promise.all([
    getPerformanceChart(websiteId, publicParameters, filters),
    getPerformanceStats(websiteId, publicParameters, filters),
  ]);
  return { chart, summary };
}
