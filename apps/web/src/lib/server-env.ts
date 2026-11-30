import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let loadedMonorepoEnv = false;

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

function parseTtlSeconds(rawTtl: string): number {
  const trimmed = rawTtl.trim();
  if (/^\d+$/.test(trimmed)) {
    const val = Number(trimmed);
    return val > 0 ? val : 900;
  }
  const match = trimmed.match(/^(\d+)([smhd])$/);
  if (!match) {
    return 900;
  }
  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier =
    unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  return Math.max(1, amount * multiplier);
}

export function getBackendApiUrl(): string {
  ensureMonorepoEnvLoaded();
  const raw = process.env.BACKEND_API_URL?.trim();
  if (!raw) {
    throw new Error('BACKEND_API_URL must be configured on the server');
  }
  return raw.replace(/\/+$/, '');
}

export function getAppOrigin(): string {
  ensureMonorepoEnvLoaded();
  const raw = process.env.APP_ORIGIN?.trim() || 'http://localhost:3000';
  return new URL(raw).origin;
}

export function getJwtCookieMaxAgeSeconds(): number {
  ensureMonorepoEnvLoaded();
  return parseTtlSeconds(process.env.JWT_ACCESS_TTL || '15m');
}

export function getBusinessTimezone(): string {
  ensureMonorepoEnvLoaded();
  return process.env.APP_TIMEZONE?.trim() || 'Asia/Kolkata';
}
