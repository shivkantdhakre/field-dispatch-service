import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  isValidUuid,
  noStoreJson,
  verifySameOriginRequest,
} from '@/lib/bff';

interface RouteContext {
  params: Promise<{ id: string; assignmentId: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const { id, assignmentId } = await context.params;
  if (!isValidUuid(id)) {
    return noStoreJson({ message: 'Invalid job identifier' }, 400);
  }
  if (!isValidUuid(assignmentId)) {
    return noStoreJson({ message: 'Invalid assignment identifier' }, 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ message: 'Invalid JSON request body' }, 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return noStoreJson({ message: 'Invalid reassignment request body' }, 400);
  }

  const candidate = (body as { technicianId?: unknown }).technicianId;
  if (typeof candidate !== 'string' || !isValidUuid(candidate)) {
    return noStoreJson(
      { message: 'technicianId must be a valid UUID' },
      400,
    );
  }

  const result = await forwardJsonToBackend({
    path: `/jobs/${id}/assignments/${assignmentId}`,
    method: 'PATCH',
    body,
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  const { id, assignmentId } = await context.params;
  if (!isValidUuid(id)) {
    return noStoreJson({ message: 'Invalid job identifier' }, 400);
  }
  if (!isValidUuid(assignmentId)) {
    return noStoreJson({ message: 'Invalid assignment identifier' }, 400);
  }

  const result = await forwardJsonToBackend({
    path: `/jobs/${id}/assignments/${assignmentId}`,
    method: 'DELETE',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
