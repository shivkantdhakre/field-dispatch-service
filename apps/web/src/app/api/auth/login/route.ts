import { NextRequest } from 'next/server';
import {
  forwardJsonToBackend,
  getAuthCookieOptions,
  noStoreJson,
  verifySameOriginRequest,
} from '@/lib/bff';
import type { SafeUser } from '@/lib/types';

interface BackendLoginResponse {
  accessToken: string;
  user: SafeUser;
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
    path: '/auth/login',
    method: 'POST',
    body,
    requireAuth: false,
  });

  if (!result.ok) {
    return noStoreJson(result.data, result.status);
  }

  const payload = result.data as Partial<BackendLoginResponse>;
  if (!payload?.accessToken || !payload?.user) {
    return noStoreJson({ message: 'Unexpected authentication response' }, 502);
  }

  const response = noStoreJson({ user: payload.user }, 200);
  response.cookies.set({
    ...getAuthCookieOptions(),
    value: payload.accessToken,
  });

  return response;
}
