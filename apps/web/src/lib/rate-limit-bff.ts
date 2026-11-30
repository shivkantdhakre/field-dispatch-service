import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';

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

/**
 * Extracts a trusted client IP only from platform-guaranteed headers.
 * Arbitrary X-Forwarded-For values sent directly by untrusted clients are ignored.
 */
export function resolveTrustedBffClientIp(request: NextRequest): string {
  if (process.env.VERCEL === '1') {
    const vercelIp =
      extractFirstValidIp(request.headers.get('x-vercel-forwarded-for')) ??
      extractFirstValidIp(request.headers.get('x-real-ip'));
    if (vercelIp) {
      return vercelIp;
    }
  }

  if (process.env.TRUST_PROXY === 'true') {
    const proxyIp =
      extractFirstValidIp(request.headers.get('x-real-ip')) ??
      extractFirstValidIp(request.headers.get('x-forwarded-for'));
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
