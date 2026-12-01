import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const repoRoot = path.resolve(__dirname, '../../..');
const apiRequire = createRequire(path.join(repoRoot, 'apps/api/package.json'));

interface Argon2Module {
  argon2id: number;
  hash: (plain: string, options?: { type?: number }) => Promise<string>;
}

interface PrismaClientLike {
  $connect: () => Promise<void>;
  $disconnect: () => Promise<void>;
  $queryRaw: <T>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<T>;
  $executeRawUnsafe: (sql: string, ...values: unknown[]) => Promise<number>;
  user: {
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
  };
  job: {
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
    update: (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => Promise<{ id: string }>;
  };
  jobAssignment: {
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
  };
}

interface PrismaModule {
  PrismaClient: new (options?: {
    datasources?: { db?: { url?: string } };
  }) => PrismaClientLike;
  JobPriority: Record<'LOW' | 'NORMAL' | 'HIGH' | 'URGENT', string>;
  JobStatus: Record<
    'UNASSIGNED' | 'ASSIGNED' | 'EN_ROUTE' | 'ON_SITE' | 'COMPLETED',
    string
  >;
  UserRole: Record<'DISPATCHER' | 'TECHNICIAN', string>;
}

const argon2 = apiRequire('argon2') as Argon2Module;
const { PrismaClient, JobPriority, JobStatus, UserRole } = apiRequire(
  '@prisma/client',
) as PrismaModule;

const BUSINESS_TZ = 'Asia/Kolkata';

function loadRootEnvIfMissing(): void {
  const envPath = path.join(repoRoot, '.env');
  if (!fs.existsSync(envPath)) {
    return;
  }
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq === -1) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function waitForPortFree(port: number): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    const inUse = await new Promise<boolean>((resolve) => {
      const socket = net.createConnection({ host: '127.0.0.1', port });
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        resolve(false);
      });
    });
    if (!inUse) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

async function waitForHttp(url: string, label: string): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(url);
      if (response.status < 500) {
        return;
      }
    } catch {
      // Retry until ready
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

async function stopProcessAndWait(proc?: ChildProcess): Promise<void> {
  if (!proc || proc.exitCode !== null) {
    return;
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => resolve(), 5000);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    proc.kill();
  });
}

function assertSafeLocalTestDbUrl(): string {
  if ((process.env.NODE_ENV || '').trim().toLowerCase() === 'production') {
    throw new Error('Refusing browser E2E test setup in NODE_ENV=production');
  }
  const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
  if (!testDbUrl) {
    throw new Error('TEST_DATABASE_URL must be configured in .env');
  }
  const parsed = new URL(testDbUrl);
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing non-_test database: ${dbName}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1') {
    throw new Error(
      `Browser E2E harness requires loopback test DB host, got ${host}`,
    );
  }
  return testDbUrl;
}

function formatDateInTz(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + delta));
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function localTimeToUtc(dateStr: string, hour: number, minute: number): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const approx = new Date(Date.UTC(y, m - 1, d, hour, minute, 0));
  // Asia/Kolkata is fixed UTC+05:30 (330 minutes)
  return new Date(approx.getTime() - 330 * 60_000);
}

