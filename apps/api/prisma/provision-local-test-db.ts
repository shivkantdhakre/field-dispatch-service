import { PrismaClient } from '@prisma/client';
import {
  assertSafeTestDatabaseTarget,
  getSafeTargetSummary,
  isLoopbackHost,
  parsePostgresTarget,
} from '../test/helpers/test-db';

const PG_IDENTIFIER_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

function quoteSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function assertValidPgIdentifier(value: string, label: string): string {
  if (!PG_IDENTIFIER_PATTERN.test(value)) {
    throw new Error(
      `Invalid PostgreSQL identifier for ${label}: must match ${PG_IDENTIFIER_PATTERN.source}`,
    );
  }
  return value;
}

async function main(): Promise<void> {
  if ((process.env.NODE_ENV || '').trim().toLowerCase() === 'production') {
    throw new Error('Refusing local test DB provisioning in production');
  }

  const devUrl = process.env.DATABASE_URL?.trim();
  const testUrl = process.env.TEST_DATABASE_URL?.trim();

  if (!devUrl || !testUrl) {
    throw new Error(
      'Both DATABASE_URL (admin/owner) and TEST_DATABASE_URL (least-privilege test role) must be set in local .env',
    );
  }

  const devTarget = parsePostgresTarget(devUrl, 'DATABASE_URL');
  const testTarget = assertSafeTestDatabaseTarget({
    testUrl,
    devUrl,
    nodeEnv: process.env.NODE_ENV,
    allowRemoteTestDb: false,
    isDerivedFromDevUrl: false,
  });

  if (!isLoopbackHost(testTarget.host)) {
    throw new Error(
      'Local provisioning script only operates on loopback hosts; remote test DBs must be pre-provisioned by an administrator',
    );
  }

  const parsedTestUrl = new URL(testUrl);
  const testUsername = assertValidPgIdentifier(
    decodeURIComponent(parsedTestUrl.username),
    'TEST_DATABASE_URL username',
  );
  const testPassword = decodeURIComponent(parsedTestUrl.password);
  if (!testPassword) {
    throw new Error('TEST_DATABASE_URL must specify a password for the test role');
  }

  if (testUsername === devTarget.username) {
    throw new Error(
      `TEST_DATABASE_URL role "${testUsername}" must be distinct from DATABASE_URL role "${devTarget.username}"`,
    );
  }

  const devDbName = assertValidPgIdentifier(
    devTarget.databaseName,
    'DATABASE_URL databaseName',
  );
  const testDbName = assertValidPgIdentifier(
    testTarget.databaseName,
    'TEST_DATABASE_URL databaseName',
  );
  const devOwner = assertValidPgIdentifier(
    devTarget.username,
    'DATABASE_URL username',
  );

  const adminUrl = new URL(devUrl);
  adminUrl.pathname = '/postgres';
  adminUrl.searchParams.delete('schema');

  const adminPrisma = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });

  try {
    await adminPrisma.$connect();

    const existingRole = await adminPrisma.$queryRawUnsafe<
      Array<{ rolname: string }>
    >(`SELECT rolname FROM pg_roles WHERE rolname = $1`, testUsername);

    if (existingRole.length === 0) {
      await adminPrisma.$executeRawUnsafe(
        `CREATE ROLE "${testUsername}" WITH LOGIN PASSWORD ${quoteSqlString(testPassword)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT`,
      );
    } else {
      await adminPrisma.$executeRawUnsafe(
        `ALTER ROLE "${testUsername}" WITH LOGIN PASSWORD ${quoteSqlString(testPassword)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT`,
      );
    }

    const existingDb = await adminPrisma.$queryRawUnsafe<Array<{ oid: number }>>(
      `SELECT 1 AS oid FROM pg_database WHERE datname = $1`,
      testDbName,
    );

    if (existingDb.length === 0) {
      await adminPrisma.$executeRawUnsafe(
        `CREATE DATABASE "${testDbName}" OWNER "${testUsername}"`,
      );
    } else {
      await adminPrisma.$executeRawUnsafe(
        `ALTER DATABASE "${testDbName}" OWNER TO "${testUsername}"`,
      );
    }

    // Isolate development DB and system postgres DB from the test role
    await adminPrisma.$executeRawUnsafe(
      `REVOKE ALL ON DATABASE "${devDbName}" FROM PUBLIC`,
    );
    await adminPrisma.$executeRawUnsafe(
      `REVOKE ALL ON DATABASE "${devDbName}" FROM "${testUsername}"`,
    );
    await adminPrisma.$executeRawUnsafe(
      `GRANT CONNECT ON DATABASE "${devDbName}" TO "${devOwner}"`,
    );
    await adminPrisma.$executeRawUnsafe(
      `GRANT ALL PRIVILEGES ON DATABASE "${testDbName}" TO "${testUsername}"`,
    );
  } finally {
    await adminPrisma.$disconnect();
  }

  // Ensure schema and existing objects inside the local _test DB belong to the test role
  const testAdminUrl = new URL(devUrl);
  testAdminUrl.pathname = `/${testDbName}`;
  const testAdminPrisma = new PrismaClient({
    datasources: { db: { url: testAdminUrl.toString() } },
  });

  try {
    await testAdminPrisma.$connect();
    await testAdminPrisma.$executeRawUnsafe(
      `ALTER SCHEMA public OWNER TO "${testUsername}"`,
    );

    const tables = await testAdminPrisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    `;
    for (const { tablename } of tables) {
      assertValidPgIdentifier(tablename, 'table name');
      await testAdminPrisma.$executeRawUnsafe(
        `ALTER TABLE "public"."${tablename}" OWNER TO "${testUsername}"`,
      );
    }

    const sequences = await testAdminPrisma.$queryRaw<Array<{ relname: string }>>`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'S'
    `;
    for (const { relname } of sequences) {
      assertValidPgIdentifier(relname, 'sequence name');
      await testAdminPrisma.$executeRawUnsafe(
        `ALTER SEQUENCE "public"."${relname}" OWNER TO "${testUsername}"`,
      );
    }

    const enums = await testAdminPrisma.$queryRaw<Array<{ typname: string }>>`
      SELECT t.typname
      FROM pg_type t
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' AND t.typtype = 'e'
    `;
    for (const { typname } of enums) {
      assertValidPgIdentifier(typname, 'enum type name');
      await testAdminPrisma.$executeRawUnsafe(
        `ALTER TYPE "public"."${typname}" OWNER TO "${testUsername}"`,
      );
    }

    const funcs = await testAdminPrisma.$queryRaw<
      Array<{ proname: string; args: string }>
    >`
      SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prokind = 'f'
    `;
    for (const { proname, args } of funcs) {
      assertValidPgIdentifier(proname, 'function name');
      if (args.trim() === '') {
        await testAdminPrisma.$executeRawUnsafe(
          `ALTER FUNCTION "public"."${proname}"() OWNER TO "${testUsername}"`,
        );
      }
    }
  } finally {
    await testAdminPrisma.$disconnect();
  }

  console.info(
    `Provisioned least-privilege local test DB target=${getSafeTargetSummary(testTarget)} role=${testUsername} (NOSUPERUSER NOCREATEDB NOCREATEROLE)`,
  );
}

main().catch((error: unknown) => {
  console.error(
    'Failed to provision local test database:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exit(1);
});
