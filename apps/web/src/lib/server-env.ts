import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface WebServerEnvConfig {
  BACKEND_API_URL: string;
  APP_ORIGIN: string;
  JWT_ACCESS_TTL: string;
  JWT_ACCESS_TTL_SECONDS: number;
  APP_TIMEZONE: string;
  BFF_CLIENT_IP_SECRET?: string;
  LOGIN_RATE_LIMIT_HMAC_SECRET?: string;
  TRUST_PROXY_HOPS: number;
}

let loadedMonorepoEnv = false;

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

function isProductionEnv(nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  return (nodeEnv || '').trim().toLowerCase() === 'production';
}

function ensureMonorepoEnvLoaded(): void {
  if (loadedMonorepoEnv) {
    return;
  }
  loadedMonorepoEnv = true;

  if (process.env.BACKEND_API_URL) {
    return;
  }

  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../../.env'),
  ];

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }
    const raw = readFileSync(candidate, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        continue;
      }
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) {
        continue;
      }
      const key = trimmed.slice(0, eqIndex).trim();
      const value = trimmed.slice(eqIndex + 1).trim();
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
    break;
  }
}

export function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '[::1]' ||
    lower === '::1'
  );
}

export function validateSecret(rawSecret: unknown, varName: string): string {
  const secret = typeof rawSecret === 'string' ? rawSecret.trim() : '';

  if (secret.length < 32) {
    throw new Error(
      `${varName} must be configured and at least 32 characters long`,
    );
  }

  const lower = secret.toLowerCase();
  if (INSECURE_SECRET_PATTERNS.some((pattern) => lower.includes(pattern))) {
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

export function validateOriginUrl(
  rawUrl: string,
  varName: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
  allowLoopbackHttpInProduction = process.env
    .ALLOW_LOOPBACK_HTTP_IN_PRODUCTION === 'true',
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error(`${varName} must be configured`);
  }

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
    !(isLoopbackHostname(parsed.hostname) && allowLoopbackHttpInProduction)
  ) {
    throw new Error(`${varName} must use https:// in production`);
  }

  return parsed.origin;
}

export function validateBackendApiUrl(
  rawUrl: string,
  nodeEnv: string | undefined = process.env.NODE_ENV,
  allowLoopbackHttpInProduction = process.env
    .ALLOW_LOOPBACK_HTTP_IN_PRODUCTION === 'true',
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('BACKEND_API_URL must be configured on the server');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('BACKEND_API_URL must be a valid URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('BACKEND_API_URL must use http:// or https://');
  }

  if (parsed.username || parsed.password) {
    throw new Error('BACKEND_API_URL must not include embedded credentials');
  }

  if (parsed.search !== '' || parsed.hash !== '') {
    throw new Error('BACKEND_API_URL must not include query or hash');
  }

  if (
    isProductionEnv(nodeEnv) &&
    parsed.protocol !== 'https:' &&
    !(isLoopbackHostname(parsed.hostname) && allowLoopbackHttpInProduction)
  ) {
    throw new Error('BACKEND_API_URL must use https:// in production');
  }

  return parsed.toString().replace(/\/+$/, '');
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

export function validateWebServerEnv(
  env: Record<string, string | undefined> = process.env,
  nodeEnv?: string,
): WebServerEnvConfig {
  if (env === process.env) {
    ensureMonorepoEnvLoaded();
  }
  const effectiveNodeEnv = nodeEnv ?? env.NODE_ENV ?? process.env.NODE_ENV;
  const isProd = isProductionEnv(effectiveNodeEnv);
  const allowLoopbackHttpInProd =
    String(env.ALLOW_LOOPBACK_HTTP_IN_PRODUCTION ?? '').trim() === 'true';

  const backendApiUrl = validateBackendApiUrl(
    env.BACKEND_API_URL ?? '',
    effectiveNodeEnv,
    allowLoopbackHttpInProd,
  );

  const rawOrigin = env.APP_ORIGIN?.trim() ?? '';
  if (isProd && !rawOrigin) {
    throw new Error('APP_ORIGIN must be explicitly configured in production');
  }
  const appOrigin = validateOriginUrl(
    rawOrigin || 'http://localhost:3000',
    'APP_ORIGIN',
    effectiveNodeEnv,
    allowLoopbackHttpInProd,
  );

  const rawTtl = env.JWT_ACCESS_TTL?.trim() ?? '';
  if (isProd && !rawTtl) {
    throw new Error('JWT_ACCESS_TTL must be explicitly configured in production');
  }
  const jwtTtl = rawTtl || '15m';
  const jwtTtlSeconds = parseDurationToSeconds(jwtTtl);

  const rawTimezone = env.APP_TIMEZONE?.trim() ?? '';
  if (isProd && !rawTimezone) {
    throw new Error('APP_TIMEZONE must be explicitly configured in production');
  }
  const appTimezone = rawTimezone || 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: appTimezone });
  } catch {
    throw new Error(`APP_TIMEZONE "${appTimezone}" is not a valid IANA time zone`);
  }

  const rawBffSecret = env.BFF_CLIENT_IP_SECRET?.trim() ?? '';
  if (isProd && !rawBffSecret) {
    throw new Error(
      'BFF_CLIENT_IP_SECRET must be explicitly configured in production',
    );
  }
  const bffSecret = rawBffSecret
    ? validateSecret(rawBffSecret, 'BFF_CLIENT_IP_SECRET')
    : undefined;

  const rawRateLimitSecret = env.LOGIN_RATE_LIMIT_HMAC_SECRET?.trim() ?? '';
  if (isProd && !rawRateLimitSecret) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be explicitly configured in production',
    );
  }
  const rateLimitSecret = rawRateLimitSecret
    ? validateSecret(rawRateLimitSecret, 'LOGIN_RATE_LIMIT_HMAC_SECRET')
    : undefined;

  const maybeJwtSecret = env.JWT_ACCESS_SECRET?.trim();
  if (bffSecret && maybeJwtSecret && bffSecret === maybeJwtSecret) {
    throw new Error(
      'BFF_CLIENT_IP_SECRET must be distinct from JWT_ACCESS_SECRET',
    );
  }

  if (rateLimitSecret && maybeJwtSecret && rateLimitSecret === maybeJwtSecret) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be distinct from JWT_ACCESS_SECRET',
    );
  }

  if (rateLimitSecret && bffSecret && rateLimitSecret === bffSecret) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be distinct from BFF_CLIENT_IP_SECRET',
    );
  }

  const trustProxyHops = validateTrustProxyHops(env.TRUST_PROXY_HOPS);

  return {
    BACKEND_API_URL: backendApiUrl,
    APP_ORIGIN: appOrigin,
    JWT_ACCESS_TTL: jwtTtl,
    JWT_ACCESS_TTL_SECONDS: jwtTtlSeconds,
    APP_TIMEZONE: appTimezone,
    BFF_CLIENT_IP_SECRET: bffSecret,
    LOGIN_RATE_LIMIT_HMAC_SECRET: rateLimitSecret,
    TRUST_PROXY_HOPS: trustProxyHops,
  };
}

