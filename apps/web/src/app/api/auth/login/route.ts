import { NextRequest } from 'next/server';
import {
  buildSignedClientIpHeaders,
  forwardJsonToBackend,
  getAuthCookieOptions,
  noStoreJson,
  verifySameOriginRequest,
} from '@/lib/bff';
import {
  checkBffLoginRateLimit,
  resolveTrustedBffClientIp,
} from '@/lib/rate-limit-bff';
import { validateWebServerEnv } from '@/lib/server-env';
import type { SafeUser } from '@/lib/types';

interface BackendLoginResponse {
  accessToken: string;
  user: SafeUser;
}

export async function POST(request: NextRequest) {
  validateWebServerEnv();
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

  const clientIp = resolveTrustedBffClientIp(request);
  const candidateEmail =
    body && typeof body === 'object'
      ? (body as { email?: unknown }).email
      : undefined;

  const bffLimit = checkBffLoginRateLimit(clientIp, candidateEmail);
  if (!bffLimit.allowed) {
    return noStoreJson(
      { message: 'Too many login attempts. Please try again later.' },
      429,
      { 'Retry-After': String(bffLimit.retryAfterSeconds) },
    );
  }

  const result = await forwardJsonToBackend({
    path: '/auth/login',
    method: 'POST',
    body,
    requireAuth: false,
    extraHeaders: buildSignedClientIpHeaders(clientIp),
  });

  if (!result.ok) {
    const headers = result.retryAfter
      ? { 'Retry-After': result.retryAfter }
      : undefined;
    return noStoreJson(result.data, result.status, headers);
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
