import {
  parseDurationToSeconds as apiParseDuration,
  validateOriginUrl as apiValidateOrigin,
} from '../src/common/config/env.config';
import {
  type HeaderReadableRequest,
  resetBffRateLimitBucketsForTests,
  resolveTrustedBffClientIp,
} from '../../web/src/lib/rate-limit-bff';
import {
  parseDurationToSeconds as webParseDuration,
  validateBackendApiUrl,
  validateOriginUrl as webValidateOrigin,
  validateWebServerEnv,
} from '../../web/src/lib/server-env';

function createMockNextRequest(
  headers: Record<string, string | undefined>,
): HeaderReadableRequest {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined) {
      map.set(k.toLowerCase(), v);
    }
  }
  return {
    headers: {
      get: (name: string) => map.get(name.toLowerCase()) ?? null,
    },
  };
}

describe('Next.js BFF Server Env Parity & Proxy IP Resolution', () => {
  const bffSecret = 'b'.repeat(48);
  const rateLimitSecret = 'r'.repeat(48);

  it('maintains identical JWT TTL duration rules between NestJS API and Next.js BFF', () => {
    for (const valid of ['900', '900s', '15m', '1h', '24h']) {
      expect(webParseDuration(valid)).toBe(apiParseDuration(valid));
    }

    for (const invalid of ['', '0', '0m', '-10m', '25h', '86401', '15w', 'abc']) {
      expect(() => webParseDuration(invalid)).toThrow();
      expect(() => apiParseDuration(invalid)).toThrow();
    }

    expect(
      webValidateOrigin('https://dispatch.vercel.app', 'APP_ORIGIN', 'production'),
    ).toBe(
      apiValidateOrigin('https://dispatch.vercel.app', 'APP_ORIGIN', 'production'),
    );
  });

  it('validates BACKEND_API_URL including IPv6 loopback and production HTTPS enforcement', () => {
    expect(validateBackendApiUrl('http://localhost:3001', 'development')).toBe(
      'http://localhost:3001',
    );
    expect(validateBackendApiUrl('http://[::1]:3001/', 'development')).toBe(
      'http://[::1]:3001',
    );
    expect(validateBackendApiUrl('https://api.dispatch.example.com', 'production')).toBe(
      'https://api.dispatch.example.com',
    );

    expect(() =>
      validateBackendApiUrl('http://api.dispatch.example.com', 'production', false),
    ).toThrow(/https:\/\//i);

    expect(() =>
      validateBackendApiUrl('http://localhost:3001', 'production', false),
    ).toThrow(/https:\/\//i);

    expect(
      validateBackendApiUrl('http://[::1]:3001', 'production', true),
    ).toBe('http://[::1]:3001');

    expect(() =>
      validateBackendApiUrl('https://user:pass@api.example.com', 'production'),
    ).toThrow(/embedded credentials/i);

    expect(() =>
      validateBackendApiUrl('https://api.example.com?debug=1', 'production'),
    ).toThrow(/query or hash/i);
  });

  it('fails closed in production when mandatory BFF config or secrets are missing or weak', () => {
    const validProdEnv = {
      NODE_ENV: 'production',
      BACKEND_API_URL: 'https://api.render.example.com',
      APP_ORIGIN: 'https://dispatch.vercel.app',
      JWT_ACCESS_TTL: '15m',
      APP_TIMEZONE: 'Asia/Kolkata',
      BFF_CLIENT_IP_SECRET: bffSecret,
      LOGIN_RATE_LIMIT_HMAC_SECRET: rateLimitSecret,
      TRUST_PROXY_HOPS: '0',
    };

    const parsed = validateWebServerEnv(validProdEnv, 'production');
    expect(parsed.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(parsed.BFF_CLIENT_IP_SECRET).toBe(bffSecret);

    for (const key of [
      'BACKEND_API_URL',
      'APP_ORIGIN',
      'JWT_ACCESS_TTL',
      'APP_TIMEZONE',
      'BFF_CLIENT_IP_SECRET',
      'LOGIN_RATE_LIMIT_HMAC_SECRET',
    ] as const) {
      expect(() =>
        validateWebServerEnv({ ...validProdEnv, [key]: '' }, 'production'),
      ).toThrow();
    }

    expect(() =>
      validateWebServerEnv(
        { ...validProdEnv, LOGIN_RATE_LIMIT_HMAC_SECRET: bffSecret },
        'production',
      ),
    ).toThrow(/distinct from BFF_CLIENT_IP_SECRET/i);
  });

  it('resolves BFF client IP without trusting arbitrary X-Forwarded-For unless proxy trust is configured', () => {
    const prevVercel = process.env.VERCEL;
    const prevHops = process.env.TRUST_PROXY_HOPS;
    resetBffRateLimitBucketsForTests();

    try {
      delete process.env.VERCEL;
      process.env.TRUST_PROXY_HOPS = '0';

      const spoofedDirect = createMockNextRequest({
        'x-forwarded-for': '203.0.113.55',
        'x-real-ip': '198.51.100.77',
      });
      expect(resolveTrustedBffClientIp(spoofedDirect)).toBe(
        'bff-local-client',
      );

      // Right-to-left parsing when 1 trusted reverse-proxy hop is configured
      process.env.TRUST_PROXY_HOPS = '1';
      const proxied = createMockNextRequest({
        'x-forwarded-for': '198.51.100.99, 203.0.113.10',
      });
      expect(resolveTrustedBffClientIp(proxied)).toBe('203.0.113.10');

      // Vercel edge header takes precedence under VERCEL=1
      process.env.VERCEL = '1';
      const vercelReq = createMockNextRequest({
        'x-vercel-forwarded-for': '198.51.100.44',
        'x-forwarded-for': '1.2.3.4',
      });
      expect(resolveTrustedBffClientIp(vercelReq)).toBe('198.51.100.44');
    } finally {
      process.env.VERCEL = prevVercel;
      process.env.TRUST_PROXY_HOPS = prevHops;
    }
  });
});
