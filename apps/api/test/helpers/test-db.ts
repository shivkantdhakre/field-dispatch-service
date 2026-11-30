import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

let preparedTestDbUrl: string | null = null;

export function getTestDatabaseUrl(): string {
  if (preparedTestDbUrl) {
    return preparedTestDbUrl;
  }

  const explicit = process.env.TEST_DATABASE_URL?.trim();
  if (explicit) {
    preparedTestDbUrl = explicit;
    return preparedTestDbUrl;
  }

  const baseRaw = process.env.DATABASE_URL?.trim();
  if (!baseRaw) {
    throw new Error(
      'DATABASE_URL or TEST_DATABASE_URL must be configured to run PostgreSQL integration tests',
    );
  }

  const url = new URL(baseRaw);
  const currentDb = url.pathname.replace(/^\//, '');
  const testDbName = currentDb.endsWith('_test')
    ? currentDb
    : `${currentDb}_test`;
  url.pathname = `/${testDbName}`;
  preparedTestDbUrl = url.toString();
  return preparedTestDbUrl;
}

export async function prepareIsolatedTestDatabase(): Promise<string> {
  const testUrl = getTestDatabaseUrl();
  const target = new URL(testUrl);
  const targetDbName = target.pathname.replace(/^\//, '');

  const adminUrl = new URL(testUrl);
  adminUrl.pathname = '/postgres';
  adminUrl.searchParams.delete('schema');

  const adminPrisma = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });

  try {
    await adminPrisma.$connect();
    const existing = await adminPrisma.$queryRawUnsafe<Array<{ oid: number }>>(
      `SELECT 1 AS oid FROM pg_database WHERE datname = $1`,
      targetDbName,
    );

    if (existing.length === 0) {
      if (!/^[a-zA-Z0-9_]+$/.test(targetDbName)) {
        throw new Error(`Unsafe test database name: ${targetDbName}`);
      }
      await adminPrisma.$executeRawUnsafe(
        `CREATE DATABASE "${targetDbName}"`,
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
      DATABASE_URL: testUrl,
    },
    stdio: 'pipe',
    shell: process.platform === 'win32',
  });

  process.env.DATABASE_URL = testUrl;
  return testUrl;
}

export async function truncateAllTables(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs", "users" RESTART IDENTITY CASCADE`,
  );
}
