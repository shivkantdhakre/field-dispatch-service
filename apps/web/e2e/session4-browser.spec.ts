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
  };
  jobAssignment: {
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
    update: (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => Promise<{ id: string }>;
  };
  partUsage: {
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
  for (let i = 0; i < 40; i++) {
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

test.describe('Session 4 Browser Verification (Lifecycle, Parts, Notes & Timeline)', () => {
  let apiProc: ChildProcess | undefined;
  let webProc: ChildProcess | undefined;
  let prisma: PrismaClientLike | undefined;

  let dispatcherInspectJobId = '';
  let techWorkflowJobId = '';
  let otherTechJobId = '';
  let unassignRaceJobId = '';
  let conflictJobId = '';
  let archivedAssignedJobId = '';
  let highVolumeJobId = '';

  let dispatcherId = '';
  let arjunId = '';
  let unassignRaceAssignmentId = '';

  const dispEmail = 'disp.s4pw@dispatch.local';
  const dispPassword = 'PlaywrightS4Disp!123';
  const arjunEmail = 'arjun.s4pw@dispatch.local';
  const arjunPassword = 'PlaywrightS4Arjun!123';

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

    const [dispHash, arjunHash, priyaHash] = await Promise.all([
      argon2.hash(dispPassword, { type: argon2.argon2id }),
      argon2.hash(arjunPassword, { type: argon2.argon2id }),
      argon2.hash('PlaywrightS4Priya!123', { type: argon2.argon2id }),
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
    dispatcherId = disp.id;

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
        email: 'priya.s4pw@dispatch.local',
        passwordHash: priyaHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });

    // 1. Job for Dispatcher inspection (ON_SITE with part + 27 history events to test Load older pagination)
    const extraNotes = Array.from({ length: 22 }, (_, i) => ({
      eventSequence: 6 + i,
      actorId: disp.id,
      eventType: 'NOTE_ADDED',
      metadata: { note: `Historical check #${i + 1}` },
    }));

    const inspectJob = await prisma.job.create({
      data: {
        customerName: 'Apex Diagnostic Lab',
        siteAddress: '45 Residency Road, Bengaluru',
        workDescription: 'Replace air handler filter and check ductwork',
        priority: JobPriority.HIGH,
        scheduledStartAt: new Date('2026-12-22T09:00:00+05:30'),
        estimatedDurationMinutes: 60,
        status: JobStatus.ON_SITE,
        lastEventSequence: 27,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: priya.id,
            assignedById: disp.id,
          },
        },
        partUsages: {
          create: {
            partName: 'HEPA Filter Cartridge',
            quantity: '2.00',
            recordedById: priya.id,
          },
        },
        events: {
          create: [
            {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: { customerName: 'Apex Diagnostic Lab' },
            },
            {
              eventSequence: 2,
              actorId: disp.id,
              eventType: 'TECHNICIAN_ASSIGNED',
              previousStatus: JobStatus.UNASSIGNED,
              newStatus: JobStatus.ASSIGNED,
              metadata: { technicianName: 'Priya Sharma', statusChanged: true },
            },
            {
              eventSequence: 3,
              actorId: priya.id,
              eventType: 'STATUS_CHANGED',
              previousStatus: JobStatus.ASSIGNED,
              newStatus: JobStatus.EN_ROUTE,
              metadata: { previousStatus: 'ASSIGNED', newStatus: 'EN_ROUTE' },
            },
            {
              eventSequence: 4,
              actorId: priya.id,
              eventType: 'STATUS_CHANGED',
              previousStatus: JobStatus.EN_ROUTE,
              newStatus: JobStatus.ON_SITE,
              metadata: { previousStatus: 'EN_ROUTE', newStatus: 'ON_SITE' },
            },
            {
              eventSequence: 5,
              actorId: priya.id,
              eventType: 'PART_RECORDED',
              metadata: {
                partName: 'HEPA Filter Cartridge',
                quantity: '2.00',
              },
            },
            ...extraNotes,
          ],
        },
      },
    });
    dispatcherInspectJobId = inspectJob.id;

    // 2. Job for Arjun end-to-end technician lifecycle workflow (ASSIGNED)
    const techWorkflowJob = await prisma.job.create({
      data: {
        customerName: 'Greenfield Cold Storage',
        siteAddress: '12 Industrial Estate, Pune',
        workDescription: 'Diagnose chiller relay and verify coil temp',
        priority: JobPriority.URGENT,
        scheduledStartAt: new Date('2026-12-23T09:00:00+05:30'),
        estimatedDurationMinutes: 90,
        status: JobStatus.ASSIGNED,
        lastEventSequence: 2,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: arjun.id,
            assignedById: disp.id,
          },
        },
        events: {
          create: [
            {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: { customerName: 'Greenfield Cold Storage' },
            },
            {
              eventSequence: 2,
              actorId: disp.id,
              eventType: 'TECHNICIAN_ASSIGNED',
              previousStatus: JobStatus.UNASSIGNED,
              newStatus: JobStatus.ASSIGNED,
              metadata: { technicianName: 'Arjun Nair', statusChanged: true },
            },
          ],
        },
      },
    });
    techWorkflowJobId = techWorkflowJob.id;

    // 3. Another technician's job (for 404 concealment verification)
    const otherJob = await prisma.job.create({
      data: {
        customerName: 'Metro Optical Clinic',
        siteAddress: '90 Park Street, Kolkata',
        workDescription: 'Condenser fan check',
        priority: JobPriority.NORMAL,
        scheduledStartAt: new Date('2026-12-24T11:00:00+05:30'),
        estimatedDurationMinutes: 60,
        status: JobStatus.ASSIGNED,
        lastEventSequence: 2,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: priya.id,
            assignedById: disp.id,
          },
        },
        events: {
          create: [
            {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: {},
            },
            {
              eventSequence: 2,
              actorId: disp.id,
              eventType: 'TECHNICIAN_ASSIGNED',
              previousStatus: JobStatus.UNASSIGNED,
              newStatus: JobStatus.ASSIGNED,
              metadata: { technicianName: 'Priya Sharma' },
            },
          ],
        },
      },
    });
    otherTechJobId = otherJob.id;

    // 4. Job where Arjun will be unassigned mid-session
    const unassignJob = await prisma.job.create({
      data: {
        customerName: 'Sunrise Bakery',
        siteAddress: '5 MG Road',
        workDescription: 'Oven thermostat check',
        priority: JobPriority.NORMAL,
        scheduledStartAt: new Date('2026-12-25T10:00:00+05:30'),
        estimatedDurationMinutes: 45,
        status: JobStatus.ASSIGNED,
        lastEventSequence: 2,
        createdById: disp.id,
        events: {
          create: [
            {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: {},
            },
            {
              eventSequence: 2,
              actorId: disp.id,
              eventType: 'TECHNICIAN_ASSIGNED',
              previousStatus: JobStatus.UNASSIGNED,
              newStatus: JobStatus.ASSIGNED,
              metadata: { technicianName: 'Arjun Nair' },
            },
          ],
        },
      },
    });
    unassignRaceJobId = unassignJob.id;
    const unassignRow = await prisma.jobAssignment.create({
      data: {
        jobId: unassignJob.id,
        technicianId: arjun.id,
        assignedById: disp.id,
      },
    });
    unassignRaceAssignmentId = unassignRow.id;

    // 5. Job for 409 stale-updatedAt conflict & refresh flow
    const conflictJob = await prisma.job.create({
      data: {
        customerName: 'Horizon Dental Care',
        siteAddress: '77 Brigade Road',
        workDescription: 'Initial compressor check',
        priority: JobPriority.NORMAL,
        scheduledStartAt: new Date('2026-12-26T10:00:00+05:30'),
        estimatedDurationMinutes: 60,
        status: JobStatus.ASSIGNED,
        lastEventSequence: 2,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: arjun.id,
            assignedById: disp.id,
          },
        },
        events: {
          create: [
            {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: {},
            },
            {
              eventSequence: 2,
              actorId: disp.id,
              eventType: 'TECHNICIAN_ASSIGNED',
              previousStatus: JobStatus.UNASSIGNED,
              newStatus: JobStatus.ASSIGNED,
              metadata: { technicianName: 'Arjun Nair' },
            },
          ],
        },
      },
    });
    conflictJobId = conflictJob.id;

    // 6. Archived job assigned to Arjun (must expose NO mutation controls)
    const archivedJob = await prisma.job.create({
      data: {
        customerName: 'Old Archived Depot',
        siteAddress: '19 Depot Lane',
        workDescription: 'Cancelled maintenance visit',
        priority: JobPriority.LOW,
        scheduledStartAt: new Date('2026-12-27T10:00:00+05:30'),
        estimatedDurationMinutes: 60,
        status: JobStatus.ASSIGNED,
        archivedAt: new Date('2026-12-01T00:00:00Z'),
        lastEventSequence: 2,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: arjun.id,
            assignedById: disp.id,
          },
        },
        events: {
          create: [
            {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: {},
            },
            {
              eventSequence: 2,
              actorId: disp.id,
              eventType: 'JOB_ARCHIVED',
              metadata: { archivedAt: '2026-12-01T00:00:00.000Z' },
            },
          ],
        },
      },
    });
    archivedAssignedJobId = archivedJob.id;

    // 7. High-volume job with 105 parts and 105 notes for >100 pagination browser verification
    // Seed timestamps relative to now() so live Part 106 recorded during the test sorts as newest.
    const baseMs = Date.now() - 1_000_000;
    const hvParts = Array.from({ length: 105 }, (_, idx) => {
      const num = idx + 1;
      return {
        partName: `Part ${String(num).padStart(3, '0')}`,
        quantity: '1.00',
        recordedById: arjun.id,
        createdAt: new Date(baseMs + num * 1000),
      };
    });
    const hvNotes = Array.from({ length: 105 }, (_, idx) => {
      const num = idx + 1;
      return {
        eventSequence: 2 + num,
        actorId: arjun.id,
        eventType: 'NOTE_ADDED',
        metadata: { note: `Note ${String(num).padStart(3, '0')}` },
      };
    });

    const hvJob = await prisma.job.create({
      data: {
        customerName: 'High Volume Facility',
        siteAddress: '500 Pagination Blvd',
        workDescription: 'Long-running maintenance with >100 parts and notes',
        priority: JobPriority.NORMAL,
        scheduledStartAt: new Date('2026-12-28T10:00:00+05:30'),
        estimatedDurationMinutes: 120,
        status: JobStatus.ON_SITE,
        lastEventSequence: 107,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: arjun.id,
            assignedById: disp.id,
          },
        },
        partUsages: {
          create: hvParts,
        },
        events: {
          create: [
            {
              eventSequence: 1,
              actorId: disp.id,
              eventType: 'JOB_CREATED',
              newStatus: JobStatus.UNASSIGNED,
              metadata: { customerName: 'High Volume Facility' },
            },
            {
              eventSequence: 2,
              actorId: disp.id,
              eventType: 'TECHNICIAN_ASSIGNED',
              previousStatus: JobStatus.UNASSIGNED,
              newStatus: JobStatus.ASSIGNED,
              metadata: { technicianName: 'Arjun Nair', statusChanged: true },
            },
            ...hvNotes,
          ],
        },
      },
    });
    highVolumeJobId = hvJob.id;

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

  test('executes Session 4 dispatcher, technician lifecycle/parts/notes/timeline, conflict refresh, and authorization workflows', async ({
    page,
  }) => {
    // =========================================================================
    // 1. DISPATCHER WORKFLOW
    // =========================================================================
    await page.goto('/login');
    await page.getByLabel('Email address').fill(dispEmail);
    await page.getByLabel('Password', { exact: true }).fill(dispPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await page.goto(`/jobs/${dispatcherInspectJobId}`);
    await expect(page.getByText('Apex Diagnostic Lab')).toBeVisible();

    // Mark window property to verify zero full-page reloads during interactions
    await page.evaluate(() => {
      (window as unknown as { __s4NoReload?: boolean }).__s4NoReload = true;
    });

    // See lifecycle status, parts, and timeline
    const lifecycleSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Job Lifecycle' }),
    });
    await expect(lifecycleSection).toContainText('On Site');

    const partsSection = page.locator('section', {
      has: page.getByRole('heading', { name: /Parts Used/ }),
    });
    await expect(partsSection).toContainText('HEPA Filter Cartridge');
    await expect(partsSection).toContainText('2.00');

    const timelineSection = page.locator('section', {
      has: page.getByRole('heading', { name: /Immutable Timeline/ }),
    });
    await expect(timelineSection).toContainText('#27');
    await expect(timelineSection).toContainText('Historical check #22');
    // Load older events to reveal earliest events (#5..#1)
    await timelineSection
      .getByRole('button', { name: 'Load older events' })
      .click();
    await expect(timelineSection).toContainText('Technician arrived on site');
    await expect(timelineSection).toContainText('Part recorded');
    await expect(timelineSection).toContainText('#1');

    // Dispatcher CANNOT see technician lifecycle or parts mutation controls
    await expect(page.getByRole('button', { name: 'Start Travel' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark On Site' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Complete Job' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Record Part' })).toHaveCount(0);

    // Dispatcher adds an immutable note including HTML-like text to confirm safe escaping
    const dispatcherNoteText =
      'Confirm differential pressure <script>safe</script> reading with facility lead.';
    await page.getByLabel('Add Note').fill(dispatcherNoteText);
    await page.getByRole('button', { name: 'Add Note' }).click();

    const notesSection = page.locator('section', {
      has: page.getByRole('heading', { name: /Job Notes/ }),
    });
    await expect(notesSection).toContainText(dispatcherNoteText);
    await expect(notesSection).toContainText('Browser Dispatcher');
    await expect(notesSection.locator('script')).toHaveCount(0);
    await expect(timelineSection).toContainText('Note added');
    await expect(timelineSection).toContainText(dispatcherNoteText);

    expect(
      await page.evaluate(
        () => (window as unknown as { __s4NoReload?: boolean }).__s4NoReload,
      ),
    ).toBe(true);

    // Dispatcher sign out
    await page.getByRole('button', { name: /Browser Dispatcher/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL('**/login');

    // =========================================================================
    // 2. TECHNICIAN WORKFLOW (/my-jobs -> lifecycle -> parts rejection -> parts -> complete -> timeline)
    // =========================================================================
    await page.getByLabel('Email address').fill(arjunEmail);
    await page.getByLabel('Password', { exact: true }).fill(arjunPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    await nav.getByRole('link', { name: 'My Jobs', exact: true }).click();
    await page.waitForURL('**/my-jobs');

    const greenfieldRow = page.locator('tr', {
      hasText: 'Greenfield Cold Storage',
    });
    await expect(greenfieldRow).toBeVisible();
    await expect(greenfieldRow).toContainText('Assigned');
    await greenfieldRow.getByRole('link', { name: 'View' }).click();
    await page.waitForURL(`**/jobs/${techWorkflowJobId}`);

    await page.evaluate(() => {
      (window as unknown as { __s4NoReload?: boolean }).__s4NoReload = true;
    });

    // Step 1: Start Travel (ASSIGNED -> EN_ROUTE)
    await page.getByRole('button', { name: 'Start Travel' }).click();
    await expect(lifecycleSection).toContainText('En Route');
    await expect(timelineSection).toContainText('Technician started travel');

    // Step 2: Mark On Site (EN_ROUTE -> ON_SITE)
    await page.getByRole('button', { name: 'Mark On Site' }).click();
    await expect(lifecycleSection).toContainText('On Site');
    await expect(timelineSection).toContainText('Technician arrived on site');

    // Step 3: Attempt completion WITHOUT parts -> verify clear 409 rejection
    await page.getByRole('button', { name: 'Complete Job' }).click();
    await page
      .getByLabel('Completion Note')
      .fill('Trying completion without recording parts');
    const rejectedCompletePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/jobs/${techWorkflowJobId}/status`) &&
        res.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Confirm Completion' }).click();
    expect((await rejectedCompletePromise).status()).toBe(409);

    await expect(lifecycleSection.getByRole('alert')).toContainText(
      'At least one part used must be recorded before completing a job',
    );
    await expect(lifecycleSection).toContainText('On Site');

    // Step 4: Record two parts (decimal-safe)
    await page.getByLabel('Part Name').fill('Compressor Relay');
    await page.getByLabel('Quantity').fill('2');
    await page.getByRole('button', { name: 'Record Part' }).click();
    await expect(partsSection).toContainText('Compressor Relay');
    await expect(partsSection).toContainText('2.00');

    await page.getByLabel('Part Name').fill('Thermal Paste');
    await page.getByLabel('Quantity').fill('0.50');
    await page.getByRole('button', { name: 'Record Part' }).click();
    await expect(partsSection).toContainText('Thermal Paste');
    await expect(partsSection).toContainText('0.50');
    await expect(timelineSection).toContainText('Thermal Paste — Qty 0.50');

    // Technician adds a note
    await page.getByLabel('Add Note').fill('Verified amp draw on compressor.');
    await page.getByRole('button', { name: 'Add Note' }).click();
    await expect(notesSection).toContainText(
      'Verified amp draw on compressor.',
    );

    // Step 5: Complete job cleanly with completion note
    await page
      .getByLabel('Completion Note')
      .fill('Replaced compressor relay and applied thermal paste.');
    const completePromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/jobs/${techWorkflowJobId}/status`) &&
        res.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Confirm Completion' }).click();
    expect((await completePromise).status()).toBe(200);

    await expect(lifecycleSection).toContainText('Job Completed');
    await expect(lifecycleSection).toContainText(
      'Replaced compressor relay and applied thermal paste.',
    );
    await expect(timelineSection).toContainText('Job completed');

    // Verify zero full-page reloads occurred across the entire technician execution
    expect(
      await page.evaluate(
        () => (window as unknown as { __s4NoReload?: boolean }).__s4NoReload,
      ),
    ).toBe(true);

    // Verify completed job exposes NO further lifecycle or parts recording controls
    await expect(page.getByRole('button', { name: 'Start Travel' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark On Site' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Complete Job' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Record Part' })).toHaveCount(0);

    // =========================================================================
    // 3. STALE expectedUpdatedAt 409 CONFLICT & REFRESH WORKFLOW IN UI
    // =========================================================================
    await page.goto(`/jobs/${conflictJobId}`);
    await expect(page.getByText('Horizon Dental Care')).toBeVisible();

    // Concurrently bump updatedAt directly in DB (simulating another user mutation)
    await prisma!.$executeRawUnsafe(
      `UPDATE "jobs" SET "work_description" = 'Updated remotely by dispatcher', "updated_at" = "updated_at" + INTERVAL '5 seconds' WHERE "id" = '${conflictJobId}'::uuid`,
    );

    const conflictStatusPromise = page.waitForResponse(
      (res) =>
        res.url().includes(`/api/jobs/${conflictJobId}/status`) &&
        res.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Start Travel' }).click();
    expect((await conflictStatusPromise).status()).toBe(409);

    const conflictAlert = lifecycleSection.getByRole('alert');
    await expect(conflictAlert).toContainText('Lifecycle Update Rejected');
    await conflictAlert.getByRole('button', { name: 'Refresh job' }).click();
    await expect(page.getByText('Updated remotely by dispatcher')).toBeVisible();

    // After refresh, Start Travel succeeds cleanly
    await page.getByRole('button', { name: 'Start Travel' }).click();
    await expect(lifecycleSection).toContainText('En Route');

    // =========================================================================
    // 4. AUTHORIZATION & POST-UNASSIGNMENT ISOLATION
    // =========================================================================
    // Archived assigned job exposes no prohibited controls (no lifecycle, parts, or note form)
    await page.goto(`/jobs/${archivedAssignedJobId}`);
    await expect(page.getByText('Old Archived Depot')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Travel' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Record Part' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add Note' })).toHaveCount(0);

    // Cannot view another technician's job (404 concealment)
    await page.goto(`/jobs/${otherTechJobId}`);
    await expect(page.getByText('Job Unavailable')).toBeVisible();

    // Unassign Arjun from unassignRaceJobId, then confirm immediate BFF 404 concealment and dispatcher 403 rejection
    await prisma!.jobAssignment.update({
      where: { id: unassignRaceAssignmentId },
      data: {
        unassignedById: dispatcherId,
        unassignedAt: new Date(),
      },
    });

    const authChecks = await page.evaluate(
      async ({ unassignedJobId, otherJobId, techId }) => {
        const assignRes = await fetch(`/api/jobs/${unassignedJobId}/assignments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ technicianId: techId }),
        });
        const partRes = await fetch(`/api/jobs/${unassignedJobId}/parts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ partName: 'Relay', quantity: '1' }),
        });
        const statusRes = await fetch(`/api/jobs/${unassignedJobId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'EN_ROUTE',
            expectedUpdatedAt: new Date().toISOString(),
          }),
        });
        const eventsRes = await fetch(`/api/jobs/${otherJobId}/events`);
        return {
          assignStatus: assignRes.status,
          partStatus: partRes.status,
          statusStatus: statusRes.status,
          eventsStatus: eventsRes.status,
        };
      },
      {
        unassignedJobId: unassignRaceJobId,
        otherJobId: otherTechJobId,
        techId: arjunId,
      },
    );

    expect(authChecks).toEqual({
      assignStatus: 403,
      partStatus: 404,
      statusStatus: 404,
      eventsStatus: 404,
    });

    // Verify BFF cross-origin CSRF rejection (403) and unsupported HTTP method rejection (405)
    const [csrfStatusRes, csrfPartsRes, csrfNotesRes, badMethodNotesRes] =
      await Promise.all([
        fetch(`http://localhost:3100/api/jobs/${techWorkflowJobId}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
          },
          body: JSON.stringify({
            status: 'EN_ROUTE',
            expectedUpdatedAt: new Date().toISOString(),
          }),
        }),
        fetch(`http://localhost:3100/api/jobs/${techWorkflowJobId}/parts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
          },
          body: JSON.stringify({ partName: 'Relay', quantity: '1' }),
        }),
        fetch(`http://localhost:3100/api/jobs/${techWorkflowJobId}/notes`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
          },
          body: JSON.stringify({ note: 'CSRF attempt' }),
        }),
        fetch(`http://localhost:3100/api/jobs/${techWorkflowJobId}/notes`, {
          method: 'GET',
        }),
      ]);

    expect(csrfStatusRes.status).toBe(403);
    expect(csrfPartsRes.status).toBe(403);
    expect(csrfNotesRes.status).toBe(403);
    expect(badMethodNotesRes.status).toBe(405);
  });

  test('paginates more than 100 parts and 100 notes with retry recovery and reset on new entry without reload', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel('Email address').fill(arjunEmail);
    await page.getByLabel('Password', { exact: true }).fill(arjunPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await page.goto(`/jobs/${highVolumeJobId}`);
    await expect(page.getByText('High Volume Facility')).toBeVisible();

    await page.evaluate(() => {
      (window as unknown as { __s4PagNoReload?: boolean }).__s4PagNoReload = true;
    });

    const partsSection = page.locator('section', {
      has: page.getByRole('heading', { name: /Parts Used/ }),
    });
    const notesSection = page.locator('section', {
      has: page.getByRole('heading', { name: /Job Notes/ }),
    });

    // Initial page 1 shows latest 25 of 105 for both parts and notes
    await expect(partsSection).toContainText('Parts Used (105)');
    await expect(partsSection).toContainText('Showing 25 of 105');
    await expect(partsSection).toContainText('Part 105');
    await expect(partsSection.getByText('Part 001', { exact: true })).toHaveCount(0);

    await expect(notesSection).toContainText('Job Notes (105)');
    await expect(notesSection).toContainText('Showing 25 of 105');
    await expect(notesSection).toContainText('Note 105');
    await expect(notesSection.getByText('Note 001', { exact: true })).toHaveCount(0);

    // Simulate transient error on Load older parts page 2, then recover via Retry
    let failPartsPage2Once = true;
    await page.route(`**/api/jobs/${highVolumeJobId}/parts?page=2*`, async (route) => {
      if (failPartsPage2Once) {
        failPartsPage2Once = false;
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Transient parts page 2 error' }),
        });
        return;
      }
      await route.continue();
    });

    await partsSection.getByRole('button', { name: 'Load older parts' }).click();
    await expect(partsSection.getByRole('alert')).toContainText(
      'Transient parts page 2 error',
    );
    await partsSection.getByRole('button', { name: 'Retry' }).click();
    await expect(partsSection).toContainText('Showing 50 of 105');

    // Load remaining 3 pages (75 -> 100 -> 105)
    for (const expectedShown of [75, 100, 105]) {
      await partsSection.getByRole('button', { name: 'Load older parts' }).click();
      await expect(partsSection).toContainText(`Showing ${expectedShown} of 105`);
    }
    await expect(
      partsSection.getByRole('button', { name: 'Load older parts' }),
    ).toHaveCount(0);

    const partNames = await partsSection
      .locator('tbody tr td:first-child')
      .allTextContents();
    expect(partNames).toHaveLength(105);
    expect(new Set(partNames).size).toBe(105);
    expect(partNames[0]).toBe('Part 001');
    expect(partNames[104]).toBe('Part 105');

    // Simulate transient error on Load older notes page 2, then recover via Retry
    let failNotesPage2Once = true;
    await page.route(
      `**/api/jobs/${highVolumeJobId}/events?eventType=NOTE_ADDED&page=2*`,
      async (route) => {
        if (failNotesPage2Once) {
          failNotesPage2Once = false;
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ message: 'Transient notes page 2 error' }),
          });
          return;
        }
        await route.continue();
      },
    );

    await notesSection.getByRole('button', { name: 'Load older notes' }).click();
    await expect(notesSection.getByRole('alert')).toContainText(
      'Transient notes page 2 error',
    );
    await notesSection.getByRole('button', { name: 'Retry' }).click();
    await expect(notesSection).toContainText('Showing 50 of 105');

    for (const expectedShown of [75, 100, 105]) {
      await notesSection.getByRole('button', { name: 'Load older notes' }).click();
      await expect(notesSection).toContainText(`Showing ${expectedShown} of 105`);
    }
    await expect(
      notesSection.getByRole('button', { name: 'Load older notes' }),
    ).toHaveCount(0);

    const noteTexts = await notesSection
      .locator('article p')
      .allTextContents();
    expect(noteTexts).toHaveLength(105);
    expect(new Set(noteTexts).size).toBe(105);
    expect(noteTexts[0]).toBe('Note 001');
    expect(noteTexts[104]).toBe('Note 105');

    // Adding a new part resets pagination to page 1 (25 of 106) and shows Part 106 immediately
    await partsSection.getByLabel('Part Name').fill('Part 106');
    await partsSection.getByLabel('Quantity').fill('3.50');
    await partsSection.getByRole('button', { name: 'Record Part' }).click();
    await expect(partsSection).toContainText('Parts Used (106)');
    await expect(partsSection).toContainText('Showing 25 of 106');
    await expect(partsSection).toContainText('Part 106');
    await expect(
      partsSection.getByRole('button', { name: 'Load older parts' }),
    ).toBeVisible();

    // Adding a new note resets pagination to page 1 (25 of 106) and shows Note 106 immediately
    await notesSection.getByLabel('Add Note').fill('Note 106');
    await notesSection.getByRole('button', { name: 'Add Note' }).click();
    await expect(notesSection).toContainText('Job Notes (106)');
    await expect(notesSection).toContainText('Showing 25 of 106');
    await expect(notesSection).toContainText('Note 106');
    await expect(
      notesSection.getByRole('button', { name: 'Load older notes' }),
    ).toBeVisible();

    expect(
      await page.evaluate(
        () => (window as unknown as { __s4PagNoReload?: boolean }).__s4PagNoReload,
      ),
    ).toBe(true);
  });
});
