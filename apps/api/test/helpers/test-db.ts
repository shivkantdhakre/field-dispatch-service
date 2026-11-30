import { execFileSync } from 'node:child_process';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

export interface ParsedDatabaseTarget {
  rawUrl: string;
  host: string;
  port: string;
  databaseName: string;
  username: string;
}

export interface LiveTestDatabaseIdentity {
  currentDatabase: string;
  currentUser: string;
  serverAddr: string | null;
  serverPort: number | null;
  isInRecovery: boolean;
  isSuperuser: boolean;
  canCreateDb: boolean;
  canCreateRole: boolean;
}

const PRODUCTION_NAME_PATTERNS = [
  'prod',
  'production',
  'live',
  'primary',
  'master',
];

const SYSTEM_DATABASES = new Set(['postgres', 'template0', 'template1']);

let capturedDevDatabaseUrl: string | null =
  process.env.DATABASE_URL?.trim() || null;

export function normalizeHostname(rawHost: string): string {
  let host = rawHost.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  while (host.endsWith('.')) {
    host = host.slice(0, -1);
  }
  return host;
}

export function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHostname(host);
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1'
  );
}

export function hasProductionHostPattern(host: string): boolean {
  const normalized = normalizeHostname(host);
  if (isLoopbackHost(normalized)) {
    return false;
  }
  const tokens = normalized.split(/[.\-_]+/).filter(Boolean);
  return PRODUCTION_NAME_PATTERNS.some((pattern) => tokens.includes(pattern));
}