export function getBackendApiUrl(): string {
  ensureMonorepoEnvLoaded();
  return validateBackendApiUrl(process.env.BACKEND_API_URL ?? '');
}

export function getAppOrigin(): string {
  ensureMonorepoEnvLoaded();
  const raw = process.env.APP_ORIGIN?.trim() ?? '';
  if (isProductionEnv() && !raw) {
    throw new Error('APP_ORIGIN must be explicitly configured in production');
  }
  return validateOriginUrl(raw || 'http://localhost:3000', 'APP_ORIGIN');
}

export function getJwtCookieMaxAgeSeconds(): number {
  ensureMonorepoEnvLoaded();
  const raw = process.env.JWT_ACCESS_TTL?.trim() ?? '';
  if (isProductionEnv() && !raw) {
    throw new Error('JWT_ACCESS_TTL must be explicitly configured in production');
  }
  return parseDurationToSeconds(raw || '15m');
}

export function getBusinessTimezone(): string {
  ensureMonorepoEnvLoaded();
  const raw = process.env.APP_TIMEZONE?.trim() ?? '';
  if (isProductionEnv() && !raw) {
    throw new Error('APP_TIMEZONE must be explicitly configured in production');
  }
  const tz = raw || 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    throw new Error(`APP_TIMEZONE "${tz}" is not a valid IANA time zone`);
  }
  return tz;
}

export function getBffClientIpSecret(): string | undefined {
  ensureMonorepoEnvLoaded();
  const raw = process.env.BFF_CLIENT_IP_SECRET?.trim() ?? '';
  if (isProductionEnv() && !raw) {
    throw new Error(
      'BFF_CLIENT_IP_SECRET must be explicitly configured in production',
    );
  }
  if (!raw) {
    return undefined;
  }
  const secret = validateSecret(raw, 'BFF_CLIENT_IP_SECRET');
  const maybeJwt = process.env.JWT_ACCESS_SECRET?.trim();
  if (maybeJwt && secret === maybeJwt) {
    throw new Error(
      'BFF_CLIENT_IP_SECRET must be distinct from JWT_ACCESS_SECRET',
    );
  }
  return secret;
}

export function getLoginRateLimitHmacSecret(): string | undefined {
  ensureMonorepoEnvLoaded();
  const raw = process.env.LOGIN_RATE_LIMIT_HMAC_SECRET?.trim() ?? '';
  if (isProductionEnv() && !raw) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be explicitly configured in production',
    );
  }
  if (!raw) {
    return undefined;
  }
  const secret = validateSecret(raw, 'LOGIN_RATE_LIMIT_HMAC_SECRET');
  const bffSecret = process.env.BFF_CLIENT_IP_SECRET?.trim();
  const maybeJwt = process.env.JWT_ACCESS_SECRET?.trim();
  if (maybeJwt && secret === maybeJwt) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be distinct from JWT_ACCESS_SECRET',
    );
  }
  if (bffSecret && secret === bffSecret) {
    throw new Error(
      'LOGIN_RATE_LIMIT_HMAC_SECRET must be distinct from BFF_CLIENT_IP_SECRET',
    );
  }
  return secret;
}

export function getTrustProxyHops(): number {
  ensureMonorepoEnvLoaded();
  return validateTrustProxyHops(process.env.TRUST_PROXY_HOPS);
}
