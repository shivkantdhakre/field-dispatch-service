import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  isValidUuid,
  noStoreJson,
} from '@/lib/bff';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return noStoreJson({ message: 'Invalid job identifier' }, 400);
  }

  const query = request.nextUrl.search;
  const result = await forwardJsonToBackend({
    path: `/jobs/${id}/events${query}`,
    method: 'GET',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
