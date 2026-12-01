import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JobEventType, JobPriority, JobStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JWT_AUDIENCE, JWT_ISSUER } from '../src/auth/strategies/jwt.strategy';
import { JobsService } from '../src/jobs/jobs.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  truncateAllTables,
} from './helpers/test-db';

// Keep references used to prove token contract matches strategy expectations
void JWT_AUDIENCE;
void JWT_ISSUER;

describe('Session 2 Auth, RBAC, Job Management & PostgreSQL Transactions (e2e)', () => {
  let app: INestApplication;
  let httpServer: App;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let jobsService: JobsService;

  const dispatcherEmail = 'disp.e2e@dispatch.local';
  const dispatcherPassword = 'DispatcherStrongPassword!123';
  const techOneEmail = 'tech1.e2e@dispatch.local';
  const techOnePassword = 'TechnicianOnePassword!123';
  const techTwoEmail = 'tech2.e2e@dispatch.local';
  const techTwoPassword = 'TechnicianTwoPassword!123';
  const inactiveEmail = 'inactive.e2e@dispatch.local';
  const inactivePassword = 'InactiveUserPassword!123';

  let dispatcherId: string;
  let techOneId: string;
  let techTwoId: string;
  let inactiveUserId: string;

  let dispatcherToken: string;
  let techOneToken: string;
  let techTwoToken: string;

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    app = await createTestApp();
    httpServer = app.getHttpServer() as App;
    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    jobsService = app.get(JobsService);

    await truncateAllTables(prisma);

    const [dispHash, tech1Hash, tech2Hash, inactiveHash] = await Promise.all([
      argon2.hash(dispatcherPassword, { type: argon2.argon2id }),
      argon2.hash(techOnePassword, { type: argon2.argon2id }),
      argon2.hash(techTwoPassword, { type: argon2.argon2id }),
      argon2.hash(inactivePassword, { type: argon2.argon2id }),
    ]);

    const disp = await prisma.user.create({
      data: {
        name: 'E2E Dispatcher',
        email: dispatcherEmail,
        passwordHash: dispHash,
        role: UserRole.DISPATCHER,
        isActive: true,
      },
    });
    const t1 = await prisma.user.create({
      data: {
        name: 'E2E Tech One',
        email: techOneEmail,
        passwordHash: tech1Hash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    const t2 = await prisma.user.create({
      data: {
        name: 'E2E Tech Two',
        email: techTwoEmail,
        passwordHash: tech2Hash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });
    const inactive = await prisma.user.create({
      data: {
        name: 'E2E Inactive Tech',
        email: inactiveEmail,
        passwordHash: inactiveHash,
        role: UserRole.TECHNICIAN,
        isActive: false,
      },
    });

    dispatcherId = disp.id;
    techOneId = t1.id;
    techTwoId = t2.id;
    inactiveUserId = inactive.id;

    // Issue tokens via real /auth/login for the 3 active test actors (3 of 5 allowed/min).
    const dispLogin = await request(httpServer)
      .post('/auth/login')
      .send({ email: `  ${dispatcherEmail.toUpperCase()} `, password: dispatcherPassword })
      .expect(200);
    dispatcherToken = dispLogin.body.accessToken as string;
    expect(dispLogin.body.user).toEqual({
      id: dispatcherId,
      name: 'E2E Dispatcher',
      email: dispatcherEmail,
      role: UserRole.DISPATCHER,
    });
    expect(dispLogin.body.user.passwordHash).toBeUndefined();

    const t1Login = await request(httpServer)
      .post('/auth/login')
      .send({ email: techOneEmail, password: techOnePassword })
      .expect(200);
    techOneToken = t1Login.body.accessToken as string;

    const t2Login = await request(httpServer)
      .post('/auth/login')
      .send({ email: techTwoEmail, password: techTwoPassword })
      .expect(200);
    techTwoToken = t2Login.body.accessToken as string;
  });

  afterAll(async () => {
    if (prisma) {
      await truncateAllTables(prisma);
    }
    if (app) {
      await app.close();
    }
  });

  describe('A. Authentication & Security', () => {
    it('keeps GET /health publicly accessible without JWT', async () => {
      const res = await request(httpServer).get('/health').expect(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.database).toBe('connected');
    });

    it('returns safe user profile from GET /auth/me without passwordHash or tokens', async () => {
      const res = await request(httpServer)
        .get('/auth/me')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      expect(res.body).toEqual({
        id: dispatcherId,
        name: 'E2E Dispatcher',
        email: dispatcherEmail,
        role: UserRole.DISPATCHER,
      });
      expect(res.body.passwordHash).toBeUndefined();
      expect(res.body.accessToken).toBeUndefined();
    });

    it('rejects missing, invalid, and expired JWT tokens', async () => {
      await request(httpServer).get('/auth/me').expect(401);
      await request(httpServer).get('/jobs').expect(401);

      await request(httpServer)
        .get('/auth/me')
        .set('Authorization', 'Bearer not-a-valid-jwt')
        .expect(401);

      const expiredToken = await jwtService.signAsync(
        { sub: dispatcherId },
        { expiresIn: -10 },
      );

      await request(httpServer)
        .get('/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);
    });

    it('rejects requests immediately if user is deactivated after JWT issuance', async () => {
      const tempToken = await jwtService.signAsync({ sub: techTwoId });

      await request(httpServer)
        .get('/auth/me')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(200);

      await prisma.user.update({
        where: { id: techTwoId },
        data: { isActive: false },
      });

      await request(httpServer)
        .get('/auth/me')
        .set('Authorization', `Bearer ${tempToken}`)
        .expect(401);

      // Restore active state for subsequent tests
      await prisma.user.update({
        where: { id: techTwoId },
        data: { isActive: true },
      });
    });

    it('enforces validation, uniform generic rejection, and 5/min IP rate limiting on POST /auth/login', async () => {
      await prisma.loginRateLimit.deleteMany();
      const isolatedApp = await createTestApp();
      const isolatedServer = isolatedApp.getHttpServer() as App;

      try {
        // 1st & 2nd requests: Invalid DTO inputs rejected with 400
        await request(isolatedServer).post('/auth/login').send({}).expect(400);
        await request(isolatedServer)
          .post('/auth/login')
          .send({ email: 'not-an-email', password: 'abc' })
          .expect(400);

        // 3rd, 4th, 5th requests: uniform generic 401 across wrong password, unknown email, inactive user
        const wrongPass = await request(isolatedServer)
          .post('/auth/login')
          .send({ email: dispatcherEmail, password: 'WrongPassword!' })
          .expect(401);

        const unknownEmail = await request(isolatedServer)
          .post('/auth/login')
          .send({ email: 'nobody@dispatch.local', password: 'SomePassword!' })
          .expect(401);

        const inactiveRes = await request(isolatedServer)
          .post('/auth/login')
          .send({ email: inactiveEmail, password: inactivePassword })
          .expect(401);

        expect(wrongPass.body.message).toBe(unknownEmail.body.message);
        expect(inactiveRes.body.message).toBe(unknownEmail.body.message);
        expect(inactiveUserId).toBeDefined();

        // 6th request within 60s from the same IP is rate-limited with 429
        await request(isolatedServer)
          .post('/auth/login')
          .send({ email: dispatcherEmail, password: dispatcherPassword })
          .expect(429);
      } finally {
        await isolatedApp.close();
      }
    });

    it('handles logout endpoint with 204 when authenticated', async () => {
      await request(httpServer)
        .post('/auth/logout')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(204);
    });
  });

  describe('B & C. Role Authorization & Job Management', () => {
    let createdJobId: string;
    let techOneAssignedJobId: string;
    let techTwoAssignedJobId: string;

    it('validates create-job payloads and enforces DISPATCHER-only creation', async () => {
      const validPayload = {
        customerName: 'Rahul Sharma',
        siteAddress: 'Gorakhpur, Uttar Pradesh',
        description: 'Air conditioner cooling problem',
        priority: JobPriority.HIGH,
        scheduledStartAt: '2026-12-05T09:00:00+05:30',
        estimatedDurationMinutes: 90,
      };

      // Technician forbidden
      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${techOneToken}`)
        .send(validPayload)
        .expect(403);

      // Invalid inputs rejected with 400
      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, customerName: '   ' })
        .expect(400);

      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, siteAddress: '' })
        .expect(400);

      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, priority: 'CRITICAL' })
        .expect(400);

      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, estimatedDurationMinutes: 0 })
        .expect(400);

      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, estimatedDurationMinutes: -30 })
        .expect(400);

      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, scheduledStartAt: '2026-12-05' })
        .expect(400);

      // Forged protected fields rejected by global whitelist
      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, createdById: techOneId })
        .expect(400);

      await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ ...validPayload, status: JobStatus.COMPLETED })
        .expect(400);

      // Valid dispatcher creation
      const createRes = await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send(validPayload)
        .expect(201);

      createdJobId = createRes.body.id as string;
      expect(createRes.body.status).toBe(JobStatus.UNASSIGNED);
      expect(createRes.body.scheduleVersion).toBe(1);
      expect(createRes.body.createdBy).toEqual({
        id: dispatcherId,
        name: 'E2E Dispatcher',
      });
      expect(createRes.body.assignedTechnicians).toEqual([]);

      // Verify JOB_CREATED event recorded in PostgreSQL
      const events = await prisma.jobEvent.findMany({
        where: { jobId: createdJobId },
      });
      expect(events).toHaveLength(1);
      expect(events[0].eventType).toBe(JobEventType.JOB_CREATED);
      expect(events[0].actorId).toBe(dispatcherId);
    });

    it('enforces field whitelist, scheduleVersion bumping, and event logging on PATCH /jobs/:id', async () => {
      // Technician cannot edit
      await request(httpServer)
        .patch(`/jobs/${createdJobId}`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ customerName: 'Hacked' })
        .expect(403);

      // Protected fields rejected
      for (const forbiddenBody of [
        { status: JobStatus.ON_SITE },
        { createdById: techOneId },
        { scheduleVersion: 99 },
        { archivedAt: new Date().toISOString() },
        { completedAt: new Date().toISOString() },
        { completionNote: 'Done' },
        { assignedTechnicians: [techOneId] },
      ]) {
        await request(httpServer)
          .patch(`/jobs/${createdJobId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send(forbiddenBody)
          .expect(400);
      }

      // Unrelated edit does not increment scheduleVersion
      const editCustomerRes = await request(httpServer)
        .patch(`/jobs/${createdJobId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ customerName: 'Rahul Verma', priority: JobPriority.URGENT })
        .expect(200);

      expect(editCustomerRes.body.customerName).toBe('Rahul Verma');
      expect(editCustomerRes.body.priority).toBe(JobPriority.URGENT);
      expect(editCustomerRes.body.scheduleVersion).toBe(1);

      // Equivalent instant in UTC should NOT bump scheduleVersion
      const sameInstantRes = await request(httpServer)
        .patch(`/jobs/${createdJobId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduledStartAt: '2026-12-05T03:30:00Z' })
        .expect(200);
      expect(sameInstantRes.body.scheduleVersion).toBe(1);

      // Real schedule change increments scheduleVersion
      const rescheduleRes = await request(httpServer)
        .patch(`/jobs/${createdJobId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          scheduledStartAt: '2026-12-05T11:00:00+05:30',
          estimatedDurationMinutes: 120,
        })
        .expect(200);

      expect(rescheduleRes.body.scheduleVersion).toBe(2);

      const events = await prisma.jobEvent.findMany({
        where: { jobId: createdJobId, eventType: JobEventType.JOB_UPDATED },
        orderBy: { createdAt: 'asc' },
      });
      expect(events).toHaveLength(2);
      expect((events[1].metadata as Record<string, unknown>).scheduleChanged).toBe(
        true,
      );
      expect(
        (events[1].metadata as Record<string, unknown>).newScheduleVersion,
      ).toBe(2);
    });

    it('archives and restores jobs atomically while preserving history and queue visibility', async () => {
      // Technician cannot archive or restore
      await request(httpServer)
        .post(`/jobs/${createdJobId}/archive`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(403);

      // Dispatcher archives job
      const archiveRes = await request(httpServer)
        .post(`/jobs/${createdJobId}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(archiveRes.body.archivedAt).not.toBeNull();

      // Repeated archive returns 409
      await request(httpServer)
        .post(`/jobs/${createdJobId}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(409);

      // Hidden from default dispatcher queue
      const defaultQueue = await request(httpServer)
        .get('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(
        defaultQueue.body.data.some((j: { id: string }) => j.id === createdJobId),
      ).toBe(false);

      // Retrievable via includeArchived=true and detail endpoint
      const withArchived = await request(httpServer)
        .get('/jobs?includeArchived=true')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(
        withArchived.body.data.some((j: { id: string }) => j.id === createdJobId),
      ).toBe(true);

      await request(httpServer)
        .get(`/jobs/${createdJobId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      // Technician cannot restore
      await request(httpServer)
        .post(`/jobs/${createdJobId}/restore`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(403);

      // Dispatcher restores job
      const restoreRes = await request(httpServer)
        .post(`/jobs/${createdJobId}/restore`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(restoreRes.body.archivedAt).toBeNull();
      expect(restoreRes.body.status).toBe(JobStatus.UNASSIGNED);

      // Restoring active job returns 409
      await request(httpServer)
        .post(`/jobs/${createdJobId}/restore`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(409);

      const events = await prisma.jobEvent.findMany({
        where: { jobId: createdJobId },
        orderBy: { createdAt: 'asc' },
      });
      expect(events.map((e) => e.eventType)).toEqual([
        JobEventType.JOB_CREATED,
        JobEventType.JOB_UPDATED,
        JobEventType.JOB_UPDATED,
        JobEventType.JOB_ARCHIVED,
        JobEventType.JOB_RESTORED,
      ]);
    });

    it('enforces server-side pagination and technician-level job scoping (including 404 concealment)', async () => {
      // Seed 2 additional jobs and active JobAssignment records to verify pagination and technician isolation
      const jobA = await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          customerName: 'Tech One Customer',
          siteAddress: 'Sector 14',
          description: 'Boiler check',
          priority: JobPriority.NORMAL,
          scheduledStartAt: '2026-12-04T08:00:00+05:30',
          estimatedDurationMinutes: 45,
        })
        .expect(201);
      techOneAssignedJobId = jobA.body.id as string;

      const jobB = await request(httpServer)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          customerName: 'Tech Two Customer',
          siteAddress: 'Sector 22',
          description: 'Thermostat install',
          priority: JobPriority.LOW,
          scheduledStartAt: '2026-12-06T14:00:00+05:30',
          estimatedDurationMinutes: 60,
        })
        .expect(201);
      techTwoAssignedJobId = jobB.body.id as string;

      await prisma.$transaction([
        prisma.job.update({
          where: { id: techOneAssignedJobId },
          data: { status: JobStatus.ASSIGNED },
        }),
        prisma.jobAssignment.create({
          data: {
            jobId: techOneAssignedJobId,
            technicianId: techOneId,
            assignedById: dispatcherId,
          },
        }),
        prisma.job.update({
          where: { id: techTwoAssignedJobId },
          data: { status: JobStatus.ASSIGNED },
        }),
        prisma.jobAssignment.create({
          data: {
            jobId: techTwoAssignedJobId,
            technicianId: techTwoId,
            assignedById: dispatcherId,
          },
        }),
      ]);

      // Dispatcher sees 3 total jobs paginated across page 1 (size 2) and page 2 (size 2)
      const page1 = await request(httpServer)
        .get('/jobs?page=1&pageSize=2')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(page1.body.meta).toEqual({
        page: 1,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.data[0].id).toBe(techOneAssignedJobId);

      const page2 = await request(httpServer)
        .get('/jobs?page=2&pageSize=2')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(page2.body.data).toHaveLength(1);
      expect(page2.body.data[0].id).toBe(techTwoAssignedJobId);

      // Technician 1 sees ONLY their assigned job
      const tech1List = await request(httpServer)
        .get('/jobs')
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(200);
      expect(tech1List.body.meta.total).toBe(1);
      expect(tech1List.body.data[0].id).toBe(techOneAssignedJobId);
      expect(tech1List.body.data[0].assignedTechnicians).toEqual([
        expect.objectContaining({ id: techOneId, name: 'E2E Tech One' }),
      ]);

      // Forged technicianId query param rejected
      await request(httpServer)
        .get(`/jobs?technicianId=${techTwoId}`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(400);

      // Technician cannot use includeArchived
      await request(httpServer)
        .get('/jobs?includeArchived=true')
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(403);

      // Technician CAN view their own assigned job even if archived
      await request(httpServer)
        .post(`/jobs/${techOneAssignedJobId}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      await request(httpServer)
        .get(`/jobs/${techOneAssignedJobId}`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(200);

      const tech1ListWhileArchived = await request(httpServer)
        .get('/jobs')
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(200);
      expect(tech1ListWhileArchived.body.meta.total).toBe(1);

      // Technician CANNOT view Tech Two's job or unassigned job (concealed with 404)
      await request(httpServer)
        .get(`/jobs/${techTwoAssignedJobId}`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(404);

      await request(httpServer)
        .get(`/jobs/${createdJobId}`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(404);
    });
  });

  describe('D. PostgreSQL Transaction Atomicity & Append-Only Trigger', () => {
    it('rolls back job creation when event insertion fails inside the transaction', async () => {
      const beforeJobCount = await prisma.job.count();
      const beforeEventCount = await prisma.jobEvent.count();

      const originalTx = prisma.$transaction.bind(prisma);
      const txSpy = jest
        .spyOn(prisma, '$transaction')
        .mockImplementationOnce(async (fn: unknown) => {
          return originalTx(async (tx) => {
            const wrappedTx = new Proxy(tx, {
              get(target, prop, receiver) {
                if (prop === 'jobEvent') {
                  return new Proxy(target.jobEvent, {
                    get(eventTarget, eventProp, eventReceiver) {
                      if (eventProp === 'create') {
                        return async () => {
                          throw new Error('Simulated event insert failure');
                        };
                      }
                      const val = Reflect.get(
                        eventTarget,
                        eventProp,
                        eventReceiver,
                      );
                      return typeof val === 'function'
                        ? val.bind(eventTarget)
                        : val;
                    },
                  });
                }
                const value = Reflect.get(target, prop, receiver);
                return typeof value === 'function'
                  ? value.bind(target)
                  : value;
              },
            });
            return (fn as (client: unknown) => Promise<unknown>)(wrappedTx);
          });
        });

      await expect(
        jobsService.create(
          {
            customerName: 'Atomic Rollback Customer',
            siteAddress: 'Rollback St',
            description: 'Should not persist',
            priority: JobPriority.NORMAL,
            scheduledStartAt: '2026-12-08T09:00:00+05:30',
            estimatedDurationMinutes: 30,
          },
          {
            id: dispatcherId,
            name: 'E2E Dispatcher',
            email: dispatcherEmail,
            role: UserRole.DISPATCHER,
          },
        ),
      ).rejects.toThrow('Simulated event insert failure');

      txSpy.mockRestore();

      expect(await prisma.job.count()).toBe(beforeJobCount);
      expect(await prisma.jobEvent.count()).toBe(beforeEventCount);
    });

    it('creates no orphaned event when a job mutation fails and rejects direct event UPDATE/DELETE via trigger', async () => {
      const targetJob = await prisma.job.findFirstOrThrow();
      const beforeEventCount = await prisma.jobEvent.count({
        where: { jobId: targetJob.id },
      });

      // Attempt invalid duplicate restore on an active job (if archived, restore first)
      if (targetJob.archivedAt) {
        await prisma.job.update({
          where: { id: targetJob.id },
          data: { archivedAt: null },
        });
      }

      await request(httpServer)
        .post(`/jobs/${targetJob.id}/restore`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(409);

      expect(
        await prisma.jobEvent.count({ where: { jobId: targetJob.id } }),
      ).toBe(beforeEventCount);

      // Verify PostgreSQL append-only trigger rejects UPDATE and DELETE on real historical event
      const historicalEvent = await prisma.jobEvent.findFirstOrThrow({
        where: { jobId: targetJob.id },
      });

      await expect(
        prisma.$executeRaw`UPDATE "job_events" SET "metadata" = '{"tampered":true}'::jsonb WHERE "id" = ${historicalEvent.id}::uuid`,
      ).rejects.toThrow(/append-only/i);

      await expect(
        prisma.$executeRaw`DELETE FROM "job_events" WHERE "id" = ${historicalEvent.id}::uuid`,
      ).rejects.toThrow(/append-only/i);
    });
  });
});
