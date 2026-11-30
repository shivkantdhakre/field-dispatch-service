export interface AppEnvConfig {
  API_PORT: number;
  CORS_ORIGIN: string;
  DATABASE_URL: string;
  APP_TIMEZONE: string;
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function validateEnv(config: Record<string, unknown>): AppEnvConfig {
  const rawPort = config.API_PORT;
  const parsedPort =
    rawPort === undefined || rawPort === '' ? 3001 : Number(rawPort);

  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new Error('API_PORT must be a valid TCP port between 1 and 65535');
  }

  const corsOrigin =
    typeof config.CORS_ORIGIN === 'string' && config.CORS_ORIGIN.trim() !== ''
      ? config.CORS_ORIGIN.trim()
      : 'http://localhost:3000';

  const databaseUrl =
    typeof config.DATABASE_URL === 'string' ? config.DATABASE_URL.trim() : '';

  if (
    !databaseUrl ||
    (!databaseUrl.startsWith('postgresql://') &&
      !databaseUrl.startsWith('postgres://'))
  ) {
    throw new Error(
      'DATABASE_URL must be set to a valid postgresql:// or postgres:// connection string',
    );
  }

  const appTimezone =
    typeof config.APP_TIMEZONE === 'string' && config.APP_TIMEZONE.trim() !== ''
      ? config.APP_TIMEZONE.trim()
      : 'Asia/Kolkata';

  if (!isValidTimeZone(appTimezone)) {
    throw new Error(
      `APP_TIMEZONE "${appTimezone}" is not a valid IANA time zone`,
    );
  }

  return {
    API_PORT: parsedPort,
    CORS_ORIGIN: corsOrigin,
    DATABASE_URL: databaseUrl,
    APP_TIMEZONE: appTimezone,
  };
}
