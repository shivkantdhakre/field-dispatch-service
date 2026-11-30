export interface AppEnvConfig {
  API_PORT: number;
  DATABASE_URL: string;
  APP_TIMEZONE: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL: string;
  JWT_ACCESS_TTL_SECONDS: number;
  APP_ORIGIN: string;
  BFF_CLIENT_IP_SECRET?: string;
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

export function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]';
}

export function validateOriginUrl(
  rawUrl: string,
  varName: string,
  nodeEnv = process.env.NODE_ENV,
): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${varName} must be a valid URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${varName} must use http:// or https://`);
  }

  if (parsed.username || parsed.password) {
    throw new Error(`${varName} must not include embedded credentials`);
  }

  if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
    throw new Error(
      `${varName} must be an origin without path, query, or hash`,
    );
  }

  const isProd = (nodeEnv || '').trim().toLowerCase() === 'production';
  if (
    isProd &&
    parsed.protocol !== 'https:' &&
    !isLoopbackHostname(parsed.hostname)
  ) {
    throw new Error(`${varName} must use https:// in production`);
  }

  return parsed.origin;
}

export function validateSecret(
  rawSecret: unknown,
  varName: string,
): string {
  const secret = typeof rawSecret === 'string' ? rawSecret.trim() : '';

  if (secret.length < 32) {
    throw new Error(
      `${varName} must be configured and at least 32 characters long`,
    );
  }

  const lowerSecret = secret.toLowerCase();
  if (
    INSECURE_SECRET_PATTERNS.some((pattern) => lowerSecret.includes(pattern))
  ) {
    throw new Error(
      `${varName} appears to be a placeholder value; configure a strong random secret`,
    );
  }

  return secret;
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

export function validateDatabaseUrl(rawUrl: unknown): string {
  const databaseUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error(
      'DATABASE_URL must be set to a valid postgresql:// or postgres:// connection string',
    );
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(
      'DATABASE_URL must be set to a valid postgresql:// or postgres:// connection string',
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!dbName) {
    throw new Error('DATABASE_URL must specify a database name');
  }

  return databaseUrl;
}

export function validateEnv(config: Record<string, unknown>): AppEnvConfig {
  const nodeEnv =
    typeof config.NODE_ENV === 'string' ? config.NODE_ENV : process.env.NODE_ENV;

  const rawPort = config.API_PORT;
  const parsedPort =
    rawPort === undefined || rawPort === '' ? 3001 : Number(rawPort);

  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new Error('API_PORT must be a valid TCP port between 1 and 65535');
  }

  const databaseUrl = validateDatabaseUrl(config.DATABASE_URL);

  const appTimezone =
    typeof config.APP_TIMEZONE === 'string' && config.APP_TIMEZONE.trim() !== ''
      ? config.APP_TIMEZONE.trim()
      : 'Asia/Kolkata';

  if (!isValidTimeZone(appTimezone)) {
    throw new Error(
      `APP_TIMEZONE "${appTimezone}" is not a valid IANA time zone`,
    );
  }

  const jwtSecret = validateSecret(
    config.JWT_ACCESS_SECRET,
    'JWT_ACCESS_SECRET',
  );

  const jwtTtl =
    typeof config.JWT_ACCESS_TTL === 'string' &&
    config.JWT_ACCESS_TTL.trim() !== ''
      ? config.JWT_ACCESS_TTL.trim()
      : '15m';

  const jwtTtlSeconds = parseDurationToSeconds(jwtTtl);

  const rawAppOrigin =
    typeof config.APP_ORIGIN === 'string' && config.APP_ORIGIN.trim() !== ''
      ? config.APP_ORIGIN.trim()
      : 'http://localhost:3000';

  const appOrigin = validateOriginUrl(rawAppOrigin, 'APP_ORIGIN', nodeEnv);

  const bffSecret =
    typeof config.BFF_CLIENT_IP_SECRET === 'string' &&
    config.BFF_CLIENT_IP_SECRET.trim() !== ''
      ? validateSecret(config.BFF_CLIENT_IP_SECRET, 'BFF_CLIENT_IP_SECRET')
      : undefined;

  return {
    API_PORT: parsedPort,
    DATABASE_URL: databaseUrl,
    APP_TIMEZONE: appTimezone,
    JWT_ACCESS_SECRET: jwtSecret,
    JWT_ACCESS_TTL: jwtTtl,
    JWT_ACCESS_TTL_SECONDS: jwtTtlSeconds,
    APP_ORIGIN: appOrigin,
    BFF_CLIENT_IP_SECRET: bffSecret,
  };
}
