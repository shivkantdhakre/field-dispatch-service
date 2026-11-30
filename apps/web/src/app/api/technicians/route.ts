import { forwardJsonToBackend, noStoreJson } from '@/lib/bff';

export async function GET() {
  const result = await forwardJsonToBackend({
    path: '/technicians',
    method: 'GET',
    requireAuth: true,
  });

  return noStoreJson(result.data, result.status);
}
