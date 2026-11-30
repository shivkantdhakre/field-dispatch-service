import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let loadedMonorepoEnv = false;

const INSECURE_SECRET_PATTERNS = [
  'change_me',
  'changeme',
  'replace_with',
  'your_secret',
  'your-secret',
  'default_secret',
  'supersecret',
];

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
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]';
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

export function validateBackendApiUrl(
  rawUrl: string,
  nodeEnv = process.env.NODE_ENV,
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

  const isProd = (nodeEnv || '').trim().toLowerCase() === 'production';
  if (
    isProd &&
    parsed.protocol !== 'https:' &&
    !isLoopbackHostname(parsed.hostname)
  ) {
    throw new Error('BACKEND_API_URL must use https:// in production');
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function getBackendApiUrl(): string {
  ensureMonorepoEnvLoaded();
  return validateBackendApiUrl(process.env.BACKEND_API_URL ?? '');
}

export function getAppOrigin(): string {
  ensureMonorepoEnvLoaded();
  const raw = process.env.APP_ORIGIN?.trim() || 'http://localhost:3000';
  return validateOriginUrl(raw, 'APP_ORIGIN');
}

export function getJwtCookieMaxAgeSeconds(): number {
  ensureMonorepoEnvLoaded();
  const raw = process.env.JWT_ACCESS_TTL?.trim() || '15m';
  return parseDurationToSeconds(raw);
}

export function getBusinessTimezone(): string {
  ensureMonorepoEnvLoaded();
  const tz = process.env.APP_TIMEZONE?.trim() || 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
  } catch {
    throw new Error(`APP_TIMEZONE "${tz}" is not a valid IANA time zone`);
  }
  return tz;
}

export function getBffClientIpSecret(): string | undefined {
  ensureMonorepoEnvLoaded();
  const raw = process.env.BFF_CLIENT_IP_SECRET?.trim();
  if (!raw) {
    return undefined;
  }

  const lower = raw.toLowerCase();
  if (
    raw.length < 32 ||
    INSECURE_SECRET_PATTERNS.some((pattern) => lower.includes(pattern))
  ) {
    throw new Error(
      'BFF_CLIENT_IP_SECRET must be at least 32 characters and non-placeholder',
    );
  }

  return raw;
}
