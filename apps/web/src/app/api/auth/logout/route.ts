import { NextRequest, NextResponse } from 'next/server';
import {
  forwardJsonToBackend,
  getAuthCookieOptions,
  verifySameOriginRequest,
} from '@/lib/bff';

export async function POST(request: NextRequest) {
  const originError = verifySameOriginRequest(request);
  if (originError) {
    return originError;
  }

  // Best-effort notify backend while always clearing the HTTP-only cookie.
  await forwardJsonToBackend({
    path: '/auth/logout',
    method: 'POST',
    requireAuth: false,
  });

  const response = new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
  response.cookies.set({
    ...getAuthCookieOptions(0),
    value: '',
  });

  return response;
}
