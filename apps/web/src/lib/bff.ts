import { createHmac } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  getAppOrigin,
  getBackendApiUrl,
  getBffClientIpSecret,
  getJwtCookieMaxAgeSeconds,
} from './server-env';

export const AUTH_COOKIE_NAME = 'fsd_access_token';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function getAuthCookieOptions(maxAgeSeconds?: number) {
  return {
    name: AUTH_COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds ?? getJwtCookieMaxAgeSeconds(),
  };
}

export function verifySameOriginRequest(
  request: NextRequest,
): NextResponse | null {
  const expectedOrigin = getAppOrigin();
  const originHeader = request.headers.get('origin');
  const refererHeader = request.headers.get('referer');

  if (originHeader) {
    try {
      if (new URL(originHeader).origin === expectedOrigin) {
        return null;
      }
    } catch {
      // Fall through to 403
    }
    return NextResponse.json(
      { message: 'Cross-origin request rejected' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (refererHeader) {
    try {
      if (new URL(refererHeader).origin === expectedOrigin) {
        return null;
      }
    } catch {
      // Fall through to 403
    }
  }

  return NextResponse.json(
    { message: 'Missing or invalid request origin' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function buildSignedClientIpHeaders(
  clientIp: string,
): Record<string, string> {
  const secret = getBffClientIpSecret();
  if (!secret) {
    return {};
  }

  const timestamp = String(Date.now());
  const signature = createHmac('sha256', secret)
    .update(`${timestamp}:${clientIp}`)
    .digest('hex');

  return {
    'x-bff-client-ip': clientIp,
    'x-bff-timestamp': timestamp,
    'x-bff-signature': signature,
  };
}

export async function forwardJsonToBackend(options: {
  path: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  requireAuth?: boolean;
  extraHeaders?: Record<string, string>;
}): Promise<{
  ok: boolean;
  status: number;
  data: unknown;
  retryAfter?: string | null;
}> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  if (options.requireAuth !== false && !token) {
    return {
      ok: false,
      status: 401,
      data: { statusCode: 401, message: 'Authentication required' },
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.extraHeaders,
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(`${getBackendApiUrl()}${options.path}`, {
      method: options.method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });

    const retryAfter = response.headers.get('retry-after');

    if (response.status === 204) {
      return { ok: response.ok, status: response.status, data: null, retryAfter };
    }

    const contentType = response.headers.get('content-type') || '';
    const parsed = contentType.includes('application/json')
      ? await response.json()
      : { message: await response.text() };

    return {
      ok: response.ok,
      status: response.status,
      data: parsed,
      retryAfter,
    };
  } catch {
    return {
      ok: false,
      status: 502,
      data: {
        statusCode: 502,
        message: 'Backend service is unavailable',
      },
    };
  }
}

export function noStoreJson(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export async function readJsonObjectBody(
  request: NextRequest,
): Promise<
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: NextResponse }
> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      ok: false,
      response: noStoreJson({ message: 'Invalid JSON request body' }, 400),
    };
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      response: noStoreJson(
        { message: 'Request body must be a JSON object' },
        400,
      ),
    };
  }

  return {
    ok: true,
    body: body as Record<string, unknown>,
  };
}
