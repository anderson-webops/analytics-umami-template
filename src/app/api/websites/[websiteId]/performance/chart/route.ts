import { performanceChartQuerySchema } from '@/lib/analytics-schema';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { unauthorized } from '@/lib/response';
import type { PerformanceParameters } from '@/queries/sql/performance/getPerformance';
import { getPerformanceChart } from '@/queries/sql/performance/getPerformanceChart';
import { canReadMeasurements, measurementResponse } from '../access';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(request, performanceChartQuerySchema);
  if (error) return error();
  const { websiteId } = await params;
  if (!(await canReadMeasurements(auth, websiteId, query.measurementSource))) return unauthorized();
  const filters = await getQueryFilters(query, websiteId);
  const parameters = {
    measurementSource: query.measurementSource,
    startDate: filters.startDate,
    endDate: filters.endDate,
    unit: filters.unit,
    timezone: filters.timezone,
    metric: query.metric,
  } as PerformanceParameters;
  return measurementResponse(
    await getPerformanceChart(websiteId, parameters, filters),
    query.measurementSource,
  );
}
