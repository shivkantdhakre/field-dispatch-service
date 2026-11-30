export interface AppEnvConfig {
  API_PORT: number;
  CORS_ORIGIN: string;
  DATABASE_URL: string;
  APP_TIMEZONE: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL: string;
  JWT_ACCESS_TTL_SECONDS: number;
  APP_ORIGIN: string;
}

const INSECURE_SECRET_PATTERNS = [
  'change_me',
  'changeme',
  'replace_with',
  'your_secret',
  'your-secret',
  'default_secret',
  'supersecret',
];

function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function parseDurationToSeconds(rawTtl: string): number {
  const trimmed = rawTtl.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (seconds > 0 && seconds <= 86400) {
      return seconds;
    }
    throw new Error('JWT_ACCESS_TTL seconds must be between 1 and 86400');
  }

  const match = trimmed.match(/^(\d+)([smhd])$/);
  if (!match) {
    throw new Error(
      'JWT_ACCESS_TTL must be an integer number of seconds or a duration like 15m, 900s, 1h',
    );
  }

  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier =
    unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  const totalSeconds = amount * multiplier;

  if (totalSeconds <= 0 || totalSeconds > 86400) {
    throw new Error('JWT_ACCESS_TTL must resolve between 1s and 24h');
  }

  return totalSeconds;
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

  const jwtSecret =
    typeof config.JWT_ACCESS_SECRET === 'string'
      ? config.JWT_ACCESS_SECRET.trim()
      : '';

  if (jwtSecret.length < 32) {
    throw new Error(
      'JWT_ACCESS_SECRET must be configured and at least 32 characters long',
    );
  }

  const lowerSecret = jwtSecret.toLowerCase();
  if (
    INSECURE_SECRET_PATTERNS.some((pattern) => lowerSecret.includes(pattern))
  ) {
    throw new Error(
      'JWT_ACCESS_SECRET appears to be a placeholder value; configure a strong random secret',
    );
  }

  const jwtTtl =
    typeof config.JWT_ACCESS_TTL === 'string' &&
    config.JWT_ACCESS_TTL.trim() !== ''
      ? config.JWT_ACCESS_TTL.trim()
      : '15m';

  const jwtTtlSeconds = parseDurationToSeconds(jwtTtl);

  const appOrigin =
    typeof config.APP_ORIGIN === 'string' && config.APP_ORIGIN.trim() !== ''
      ? config.APP_ORIGIN.trim()
      : 'http://localhost:3000';

  return {
    API_PORT: parsedPort,
    CORS_ORIGIN: corsOrigin,
    DATABASE_URL: databaseUrl,
    APP_TIMEZONE: appTimezone,
    JWT_ACCESS_SECRET: jwtSecret,
    JWT_ACCESS_TTL: jwtTtl,
    JWT_ACCESS_TTL_SECONDS: jwtTtlSeconds,
    APP_ORIGIN: appOrigin,
  };
}
