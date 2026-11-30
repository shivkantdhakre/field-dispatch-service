import type { PrismaClient } from '@prisma/client';
import {
  getSafeLiveIdentitySummary,
  getSafeTargetSummary,
  parseAllowedRemoteHosts,
  resolveSafeTestDatabaseUrl,
  truncateAllTables,
  validateLiveTestDatabaseIdentity,
} from './helpers/test-db';

describe('Test Database Safety Guards', () => {
  const devUrl =
    'postgresql://dispatch:secret@localhost:5433/field_service_dispatch?schema=public';

  it('derives a safe _test database from local DATABASE_URL', () => {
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

  it('accepts local loopback hosts including IPv4 and IPv6', () => {
    for (const host of ['localhost', '127.0.0.1', '[::1]']) {
      const resolved = resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl: `postgresql://dispatch_test:secret@${host}:5433/custom_dispatch_test`,
        nodeEnv: 'test',
      });
      expect(resolved.databaseName).toBe('custom_dispatch_test');
    }
  });

  it('accepts an explicit valid _test database different from DATABASE_URL', () => {
    const resolved = resolveSafeTestDatabaseUrl({
      databaseUrl: devUrl,
      testDatabaseUrl:
        'postgresql://dispatch_test:secret@localhost:5433/custom_dispatch_test',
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
          'postgresql://dispatch_test:secret@localhost:5433/shared_db_test',
        nodeEnv: 'test',
      }),
    ).toThrow(/matches DATABASE_URL/i);
  });

  it('rejects missing database names and non-_test database names', () => {
    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl: 'postgresql://dispatch_test:secret@localhost:5433/',
        nodeEnv: 'test',
      }),
    ).toThrow(/database name/i);

    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl:
          'postgresql://dispatch_test:secret@localhost:5433/field_service_dispatch_dev',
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
          testDatabaseUrl: `postgresql://dispatch_test:secret@localhost:5433/${dangerousName}`,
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
          'postgresql://dispatch_test:secret@localhost:5433/safe_name_test',
        nodeEnv: 'production',
      }),
    ).toThrow(/NODE_ENV=production/i);
  });

  it('requires ALLOW_REMOTE_TEST_DB=true and exact TEST_DATABASE_ALLOWED_HOSTS allowlist for remote databases', () => {
    const remoteTestUrl =
      'postgresql://dispatch_test:secret@staging-pg.internal:5432/field_service_dispatch_test';

    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl: remoteTestUrl,
        nodeEnv: 'test',
        allowRemoteTestDb: false,
      }),
    ).toThrow(/ALLOW_REMOTE_TEST_DB=true/i);

    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl: remoteTestUrl,
        nodeEnv: 'test',
        allowRemoteTestDb: true,
        allowedRemoteHostsRaw: '',
      }),
    ).toThrow(/TEST_DATABASE_ALLOWED_HOSTS/i);

    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl: remoteTestUrl,
        nodeEnv: 'test',
        allowRemoteTestDb: true,
        allowedRemoteHostsRaw: 'other-host.internal',
      }),
    ).toThrow(/TEST_DATABASE_ALLOWED_HOSTS/i);

    // Automatically deriving from a remote DATABASE_URL is rejected
    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl:
          'postgresql://dispatch:secret@staging-pg.internal:5432/field_service_dispatch',
        testDatabaseUrl: '',
        nodeEnv: 'test',
        allowRemoteTestDb: true,
        allowedRemoteHostsRaw: 'staging-pg.internal',
      }),
    ).toThrow(/automatically derive.*non-local/i);

    // Exact normalized match succeeds
    const accepted = resolveSafeTestDatabaseUrl({
      databaseUrl: devUrl,
      testDatabaseUrl: remoteTestUrl,
      nodeEnv: 'test',
      allowRemoteTestDb: true,
      allowedRemoteHostsRaw: 'STAGING-PG.INTERNAL., ci-pg.internal',
    });
    expect(accepted.host).toBe('staging-pg.internal');
  });

  it('rejects hostname suffix spoofing, wildcards, and production-like remote hostnames', () => {
    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl:
          'postgresql://dispatch_test:secret@trusted-host.example.evil.com:5432/app_test',
        nodeEnv: 'test',
        allowRemoteTestDb: true,
        allowedRemoteHostsRaw: 'trusted-host.example.com',
      }),
    ).toThrow(/TEST_DATABASE_ALLOWED_HOSTS/i);

    expect(() =>
      resolveSafeTestDatabaseUrl({
        databaseUrl: devUrl,
        testDatabaseUrl:
          'postgresql://dispatch_test:secret@eviltrusted-host.example.com:5432/app_test',
        nodeEnv: 'test',
        allowRemoteTestDb: true,
        allowedRemoteHostsRaw: 'trusted-host.example.com',
      }),
    ).toThrow(/TEST_DATABASE_ALLOWED_HOSTS/i);

    expect(() => parseAllowedRemoteHosts('*.example.com')).toThrow(/wildcard/i);
    expect(() => parseAllowedRemoteHosts('staging-pg.internal:5432')).toThrow(
      /without port/i,
    );

    for (const prodHost of [
      'prod-pg.internal',
      'db.production.example.com',
      'primary-cluster.internal',
      'live-db.example.com',
    ]) {
      expect(() =>
        resolveSafeTestDatabaseUrl({
          databaseUrl: devUrl,
          testDatabaseUrl: `postgresql://dispatch_test:secret@${prodHost}:5432/app_test`,
          nodeEnv: 'test',
          allowRemoteTestDb: true,
          allowedRemoteHostsRaw: prodHost,
        }),
      ).toThrow(/production naming pattern/i);
    }
  });

  it('validates live PostgreSQL identity, rejects superuser/CREATEDB/CREATEROLE, and supports proxy/pooler endpoints', () => {
    const target = resolveSafeTestDatabaseUrl({
      databaseUrl: devUrl,
      testDatabaseUrl:
        'postgresql://dispatch_test:secret@pooler.staging.internal:6432/app_staging_test',
      nodeEnv: 'test',
      allowRemoteTestDb: true,
      allowedRemoteHostsRaw: 'pooler.staging.internal',
    });

    const validIdentity = validateLiveTestDatabaseIdentity({
      target,
      identity: {
        currentDatabase: 'app_staging_test',
        currentUser: 'dispatch_test',
        serverAddr: '10.20.30.40',
        serverPort: 5432,
        isInRecovery: false,
        isSuperuser: false,
        canCreateDb: false,
        canCreateRole: false,
      },
    });
    expect(getSafeLiveIdentitySummary(target, validIdentity)).toContain(
      'server=10.20.30.40:5432',
    );

    expect(() =>
      validateLiveTestDatabaseIdentity({ target, identity: undefined }),
    ).toThrow(/missing live PostgreSQL identity/i);

    expect(() =>
      validateLiveTestDatabaseIdentity({
        target,
        identity: { ...validIdentity, currentDatabase: 'wrong_db' },
      }),
    ).toThrow(/does not match validated target/i);

    expect(() =>
      validateLiveTestDatabaseIdentity({
        target,
        identity: { ...validIdentity, currentUser: 'dispatch' },
      }),
    ).toThrow(/expected test role/i);

    expect(() =>
      validateLiveTestDatabaseIdentity({
        target,
        identity: { ...validIdentity, isSuperuser: true },
      }),
    ).toThrow(/superuser/i);

    expect(() =>
      validateLiveTestDatabaseIdentity({
        target,
        identity: { ...validIdentity, canCreateDb: true },
      }),
    ).toThrow(/CREATEDB/i);

    expect(() =>
      validateLiveTestDatabaseIdentity({
        target,
        identity: { ...validIdentity, canCreateRole: true },
      }),
    ).toThrow(/CREATEROLE/i);

    expect(() =>
      validateLiveTestDatabaseIdentity({
        target,
        identity: { ...validIdentity, isInRecovery: true },
      }),
    ).toThrow(/recovery mode/i);
  });

  it('never executes TRUNCATE after any failed static or live identity check', async () => {
    const prevDbUrl = process.env.DATABASE_URL;
    const prevNodeEnv = process.env.NODE_ENV;
    const executeRawUnsafe = jest.fn();
    const queryRaw = jest.fn();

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
        'postgresql://dispatch_test:secret@localhost:5433/field_service_dispatch_test';
      await expect(truncateAllTables(mockPrisma)).rejects.toThrow(
        /NODE_ENV=production/i,
      );
      expect(executeRawUnsafe).not.toHaveBeenCalled();

      // Superuser live identity fails before TRUNCATE
      process.env.NODE_ENV = 'test';
      queryRaw.mockResolvedValueOnce([
        {
          currentDatabase: 'field_service_dispatch_test',
          currentUser: 'dispatch_test',
          serverAddr: '127.0.0.1',
          serverPort: 5432,
          isInRecovery: false,
          isSuperuser: true,
          canCreateDb: false,
          canCreateRole: false,
        },
      ]);
      await expect(truncateAllTables(mockPrisma)).rejects.toThrow(/superuser/i);
      expect(executeRawUnsafe).not.toHaveBeenCalled();

      // Valid least-privilege live identity permits TRUNCATE
      queryRaw.mockResolvedValueOnce([
        {
          currentDatabase: 'field_service_dispatch_test',
          currentUser: 'dispatch_test',
          serverAddr: '127.0.0.1',
          serverPort: 5432,
          isInRecovery: false,
          isSuperuser: false,
          canCreateDb: false,
          canCreateRole: false,
        },
      ]);
      await expect(truncateAllTables(mockPrisma)).resolves.toBeUndefined();
      expect(executeRawUnsafe).toHaveBeenCalledTimes(1);
    } finally {
      process.env.DATABASE_URL = prevDbUrl;
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
