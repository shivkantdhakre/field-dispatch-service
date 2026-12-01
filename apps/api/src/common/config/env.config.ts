import { isIPv4, isIPv6 } from 'node:net';

export interface AppEnvConfig {
  PORT: number;
  API_PORT: number;
  DATABASE_URL: string;
  APP_TIMEZONE: string;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_TTL: string;
  JWT_ACCESS_TTL_SECONDS: number;
  APP_ORIGIN: string;
  BFF_CLIENT_IP_SECRET?: string;
  LOGIN_RATE_LIMIT_HMAC_SECRET?: string;
  TRUST_PROXY_HOPS: number;
  TRUST_PROXY_CIDRS: string[];
}

const MAX_TRUST_PROXY_HOPS = 10;

const INSECURE_SECRET_PATTERNS = [
  'change_me',
  'changeme',
  'replace_with',
  'your_secret',
  'your-secret',
  'default_secret',
  'supersecret',
];

function isProductionEnv(nodeEnv = process.env.NODE_ENV): boolean {
  return (nodeEnv || '').trim().toLowerCase() === 'production';
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]' || lower === '::1';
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

  if (
    isProductionEnv(nodeEnv) &&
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

export function validateTrustProxyHops(rawHops: unknown): number {
  if (rawHops === undefined || rawHops === null) {
    return 0;
  }

  const trimmed = String(rawHops).trim();
  if (trimmed === '') {
    return 0;
  }

  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `TRUST_PROXY_HOPS must be a non-negative integer between 0 and ${MAX_TRUST_PROXY_HOPS}`,
    );
  }

  const hops = Number(trimmed);
  if (!Number.isInteger(hops) || hops < 0 || hops > MAX_TRUST_PROXY_HOPS) {
    throw new Error(
      `TRUST_PROXY_HOPS must be between 0 and ${MAX_TRUST_PROXY_HOPS}`,
    );
  }

  return hops;
}

export function validateTrustProxyCidrs(rawCidrs: unknown): string[] {
  if (rawCidrs === undefined || rawCidrs === null) {
    return [];
  }

  const rawText = String(rawCidrs).trim();
  if (rawText === '') {
    return [];
  }

  const entries = rawText.split(',').map((item) => item.trim());
  const normalized: string[] = [];

  for (const entry of entries) {
    if (!entry) {
      throw new Error(
        'TRUST_PROXY_CIDRS must not contain empty comma-separated entries',
      );
    }

    const slashIndex = entry.indexOf('/');
    if (slashIndex === -1) {
      if (!isIPv4(entry) && !isIPv6(entry)) {
        throw new Error(
          `Invalid TRUST_PROXY_CIDRS entry "${entry}": must be a valid IPv4/IPv6 address or CIDR`,
        );
      }
      normalized.push(entry);
      continue;
    }

    const address = entry.slice(0, slashIndex);
    const prefixText = entry.slice(slashIndex + 1);
    if (!/^\d+$/.test(prefixText)) {
      throw new Error(
        `Invalid TRUST_PROXY_CIDRS CIDR prefix in "${entry}"`,
      );
    }

    const prefix = Number(prefixText);
    if (isIPv4(address)) {
      if (prefix < 1 || prefix > 32) {
        throw new Error(
          `Invalid TRUST_PROXY_CIDRS IPv4 CIDR "${entry}": prefix must be between 1 and 32`,
        );
      }
      normalized.push(`${address}/${prefix}`);
    } else if (isIPv6(address)) {
      if (prefix < 1 || prefix > 128) {
        throw new Error(
          `Invalid TRUST_PROXY_CIDRS IPv6 CIDR "${entry}": prefix must be between 1 and 128`,
        );
      }
      normalized.push(`${address}/${prefix}`);
    } else {
      throw new Error(
        `Invalid TRUST_PROXY_CIDRS address in "${entry}"`,
      );
    }
  }

  return normalized;
}

export function parseTcpPort(rawPort: unknown, varName: string): number {
  if (typeof rawPort === 'number') {
    if (!Number.isInteger(rawPort) || rawPort < 1 || rawPort > 65535) {
      throw new Error(
        `${varName} must be a valid TCP port integer between 1 and 65535`,
      );
    }
    return rawPort;
  }

  if (typeof rawPort !== 'string') {
    throw new Error(
      `${varName} must be a valid TCP port integer between 1 and 65535`,
    );
  }

  const normalized = rawPort.trim();
  if (!/^\d+$/.test(normalized)) {
    throw new Error(
      `${varName} must be a valid TCP port integer between 1 and 65535`,
    );
  }

  const parsed = Number(normalized);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(
      `${varName} must be a valid TCP port integer between 1 and 65535`,
    );
  }

  return parsed;
}

function hasConfiguredPort(rawPort: unknown): boolean {
  if (rawPort === undefined || rawPort === null) {
    return false;
  }
  if (typeof rawPort === 'string') {
    return rawPort.trim() !== '';
  }
  return true;
}

export function resolveApiPort(config: Record<string, unknown>): {
  port: number;
  apiPort: number;
} {
  const portConfigured = hasConfiguredPort(config.PORT);
  const apiPortConfigured = hasConfiguredPort(config.API_PORT);

  const parsedApiPort = apiPortConfigured
    ? parseTcpPort(config.API_PORT, 'API_PORT')
    : 3001;

  if (portConfigured) {
    const parsedHostingPort = parseTcpPort(config.PORT, 'PORT');
    return {
      port: parsedHostingPort,
      apiPort: apiPortConfigured ? parsedApiPort : parsedHostingPort,
    };
  }

  return {
    port: parsedApiPort,
    apiPort: parsedApiPort,
  };
}

