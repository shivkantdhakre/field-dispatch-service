import type { PrismaClient } from '@prisma/client';
import {
  getSafeTargetSummary,
  resolveSafeTestDatabaseUrl,
  truncateAllTables,
} from './helpers/test-db';

describe('Test Database Safety Guards', () => {
  const devUrl =
    'postgresql://dispatch:secret@localhost:5433/field_service_dispatch?schema=public';

  it('derives a safe _test database from DATABASE_URL', () => {
    const resolved = resolveSafeTestDatabaseUrl({
      databaseUrl: devUrl,
      testDatabaseUrl: '',
      nodeEnv: 'test',
    });
    expect(resolved.databaseName).toBe('field_service_dispatch_test');
    expect(getSafeTargetSummary(resolved)).toBe(
      'localhost:5433/field_service_dispatch_test',
    );
    expect(getSafeTargetSummary(resolved)).not.toContain('secret');
  });

  it('accepts an explicit valid _test database different from DATABASE_URL', () => {
    const resolved = resolveSafeTestDatabaseUrl({
      databaseUrl: devUrl,
      testDatabaseUrl:
        'postgresql://dispatch:secret@localhost:5433/custom_dispatch_test',
      nodeEnv: 'test',
    });
    expect(resolved.databaseName).toBe('custom_dispatch_test');
  });

  it('rejects explicit test database matching DATABASE_URL name or server+name', () => {
    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl: devUrl,
        nodeEnv: 'test',
      }),
    ).toThrow(/_test|matches DATABASE_URL/i);

    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl:
          'postgresql://dispatch:secret@localhost:5433/shared_db_test',
        testDatabaseUrl:
          'postgresql://dispatch:secret@localhost:5433/shared_db_test',
        nodeEnv: 'test',
      }),
    ).toThrow(/matches DATABASE_URL/i);
  });

  it('rejects missing database names and non-_test database names', () => {
    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl: 'postgresql://dispatch:secret@localhost:5433/',
        nodeEnv: 'test',
      }),
    ).toThrow(/database name/i);

    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl:
          'postgresql://dispatch:secret@localhost:5433/field_service_dispatch_dev',
        nodeEnv: 'test',
      }),
    ).toThrow(/must end with "_test"/i);
  });

  it('rejects production-like database names even with _test suffix', () => {
    for (const dangerousName of [
      'production',
      'production_test',
      'app_prod_test',
      'live_dispatch_test',
    ]) {
      expect(() =>
        resolveSafeTestDatabaseUrl({
          databaseUrl: devUrl,
          testDatabaseUrl: `postgresql://dispatch:secret@localhost:5433/${dangerousName}`,
          nodeEnv: 'test',
        }),
      ).toThrow(/production|_test/i);
    }
  });

  it('blocks destructive test setup when NODE_ENV=production', () => {
    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl:
          'postgresql://dispatch:secret@localhost:5433/safe_name_test',
        nodeEnv: 'production',
      }),
    ).toThrow(/NODE_ENV=production/i);
  });

  it('never executes TRUNCATE after a failed safety check', async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    const prevNodeEnv = process.env.NODE_ENV;
    const executeRawUnsafe = jest.fn();
    const queryRaw = jest.fn().mockResolvedValue([{ db: 'field_service_dispatch' }]);

    const mockPrisma = {
      $executeRawUnsafe: executeRawUnsafe,
      $queryRaw: queryRaw,
    } as unknown as PrismaClient;

    try {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = devUrl; // Not ending in _test!

      await expect(truncateAllTables(mockPrisma)).rejects.toThrow(/_test/i);
      expect(executeRawUnsafe).not.toHaveBeenCalled();

      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL =
        'postgresql://dispatch:secret@localhost:5433/field_service_dispatch_test';
      await expect(truncateAllTables(mockPrisma)).rejects.toThrow(
        /NODE_ENV=production/i,
      );
      expect(executeRawUnsafe).not.toHaveBeenCalled();
    } finally {
      process.env.DATABASE_URL = prevDbUrl;
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
