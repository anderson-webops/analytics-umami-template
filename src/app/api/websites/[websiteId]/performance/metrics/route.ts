import { performanceMetricsQuerySchema } from '@/lib/analytics-schema';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { unauthorized } from '@/lib/response';
import type { PerformanceParameters } from '@/queries/sql/performance/getPerformance';
import { getPerformanceMetrics } from '@/queries/sql/performance/getPerformanceMetrics';
import { canReadMeasurements, measurementResponse } from '../access';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(request, performanceMetricsQuerySchema);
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
  const columns = { path: 'url_path', title: 'page_title', device: 'device', browser: 'browser' };
  return measurementResponse(
    await getPerformanceMetrics(
      websiteId,
      parameters,
      filters,
      columns[query.type],
      query.limit ?? (query.type === 'device' ? undefined : 500),
    ),
    query.measurementSource,
  );
}
