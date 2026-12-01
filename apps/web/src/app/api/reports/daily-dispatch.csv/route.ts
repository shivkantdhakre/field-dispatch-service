import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, noStoreJson } from '@/lib/bff';
import { getBackendApiUrl } from '@/lib/server-env';

export async function GET(request: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  if (!token) {
    return noStoreJson({ statusCode: 401, message: 'Authentication required' }, 401);
  }

  const filteredParams = new URLSearchParams();
  const dateParam = request.nextUrl.searchParams.get('date');
  if (dateParam !== null) {
    filteredParams.set('date', dateParam);
  }

  const queryString = filteredParams.toString();
  const upstreamPath = queryString
    ? `/reports/daily-dispatch.csv?${queryString}`
    : '/reports/daily-dispatch.csv';

  try {
    const response = await fetch(`${getBackendApiUrl()}${upstreamPath}`, {
      method: 'GET',
      headers: {
        Accept: 'text/csv, application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      const errorData = contentType.includes('application/json')
        ? await response.json().catch(() => ({ message: 'Failed to export CSV' }))
        : { message: (await response.text().catch(() => '')) || 'Failed to export CSV' };
      return noStoreJson(errorData, response.status);
    }

    const csvBytes = await response.arrayBuffer();
    const contentDisposition =
      response.headers.get('content-disposition') ||
      'attachment; filename="dispatch.csv"';

    return new NextResponse(csvBytes, {
      status: 200,
      headers: {
        'Content-Type':
          response.headers.get('content-type') || 'text/csv; charset=utf-8',
        'Content-Disposition': contentDisposition,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return noStoreJson(
      { statusCode: 502, message: 'Backend service is unavailable' },
      502,
    );
  }
}