test.describe('Session 5 Browser Verification (Dashboard, Search, Bulk Dispatch, CSV & Late Alerts)', () => {
  let apiProc: ChildProcess | undefined;
  let webProc: ChildProcess | undefined;
  let prisma: PrismaClientLike | undefined;

  let lateJobOneId = '';
  let lateJobTwoId = '';
  let bulkOkJobId = '';
  let bulkOverlapJobId = '';
  let completedJobId = '';
  let archivedJobId = '';
  let arjunId = '';
  let todayIstDate = '';
  let futureExportDate = '';

  const dispEmail = 'disp.s5pw@dispatch.local';
  const dispPass = 'PlaywrightS5Disp!123';
  const arjunEmail = 'arjun.s5pw@dispatch.local';
  const arjunPass = 'PlaywrightS5Arjun!123';

  test.beforeAll(async () => {
    loadRootEnvIfMissing();
    const testDbUrl = assertSafeLocalTestDbUrl();

    const apiDistEntry = path.join(repoRoot, 'apps/api/dist/main.js');
    if (!fs.existsSync(apiDistEntry)) {
      throw new Error(
        'Missing apps/api/dist/main.js; run `pnpm build` before running browser E2E tests.',
      );
    }

    await waitForPortFree(3101);
    await waitForPortFree(3100);

    prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await prisma.$connect();

    const identityRows = await prisma.$queryRaw<
      Array<{
        db: string;
        isSuperuser: boolean;
        canCreateDb: boolean;
        canCreateRole: boolean;
      }>
    >`
      SELECT
        current_database() AS "db",
        r.rolsuper AS "isSuperuser",
        r.rolcreatedb AS "canCreateDb",
        r.rolcreaterole AS "canCreateRole"
      FROM pg_roles r
      WHERE r.rolname = current_user
    `;
    const identity = identityRows[0];
    if (
      !identity ||
      !identity.db.endsWith('_test') ||
      identity.isSuperuser ||
      identity.canCreateDb ||
      identity.canCreateRole
    ) {
      throw new Error(
        `Unsafe test DB identity for browser E2E: ${JSON.stringify(identity)}`,
      );
    }

    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "login_rate_limits", "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs", "users" RESTART IDENTITY CASCADE`,
    );

    const clockRows = await prisma.$queryRaw<Array<{ now: Date }>>`
      SELECT clock_timestamp() AS "now"
    `;
    const dbNow = clockRows[0]?.now ?? new Date();
    todayIstDate = formatDateInTz(dbNow, BUSINESS_TZ);
    futureExportDate = addDays(todayIstDate, 5);
    const futureBulkDate = addDays(todayIstDate, 6);

    const [dispHash, arjunHash, priyaHash, rohanHash] = await Promise.all([
      argon2.hash(dispPass, { type: argon2.argon2id }),
      argon2.hash(arjunPass, { type: argon2.argon2id }),
      argon2.hash('PlaywrightS5Priya!123', { type: argon2.argon2id }),
      argon2.hash('PlaywrightS5Rohan!123', { type: argon2.argon2id }),
    ]);

    const disp = await prisma.user.create({
      data: {
        name: 'S5 Browser Dispatcher',
        email: dispEmail,
        passwordHash: dispHash,
        role: UserRole.DISPATCHER,
        isActive: true,
      },
    });
    const arjun = await prisma.user.create({
      data: {
        name: 'Arjun Nair',
        email: arjunEmail,
        passwordHash: arjunHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    arjunId = arjun.id;

    const priya = await prisma.user.create({
      data: {
        name: 'Priya Sharma',
        email: 'priya.s5pw@dispatch.local',
        passwordHash: priyaHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    await prisma.user.create({
      data: {
        name: 'Rohan Das',
        email: 'rohan.s5pw@dispatch.local',
        passwordHash: rohanHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });

    // 1. Two running-late jobs relative to DB clock
    const lateOne = await prisma.job.create({
      data: {
        customerName: 'Delta Late Hospital',
        siteAddress: '12 Hospital Road, Bengaluru',
        workDescription: 'Emergency generator switch inspection',
        priority: JobPriority.URGENT,
        scheduledStartAt: new Date(dbNow.getTime() - 120 * 60_000),
        estimatedDurationMinutes: 45,
        status: JobStatus.EN_ROUTE,
        lastEventSequence: 1,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: arjun.id,
            assignedById: disp.id,
          },
        },
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });
    lateJobOneId = lateOne.id;

    const lateTwo = await prisma.job.create({
      data: {
        customerName: 'Omega Late Bakery',
        siteAddress: '88 Oven Street, Delhi',
        workDescription: 'Walk-in chiller delay',
        priority: JobPriority.HIGH,
        scheduledStartAt: new Date(dbNow.getTime() - 90 * 60_000),
        estimatedDurationMinutes: 30,
        status: JobStatus.UNASSIGNED,
        lastEventSequence: 1,
        createdById: disp.id,
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });
    lateJobTwoId = lateTwo.id;

    // 2. Active ON_SITE job assigned to Priya (for status breakdown + workload)
    await prisma.job.create({
      data: {
        customerName: 'Metro Cold Storage',
        siteAddress: '5 Industrial Belt, Pune',
        workDescription: 'Ammonia valve overhaul',
        priority: JobPriority.HIGH,
        scheduledStartAt: new Date(dbNow.getTime() + 4 * 3_600_000),
        estimatedDurationMinutes: 60,
        status: JobStatus.ON_SITE,
        lastEventSequence: 1,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: priya.id,
            assignedById: disp.id,
          },
        },
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });

    // 3. Job completed TODAY (counts in Completed Today + 14-day chart)
    const completedJob = await prisma.job.create({
      data: {
        customerName: 'Completed Today Clinic',
        siteAddress: '20 Wellness Plaza, Chennai',
        workDescription: 'Thermostat calibration completed',
        priority: JobPriority.LOW,
        scheduledStartAt: new Date(dbNow.getTime() - 5 * 3_600_000),
        estimatedDurationMinutes: 45,
        status: JobStatus.COMPLETED,
        completionNote: 'Calibration verified',
        completedAt: dbNow,
        lastEventSequence: 1,
        createdById: disp.id,
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });
    completedJobId = completedJob.id;

    // 4. Archived job (excluded from KPIs, status breakdown, CSV, and bulk selection)
    const archivedJob = await prisma.job.create({
      data: {
        customerName: 'Archived Plant Co',
        siteAddress: '90 Old Depot',
        workDescription: 'Archived fixture',
        priority: JobPriority.NORMAL,
        scheduledStartAt: localTimeToUtc(futureExportDate, 9, 0),
        estimatedDurationMinutes: 60,
        status: JobStatus.UNASSIGNED,
        archivedAt: dbNow,
        lastEventSequence: 1,
        createdById: disp.id,
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });
    archivedJobId = archivedJob.id;

    // 5. CSV export fixture on futureExportDate (with formula-trigger customer name)
    await prisma.job.create({
      data: {
        customerName: '=CMD("notepad")',
        siteAddress: '10 Export Way, Mumbai',
        workDescription: 'Formula test, "quoted" line',
        priority: JobPriority.HIGH,
        scheduledStartAt: localTimeToUtc(futureExportDate, 10, 30),
        estimatedDurationMinutes: 75,
        status: JobStatus.ASSIGNED,
        lastEventSequence: 1,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: arjun.id,
            assignedById: disp.id,
          },
        },
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });

    // 6. Bulk dispatch & pagination fixtures on futureBulkDate (create 10 extra jobs + 2 overlapping targets)
    const bulkOk = await prisma.job.create({
      data: {
        customerName: 'Bulk Target Alpha',
        siteAddress: '101 Bulk St',
        workDescription: 'Alpha boiler check',
        priority: JobPriority.URGENT,
        scheduledStartAt: localTimeToUtc(futureBulkDate, 9, 0),
        estimatedDurationMinutes: 60,
        status: JobStatus.UNASSIGNED,
        lastEventSequence: 1,
        createdById: disp.id,
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });
    bulkOkJobId = bulkOk.id;

    const bulkOverlap = await prisma.job.create({
      data: {
        customerName: 'Bulk Target Beta Overlap',
        siteAddress: '102 Bulk St',
        workDescription: 'Overlapping slot',
        priority: JobPriority.URGENT,
        scheduledStartAt: localTimeToUtc(futureBulkDate, 9, 30),
        estimatedDurationMinutes: 60,
        status: JobStatus.UNASSIGNED,
        lastEventSequence: 1,
        createdById: disp.id,
        events: {
          create: {
            eventSequence: 1,
            actorId: disp.id,
            eventType: 'JOB_CREATED',
            newStatus: JobStatus.UNASSIGNED,
            metadata: {},
          },
        },
      },
    });
    bulkOverlapJobId = bulkOverlap.id;

    for (let i = 1; i <= 8; i += 1) {
      await prisma.job.create({
        data: {
          customerName: `Queue Pagination Customer ${String(i).padStart(2, '0')}`,
          siteAddress: `${200 + i} Queue Ave`,
          workDescription: 'Routine inspection',
          priority: JobPriority.LOW,
          scheduledStartAt: localTimeToUtc(
            addDays(futureBulkDate, i),
            11,
            0,
          ),
          estimatedDurationMinutes: 45,
          status: JobStatus.UNASSIGNED,
          lastEventSequence: 1,
          createdById: disp.id,
          events: {
            create: {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: {},
            },
          },
        },
      });
    }

    const serverEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'production',
      ALLOW_LOOPBACK_HTTP_IN_PRODUCTION: 'true',
      DATABASE_URL: testDbUrl,
      API_PORT: '3101',
      BACKEND_API_URL: 'http://localhost:3101',
      APP_ORIGIN: 'http://localhost:3100',
    };

    apiProc = spawn(process.execPath, [apiDistEntry], {
      cwd: repoRoot,
      env: serverEnv,
      stdio: 'pipe',
    });
    await waitForHttp('http://localhost:3101/health', 'NestJS API');

    const webRequire = createRequire(
      path.join(repoRoot, 'apps/web/package.json'),
    );
    const nextBin = webRequire.resolve('next/dist/bin/next');
    webProc = spawn(process.execPath, [nextBin, 'start', '-p', '3100'], {
      cwd: path.join(repoRoot, 'apps/web'),
      env: serverEnv,
      stdio: 'pipe',
    });
    await waitForHttp('http://localhost:3100/login', 'Next.js Web');
  });

  test.afterAll(async () => {
    await stopProcessAndWait(webProc);
    await stopProcessAndWait(apiProc);
    if (prisma) {
      await prisma
        .$executeRawUnsafe(
          `TRUNCATE TABLE "login_rate_limits", "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs", "users" RESTART IDENTITY CASCADE`,
        )
        .catch(() => {});
      await prisma.$disconnect();
    }
  });

  test('executes full Session 5 dispatcher & technician browser workflows and BFF security checks', async ({
    page,
  }) => {
    // 1. Dispatcher login -> Dashboard KPIs, breakdowns, 14-day chart & nav badge
    await page.goto('/login');
    await page.getByLabel('Email address').fill(dispEmail);
    await page.getByLabel('Password', { exact: true }).fill(dispPass);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await expect(page.getByTestId('kpi-active-jobs')).toContainText('14'); // 15 non-archived minus 1 completed
    await expect(page.getByTestId('kpi-unassigned-jobs')).toContainText('11'); // lateTwo + bulkOk + bulkOverlap + 8 queue
    await expect(page.getByTestId('kpi-in-progress')).toContainText('2'); // 1 EN_ROUTE + 1 ON_SITE
    await expect(page.getByTestId('kpi-completed-today')).toContainText('1');
    await expect(page.getByTestId('kpi-late-jobs')).toContainText('2');

    // Status breakdown displays all 5 statuses with real non-archived counts
    await expect(
      page.getByTestId('status-breakdown-UNASSIGNED'),
    ).toContainText('11');
    await expect(page.getByTestId('status-breakdown-ASSIGNED')).toContainText(
      '1',
    );
    await expect(page.getByTestId('status-breakdown-EN_ROUTE')).toContainText(
      '1',
    );
    await expect(page.getByTestId('status-breakdown-ON_SITE')).toContainText(
      '1',
    );
    await expect(page.getByTestId('status-breakdown-COMPLETED')).toContainText(
      '1',
    );

    // Technician workload includes 0-workload Rohan Das and omits emails
    const workloadSection = page.getByRole('region', {
      name: 'Technician Workload',
    });
    await expect(workloadSection).toContainText('Arjun Nair');
    await expect(workloadSection).toContainText('2 active jobs');
    await expect(workloadSection).toContainText('Priya Sharma');
    await expect(workloadSection).toContainText('1 active job');
    await expect(workloadSection).toContainText('Rohan Das');
    await expect(workloadSection).toContainText('0 active jobs');
    await expect(workloadSection).not.toContainText('@dispatch.local');

    // 14-day completion chart shows exactly 14 buckets, with today = 1
    const buckets = page.getByTestId('completion-day-bucket');
    await expect(buckets).toHaveCount(14);
    await expect(
      page.locator(`[data-testid="completion-day-bucket"][data-date="${todayIstDate}"]`),
    ).toHaveAttribute('data-count', '1');

    // Nav badge reflects 2 active undismissed late alerts
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(nav.getByTestId('alerts-nav-badge')).toHaveText('2');

    // 2. Navigate to All Jobs: search, filters, sorting, pagination, bulk selection & outcomes
    await nav.getByRole('link', { name: 'All Jobs', exact: true }).click();
    await page.waitForURL('**/jobs');

    // Pagination works (15 non-archived jobs -> Page 1 of 2)
    await expect(page.getByText('Total matches: 15')).toBeVisible();
    await expect(page.getByText('(Page 1 of 2)')).toBeVisible();

    // Verify active filter persists across pagination (11 UNASSIGNED jobs -> 2 pages)
    await page.getByLabel('Filter by status').selectOption('UNASSIGNED');
    await expect(page.getByText('Total matches: 11')).toBeVisible();
    await expect(page.getByText('(Page 1 of 2)')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('(Page 2 of 2)')).toBeVisible();
    await expect(page.getByLabel('Filter by status')).toHaveValue('UNASSIGNED');
    await page.getByRole('button', { name: 'Clear all filters' }).click();
    await expect(page.getByText('Total matches: 15')).toBeVisible();

    // Verify completed & archived jobs cannot be selected for bulk assignment
    await page.getByLabel('Include archived').check();
    await expect(page.getByText('Total matches: 16')).toBeVisible();
    const completedRow = page.locator('tr', {
      hasText: 'Completed Today Clinic',
    });
    const archivedRow = page.locator('tr', { hasText: 'Archived Plant Co' });
    await expect(completedRow.getByRole('checkbox')).toHaveCount(0);
    await expect(archivedRow.getByRole('checkbox')).toHaveCount(0);
    await page.getByLabel('Include archived').uncheck();

    // Search + filter + sort combined
    await page.getByLabel('Filter by status').selectOption('UNASSIGNED');
    await page.getByLabel('Filter by priority').selectOption('URGENT');
    await page.getByLabel('Sort by').selectOption('customerName');
    await page.getByLabel('Sort direction').selectOption('desc');
    await page.getByLabel('Search jobs').fill('Bulk Target');

    // Wait for debounced search results (only Bulk Target Beta Overlap & Bulk Target Alpha)
    await expect(page.getByText('Total matches: 2')).toBeVisible();
    const firstRowCustomer = page.locator('tbody tr').first();
    await expect(firstRowCustomer).toContainText('Bulk Target Beta Overlap');

    // Clear all filters restores full queue
    await page.getByRole('button', { name: 'Clear all filters' }).click();
    await expect(page.getByText('Total matches: 15')).toBeVisible();

    // Filter to Bulk Target jobs and execute bulk assignment with partial success
    await page.getByLabel('Search jobs').fill('Bulk Target');
    await page.getByLabel('Sort by').selectOption('scheduledStartAt');
    await page.getByLabel('Sort direction').selectOption('asc');
    await expect(page.getByText('Total matches: 2')).toBeVisible();

    await page.getByLabel('Select all visible eligible jobs').check();
    await expect(page.getByTestId('bulk-selection-count')).toHaveText(
      '2 / 50 selected',
    );

    const bulkTechSelect = page.getByLabel(
      'Select technician for bulk assignment',
    );
    await bulkTechSelect.selectOption(arjunId);
    await page.getByRole('button', { name: 'Bulk Assign Selected' }).click();

    const confirmDialog = page.getByRole('dialog', {
      name: 'Confirm bulk technician assignment',
    });
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText('Bulk Target Alpha');
    await expect(confirmDialog).toContainText('Bulk Target Beta Overlap');
    await confirmDialog
      .getByRole('button', { name: 'Confirm Bulk Assignment' })
      .click();

    const resultsBox = page.getByTestId('bulk-assign-results');
    await expect(resultsBox).toBeVisible();
    await expect(resultsBox).toContainText('Total 2');
    await expect(resultsBox).toContainText('Succeeded 1');
    await expect(resultsBox).toContainText('Failed 1');
    await expect(
      resultsBox.getByTestId(`bulk-result-${bulkOkJobId}`),
    ).toContainText('Succeeded');
    await expect(
      resultsBox.getByTestId(`bulk-result-${bulkOverlapJobId}`),
    ).toContainText('SCHEDULE_CONFLICT');

    // Succeeded job cleared, failed job retained in selection for retry; row updated without reload!
    await expect(page.getByTestId('bulk-selection-count')).toHaveText(
      '1 / 50 selected',
    );
    const alphaRow = page.locator('tr', { hasText: 'Bulk Target Alpha' });
    await expect(alphaRow).toContainText('Assigned');
    await expect(alphaRow).toContainText('Arjun Nair');

    // Verify Bulk Dispatch nav item routes to active workflow (not placeholder)
    await nav.getByRole('link', { name: 'Bulk Dispatch', exact: true }).click();
    await page.waitForURL('**/bulk-dispatch');
    await expect(
      page.getByRole('heading', { name: 'Bulk Dispatch' }),
    ).toBeVisible();
    await expect(page.getByTestId('bulk-dispatch-bar')).toBeVisible();

    // 3. CSV export download & content verification
    await page.getByLabel('Dispatch export date').fill(futureExportDate);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`dispatch-${futureExportDate}.csv`);
    const csvPath = await download.path();
    expect(csvPath).toBeTruthy();
    const csvContent = fs.readFileSync(csvPath!, 'utf8');
    expect(csvContent).toContain('Job ID,Job Reference,Customer,Site Address');
    expect(csvContent).toContain('"\'=CMD(""notepad"")"');
    expect(csvContent).toContain('Arjun Nair');
    expect(csvContent).not.toContain('Archived Plant Co');

    // 4. Late alerts view & versioned dismissal + nav badge update
    await nav.getByRole('link', { name: /Alerts/ }).click();
    await page.waitForURL('**/alerts');
    await expect(
      page.getByTestId(`late-alert-card-${lateJobOneId}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`late-alert-card-${lateJobTwoId}`),
    ).toBeVisible();

    // Dismiss lateJobOne -> disappears from active list AND badge drops 2 -> 1
    await page
      .getByTestId(`late-alert-card-${lateJobOneId}`)
      .getByRole('button', { name: 'Dismiss' })
      .click();
    await expect(
      page.getByTestId(`late-alert-card-${lateJobOneId}`),
    ).toHaveCount(0);
    await expect(nav.getByTestId('alerts-nav-badge')).toHaveText('1');

    // Trigger stale scheduleVersion 409 handling cleanly in UI:
    // Bump lateJobTwo's scheduleVersion in DB while page still holds v1, then click Dismiss
    await prisma!.job.update({
      where: { id: lateJobTwoId },
      data: { scheduleVersion: 2 },
    });
    await page
      .getByTestId(`late-alert-card-${lateJobTwoId}`)
      .getByRole('button', { name: 'Dismiss' })
      .click();
    await expect(
      page.getByText(/Job schedule version changed \(expected v1, current v2\)/i),
    ).toBeVisible();
    await expect(
      page.getByTestId(`late-alert-card-${lateJobTwoId}`),
    ).toContainText('Schedule v2');

    // Dismiss refreshed v2 alert -> list empties and nav badge drops 1 -> 0
    await page
      .getByTestId(`late-alert-card-${lateJobTwoId}`)
      .getByRole('button', { name: 'Dismiss' })
      .click();
    await expect(
      page.getByText('No active running-late alerts'),
    ).toBeVisible();
    await expect(nav.getByTestId('alerts-nav-badge')).toHaveText('0');

    // Verify focus event triggers bounded badge refresh (/api/late-alerts?page=1&pageSize=1)
    await page.waitForTimeout(450);
    const focusBadgePromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/late-alerts?page=1&pageSize=1') &&
        res.request().method() === 'GET',
    );
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    expect((await focusBadgePromise).status()).toBe(200);

    // Verify BFF CSRF 403, validation 400 & no-store headers as dispatcher
    const bffChecks = await page.evaluate(
      async ({ jobId, techUuid, exportDate }) => {
        const [csvRes, badCsvRes, badBulkRes] = await Promise.all([
          fetch(`/api/reports/daily-dispatch.csv?date=${exportDate}`),
          fetch('/api/reports/daily-dispatch.csv?date=2026-02-30'),
          fetch('/api/jobs/bulk-assign', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jobIds: [], technicianId: techUuid }),
          }),
        ]);
        return {
          csvStatus: csvRes.status,
          csvCacheControl: csvRes.headers.get('cache-control'),
          csvContentType: csvRes.headers.get('content-type'),
          badCsvStatus: badCsvRes.status,
          badBulkStatus: badBulkRes.status,
          hasTokenInStorage:
            Object.keys(localStorage).length + Object.keys(sessionStorage).length,
          jobId,
          techUuid,
        };
      },
      { jobId: bulkOverlapJobId, techUuid: arjunId, exportDate: futureExportDate },
    );
    expect(bffChecks.csvStatus).toBe(200);
    expect(bffChecks.csvCacheControl).toBe('no-store');
    expect(bffChecks.csvContentType).toMatch(/text\/csv/i);
    expect(bffChecks.badCsvStatus).toBe(400);
    expect(bffChecks.badBulkStatus).toBe(400);
    expect(bffChecks.hasTokenInStorage).toBe(0);

    // Sign out Dispatcher
    await page.getByRole('button', { name: /S5 Browser Dispatcher/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL('**/login');

    // Unauthenticated BFF CSV check -> 401 with no-store
    const unauthCsv = await page.request.get('/api/reports/daily-dispatch.csv');
    expect(unauthCsv.status()).toBe(401);
    expect(unauthCsv.headers()['cache-control']).toBe('no-store');

    // 5. Technician flow: private workspace, no Bulk Dispatch / Alerts nav, 403 on dispatcher endpoints
    await page.getByLabel('Email address').fill(arjunEmail);
    await page.getByLabel('Password', { exact: true }).fill(arjunPass);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await expect(
      page.getByRole('heading', { name: 'Field Workspace' }),
    ).toBeVisible();
    await expect(page.getByText('My Active Assigned Jobs')).toBeVisible();
    await expect(page.getByText('Delta Late Hospital')).toBeVisible();
    // Global KPIs, other tech workload, and global alerts must NOT appear
    await expect(page.getByText('Status Breakdown')).toHaveCount(0);
    await expect(page.getByText('Technician Workload')).toHaveCount(0);
    await expect(page.getByText('Priya Sharma')).toHaveCount(0);
    await expect(page.getByText('Omega Late Bakery')).toHaveCount(0);

    // Nav excludes Bulk Dispatch and Alerts
    await expect(
      nav.getByRole('link', { name: 'Bulk Dispatch' }),
    ).toHaveCount(0);
    await expect(nav.getByRole('link', { name: /Alerts/ })).toHaveCount(0);
    await expect(nav.getByTestId('alerts-nav-badge')).toHaveCount(0);

    // Redirects from dispatcher-only pages
    await page.goto('/alerts');
    await page.waitForURL('**/my-jobs');
    await page.goto('/bulk-dispatch');
    await page.waitForURL('**/my-jobs');

    // Direct requests to dispatcher BFF endpoints rejected with 403
    const techForbidden = await page.evaluate(
      async ({ jobId, techUuid }) => {
        const [dash, bulk, csv, alerts, dismiss] = await Promise.all([
          fetch('/api/dashboard/summary'),
          fetch('/api/jobs/bulk-assign', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jobIds: [jobId], technicianId: techUuid }),
          }),
          fetch('/api/reports/daily-dispatch.csv'),
          fetch('/api/late-alerts'),
          fetch(`/api/late-alerts/${jobId}/dismiss`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scheduleVersion: 1 }),
          }),
        ]);
        return {
          dash: dash.status,
          bulk: bulk.status,
          csv: csv.status,
          alerts: alerts.status,
          dismiss: dismiss.status,
        };
      },
      { jobId: lateJobTwoId, techUuid: arjunId },
    );
    expect(techForbidden).toEqual({
      dash: 403,
      bulk: 403,
      csv: 403,
      alerts: 403,
      dismiss: 403,
    });

    // Cross-origin CSRF rejection check (from external context / request fixture without matching Origin)
    const csrfBulkRes = await page.request.post('/api/jobs/bulk-assign', {
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      data: { jobIds: [bulkOverlapJobId], technicianId: arjunId },
    });
    expect(csrfBulkRes.status()).toBe(403);

    const csrfDismissRes = await page.request.post(
      `/api/late-alerts/${lateJobTwoId}/dismiss`,
      {
        headers: {
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        data: { scheduleVersion: 2 },
      },
    );
    expect(csrfDismissRes.status()).toBe(403);

    // Existing My Jobs & detail flow still works cleanly
    await nav.getByRole('link', { name: 'My Jobs', exact: true }).click();
    await page.waitForURL('**/my-jobs');
    await expect(page.getByText('Delta Late Hospital')).toBeVisible();
    await expect(page.getByText('Omega Late Bakery')).toHaveCount(0);
    await page.locator('tr', { hasText: 'Delta Late Hospital' }).getByRole('link', { name: 'View' }).click();
    await page.waitForURL(`**/jobs/${lateJobOneId}`);
    await expect(page.getByText('Emergency generator switch inspection')).toBeVisible();

    void completedJobId;
    void archivedJobId;
  });
});
