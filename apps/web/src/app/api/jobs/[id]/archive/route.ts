import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  isValidUuid,
  noStoreJson,
  verifySameOriginRequest,
} from '@/lib/bff';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return noStoreJson({ message: 'Invalid job identifier' }, 400);
  }

  const result = await forwardJsonToBackend({
    path: `/jobs/${id}/archive`,
    method: 'POST',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
