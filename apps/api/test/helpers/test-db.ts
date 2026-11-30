import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

export interface ParsedDatabaseTarget {
  rawUrl: string;
  host: string;
  port: string;
  databaseName: string;
}

const PRODUCTION_NAME_PATTERNS = [
  'prod',
  'production',
  'live',
  'primary',
  'master',
];

const SYSTEM_DATABASES = new Set(['postgres', 'template0', 'template1']);

let capturedDevDatabaseUrl: string | null = process.env.DATABASE_URL?.trim() || null;

export function parsePostgresTarget(
  rawUrl: string,
  label: string,
): ParsedDatabaseTarget {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`${label} is not a valid URL`);
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(`${label} must use postgresql:// or postgres://`);
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  if (!databaseName || databaseName.includes('/')) {
    throw new Error(`${label} must specify a valid database name`);
  }

  return {
    rawUrl: rawUrl.trim(),
    host: parsed.hostname.toLowerCase(),
    port: parsed.port || '5432',
    databaseName,
  };
}

export function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function assertTestEnvironmentNotProduction(
  nodeEnv = process.env.NODE_ENV,
): void {
  if ((nodeEnv || '').trim().toLowerCase() === 'production') {
    throw new Error(
      'Refusing to run destructive test database operations when NODE_ENV=production',
    );
  }
}

