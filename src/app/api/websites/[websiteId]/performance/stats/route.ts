import { performanceStatsQuerySchema } from '@/lib/analytics-schema';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { unauthorized } from '@/lib/response';
import type { PerformanceParameters } from '@/queries/sql/performance/getPerformance';
import { getPerformanceStats } from '@/queries/sql/performance/getPerformanceStats';
import { canReadMeasurements, measurementResponse } from '../access';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(request, performanceStatsQuerySchema);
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
  } as PerformanceParameters;
  return measurementResponse(
    await getPerformanceStats(websiteId, parameters, filters),
    query.measurementSource,
  );
}