export function parseAllowedRemoteHosts(rawHosts?: string): Set<string> {
  const allowed = new Set<string>();
  if (!rawHosts || !rawHosts.trim()) {
    return allowed;
  }

  for (const part of rawHosts.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) {
      continue;
    }

    if (
      trimmed.includes('*') ||
      trimmed.includes('/') ||
      trimmed.includes('?') ||
      /\s/.test(trimmed)
    ) {
      throw new Error(
        `Invalid TEST_DATABASE_ALLOWED_HOSTS entry "${trimmed}": exact hostnames only (no wildcards or paths)`,
      );
    }

    // Disallow host:port syntax while allowing valid bracketed or unbracketed IPv6 addresses
    const candidateWithoutBrackets =
      trimmed.startsWith('[') && trimmed.endsWith(']')
        ? trimmed.slice(1, -1)
        : trimmed;

    if (isIP(candidateWithoutBrackets) === 0 && trimmed.includes(':')) {
      throw new Error(
        `Invalid TEST_DATABASE_ALLOWED_HOSTS entry "${trimmed}": specify hostname without port`,
      );
    }

    const normalized = normalizeHostname(trimmed);
    if (!normalized) {
      continue;
    }

    if (hasProductionHostPattern(normalized)) {
      throw new Error(
        `Refusing TEST_DATABASE_ALLOWED_HOSTS entry "${normalized}": hostname matches production naming pattern`,
      );
    }

    allowed.add(normalized);
  }

  return allowed;
}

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

  const normalizedHost = normalizeHostname(parsed.hostname);
  if (!normalizedHost) {
    throw new Error(`${label} must include a valid hostname`);
  }

  const port = parsed.port || '5432';
  const portNum = Number(port);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new Error(`${label} contains an invalid TCP port`);
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  if (!databaseName || databaseName.includes('/')) {
    throw new Error(`${label} must specify a valid database name`);
  }

  return {
    rawUrl: rawUrl.trim(),
    host: normalizedHost,
    port,
    databaseName,
    username: parsed.username ? decodeURIComponent(parsed.username) : '',
  };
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
  allowedRemoteHostsRaw?: string;
  isDerivedFromDevUrl?: boolean;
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

  if (!isLoopbackHost(testTarget.host)) {
    if (options.isDerivedFromDevUrl) {
      throw new Error(
        `Refusing to automatically derive a test database on non-local host "${testTarget.host}"; configure TEST_DATABASE_URL explicitly`,
      );
    }

    if (!options.allowRemoteTestDb) {
      throw new Error(
        `Refusing non-local test database host "${testTarget.host}" without ALLOW_REMOTE_TEST_DB=true`,
      );
    }

    if (hasProductionHostPattern(testTarget.host)) {
      throw new Error(
        `Refusing remote test database host "${testTarget.host}": hostname matches production naming pattern`,
      );
    }

    const allowedHosts = parseAllowedRemoteHosts(
      options.allowedRemoteHostsRaw,
    );
    if (allowedHosts.size === 0 || !allowedHosts.has(testTarget.host)) {
      throw new Error(
        `Refusing remote test database host "${testTarget.host}": host is not listed in TEST_DATABASE_ALLOWED_HOSTS`,
      );
    }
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
  allowedRemoteHostsRaw?: string;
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

  const allowRemoteTestDb =
    options?.allowRemoteTestDb ?? process.env.ALLOW_REMOTE_TEST_DB === 'true';
  const allowedRemoteHostsRaw =
    options?.allowedRemoteHostsRaw ?? process.env.TEST_DATABASE_ALLOWED_HOSTS;

  if (explicitTestUrl) {
    return assertSafeTestDatabaseTarget({
      testUrl: explicitTestUrl,
      devUrl: devUrl || undefined,
      nodeEnv,
      allowRemoteTestDb,
      allowedRemoteHostsRaw,
      isDerivedFromDevUrl: false,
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
    allowRemoteTestDb,
    allowedRemoteHostsRaw,
    isDerivedFromDevUrl: true,
  });
}

export function getSafeTargetSummary(target: ParsedDatabaseTarget): string {
  return `${target.host}:${target.port}/${target.databaseName}`;
}

export function getSafeLiveIdentitySummary(
  target: ParsedDatabaseTarget,
  identity: LiveTestDatabaseIdentity,
): string {
  const serverEndpoint =
    identity.serverAddr && identity.serverPort
      ? `${identity.serverAddr}:${identity.serverPort}`
      : 'socket-or-managed-proxy';
  return `target=${getSafeTargetSummary(target)} liveDb=${identity.currentDatabase} role=${identity.currentUser} server=${serverEndpoint} inRecovery=${identity.isInRecovery}`;
}

export function validateLiveTestDatabaseIdentity(options: {
  target: ParsedDatabaseTarget;
  identity: LiveTestDatabaseIdentity | null | undefined;
  expectedRole?: string;
}): LiveTestDatabaseIdentity {
  const { target, identity } = options;
  if (!identity || !identity.currentDatabase || !identity.currentUser) {
    throw new Error(
      'Refusing destructive test database operation: missing live PostgreSQL identity metadata',
    );
  }

  if (identity.currentDatabase !== target.databaseName) {
    throw new Error(
      `Refusing destructive test database operation: live database "${identity.currentDatabase}" does not match validated target "${target.databaseName}"`,
    );
  }

  if (identity.isInRecovery) {
    throw new Error(
      `Refusing destructive test database operation: connected PostgreSQL instance "${identity.currentDatabase}" is in recovery mode`,
    );
  }

  const expectedRole = options.expectedRole?.trim() || target.username;
  if (expectedRole && identity.currentUser !== expectedRole) {
    throw new Error(
      `Refusing destructive test database operation: connected role "${identity.currentUser}" does not match expected test role "${expectedRole}"`,
    );
  }

  if (identity.isSuperuser) {
    throw new Error(
      `Refusing destructive test database operation: role "${identity.currentUser}" must not be a PostgreSQL superuser`,
    );
  }

  if (identity.canCreateDb || identity.canCreateRole) {
    throw new Error(
      `Refusing destructive test database operation: role "${identity.currentUser}" must not have CREATEDB or CREATEROLE privileges`,
    );
  }

  return identity;
}

export async function queryAndVerifyLiveTestDatabaseIdentity(
  prisma: PrismaClient,
  target: ParsedDatabaseTarget,
  expectedRole = process.env.TEST_DATABASE_EXPECTED_ROLE,
): Promise<LiveTestDatabaseIdentity> {
  const rows = await prisma.$queryRaw<Array<LiveTestDatabaseIdentity>>`
    SELECT
      current_database() AS "currentDatabase",
      current_user AS "currentUser",
      host(inet_server_addr()) AS "serverAddr",
      inet_server_port()::int AS "serverPort",
      pg_is_in_recovery() AS "isInRecovery",
      r.rolsuper AS "isSuperuser",
      r.rolcreatedb AS "canCreateDb",
      r.rolcreaterole AS "canCreateRole"
    FROM pg_roles r
    WHERE r.rolname = current_user
  `;

  return validateLiveTestDatabaseIdentity({
    target,
    identity: rows[0],
    expectedRole,
  });
}

export async function prepareIsolatedTestDatabase(): Promise<string> {
  if (!capturedDevDatabaseUrl && process.env.DATABASE_URL?.trim()) {
    capturedDevDatabaseUrl = process.env.DATABASE_URL.trim();
  }

  const target = resolveSafeTestDatabaseUrl();

  // Connect directly to the pre-provisioned test target using least-privilege
  // test credentials. Never auto-create/drop remote databases or escalate to
  // privileged owner roles during ordinary test execution.
  const verifyPrisma = new PrismaClient({
    datasources: { db: { url: target.rawUrl } },
  });

  try {
    await verifyPrisma.$connect();
    const identity = await queryAndVerifyLiveTestDatabaseIdentity(
      verifyPrisma,
      target,
    );
    console.info(
      `[test-db] Verified isolated test DB: ${getSafeLiveIdentitySummary(target, identity)}`,
    );
  } finally {
    await verifyPrisma.$disconnect();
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
    allowedRemoteHostsRaw: process.env.TEST_DATABASE_ALLOWED_HOSTS,
    isDerivedFromDevUrl: false,
  });

  await queryAndVerifyLiveTestDatabaseIdentity(prisma, verifiedTarget);

  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "login_rate_limits", "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs", "users" RESTART IDENTITY CASCADE`,
  );
}
