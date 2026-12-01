import {
  parseDurationToSeconds,
  parseTcpPort,
  resolveApiPort,
  validateEnv,
  validateOriginUrl,
  validateTrustProxyCidrs,
  validateTrustProxyHops,
} from './env.config';
import { buildTrustedProxyPredicate } from './proxy-trust';

describe('env.config', () => {
  const validJwtSecret = 'j'.repeat(48);
  const validBffSecret = 'b'.repeat(48);
  const validRateLimitSecret = 'r'.repeat(48);

  const validBaseConfig = {
    DATABASE_URL: 'postgresql://dispatch:secret@localhost:5433/app_db',
    JWT_ACCESS_SECRET: validJwtSecret,
    JWT_ACCESS_TTL: '15m',
    APP_TIMEZONE: 'Asia/Kolkata',
    APP_ORIGIN: 'http://localhost:3000',
    API_PORT: '3001',
    BFF_CLIENT_IP_SECRET: validBffSecret,
    LOGIN_RATE_LIMIT_HMAC_SECRET: validRateLimitSecret,
  };

  it('accepts valid local environment configuration with proxy trust disabled by default', () => {
    const parsed = validateEnv(validBaseConfig);
    expect(parsed.API_PORT).toBe(3001);
    expect(parsed.APP_TIMEZONE).toBe('Asia/Kolkata');
    expect(parsed.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(parsed.APP_ORIGIN).toBe('http://localhost:3000');
    expect(parsed.TRUST_PROXY_HOPS).toBe(0);
    expect(parsed.TRUST_PROXY_CIDRS).toEqual([]);
  });

  it('rejects missing, weak, placeholder, or reused secrets', () => {
    expect(() =>
      validateEnv({ ...validBaseConfig, JWT_ACCESS_SECRET: 'short' }),
    ).toThrow(/at least 32 characters/i);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        JWT_ACCESS_SECRET: 'replace_with_a_strong_random_secret_at_least_32',
      }),
    ).toThrow(/placeholder/i);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        BFF_CLIENT_IP_SECRET: 'too_short',
      }),
    ).toThrow(/BFF_CLIENT_IP_SECRET/i);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        LOGIN_RATE_LIMIT_HMAC_SECRET: 'replace_with_another_secret_over_32_chars',
      }),
    ).toThrow(/LOGIN_RATE_LIMIT_HMAC_SECRET/i);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        BFF_CLIENT_IP_SECRET: validJwtSecret,
      }),
    ).toThrow(/distinct from JWT_ACCESS_SECRET/i);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        LOGIN_RATE_LIMIT_HMAC_SECRET: validJwtSecret,
      }),
    ).toThrow(/distinct from JWT_ACCESS_SECRET/i);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        LOGIN_RATE_LIMIT_HMAC_SECRET: validBffSecret,
      }),
    ).toThrow(/distinct from BFF_CLIENT_IP_SECRET/i);
  });

  it('fails closed in production when mandatory origin, timezone, TTL, BFF secret, or rate-limit secret are missing', () => {
    const validProdConfig = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://dispatch:secret@pg.internal:5432/app_db',
      JWT_ACCESS_SECRET: validJwtSecret,
      JWT_ACCESS_TTL: '15m',
      APP_TIMEZONE: 'Asia/Kolkata',
      APP_ORIGIN: 'https://dispatch.vercel.app',
      BFF_CLIENT_IP_SECRET: validBffSecret,
      LOGIN_RATE_LIMIT_HMAC_SECRET: validRateLimitSecret,
    };

    expect(validateEnv(validProdConfig).APP_ORIGIN).toBe(
      'https://dispatch.vercel.app',
    );

    for (const missingKey of [
      'APP_ORIGIN',
      'JWT_ACCESS_TTL',
      'APP_TIMEZONE',
      'BFF_CLIENT_IP_SECRET',
      'LOGIN_RATE_LIMIT_HMAC_SECRET',
    ] as const) {
      const broken = { ...validProdConfig, [missingKey]: '' };
      expect(() => validateEnv(broken)).toThrow(/production/i);
    }

    // Production must not silently accept http://localhost without explicit opt-in
    expect(() =>
      validateEnv({ ...validProdConfig, APP_ORIGIN: 'http://localhost:3000' }),
    ).toThrow(/https:\/\//i);
  });

  it('rejects invalid IANA APP_TIMEZONE', () => {
    expect(() =>
      validateEnv({ ...validBaseConfig, APP_TIMEZONE: 'Mars/Olympus' }),
    ).toThrow(/valid IANA time zone/i);
  });

  it('parses JWT TTL durations strictly without silent fallback', () => {
    expect(parseDurationToSeconds('15m')).toBe(900);
    expect(parseDurationToSeconds('60s')).toBe(60);
    expect(parseDurationToSeconds('1h')).toBe(3600);
    expect(parseDurationToSeconds('300')).toBe(300);
    expect(() => parseDurationToSeconds('')).toThrow();
    expect(() => parseDurationToSeconds('0m')).toThrow();
    expect(() => parseDurationToSeconds('-5m')).toThrow();
    expect(() => parseDurationToSeconds('999999')).toThrow();
    expect(() => parseDurationToSeconds('25h')).toThrow();
    expect(() => parseDurationToSeconds('invalid')).toThrow();
  });

  it('validates APP_ORIGIN structure and requires HTTPS for non-loopback production origins', () => {
    expect(
      validateOriginUrl('https://dispatch.vercel.app', 'APP_ORIGIN', 'production'),
    ).toBe('https://dispatch.vercel.app');

    expect(
      validateOriginUrl('http://localhost:3000', 'APP_ORIGIN', 'production'),
    ).toBe('http://localhost:3000');

    expect(() =>
      validateOriginUrl('http://dispatch.vercel.app', 'APP_ORIGIN', 'production'),
    ).toThrow(/https:\/\//i);

    expect(() =>
      validateOriginUrl('https://dispatch.vercel.app/app', 'APP_ORIGIN', 'production'),
    ).toThrow(/without path, query, or hash/i);

    expect(() =>
      validateOriginUrl('https://dispatch.vercel.app?x=1', 'APP_ORIGIN', 'production'),
    ).toThrow(/without path, query, or hash/i);

    expect(() =>
      validateOriginUrl('https://user:pass@dispatch.vercel.app', 'APP_ORIGIN', 'production'),
    ).toThrow(/embedded credentials/i);
  });

  it('validates TRUST_PROXY_HOPS and TRUST_PROXY_CIDRS strictly', () => {
    expect(validateTrustProxyHops(undefined)).toBe(0);
    expect(validateTrustProxyHops('')).toBe(0);
    expect(validateTrustProxyHops('1')).toBe(1);
    expect(validateTrustProxyHops('10')).toBe(10);

    expect(() => validateTrustProxyHops('-1')).toThrow(/TRUST_PROXY_HOPS/);
    expect(() => validateTrustProxyHops('11')).toThrow(/TRUST_PROXY_HOPS/);
    expect(() => validateTrustProxyHops('true')).toThrow(/TRUST_PROXY_HOPS/);
    expect(() => validateTrustProxyHops('1.5')).toThrow(/TRUST_PROXY_HOPS/);

    expect(validateTrustProxyCidrs('')).toEqual([]);
    expect(validateTrustProxyCidrs('10.0.0.0/8, 192.168.1.5, ::1')).toEqual([
      '10.0.0.0/8',
      '192.168.1.5',
      '::1',
    ]);

    const predicate = buildTrustedProxyPredicate(['10.0.0.0/8', '192.168.1.5']);
    expect(predicate('10.1.2.3')).toBe(true);
    expect(predicate('::ffff:10.1.2.3')).toBe(true);
    expect(predicate('192.168.1.5')).toBe(true);
    expect(predicate('203.0.113.1')).toBe(false);

    expect(() => validateTrustProxyCidrs('not-an-ip')).toThrow(
      /TRUST_PROXY_CIDRS/,
    );
    expect(() => validateTrustProxyCidrs('10.0.0.0/33')).toThrow(
      /TRUST_PROXY_CIDRS/,
    );
    expect(() => validateTrustProxyCidrs('0.0.0.0/0')).toThrow(
      /TRUST_PROXY_CIDRS/,
    );
    expect(() => validateTrustProxyCidrs('::/0')).toThrow(/TRUST_PROXY_CIDRS/);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        TRUST_PROXY_HOPS: '1',
        TRUST_PROXY_CIDRS: '10.0.0.0/8',
      }),
    ).toThrow(/not both/i);
  });

  it('prefers valid hosting PORT over API_PORT and rejects invalid port values', () => {
    expect(resolveApiPort({})).toEqual({ port: 3001, apiPort: 3001 });
    expect(resolveApiPort({ PORT: '', API_PORT: '3101' })).toEqual({
      port: 3101,
      apiPort: 3101,
    });
    expect(resolveApiPort({ PORT: '   ', API_PORT: '4000' })).toEqual({
      port: 4000,
      apiPort: 4000,
    });
    expect(resolveApiPort({ PORT: '8080', API_PORT: '3001' })).toEqual({
      port: 8080,
      apiPort: 3001,
    });
    expect(resolveApiPort({ PORT: '10000' })).toEqual({
      port: 10000,
      apiPort: 10000,
    });

    const withHostingPort = validateEnv({
      ...validBaseConfig,
      PORT: '8080',
      API_PORT: '3001',
    });
    expect(withHostingPort.PORT).toBe(8080);
    expect(withHostingPort.API_PORT).toBe(3001);

    for (const invalid of ['0', '-1', '65536', '3001.5', '0x10', 'abc', '3001px', '1e3']) {
      expect(() => parseTcpPort(invalid, 'PORT')).toThrow(/PORT/);
      expect(() =>
        validateEnv({ ...validBaseConfig, PORT: invalid }),
      ).toThrow(/PORT/);
      expect(() =>
        validateEnv({ ...validBaseConfig, API_PORT: invalid }),
      ).toThrow(/API_PORT/);
    }
  });
});
