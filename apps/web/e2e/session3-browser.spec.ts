import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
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
  user: { create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }> };
  job: { create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }> };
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

async function waitForHttp(url: string, label: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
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

test.describe('Session 3.1 Browser Verification (Real API + Next.js + PostgreSQL)', () => {
  let apiProc: ChildProcess | undefined;
  let webProc: ChildProcess | undefined;
  let prisma: PrismaClientLike | undefined;

  let sharmaJobId = '';
  let vermaJobId = '';
  let completedJobId = '';
  let archivedJobId = '';

  const dispEmail = 'disp.pw@dispatch.local';
  const dispPassword = 'PlaywrightDisp!123';
  const arjunEmail = 'arjun.pw@dispatch.local';
  const arjunPassword = 'PlaywrightArjun!123';
  const rohanEmail = 'rohan.pw@dispatch.local';
  const rohanPassword = 'PlaywrightRohan!123';

  test.beforeAll(async () => {
    loadRootEnvIfMissing();
    const testDbUrl = assertSafeLocalTestDbUrl();

    const apiDistEntry = path.join(repoRoot, 'apps/api/dist/main.js');
    if (!fs.existsSync(apiDistEntry)) {
      throw new Error(
        'Missing apps/api/dist/main.js; run `pnpm build` before running browser E2E tests.',
      );
    }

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

    const [dispHash, arjunHash, priyaHash, rohanHash, inactiveHash] =
      await Promise.all([
        argon2.hash(dispPassword, { type: argon2.argon2id }),
        argon2.hash(arjunPassword, { type: argon2.argon2id }),
        argon2.hash('PlaywrightPriya!123', { type: argon2.argon2id }),
        argon2.hash(rohanPassword, { type: argon2.argon2id }),
        argon2.hash('PlaywrightInactive!123', { type: argon2.argon2id }),
      ]);

    const disp = await prisma.user.create({
      data: {
        name: 'Browser Dispatcher',
        email: dispEmail,
        passwordHash: dispHash,
        role: UserRole.DISPATCHER,
        isActive: true,
      },
    });
    await prisma.user.create({
      data: {
        name: 'Arjun Nair',
        email: arjunEmail,
        passwordHash: arjunHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    await prisma.user.create({
      data: {
        name: 'Priya Sharma',
        email: 'priya.pw@dispatch.local',
        passwordHash: priyaHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    await prisma.user.create({
      data: {
        name: 'Rohan Das',
        email: rohanEmail,
        passwordHash: rohanHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    await prisma.user.create({
      data: {
        name: 'Deactivated Tech',
        email: 'inactive.pw@dispatch.local',
        passwordHash: inactiveHash,
        role: UserRole.TECHNICIAN,
        isActive: false,
      },
    });

    const sharmaJob = await prisma.job.create({
      data: {
        customerName: 'Sharma HVAC Clinic',
        siteAddress: '14 MG Road, Bengaluru',
        workDescription: 'Compressor coil inspection',
        priority: JobPriority.HIGH,
        scheduledStartAt: new Date('2026-12-22T09:00:00+05:30'),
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
    sharmaJobId = sharmaJob.id;

    const vermaJob = await prisma.job.create({
      data: {
        customerName: 'Verma Plumbing Hub',
        siteAddress: '88 Park Street, Kolkata',
        workDescription: 'Main line pressure valve fix',
        priority: JobPriority.URGENT,
        scheduledStartAt: new Date('2026-12-22T09:30:00+05:30'),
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
    vermaJobId = vermaJob.id;

    const completedJob = await prisma.job.create({
      data: {
        customerName: 'Completed Repair Co',
        siteAddress: '10 Done Avenue',
        workDescription: 'Completed thermostat replacement',
        priority: JobPriority.LOW,
        scheduledStartAt: new Date('2026-12-21T08:00:00+05:30'),
        estimatedDurationMinutes: 45,
        status: JobStatus.COMPLETED,
        completionNote: 'Completed cleanly',
        completedAt: new Date('2026-12-21T08:45:00+05:30'),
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

    const archivedJob = await prisma.job.create({
      data: {
        customerName: 'Archived Storage Ltd',
        siteAddress: '22 Archive Lane',
        workDescription: 'Archived fixture job',
        priority: JobPriority.NORMAL,
        scheduledStartAt: new Date('2026-12-23T11:00:00+05:30'),
        estimatedDurationMinutes: 60,
        status: JobStatus.UNASSIGNED,
        archivedAt: new Date('2026-12-01T00:00:00Z'),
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
    if (webProc) {
      webProc.kill();
    }
    if (apiProc) {
      apiProc.kill();
    }
    if (prisma) {
      await prisma
        .$executeRawUnsafe(
          `TRUNCATE TABLE "login_rate_limits", "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs", "users" RESTART IDENTITY CASCADE`,
        )
        .catch(() => {});
      await prisma.$disconnect();
    }
  });

  test('executes dispatcher assignment/conflict/refresh flows and technician My Jobs isolation', async ({
    page,
  }) => {
    // 1. Dispatcher login
    await page.goto('/login');
    await page.getByLabel('Email address').fill(dispEmail);
    await page.getByLabel('Password', { exact: true }).fill(dispPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    const nav = page.getByRole('navigation', { name: 'Primary navigation' });

    // 2. Technician directory shows "Account Status" (NOT "Availability Status") and active accounts only
    await nav.getByRole('link', { name: 'Technicians', exact: true }).click();
    await page.waitForURL('**/technicians');
    await expect(
      page.getByRole('columnheader', { name: 'Account Status' }),
    ).toBeVisible();
    await expect(page.getByText('Availability Status')).toHaveCount(0);
    await expect(page.getByText('Arjun Nair')).toBeVisible();
    await expect(page.getByText('Priya Sharma')).toBeVisible();
    await expect(page.getByText('Deactivated Tech')).toHaveCount(0);

    // 3. Navigate to /jobs and open Sharma HVAC Clinic detail page
    await nav.getByRole('link', { name: 'All Jobs', exact: true }).click();
    await page.waitForURL('**/jobs');
    await expect(page.getByText('Sharma HVAC Clinic')).toBeVisible();

    const sharmaRow = page.locator('tr', { hasText: 'Sharma HVAC Clinic' });
    await sharmaRow.getByRole('link', { name: 'View' }).click();
    await page.waitForURL(`**/jobs/${sharmaJobId}`);

    // 4-6. Open Manage modal, verify active techs load, assign Arjun Nair without page reload
    await page.getByRole('button', { name: 'Manage' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    const assignSelect = modal.getByLabel('Select technician to assign');
    await expect(
      assignSelect.locator('option', { hasText: 'Arjun Nair' }),
    ).toBeAttached();
    await expect(
      assignSelect.locator('option', { hasText: 'Deactivated Tech' }),
    ).toHaveCount(0);

    const arjunValue = await assignSelect
      .locator('option', { hasText: 'Arjun Nair' })
      .getAttribute('value');
    expect(arjunValue).toBeTruthy();
    await assignSelect.selectOption(arjunValue!);
    await modal.getByRole('button', { name: 'Assign Technician' }).click();

    await expect(modal.getByText('Technician assigned successfully.')).toBeVisible();
    await expect(modal.getByText('Assigned', { exact: true })).toBeVisible();
    await expect(modal.locator('li', { hasText: 'Arjun Nair' })).toBeVisible();
    await expect(page.getByText('Assigned Technicians (1)').first()).toBeVisible();

    // 7-8. Replace Arjun Nair atomically with Priya Sharma via PATCH
    await modal.getByRole('button', { name: 'Replace' }).click();
    const replaceSelect = modal.getByLabel('Replacement technician for Arjun Nair');
    const priyaValue = await replaceSelect
      .locator('option', { hasText: 'Priya Sharma' })
      .getAttribute('value');
    expect(priyaValue).toBeTruthy();
    await replaceSelect.selectOption(priyaValue!);

    const patchPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/jobs/${sharmaJobId}/assignments/`) &&
        res.request().method() === 'PATCH',
    );
    await modal.getByRole('button', { name: 'Confirm Replace' }).click();
    const patchRes = await patchPromise;
    expect(patchRes.status()).toBe(200);

    await expect(modal.getByText('Technician reassigned atomically.')).toBeVisible();
    await expect(modal.locator('li', { hasText: 'Priya Sharma' })).toBeVisible();
    await expect(modal.locator('li', { hasText: 'Arjun Nair' })).toHaveCount(0);

    // 9-10. Remove Priya Sharma and confirm status reverts to Unassigned
    await modal.getByRole('button', { name: 'Remove' }).click();
    await modal.getByRole('button', { name: 'Confirm Remove' }).click();
    await expect(modal.getByText('Technician unassigned successfully.')).toBeVisible();
    await expect(
      modal.getByText('No technicians currently assigned. Job status is Unassigned.'),
    ).toBeVisible();

    // Re-assign Arjun Nair so he occupies 09:00-10:00 for the conflict test
    await assignSelect.selectOption(arjunValue!);
    await modal.getByRole('button', { name: 'Assign Technician' }).click();
    await expect(modal.getByText('Technician assigned successfully.')).toBeVisible();
    await modal.getByRole('button', { name: 'Close' }).click();

    // Verify completed and archived jobs do NOT expose assignment controls
    await page.goto(`/jobs/${completedJobId}`);
    await expect(page.getByText('Completed Repair Co')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Manage' })).toHaveCount(0);

    await page.goto(`/jobs/${archivedJobId}`);
    await expect(page.getByText('Archived Storage Ltd')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Manage' })).toHaveCount(0);

    // Section 6.3 — Conflict UI scenario against real 409 response
    await page.goto('/jobs');
    await page.getByLabel('Include archived').check();
    const completedListRow = page.locator('tr', { hasText: 'Completed Repair Co' });
    const archivedListRow = page.locator('tr', { hasText: 'Archived Storage Ltd' });
    await expect(completedListRow).toBeVisible();
    await expect(archivedListRow).toBeVisible();
    await expect(completedListRow.getByRole('button', { name: 'Assign' })).toHaveCount(0);
    await expect(archivedListRow.getByRole('button', { name: 'Assign' })).toHaveCount(0);

    const vermaRow = page.locator('tr', { hasText: 'Verma Plumbing Hub' });
    await vermaRow.getByRole('button', { name: 'Assign' }).click();
    const conflictModal = page.getByRole('dialog');
    const vermaSelect = conflictModal.getByLabel('Select technician to assign');
    await vermaSelect.selectOption(arjunValue!);

    const conflictResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/jobs/${vermaJobId}/assignments`) &&
        res.request().method() === 'POST',
    );
    await conflictModal.getByRole('button', { name: 'Assign Technician' }).click();
    const conflictResponse = await conflictResponsePromise;
    expect(conflictResponse.status()).toBe(409);

    const alert = conflictModal.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert.getByText('Scheduling Conflict')).toBeVisible();
    await expect(alert).toContainText('Arjun Nair');
    await expect(alert).toContainText('Sharma HVAC Clinic');

    // Refresh action reloads latest job state cleanly
    const refreshPromise = page.waitForResponse(
      (res) =>
        res.url().endsWith(`/api/jobs/${vermaJobId}`) &&
        res.request().method() === 'GET',
    );
    await alert.getByRole('button', { name: 'Refresh job' }).click();
    expect((await refreshPromise).status()).toBe(200);
    await expect(conflictModal.getByRole('alert')).toHaveCount(0);
    await expect(
      conflictModal.getByText(
        'No technicians currently assigned. Job status is Unassigned.',
      ),
    ).toBeVisible();

    // Re-trigger conflict and click conflicting job link to verify navigation
    await vermaSelect.selectOption(arjunValue!);
    await conflictModal.getByRole('button', { name: 'Assign Technician' }).click();
    await expect(conflictModal.getByRole('alert')).toContainText(
      'Sharma HVAC Clinic',
    );
    await conflictModal
      .getByRole('alert')
      .getByRole('link', { name: /Sharma HVAC Clinic/ })
      .click();
    await page.waitForURL(`**/jobs/${sharmaJobId}`);
    await expect(page.locator('li', { hasText: 'Arjun Nair' })).toBeVisible();

    // Sign out as Dispatcher
    await page.getByRole('button', { name: /Browser Dispatcher/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL('**/login');

    // Section 6.4 — Technician browser scenarios (Arjun with 1 assigned job)
    await page.getByLabel('Email address').fill(arjunEmail);
    await page.getByLabel('Password', { exact: true }).fill(arjunPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await nav.getByRole('link', { name: 'My Jobs', exact: true }).click();
    await page.waitForURL('**/my-jobs');
    await expect(page.getByText('Sharma HVAC Clinic')).toBeVisible();
    await expect(page.getByText('Arjun Nair (You)')).toBeVisible();
    await expect(page.getByText('Verma Plumbing Hub')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Create Job' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Assign' })).toHaveCount(0);

    // Technician detail view is strictly read-only
    await page.getByRole('link', { name: 'View' }).click();
    await page.waitForURL(`**/jobs/${sharmaJobId}`);
    await expect(page.getByRole('button', { name: 'Manage' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Edit Job' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Archive Job' })).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: /Back to My Jobs/ }),
    ).toBeVisible();

    // Direct navigation restrictions and 404 concealment
    await page.goto('/jobs');
    await page.waitForURL('**/my-jobs');
    await page.goto('/technicians');
    await page.waitForURL('**/my-jobs');

    await page.goto(`/jobs/${vermaJobId}`);
    await expect(page.getByText('Job Unavailable')).toBeVisible();

    // API calls from technician browser context enforce 403
    const apiStatuses = await page.evaluate(
      async ({ jobId, techUuid }) => {
        const techsRes = await fetch('/api/technicians');
        const assignRes = await fetch(`/api/jobs/${jobId}/assignments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ technicianId: techUuid }),
        });
        return { techsStatus: techsRes.status, assignStatus: assignRes.status };
      },
      { jobId: sharmaJobId, techUuid: arjunValue! },
    );
    expect(apiStatuses).toEqual({ techsStatus: 403, assignStatus: 403 });

    // Sign out Arjun and verify empty state for Rohan (0 assigned jobs)
    await page.getByRole('button', { name: /Arjun Nair/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL('**/login');

    await page.getByLabel('Email address').fill(rohanEmail);
    await page.getByLabel('Password', { exact: true }).fill(rohanPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await nav.getByRole('link', { name: 'My Jobs', exact: true }).click();
    await page.waitForURL('**/my-jobs');
    await expect(page.getByText('No assigned jobs')).toBeVisible();
    await expect(
      page.getByText('You do not have any active jobs assigned right now.'),
    ).toBeVisible();
  });
});
