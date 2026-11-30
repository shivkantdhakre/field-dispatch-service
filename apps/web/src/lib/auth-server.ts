import { cookies } from 'next/headers';
import { AUTH_COOKIE_NAME } from './bff';
import { getBackendApiUrl } from './server-env';
import type { SafeUser } from './types';

export async function getCurrentUser(): Promise<SafeUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  try {
    const response = await fetch(`${getBackendApiUrl()}/auth/me`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as SafeUser;
  } catch {
    return null;
  }
}
