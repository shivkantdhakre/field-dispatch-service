import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  isValidUuid,
  noStoreJson,
  readJsonObjectBody,
  verifySameOriginRequest,
} from '@/lib/bff';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return noStoreJson({ message: 'Invalid job identifier' }, 400);
  }

  const parsed = await readJsonObjectBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const result = await forwardJsonToBackend({
    path: `/jobs/${id}/status`,
    method: 'PATCH',
    body: parsed.body,
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