export function assertSafeTestDatabaseTarget(options: {
  testUrl: string;
  devUrl?: string | null;
  nodeEnv?: string;
  allowRemoteTestDb?: boolean;
}): ParsedDatabaseTarget {
  assertTestEnvironmentNotProduction(options.nodeEnv);

  const testTarget = parsePostgresTarget(
    options.testUrl,
    'TEST_DATABASE_URL',
  );

  if (!/^[a-zA-Z0-9_]+$/.test(testTarget.databaseName)) {
    throw new Error(
      `Unsafe test database name "${testTarget.databaseName}": only alphanumeric and underscore characters are allowed`,
    );
  }

  if (!testTarget.databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing test database "${testTarget.databaseName}": test database name must end with "_test"`,
    );
  }

  const lowerDbName = testTarget.databaseName.toLowerCase();
  if (SYSTEM_DATABASES.has(lowerDbName)) {
    throw new Error(
      `Refusing system database "${testTarget.databaseName}" for tests`,
    );
  }

  const tokens = lowerDbName.split('_');
  if (
    PRODUCTION_NAME_PATTERNS.some(
      (pattern) => tokens.includes(pattern) || lowerDbName.includes(pattern),
    )
  ) {
    throw new Error(
      `Refusing test database "${testTarget.databaseName}": name appears to target a production database`,
    );
  }

  if (
    !isLoopbackHost(testTarget.host) &&
    !options.allowRemoteTestDb
  ) {
    throw new Error(
      `Refusing non-local test database host "${testTarget.host}" without ALLOW_REMOTE_TEST_DB=true`,
    );
  }

  if (options.devUrl && options.devUrl.trim()) {
    const devTarget = parsePostgresTarget(options.devUrl, 'DATABASE_URL');

    if (
      testTarget.host === devTarget.host &&
      testTarget.port === devTarget.port &&
      testTarget.databaseName === devTarget.databaseName
    ) {
      throw new Error(
        `Refusing test database "${testTarget.databaseName}" on ${testTarget.host}:${testTarget.port}: matches DATABASE_URL`,
      );
    }

    if (testTarget.databaseName === devTarget.databaseName) {
      throw new Error(
        `Refusing test database "${testTarget.databaseName}": database name matches DATABASE_URL`,
      );
    }
  }

  return testTarget;
}

export function resolveSafeTestDatabaseUrl(options?: {
  databaseUrl?: string;
  testDatabaseUrl?: string;
  nodeEnv?: string;
  allowRemoteTestDb?: boolean;
}): ParsedDatabaseTarget {
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV;
  assertTestEnvironmentNotProduction(nodeEnv);

  const devUrl =
    options?.databaseUrl?.trim() ||
    capturedDevDatabaseUrl ||
    process.env.DATABASE_URL?.trim() ||
    '';

  const explicitTestUrl =
    options?.testDatabaseUrl?.trim() ?? process.env.TEST_DATABASE_URL?.trim();

  if (explicitTestUrl) {
    return assertSafeTestDatabaseTarget({
      testUrl: explicitTestUrl,
      devUrl: devUrl || undefined,
      nodeEnv,
      allowRemoteTestDb:
        options?.allowRemoteTestDb ??
        process.env.ALLOW_REMOTE_TEST_DB === 'true',
    });
  }

  if (!devUrl) {
    throw new Error(
      'DATABASE_URL or TEST_DATABASE_URL must be configured to run PostgreSQL integration tests',
    );
  }

  const devTarget = parsePostgresTarget(devUrl, 'DATABASE_URL');
  const parsed = new URL(devUrl);
  const derivedDbName = devTarget.databaseName.endsWith('_test')
    ? devTarget.databaseName
    : `${devTarget.databaseName}_test`;

  if (derivedDbName === devTarget.databaseName) {
    throw new Error(
      `Refusing derived test database "${derivedDbName}": matches DATABASE_URL`,
    );
  }

  parsed.pathname = `/${derivedDbName}`;
  return assertSafeTestDatabaseTarget({
    testUrl: parsed.toString(),
    devUrl,
    nodeEnv,
    allowRemoteTestDb:
      options?.allowRemoteTestDb ??
      process.env.ALLOW_REMOTE_TEST_DB === 'true',
  });
}

export function getSafeTargetSummary(target: ParsedDatabaseTarget): string {
  return `${target.host}:${target.port}/${target.databaseName}`;
}

export async function prepareIsolatedTestDatabase(): Promise<string> {
  if (!capturedDevDatabaseUrl && process.env.DATABASE_URL?.trim()) {
    capturedDevDatabaseUrl = process.env.DATABASE_URL.trim();
  }

  const target = resolveSafeTestDatabaseUrl();
  console.info(`[test-db] Using isolated test target: ${getSafeTargetSummary(target)}`);

  const adminUrl = new URL(target.rawUrl);
  adminUrl.pathname = '/postgres';
  adminUrl.searchParams.delete('schema');

  const adminPrisma = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });

  try {
    await adminPrisma.$connect();
    const existing = await adminPrisma.$queryRawUnsafe<Array<{ oid: number }>>(
      `SELECT 1 AS oid FROM pg_database WHERE datname = $1`,
      target.databaseName,
    );

    if (existing.length === 0) {
      await adminPrisma.$executeRawUnsafe(
        `CREATE DATABASE "${target.databaseName}"`,
      );
    }
  } finally {
    await adminPrisma.$disconnect();
  }

  const apiDir = resolve(__dirname, '../..');
  const prismaBin = resolve(
    apiDir,
    process.platform === 'win32'
      ? 'node_modules/.bin/prisma.cmd'
      : 'node_modules/.bin/prisma',
  );

  execFileSync(prismaBin, ['migrate', 'deploy'], {
    cwd: apiDir,
    env: {
      ...process.env,
      DATABASE_URL: target.rawUrl,
    },
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });

  process.env.DATABASE_URL = target.rawUrl;
  return target.rawUrl;
}

export async function truncateAllTables(prisma: PrismaClient): Promise<void> {
  assertTestEnvironmentNotProduction(process.env.NODE_ENV);

  const currentUrl = process.env.DATABASE_URL?.trim();
  if (!currentUrl) {
    throw new Error('Refusing TRUNCATE: DATABASE_URL is not set');
  }

  const verifiedTarget = assertSafeTestDatabaseTarget({
    testUrl: currentUrl,
    devUrl:
      capturedDevDatabaseUrl && capturedDevDatabaseUrl !== currentUrl
        ? capturedDevDatabaseUrl
        : undefined,
    nodeEnv: process.env.NODE_ENV,
    allowRemoteTestDb: process.env.ALLOW_REMOTE_TEST_DB === 'true',
  });

  const rows = await prisma.$queryRaw<Array<{ db: string }>>`
    SELECT current_database() AS db
  `;
  const liveDbName = rows[0]?.db;
  if (!liveDbName || liveDbName !== verifiedTarget.databaseName) {
    throw new Error(
      `Refusing TRUNCATE: live database "${liveDbName ?? 'unknown'}" does not match verified test target "${verifiedTarget.databaseName}"`,
    );
  }

  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "login_rate_limits", "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs", "users" RESTART IDENTITY CASCADE`,
  );
}
