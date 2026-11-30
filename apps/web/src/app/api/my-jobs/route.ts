import { NextRequest } from 'next/server';
import { forwardJsonToBackend, noStoreJson } from '@/lib/bff';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.search;
  const result = await forwardJsonToBackend({
    path: `/jobs/my${query}`,
    method: 'GET',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