export function validateEnv(config: Record<string, unknown>): AppEnvConfig {
  const nodeEnv =
    typeof config.NODE_ENV === 'string' ? config.NODE_ENV : process.env.NODE_ENV;
  const isProd = isProductionEnv(nodeEnv);
  const allowLoopbackHttpInProd =
    String(config.ALLOW_LOOPBACK_HTTP_IN_PRODUCTION ?? '').trim() === 'true';

  const { port: resolvedPort, apiPort: parsedPort } = resolveApiPort(config);

  const databaseUrl = validateDatabaseUrl(config.DATABASE_URL);

  const rawTimezone =
    typeof config.APP_TIMEZONE === 'string' ? config.APP_TIMEZONE.trim() : '';
  if (isProd && !rawTimezone) {
    throw new Error('APP_TIMEZONE must be explicitly configured in production');
  }
  const appTimezone = rawTimezone || 'Asia/Kolkata';

  if (!isValidTimeZone(appTimezone)) {
    throw new Error(
      `APP_TIMEZONE "${appTimezone}" is not a valid IANA time zone`,
    );
  }

  const jwtSecret = validateSecret(
    config.JWT_ACCESS_SECRET,
    'JWT_ACCESS_SECRET',
  );

  const rawJwtTtl =
    typeof config.JWT_ACCESS_TTL === 'string'
      ? config.JWT_ACCESS_TTL.trim()
      : '';
  if (isProd && !rawJwtTtl) {
    throw new Error('JWT_ACCESS_TTL must be explicitly configured in production');
  }
  const jwtTtl = rawJwtTtl || '15m';
  const jwtTtlSeconds = parseDurationToSeconds(jwtTtl);

  const rawAppOrigin =
    typeof config.APP_ORIGIN === 'string' ? config.APP_ORIGIN.trim() : '';
  if (isProd && !rawAppOrigin) {
    throw new Error('APP_ORIGIN must be explicitly configured in production');
  }
  const appOrigin = validateOriginUrl(
    rawAppOrigin || 'http://localhost:3000',
    'APP_ORIGIN',
    nodeEnv,
  );

  const appOriginParsed = new URL(appOrigin);
  if (
    isProd &&
    appOriginParsed.protocol !== 'https:' &&
    !(isLoopbackHostname(appOriginParsed.hostname) && allowLoopbackHttpInProd)
  ) {
    throw new Error('APP_ORIGIN must use https:// in production');
  }

  const rawBffSecret =
    typeof config.BFF_CLIENT_IP_SECRET === 'string'
      ? config.BFF_CLIENT_IP_SECRET.trim()
      : '';
  if (isProd && !rawBffSecret) {
    throw new Error(
      'BFF_CLIENT_IP_SECRET must be explicitly configured in production',
    );
  }
  const bffSecret = rawBffSecret
    ? validateSecret(rawBffSecret, 'BFF_CLIENT_IP_SECRET')
    : undefined;

  if (bffSecret && bffSecret === jwtSecret) {
    throw new Error(
      'BFF_CLIENT_IP_SECRET must be distinct from JWT_ACCESS_SECRET',
    );
  }

  const rawRateLimitHmacSecret =
    typeof config.LOGIN_RATE_LIMIT_HMAC_SECRET === 'string'
      ? config.LOGIN_RATE_LIMIT_HMAC_SECRET.trim()
      : '';
  if (isProd && !rawRateLimitHmacSecret) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be explicitly configured in production',
    );
  }
  const rateLimitHmacSecret = rawRateLimitHmacSecret
    ? validateSecret(rawRateLimitHmacSecret, 'LOGIN_RATE_LIMIT_HMAC_SECRET')
    : undefined;

  if (rateLimitHmacSecret && rateLimitHmacSecret === jwtSecret) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be distinct from JWT_ACCESS_SECRET',
    );
  }

  if (
    rateLimitHmacSecret &&
    bffSecret &&
    rateLimitHmacSecret === bffSecret
  ) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be distinct from BFF_CLIENT_IP_SECRET',
    );
  }

  const trustProxyHops = validateTrustProxyHops(config.TRUST_PROXY_HOPS);
  const trustProxyCidrs = validateTrustProxyCidrs(config.TRUST_PROXY_CIDRS);

  if (trustProxyHops > 0 && trustProxyCidrs.length > 0) {
    throw new Error(
      'Configure either TRUST_PROXY_HOPS or TRUST_PROXY_CIDRS, not both simultaneously',
    );
  }

  return {
    PORT: resolvedPort,
    API_PORT: parsedPort,
    DATABASE_URL: databaseUrl,
    APP_TIMEZONE: appTimezone,
    JWT_ACCESS_SECRET: jwtSecret,
    JWT_ACCESS_TTL: jwtTtl,
    JWT_ACCESS_TTL_SECONDS: jwtTtlSeconds,
    APP_ORIGIN: appOrigin,
    BFF_CLIENT_IP_SECRET: bffSecret,
    LOGIN_RATE_LIMIT_HMAC_SECRET: rateLimitHmacSecret,
    TRUST_PROXY_HOPS: trustProxyHops,
    TRUST_PROXY_CIDRS: trustProxyCidrs,
  };
}
