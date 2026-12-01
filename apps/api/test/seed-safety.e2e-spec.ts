import { INestApplication } from '@nestjs/common';
import { JobPriority, JobStatus, UserRole } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { seedUuid } from '../prisma/demo-dataset';
import {
  parseSeedDatabaseUrl,
  seedDemoAccounts,
  seedDemoDataset,
} from '../prisma/seed';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  truncateAllTables,
} from './helpers/test-db';

describe('Demo Seed Account Safety (e2e)', () => {
  let prisma: PrismaService;
  let cleanupApp: { close: () => Promise<void> };

  const baseSeedEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    SEED_DISPATCHER_EMAIL: 'seed.disp@dispatch.local',
    SEED_DISPATCHER_PASSWORD: 'SeedDispPassword!987',
    SEED_TECHNICIAN_EMAIL: 'seed.tech@dispatch.local',
    SEED_TECHNICIAN_PASSWORD: 'SeedTechPassword!654',
  };

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    const app = await createTestApp();
    cleanupApp = app;
    prisma = app.get(PrismaService);
    await truncateAllTables(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await truncateAllTables(prisma);
    }
    if (cleanupApp) {
      await cleanupApp.close();
    }
  });

  beforeEach(async () => {
    await truncateAllTables(prisma);
  });

  it('blocks seeding in production by default', async () => {
    await expect(
      seedDemoAccounts(prisma, {
        ...baseSeedEnv,
        NODE_ENV: 'production',
      }),
    ).rejects.toThrow(/ALLOW_PRODUCTION_SEED=true/i);
  });

  it('creates missing demo users with Argon2id hashes, stays idempotent without rotating passwords or printing credentials, and skips inactive users', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    try {
      const firstRun = await seedDemoAccounts(prisma, baseSeedEnv);
      expect(firstRun).toEqual({
        dispatcher: 'created',
        technician: 'created',
      });

      const createdTech = await prisma.user.findUniqueOrThrow({
        where: { email: 'seed.tech@dispatch.local' },
      });
      expect(createdTech.passwordHash.startsWith('$argon2id$')).toBe(true);

      // Simulate deliberate admin rename / password state + deactivation
      await prisma.user.update({
        where: { id: createdTech.id },
        data: { name: 'Custom Disabled Tech', isActive: false },
      });

      const secondRun = await seedDemoAccounts(prisma, baseSeedEnv);
      expect(secondRun).toEqual({
        dispatcher: 'unchanged',
        technician: 'skipped_inactive',
      });

      const techAfter = await prisma.user.findUniqueOrThrow({
        where: { id: createdTech.id },
      });
      expect(techAfter.isActive).toBe(false);
      expect(techAfter.name).toBe('Custom Disabled Tech');
      expect(techAfter.passwordHash).toBe(createdTech.passwordHash);
      expect(await prisma.user.count()).toBe(2);

      const allOutput = [
        ...logSpy.mock.calls.flat(),
        ...warnSpy.mock.calls.flat(),
      ].join('\n');
      expect(allOutput).not.toContain(baseSeedEnv.SEED_DISPATCHER_PASSWORD);
      expect(allOutput).not.toContain(baseSeedEnv.SEED_TECHNICIAN_PASSWORD);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('rejects existing role conflict instead of mutating user role', async () => {
    await prisma.user.create({
      data: {
        name: 'Conflict User',
        email: 'seed.disp@dispatch.local',
        passwordHash: 'placeholder',
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });

    await expect(seedDemoAccounts(prisma, baseSeedEnv)).rejects.toThrow(
      /Role conflict/i,
    );
  });
});

describe('Demo Operational Dataset Seeding, Idempotency & Cloud API Readiness (e2e)', () => {
  let app: INestApplication;
  let server: App;
  let prisma: PrismaService;
  let expectedTestDbName: string;

  const dispEmail = 'demo.disp@dispatch.local';
  const dispPass = 'DemoDispPass!2026';
  const arjunEmail = 'demo.arjun@dispatch.local';
  const arjunPass = 'DemoArjunPass!2026';
  const extraTechs = [
    { name: 'Priya Sharma', email: 'demo.priya@dispatch.local', password: 'DemoPriyaPass!2026' },
    { name: 'Rohan Das', email: 'demo.rohan@dispatch.local', password: 'DemoRohanPass!2026' },
    { name: 'Ananya Iyer', email: 'demo.ananya@dispatch.local', password: 'DemoAnanyaPass!2026' },
    { name: 'Vikram Patel', email: 'demo.vikram@dispatch.local', password: 'DemoVikramPass!2026' },
  ];

  function buildFullSeedEnv(): NodeJS.ProcessEnv {
    return {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      SEED_TARGET_DATABASE: expectedTestDbName,
      APP_TIMEZONE: 'Asia/Kolkata',
      SEED_DISPATCHER_NAME: 'Meera Deshmukh',
      SEED_DISPATCHER_EMAIL: dispEmail,
      SEED_DISPATCHER_PASSWORD: dispPass,
      SEED_TECHNICIAN_NAME: 'Arjun Nair',
      SEED_TECHNICIAN_EMAIL: arjunEmail,
      SEED_TECHNICIAN_PASSWORD: arjunPass,
      SEED_ADDITIONAL_TECHNICIANS: JSON.stringify(extraTechs),
    };
  }

  beforeAll(async () => {
    const testDbUrl = await prepareIsolatedTestDatabase();
    expectedTestDbName = parseSeedDatabaseUrl(testDbUrl).databaseName;
    app = await createTestApp();
    server = app.getHttpServer() as App;
    prisma = app.get(PrismaService);
    await truncateAllTables(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await truncateAllTables(prisma);
    }
    if (app) {
      await app.close();
    }
  });

  beforeEach(async () => {
    await truncateAllTables(prisma);
  });

  it('rejects target database name mismatches and duplicate user emails prior to modifying data', async () => {
    await expect(
      seedDemoDataset(prisma, {
        ...buildFullSeedEnv(),
        SEED_TARGET_DATABASE: 'wrong_target_db',
      }),
    ).rejects.toThrow(/SEED_TARGET_DATABASE/);
    expect(await prisma.user.count()).toBe(0);

    await expect(
      seedDemoDataset(prisma, {
        ...buildFullSeedEnv(),
        SEED_ADDITIONAL_TECHNICIANS: JSON.stringify([
          ...extraTechs.slice(0, 3),
          { name: 'Dup Tech', email: ` ${arjunEmail.toUpperCase()} `, password: 'DupTechPassword!123' },
        ]),
      }),
    ).rejects.toThrow(/Duplicate demo user email/i);
    expect(await prisma.user.count()).toBe(0);
  });

  it('seeds full operational dataset, works through real API endpoints, and stays idempotent while preserving user data', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const seedEnv = buildFullSeedEnv();

    try {
      const first = await seedDemoDataset(prisma, seedEnv);
      expect(first.targetDatabase).toBe(expectedTestDbName);
      expect(first.userCount).toBe(6);
      expect(first.usersCreated).toBe(6);
      expect(first.jobsCreated).toBe(37);
      expect(first.jobsUnchanged).toBe(0);
      expect(first.assignmentsCreated).toBeGreaterThanOrEqual(20);
      expect(first.partsCreated).toBeGreaterThanOrEqual(15);
      expect(first.eventsCreated).toBeGreaterThanOrEqual(100);
      expect(first.dismissalsCreated).toBe(2);

      // Verify logs never expose any plaintext passwords or Argon2 hashes
      const printed = logSpy.mock.calls.flat().join('\n');
      expect(printed).toContain(expectedTestDbName);
      expect(printed).not.toContain('$argon2id$');
      expect(printed).not.toContain(dispPass);
      expect(printed).not.toContain(arjunPass);
      for (const t of extraTechs) {
        expect(printed).not.toContain(t.password);
      }

      // Verify DB invariants on every seeded job
      const allJobs = await prisma.job.findMany({
        include: {
          events: { orderBy: { eventSequence: 'asc' } },
          partUsages: true,
        },
      });
      expect(allJobs).toHaveLength(37);
      for (const job of allJobs) {
        expect(job.lastEventSequence).toBe(job.events.length);
        job.events.forEach((ev, idx) => {
          expect(ev.eventSequence).toBe(idx + 1);
        });
        if (job.status === JobStatus.COMPLETED) {
          expect(job.completionNote).toBeTruthy();
          expect(job.completedAt).not.toBeNull();
          expect(job.partUsages.length).toBeGreaterThanOrEqual(1);
        }
      }

      // Login as dispatcher & check dashboard, alerts, CSV, and conflict behavior
      const dispLogin = await request(server)
        .post('/auth/login')
        .send({ email: dispEmail, password: dispPass })
        .expect(200);
      const dispToken = dispLogin.body.accessToken as string;

      const dashRes = await request(server)
        .get('/dashboard/summary')
        .set('Authorization', `Bearer ${dispToken}`)
        .expect(200);
      expect(dashRes.body.kpis.activeJobs).toBeGreaterThan(0);
      expect(dashRes.body.kpis.unassignedJobs).toBeGreaterThan(0);
      expect(dashRes.body.kpis.inProgressJobs).toBeGreaterThanOrEqual(2);
      expect(dashRes.body.kpis.completedToday).toBeGreaterThanOrEqual(1);
      expect(dashRes.body.kpis.lateJobs).toBeGreaterThanOrEqual(4);
      expect(dashRes.body.technicianWorkload).toHaveLength(5);
      expect(
        dashRes.body.technicianWorkload.some(
          (w: { name: string; activeJobCount: number }) =>
            w.name === 'Vikram Patel' && w.activeJobCount === 0,
        ),
      ).toBe(true);
      expect(dashRes.body.completionTrend).toHaveLength(14);
      expect(
        dashRes.body.completionTrend.some((d: { count: number }) => d.count > 0),
      ).toBe(true);
      expect(
        dashRes.body.completionTrend.some((d: { count: number }) => d.count === 0),
      ).toBe(true);

      // Late alerts: 4 visible (including re-alerted v2), 1 suppressed v1
      const activeAlertsRes = await request(server)
        .get('/late-alerts')
        .set('Authorization', `Bearer ${dispToken}`)
        .expect(200);
      expect(activeAlertsRes.body.meta.total).toBeGreaterThanOrEqual(4);
      const realertId = seedUuid('job', 'job-32-late-realert-v2');
      const dismissedId = seedUuid('job', 'job-34-late-dismissed-v1');
      expect(
        activeAlertsRes.body.data.some(
          (a: { jobId: string; scheduleVersion: number }) =>
            a.jobId === realertId && a.scheduleVersion === 2,
        ),
      ).toBe(true);
      expect(
        activeAlertsRes.body.data.some(
          (a: { jobId: string }) => a.jobId === dismissedId,
        ),
      ).toBe(false);

      const allAlertsRes = await request(server)
        .get('/late-alerts?includeDismissed=true')
        .set('Authorization', `Bearer ${dispToken}`)
        .expect(200);
      expect(
        allAlertsRes.body.data.some(
          (a: { jobId: string; isDismissed: boolean }) =>
            a.jobId === dismissedId && a.isDismissed === true,
        ),
      ).toBe(true);

      // Daily CSV export contains today's queue and neutralized leading hyphen
      const csvRes = await request(server)
        .get('/reports/daily-dispatch.csv')
        .set('Authorization', `Bearer ${dispToken}`)
        .expect(200);
      expect(csvRes.text).toContain("'- Inspect rooftop chiller vibration damper");

      // Scheduling conflict probe on job-26 (tomorrow 09:30) with Arjun (busy 09:00-10:30)
      const arjunUser = await prisma.user.findUniqueOrThrow({
        where: { email: arjunEmail },
      });
      const conflictProbeJobId = seedUuid(
        'job',
        'job-26-future-d1-unassigned-conflict-probe',
      );
      const conflictRes = await request(server)
        .post(`/jobs/${conflictProbeJobId}/assignments`)
        .set('Authorization', `Bearer ${dispToken}`)
        .send({ technicianId: arjunUser.id })
        .expect(409);
      expect(conflictRes.body.code).toBe('SCHEDULING_CONFLICT');

      // Technician login & isolation
      const techLogin = await request(server)
        .post('/auth/login')
        .send({ email: arjunEmail, password: arjunPass })
        .expect(200);
      const techToken = techLogin.body.accessToken as string;

      const myJobsRes = await request(server)
        .get('/jobs/my')
        .set('Authorization', `Bearer ${techToken}`)
        .expect(200);
      expect(myJobsRes.body.data.length).toBeGreaterThanOrEqual(4);
      const priyaLateJobId = seedUuid('job', 'job-30-late-visible-onsite');
      await request(server)
        .get(`/jobs/${priyaLateJobId}`)
        .set('Authorization', `Bearer ${techToken}`)
        .expect(404);
      await request(server)
        .get('/dashboard/summary')
        .set('Authorization', `Bearer ${techToken}`)
        .expect(403);

      // Create an extra user-generated job and verify repeat seeding is idempotent & preserves it
      const userCreatedRes = await request(server)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispToken}`)
        .send({
          customerName: 'User Created Smoke Job',
          siteAddress: '99 Park Circus, Kolkata',
          description: 'User generated record preserved across repeat seed',
          priority: JobPriority.NORMAL,
          scheduledStartAt: '2027-01-10T10:00:00+05:30',
          estimatedDurationMinutes: 60,
        })
        .expect(201);

      const second = await seedDemoDataset(prisma, seedEnv);
      expect(second.jobsCreated).toBe(0);
      expect(second.jobsUnchanged).toBe(37);
      expect(second.assignmentsCreated).toBe(0);
      expect(second.partsCreated).toBe(0);
      expect(second.eventsCreated).toBe(0);
      expect(second.dismissalsCreated).toBe(0);
      expect(await prisma.job.count()).toBe(38);
      const userJobStillExists = await prisma.job.findUnique({
        where: { id: userCreatedRes.body.id as string },
      });
      expect(userJobStillExists?.customerName).toBe('User Created Smoke Job');

      // Deactivate a seeded technician after seeding and re-run: must NOT reactivate
      const vikramBefore = await prisma.user.findUniqueOrThrow({
        where: { email: 'demo.vikram@dispatch.local' },
      });
      await prisma.user.update({
        where: { id: vikramBefore.id },
        data: { isActive: false },
      });
      const third = await seedDemoDataset(prisma, seedEnv);
      expect(third.usersSkippedInactive).toBe(1);
      expect(third.jobsCreated).toBe(0);
      expect(third.jobsUnchanged).toBe(37);
      const vikramAfter = await prisma.user.findUniqueOrThrow({
        where: { id: vikramBefore.id },
      });
      expect(vikramAfter.isActive).toBe(false);
    } finally {
      logSpy.mockRestore();
    }
  });

  it('recovers cleanly from an interrupted mid-seed failure without duplicating records', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const seedEnv = buildFullSeedEnv();

    try {
      const originalTx = prisma.$transaction.bind(prisma);
      let txCount = 0;
      const spy = jest
        .spyOn(prisma, '$transaction')
        .mockImplementation(async (arg: unknown, opts?: unknown) => {
          txCount += 1;
          if (txCount === 10) {
            throw new Error('Simulated mid-seed connection drop');
          }
          return originalTx(arg as never, opts as never);
        });

      await expect(seedDemoDataset(prisma, seedEnv)).rejects.toThrow(
        /Simulated mid-seed connection drop/,
      );
      spy.mockRestore();

      expect(await prisma.job.count()).toBe(9);

      const resumed = await seedDemoDataset(prisma, seedEnv);
      expect(resumed.jobsUnchanged).toBe(9);
      expect(resumed.jobsCreated).toBe(28);
      expect(await prisma.job.count()).toBe(37);
      expect(await prisma.user.count()).toBe(6);
    } finally {
      logSpy.mockRestore();
    }
  });
});
