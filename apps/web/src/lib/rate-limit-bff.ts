import { isIP } from 'node:net';
import { getTrustProxyHops } from './server-env';

export interface HeaderReadableRequest {
  headers: {
    get(name: string): string | null;
  };
}

const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 5;

interface RateLimitBucket {
  count: number;
  expiresAt: number;
}

const bffBuckets = new Map<string, RateLimitBucket>();

function extractFirstValidIp(headerValue: string | null): string | null {
  if (!headerValue) {
    return null;
  }
  for (const part of headerValue.split(',')) {
    const candidate = part.trim();
    if (isIP(candidate) !== 0) {
      return candidate;
    }
  }
  return null;
}

function extractClientIpFromForwardedFor(
  headerValue: string | null,
  trustedHops: number,
): string | null {
  if (!headerValue || trustedHops <= 0) {
    return null;
  }
  const parts = headerValue
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return null;
  }

  // Right-to-left selection guarantees client-prepended fake X-Forwarded-For
  // entries on the left are skipped behind a fixed count of appending proxies.
  const index = Math.max(0, parts.length - trustedHops);
  const candidate = parts[index];
  return isIP(candidate) !== 0 ? candidate : null;
}

/**
 * Resolves client IP only from platform-guaranteed Vercel headers or an
 * explicitly configured proxy hop count (`TRUST_PROXY_HOPS`).
 * Arbitrary X-Forwarded-For values sent when proxy trust is disabled (0) are ignored.
 */
export function resolveTrustedBffClientIp(
  request: HeaderReadableRequest,
): string {
  if (process.env.VERCEL === '1') {
    const vercelIp =
      extractFirstValidIp(request.headers.get('x-vercel-forwarded-for')) ??
      extractFirstValidIp(request.headers.get('x-real-ip'));
    if (vercelIp) {
      return vercelIp;
    }
  }

  const trustedHops = getTrustProxyHops();
  if (trustedHops > 0) {
    const proxyIp =
      extractClientIpFromForwardedFor(
        request.headers.get('x-forwarded-for'),
        trustedHops,
      ) ??
      (trustedHops === 1
        ? extractFirstValidIp(request.headers.get('x-real-ip'))
        : null);
    if (proxyIp) {
      return proxyIp;
    }
  }

  return 'bff-local-client';
}

function consumeLocalBucket(
  key: string,
  nowMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const existing = bffBuckets.get(key);
  if (!existing || existing.expiresAt <= nowMs) {
    bffBuckets.set(key, { count: 1, expiresAt: nowMs + WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 60 };
  }

  existing.count += 1;
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((existing.expiresAt - nowMs) / 1000),
  );

  return {
    allowed: existing.count <= MAX_ATTEMPTS,
    retryAfterSeconds,
  };
}

export function checkBffLoginRateLimit(
  clientIp: string,
  rawEmail: unknown,
  nowMs = Date.now(),
): { allowed: boolean; retryAfterSeconds: number } {
  // Prune expired buckets opportunistically to keep memory bounded
  if (bffBuckets.size > 500) {
    for (const [k, bucket] of bffBuckets.entries()) {
      if (bucket.expiresAt <= nowMs) {
        bffBuckets.delete(k);
      }
    }
  }

  const ipRes = consumeLocalBucket(`ip:${clientIp}`, nowMs);
  if (!ipRes.allowed) {
    return ipRes;
  }

  const email =
    typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  if (email) {
    const acctRes = consumeLocalBucket(`acct:${email}`, nowMs);
    if (!acctRes.allowed) {
      return acctRes;
    }
  }

  return { allowed: true, retryAfterSeconds: 60 };
}

export function resetBffRateLimitBucketsForTests(): void {
  bffBuckets.clear();
}
