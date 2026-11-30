import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  noStoreJson,
  verifySameOriginRequest,
} from '@/lib/bff';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.search;
  const result = await forwardJsonToBackend({
    path: `/jobs${query}`,
    method: 'GET',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}

export async function POST(request: NextRequest) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ message: 'Invalid JSON request body' }, 400);
  }

  const result = await forwardJsonToBackend({
    path: '/jobs',
    method: 'POST',
    body,
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
