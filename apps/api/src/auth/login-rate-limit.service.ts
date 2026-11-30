import { createHmac, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnvConfig } from '../common/config/env.config';
import { PrismaService } from '../prisma/prisma.service';

export interface RateLimitConsumeResult {
  allowed: boolean;
  attemptCount: number;
  limit: number;
  retryAfterSeconds: number;
  resetAt: Date;
}

export const LOGIN_RATE_LIMIT_MAX = 5;
export const LOGIN_RATE_LIMIT_WINDOW_MS = 60_000;

// Ephemeral fallback for non-production environments when LOGIN_RATE_LIMIT_HMAC_SECRET
// is omitted; never falls back to JWT_ACCESS_SECRET or BFF_CLIENT_IP_SECRET.
const NON_PROD_EPHEMERAL_HMAC_SECRET = randomBytes(32).toString('hex');

@Injectable()
export class LoginRateLimitService {
  private readonly hmacSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    configService: ConfigService<AppEnvConfig, true>,
  ) {
    const dedicatedSecret = configService.get('LOGIN_RATE_LIMIT_HMAC_SECRET', {
      infer: true,
    });
    const isProd =
      (process.env.NODE_ENV || '').trim().toLowerCase() === 'production';

    if (!dedicatedSecret && isProd) {
      throw new Error(
        'LOGIN_RATE_LIMIT_HMAC_SECRET must be explicitly configured in production',
      );
    }

    this.hmacSecret = dedicatedSecret || NON_PROD_EPHEMERAL_HMAC_SECRET;
  }

  hashKey(rawKey: string): string {
    return createHmac('sha256', this.hmacSecret).update(rawKey).digest('hex');
  }

  async consume(
    rawKey: string,
    limit = LOGIN_RATE_LIMIT_MAX,
    windowMs = LOGIN_RATE_LIMIT_WINDOW_MS,
    now = new Date(),
  ): Promise<RateLimitConsumeResult> {
    const keyHash = this.hashKey(rawKey);
    const nextExpiresAt = new Date(now.getTime() + windowMs);

    const rows = await this.prisma.$queryRaw<
      Array<{ attemptCount: number; expiresAt: Date }>
    >`
      INSERT INTO "login_rate_limits" (
        "key_hash",
        "window_started_at",
        "attempt_count",
        "expires_at"
      )
      VALUES (${keyHash}, ${now}, 1, ${nextExpiresAt})
      ON CONFLICT ("key_hash") DO UPDATE SET
        "window_started_at" = CASE
          WHEN "login_rate_limits"."expires_at" <= ${now} THEN ${now}
          ELSE "login_rate_limits"."window_started_at"
        END,
        "attempt_count" = CASE
          WHEN "login_rate_limits"."expires_at" <= ${now} THEN 1
          ELSE "login_rate_limits"."attempt_count" + 1
        END,
        "expires_at" = CASE
          WHEN "login_rate_limits"."expires_at" <= ${now} THEN ${nextExpiresAt}
          ELSE "login_rate_limits"."expires_at"
        END
      RETURNING "attempt_count" AS "attemptCount", "expires_at" AS "expiresAt"
    `;

    // Opportunistic bounded retention cleanup of already-expired windows
    if (Math.random() < 0.2) {
      await this.cleanupExpired(now).catch(() => undefined);
    }

    const row = rows[0];
    const attemptCount = Number(row.attemptCount);
    const resetAt = new Date(row.expiresAt);
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((resetAt.getTime() - now.getTime()) / 1000),
    );

    return {
      allowed: attemptCount <= limit,
      attemptCount,
      limit,
      retryAfterSeconds,
      resetAt,
    };
  }

  async cleanupExpired(referenceTime = new Date()): Promise<number> {
    const deleted = await this.prisma.loginRateLimit.deleteMany({
      where: {
        expiresAt: {
          lte: referenceTime,
        },
      },
    });
    return deleted.count;
  }
}
