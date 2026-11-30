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

export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return noStoreJson({ message: 'Invalid job identifier' }, 400);
  }

  const result = await forwardJsonToBackend({
    path: `/jobs/${id}`,
    method: 'GET',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ message: 'Invalid JSON request body' }, 400);
  }

  const result = await forwardJsonToBackend({
    path: `/jobs/${id}`,
    method: 'PATCH',
    body,
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
