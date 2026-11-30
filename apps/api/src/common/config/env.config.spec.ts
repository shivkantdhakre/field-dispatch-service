import { parseDurationToSeconds, validateEnv } from './env.config';

describe('env.config', () => {
  const validBaseConfig = {
    DATABASE_URL: 'postgresql://dispatch:secret@localhost:5433/app_db',
    JWT_ACCESS_SECRET: 'a'.repeat(48),
    JWT_ACCESS_TTL: '15m',
    APP_TIMEZONE: 'Asia/Kolkata',
    APP_ORIGIN: 'http://localhost:3000',
    CORS_ORIGIN: 'http://localhost:3000',
    API_PORT: '3001',
  };

  it('accepts valid environment configuration', () => {
    const parsed = validateEnv(validBaseConfig);
    expect(parsed.API_PORT).toBe(3001);
    expect(parsed.APP_TIMEZONE).toBe('Asia/Kolkata');
    expect(parsed.JWT_ACCESS_TTL_SECONDS).toBe(900);
  });

  it('rejects missing or weak JWT_ACCESS_SECRET', () => {
    expect(() =>
      validateEnv({ ...validBaseConfig, JWT_ACCESS_SECRET: 'short' }),
    ).toThrow(/at least 32 characters/i);

    expect(() =>
      validateEnv({
        ...validBaseConfig,
        JWT_ACCESS_SECRET: 'replace_with_a_strong_random_secret_at_least_32',
      }),
    ).toThrow(/placeholder/i);
  });

  it('rejects invalid IANA APP_TIMEZONE', () => {
    expect(() =>
      validateEnv({ ...validBaseConfig, APP_TIMEZONE: 'Mars/Olympus' }),
    ).toThrow(/valid IANA time zone/i);
  });

  it('parses JWT TTL durations cleanly', () => {
    expect(parseDurationToSeconds('15m')).toBe(900);
    expect(parseDurationToSeconds('60s')).toBe(60);
    expect(parseDurationToSeconds('1h')).toBe(3600);
    expect(parseDurationToSeconds('300')).toBe(300);
    expect(() => parseDurationToSeconds('0m')).toThrow();
    expect(() => parseDurationToSeconds('invalid')).toThrow();
  });
});
