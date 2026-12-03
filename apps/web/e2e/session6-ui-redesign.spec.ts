import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { expect, Page, test } from '@playwright/test';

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

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '390x844', width: 390, height: 844 },
] as const;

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

async function assertNoHorizontalOverflow(page: Page, routeLabel: string) {
  const overflow = await page.evaluate(() => {
    return Math.max(
      0,
      document.documentElement.scrollWidth - window.innerWidth,
    );
  });
  expect(
    overflow,
    `Expected zero horizontal overflow on ${routeLabel}`,
  ).toBeLessThanOrEqual(1);
}

test.describe('Session 6 UI Redesign Responsive, A11y & Polish Verification', () => {
  let apiProc: ChildProcess | undefined;
  let webProc: ChildProcess | undefined;
  let prisma: PrismaClientLike | undefined;

  let activeJobId = '';
  let hiddenJobId = '';

  const dispEmail = 'disp.s6pw@dispatch.local';
  const dispPass = 'PlaywrightS6Disp!123';
  const arjunEmail = 'arjun.s6pw@dispatch.local';
  const arjunPass = 'PlaywrightS6Arjun!123';
  const vikramEmail = 'vikram.s6pw@dispatch.local';
  const vikramPass = 'PlaywrightS6Vikram!123';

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

    const [dispHash, arjunHash, vikramHash] = await Promise.all([
      argon2.hash(dispPass, { type: argon2.argon2id }),
      argon2.hash(arjunPass, { type: argon2.argon2id }),
      argon2.hash(vikramPass, { type: argon2.argon2id }),
    ]);

    const disp = await prisma.user.create({
      data: {
        name: 'Meera Deshmukh',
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
    await prisma.user.create({
      data: {
        name: 'Vikram Patel',
        email: vikramEmail,
        passwordHash: vikramHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });

    const now = Date.now();
    const activeJob = await prisma.job.create({
      data: {
        customerName: 'Apex Multi-Specialty Diagnostic & Critical Care Wing',
        siteAddress: '450 Residency Road, Level 4 Penthouse, Bengaluru 560025',
        workDescription: 'Chiller isolation valve replacement and calibration.',
        priority: JobPriority.URGENT,
        scheduledStartAt: new Date(now - 90 * 60_000),
        estimatedDurationMinutes: 60,
        status: JobStatus.ON_SITE,
        scheduleVersion: 1,
        lastEventSequence: 3,
        createdById: disp.id,
        assignments: {
          create: {
            technicianId: arjun.id,
            assignedById: disp.id,
          },
        },
        partUsages: {
          create: {
            partName: 'Brass Isolation Valve 3/4"',
            quantity: '1.00',
            recordedById: arjun.id,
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
              metadata: { technicianId: arjun.id, technicianName: 'Arjun Nair' },
            },
            {
              eventSequence: 3,
              actorId: disp.id,
              eventType: 'NOTE_ADDED',
              metadata: {
                note: 'Facilities supervisor requested B2 panel check.',
              },
            },
          ],
        },
      },
    });
    activeJobId = activeJob.id;

    const hiddenJob = await prisma.job.create({
      data: {
        customerName: 'Koramangala Precision Labs',
        siteAddress: '88 80 Feet Road, Koramangala, Bengaluru',
        workDescription: 'Scheduled compressor alignment check.',
        priority: JobPriority.NORMAL,
        scheduledStartAt: new Date(now + 24 * 60 * 60_000),
        estimatedDurationMinutes: 45,
        status: JobStatus.UNASSIGNED,
        scheduleVersion: 1,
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
    hiddenJobId = hiddenJob.id;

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

  test('verifies redesigned visual assets, zero overflow across 5 viewports, drawer & archive dialogs, and reduced-motion accessibility', async ({
    page,
  }) => {
    test.setTimeout(90_000);

    const pageErrors: string[] = [];
    const runtimeConsoleErrors: string[] = [];
    let expectHttpError = false;
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !expectHttpError) {
        runtimeConsoleErrors.push(msg.text());
      }
    });

    // 0. Production build conceals /dev/break-ui cleanly with 404
    expectHttpError = true;
    const devResp = await page.goto('/dev/break-ui');
    expect(devResp?.status()).toBe(404);
    expectHttpError = false;

    // 1. Landing hero composition across laptop, scaled-DPI, tablet & mobile viewports
    const heroViewports = [
      { name: '1440x900', width: 1440, height: 900, checkFold: true },
      { name: '1366x768', width: 1366, height: 768, checkFold: true },
      { name: '1440x750', width: 1440, height: 750, checkFold: true },
      { name: '1152x648-125pct', width: 1152, height: 648, checkFold: true },
      { name: '960x580-150pct', width: 960, height: 580, checkFold: true },
      { name: '768x1024-tablet', width: 768, height: 1024, checkFold: true },
      { name: '390x844-mobile', width: 390, height: 844, checkFold: false },
    ] as const;

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: /Field dispatch/i }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1300);

    const landingImgs = page.locator('main img');
    const imgCount = await landingImgs.count();
    expect(imgCount).toBeGreaterThanOrEqual(15);
    for (let i = 0; i < imgCount; i += 1) {
      const img = landingImgs.nth(i);
      const loaded = await img.evaluate((el) => {
        const node = el as HTMLImageElement;
        return node.complete && node.naturalWidth > 0;
      });
      expect(loaded, `Expected landing image #${i} to finish loading`).toBe(true);
    }

    await expect(page.locator('a[href="/login"]')).toHaveCount(1);

    for (const hvp of heroViewports) {
      await page.setViewportSize({ width: hvp.width, height: hvp.height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `/ @ ${hvp.name}`);

      const layoutMetrics = await page.evaluate(() => {
        const h1 = document.querySelector('[data-hero-headline]');
        const search = document.querySelector('[data-hero-search]');
        const servicesHeading = document.querySelector('#services h2');
        const h1Opacity = h1 ? Number(getComputedStyle(h1).opacity) : 0;
        const searchRect = search ? search.getBoundingClientRect() : null;
        const servicesTop = servicesHeading
          ? servicesHeading.getBoundingClientRect().top
          : 0;
        return {
          h1Opacity,
          searchBottom: searchRect ? Math.round(searchRect.bottom) : 0,
          servicesTop: Math.round(servicesTop),
          innerHeight: window.innerHeight,
        };
      });
      expect(layoutMetrics.h1Opacity).toBe(1);
      expect(layoutMetrics.searchBottom).toBeLessThan(layoutMetrics.innerHeight);
      if (hvp.checkFold) {
        expect(
          layoutMetrics.servicesTop,
          `Expected #services heading below initial fold at ${hvp.name}`,
        ).toBeGreaterThanOrEqual(layoutMetrics.innerHeight);
      }
    }

    // Sticky landing navbar + scroll reveal + mobile dropdown checks
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 920));
    await page.waitForTimeout(700);
    await expect(page.locator('header[data-hero-nav]')).toHaveAttribute(
      'data-scrolled',
      'true',
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    await expect(
      page.getByText('409 Conflict blocked before double-booking.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Priya (Open)' }).click();
    await expect(
      page.getByText('Schedule verified · v4 synced.'),
    ).toBeVisible();

    await page
      .getByLabel('Filter service discipline')
      .selectOption('electrical');
    await expect(page.getByText('Highlighting: Electrical Panels')).toBeVisible();
    await page.getByRole('button', { name: 'View all disciplines' }).click();
    await expect(page.getByText('Highlighting:')).toHaveCount(0);
    await page.getByRole('button', { name: 'HVAC Repair' }).click();
    await expect(page.getByText('Highlighting: HVAC & Climate')).toBeVisible();
    await assertNoHorizontalOverflow(page, '/ @ 1440x900');

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, '/ @ 390x844');
    const landingMenuBtn = page.getByRole('button', {
      name: 'Open navigation menu',
    });
    const menuBtnBox = await landingMenuBtn.boundingBox();
    expect(menuBtnBox).not.toBeNull();
    expect((menuBtnBox?.x ?? 0) + (menuBtnBox?.width ?? 0)).toBeLessThanOrEqual(
      390,
    );
    await landingMenuBtn.click();
    await expect(
      page.getByRole('menuitem', { name: 'Services' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');

    // Verify reduced-motion keeps hero immediately visible at opacity 1
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const reducedHeroOpacity = await page.evaluate(() => {
      const h1 = document.querySelector('[data-hero-headline]');
      return h1 ? Number(getComputedStyle(h1).opacity) : 0;
    });
    expect(reducedHeroOpacity).toBe(1);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    await page.goto('/login');
    await assertNoHorizontalOverflow(page, '/login @ 390x844');

    const passwordInput = page.getByLabel('Password', { exact: true });
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    expectHttpError = true;
    await page.getByLabel('Email address').fill('invalid@dispatch.local');
    await passwordInput.fill('WrongPassword!123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('form [role="alert"]')).toBeVisible();
    expectHttpError = false;

    // 2. Dispatcher sign-in -> verify all 5 viewports & table action visibility
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByLabel('Email address').fill(dispEmail);
    await passwordInput.fill(dispPass);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');

    await expect(page.getByTestId('kpi-active-jobs')).toBeVisible();
    const dispatchBoard = page.getByRole('region', { name: 'Dispatch Board' });
    await expect(dispatchBoard).toBeVisible();
    await expect(
      dispatchBoard.getByText('Koramangala Precision Labs').first(),
    ).toBeVisible();
    await dispatchBoard.getByRole('button', { name: 'Assign' }).first().click();
    const boardModal = page.getByRole('dialog');
    await expect(boardModal).toBeVisible();
    await boardModal.getByRole('button', { name: 'Close' }).click();
    await expect(boardModal).toHaveCount(0);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `/dashboard @ ${vp.name}`);
    }

    // /jobs across key viewports + confirm Archive action button is visible (unclipped)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/jobs');
    await expect(page.getByText('Koramangala Precision Labs').first()).toBeVisible();

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `/jobs @ ${vp.name}`);
      const row = page
        .locator('tr', { hasText: 'Koramangala Precision Labs' })
        .first();
      const archiveBtn = row.getByRole('button', { name: 'Archive' });
      await expect(archiveBtn).toBeVisible();
      const box = await archiveBtn.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(vp.width);
    }

    // 3. Archive Confirmation Dialog & Restore flow
    await page.setViewportSize({ width: 1440, height: 900 });
    const hiddenRow = page
      .locator('tr', { hasText: 'Koramangala Precision Labs' })
      .first();
    await hiddenRow.getByRole('button', { name: 'Archive' }).click();
    const confirmDialog = page.getByRole('dialog');
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmDialog).toHaveCount(0);
    await expect(hiddenRow).toBeVisible();

    await hiddenRow.getByRole('button', { name: 'Archive' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm Archive' })
      .click();
    await expect(
      page.locator('tr', { hasText: 'Koramangala Precision Labs' }),
    ).toHaveCount(0);

    await page.getByLabel('Include archived').check();
    const archivedRow = page
      .locator('tr', { hasText: 'Koramangala Precision Labs' })
      .first();
    await expect(archivedRow).toBeVisible();
    await archivedRow.getByRole('button', { name: 'Restore' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm Restore' })
      .click();
    await page.getByLabel('Include archived').uncheck();
    await expect(
      page.locator('tr', { hasText: 'Koramangala Precision Labs' }).first(),
    ).toBeVisible();

    // 4. Mobile drawer open + Escape dismissal at 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Menu' }).click();
    const drawer = page.getByRole('dialog', {
      name: 'Primary navigation drawer',
    });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('link', { name: 'All Jobs' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);

    // Other dispatcher views zero overflow check
    for (const route of ['/alerts', '/technicians', '/bulk-dispatch', `/jobs/${activeJobId}`]) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      await assertNoHorizontalOverflow(page, `${route} @ 390x844`);
    }

    // Dispatcher Command Palette (Ctrl+K) + Account Status column + DTO field parity (>120 char customer, 10 min duration)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('Control+k');
    const cmdDialog = page.getByRole('dialog');
    await expect(cmdDialog).toBeVisible();
    await expect(cmdDialog.getByText('Create Service Job')).toBeVisible();
    await cmdDialog.getByText('Alerts', { exact: true }).click();
    await expect(page).toHaveURL(/\/alerts$/, { timeout: 15000 });
    await assertNoHorizontalOverflow(page, '/alerts @ 1440x900');

    await page.goto('/technicians');
    await expect(page.getByRole('columnheader', { name: 'Account Status' })).toBeVisible();
    await assertNoHorizontalOverflow(page, '/technicians @ 1440x900');

    await page.goto('/jobs/new');
    const longCustomerName =
      'Nordkapp Cryogenics Consortium Regional Bio-Containment Wing B Precision Facility Verification Suite Alpha Bravo Charlie Delta Echo Foxtrot 180';
    expect(longCustomerName.length).toBeGreaterThan(120);
    await page.getByLabel('Customer name').fill(longCustomerName);
    await page.getByLabel('Site address').fill('740 Precision Logistics Ave, Wing C');
    await page.getByLabel('Work description').fill('Short calibration check & <script>alert(1)</script> safe escape.');
    const tomorrow = new Date(Date.now() + 24 * 3600_000).toISOString().slice(0, 10);
    await page.getByLabel('Scheduled date').fill(tomorrow);
    await page.getByLabel('Estimated duration (minutes)').fill('10');
    await page.getByRole('button', { name: 'Create Job' }).click();
    await expect(page).toHaveURL(/\/jobs\/[0-9a-f-]+$/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: longCustomerName })).toBeVisible();
    await expect(page.getByText('10 minutes')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, '/jobs/new-long-customer @ 390x844');

    // Regression checks: invalid UUID guard + AssignmentModal replacement timeline metadata
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/jobs/not-a-valid-uuid');
    await expect(page.getByText('Job Unavailable').first()).toBeVisible();

    await page.goto(`/jobs/${activeJobId}`);
    await page.getByRole('button', { name: 'Manage', exact: true }).click();
    const reassignDialog = page.getByRole('dialog');
    await reassignDialog.getByRole('button', { name: 'Replace' }).click();
    await reassignDialog
      .getByLabel(/Replacement technician for Arjun Nair/i)
      .selectOption({ label: `Vikram Patel (${vikramEmail})` });
    await reassignDialog.getByRole('button', { name: 'Confirm Replace' }).click();
    await expect(
      reassignDialog.getByText('Technician reassigned atomically.'),
    ).toBeVisible();
    await reassignDialog.getByRole('button', { name: 'Close' }).click();
    await expect(
      page.getByText('Assigned Vikram Patel (replacing Arjun Nair)'),
    ).toBeVisible();

    // Swap back to Arjun Nair so downstream technician checks keep original assignee
    await page.getByRole('button', { name: 'Manage', exact: true }).click();
    const restoreAssignDialog = page.getByRole('dialog');
    await restoreAssignDialog.getByRole('button', { name: 'Replace' }).click();
    await restoreAssignDialog
      .getByLabel(/Replacement technician for Vikram Patel/i)
      .selectOption({ label: `Arjun Nair (${arjunEmail})` });
    await restoreAssignDialog
      .getByRole('button', { name: 'Confirm Replace' })
      .click();
    await expect(
      restoreAssignDialog.getByText('Technician reassigned atomically.'),
    ).toBeVisible();
    await restoreAssignDialog.getByRole('button', { name: 'Close' }).click();
    await expect(
      page.getByText('Assigned Arjun Nair (replacing Vikram Patel)'),
    ).toBeVisible();

    // Sign out dispatcher
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: /Meera Deshmukh/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL('**/login');

    // 5. Technician sign-in with prefers-reduced-motion: reduce + My Jobs viewport checks + Command Palette scoping
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByLabel('Email address').fill(arjunEmail);
    await page.getByLabel('Password', { exact: true }).fill(arjunPass);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');
    await expect(
      page.getByRole('region', { name: 'Next active visit' }),
    ).toBeVisible();
    await expect(
      page.getByText('Apex Multi-Specialty Diagnostic & Critical Care Wing').first(),
    ).toBeVisible();

    await page.keyboard.press('Control+k');
    const techCmd = page.getByRole('dialog');
    await expect(techCmd).toBeVisible();
    await expect(techCmd.getByText('My Jobs')).toBeVisible();
    await expect(techCmd.getByText('Bulk Dispatch')).toHaveCount(0);
    await expect(techCmd.getByText('Create Service Job')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(techCmd).toHaveCount(0);

    await page.goto('/my-jobs');
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `/my-jobs @ ${vp.name}`);
      const viewLink = page
        .locator('tr', { hasText: 'Apex Multi-Specialty' })
        .first()
        .getByRole('link', { name: 'View' });
      await expect(viewLink).toBeVisible();
      const box = await viewLink.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(vp.width);
    }

    // Concealment screen renders cleanly without overflow
    await page.goto(`/jobs/${hiddenJobId}`);
    await expect(page.getByText('Job Unavailable').first()).toBeVisible();
    await assertNoHorizontalOverflow(page, '/jobs/unavailable @ 390x844');

    // Sign out Arjun -> sign in Vikram -> verify empty SVG state on /my-jobs
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: /Arjun Nair/ }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.waitForURL('**/login');

    await page.getByLabel('Email address').fill(vikramEmail);
    await page.getByLabel('Password', { exact: true }).fill(vikramPass);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/dashboard');
    await page.goto('/my-jobs');
    await expect(page.getByText('No assigned jobs').first()).toBeVisible();
    await expect(page.locator('main svg').first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(runtimeConsoleErrors).toEqual([]);
  });
});
