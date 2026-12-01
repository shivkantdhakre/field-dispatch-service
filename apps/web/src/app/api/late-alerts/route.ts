import { NextRequest } from 'next/server';
import { forwardJsonToBackend, noStoreJson } from '@/lib/bff';

const ALLOWED_LATE_ALERT_PARAMS = [
  'page',
  'pageSize',
  'includeDismissed',
] as const;

export async function GET(request: NextRequest) {
  const filteredParams = new URLSearchParams();
  for (const key of ALLOWED_LATE_ALERT_PARAMS) {
    const value = request.nextUrl.searchParams.get(key);
    if (value !== null) {
      filteredParams.set(key, value);
    }
  }

  const queryString = filteredParams.toString();
  const result = await forwardJsonToBackend({
    path: queryString ? `/late-alerts?${queryString}` : '/late-alerts',
    method: 'GET',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
