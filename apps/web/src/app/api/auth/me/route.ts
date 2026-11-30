import {
  forwardJsonToBackend,
  getAuthCookieOptions,
  noStoreJson,
} from '@/lib/bff';

export async function GET() {
  const result = await forwardJsonToBackend({
    path: '/auth/me',
    method: 'GET',
    requireAuth: true,
  });

  const response = noStoreJson(result.data, result.status);
  if (result.status === 401) {
    response.cookies.set({
      ...getAuthCookieOptions(0),
      value: '',
    });
  }

  return response;
}
