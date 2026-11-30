import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { AppEnvConfig } from '../../common/config/env.config';
import {
  LOGIN_RATE_LIMIT_MAX,
  LOGIN_RATE_LIMIT_WINDOW_MS,
  LoginRateLimitService,
} from '../login-rate-limit.service';

const MAX_BFF_SIGNATURE_AGE_MS = 30_000;

@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  private readonly bffSecret?: string;

  constructor(
    private readonly rateLimitService: LoginRateLimitService,
    configService: ConfigService<AppEnvConfig, true>,
  ) {
    this.bffSecret = configService.get('BFF_CLIENT_IP_SECRET', {
      infer: true,
    });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const clientIp = this.resolveTrustedClientIp(req);
    const rawEmail = (req.body as { email?: unknown } | undefined)?.email;
    const normalizedEmail =
      typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

    const ipResult = await this.rateLimitService.consume(
      `ip:${clientIp}`,
      LOGIN_RATE_LIMIT_MAX,
      LOGIN_RATE_LIMIT_WINDOW_MS,
    );

    const accountResult = normalizedEmail
      ? await this.rateLimitService.consume(
          `acct:${normalizedEmail}`,
          LOGIN_RATE_LIMIT_MAX,
          LOGIN_RATE_LIMIT_WINDOW_MS,
        )
      : null;

    const failedResult = !ipResult.allowed
      ? ipResult
      : accountResult && !accountResult.allowed
        ? accountResult
        : null;

    if (failedResult) {
      res.setHeader('Retry-After', String(failedResult.retryAfterSeconds));
      throw new HttpException(
        'Too many login attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  resolveTrustedClientIp(req: Request): string {
    const verifiedBffIp = this.verifySignedBffClientIp(req);
    if (verifiedBffIp) {
      return verifiedBffIp;
    }

    // Never trust arbitrary X-Forwarded-For / X-Real-IP headers from direct callers.
    const socketIp = req.ip || req.socket?.remoteAddress || 'unknown';
    return socketIp;
  }

  private verifySignedBffClientIp(req: Request): string | null {
    if (!this.bffSecret) {
      return null;
    }

    const clientIp = req.header('x-bff-client-ip')?.trim();
    const timestamp = req.header('x-bff-timestamp')?.trim();
    const signature = req.header('x-bff-signature')?.trim();

    if (!clientIp || !timestamp || !signature) {
      return null;
    }

    if (isIP(clientIp) === 0 && clientIp !== 'bff-local-client') {
      return null;
    }

    const tsNum = Number(timestamp);
    if (
      !Number.isFinite(tsNum) ||
      Math.abs(Date.now() - tsNum) > MAX_BFF_SIGNATURE_AGE_MS
    ) {
      return null;
    }

    const expectedSig = createHmac('sha256', this.bffSecret)
      .update(`${timestamp}:${clientIp}`)
      .digest('hex');

    if (!/^[0-9a-f]{64}$/i.test(signature)) {
      return null;
    }

    const providedBuf = Buffer.from(signature.toLowerCase(), 'hex');
    const expectedBuf = Buffer.from(expectedSig, 'hex');
    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return null;
    }

    return clientIp;
  }
}
