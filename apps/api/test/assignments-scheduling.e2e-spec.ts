import { INestApplication } from '@nestjs/common';
import { JobEventType, JobPriority, JobStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  truncateAllTables,
} from './helpers/test-db';

describe('Session 3 Technician Assignment, Overlap Prevention & Concurrency (e2e)', () => {
  let app1: INestApplication;
  let app2: INestApplication;
  let server1: App;
  let server2: App;
  let prisma: PrismaService;
  let assignmentsService: AssignmentsService;

  const dispatcherEmail = 's3.disp@dispatch.local';
  const dispatcherPassword = 'S3DispatcherPassword!123';
  const techOneEmail = 's3.tech1@dispatch.local';
  const techOnePassword = 'S3Technician1Password!123';
  const techTwoEmail = 's3.tech2@dispatch.local';
  const techTwoPassword = 'S3Technician2Password!123';
  const techThreeEmail = 's3.tech3@dispatch.local';
  const techThreePassword = 'S3Technician3Password!123';
  const inactiveTechEmail = 's3.inactive@dispatch.local';
  const inactiveTechPassword = 'S3InactivePassword!123';

  let dispatcherId: string;
  let techOneId: string;
  let techTwoId: string;
  let techThreeId: string;
  let inactiveTechId: string;

  let dispatcherToken: string;
  let techOneToken: string;

  async function createJobViaApi(
    server: App,
    overrides?: Partial<{
      customerName: string;
      siteAddress: string;
      description: string;
      priority: JobPriority;
      scheduledStartAt: string;
      estimatedDurationMinutes: number;
    }>,
  ) {
    const res = await request(server)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: overrides?.customerName ?? 'Acme Service Customer',
        siteAddress: overrides?.siteAddress ?? '101 Dispatch Way',
        description: overrides?.description ?? 'HVAC maintenance',
        priority: overrides?.priority ?? JobPriority.NORMAL,
        scheduledStartAt:
          overrides?.scheduledStartAt ?? '2026-12-15T09:00:00+05:30',
        estimatedDurationMinutes: overrides?.estimatedDurationMinutes ?? 60,
      })
      .expect(201);

    return res.body as {
      id: string;
      status: JobStatus;
      scheduleVersion: number;
      updatedAt: string;
      assignedTechnicians: Array<{
        assignmentId: string;
        id: string;
        name: string;
        assignedAt: string;
      }>;
    };
  }

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    app1 = await createTestApp();
    app2 = await createTestApp();
    server1 = app1.getHttpServer() as App;
    server2 = app2.getHttpServer() as App;
    prisma = app1.get(PrismaService);
    assignmentsService = app1.get(AssignmentsService);

    await truncateAllTables(prisma);

    const [dispHash, t1Hash, t2Hash, t3Hash, inactiveHash] = await Promise.all([
      argon2.hash(dispatcherPassword, { type: argon2.argon2id }),
      argon2.hash(techOnePassword, { type: argon2.argon2id }),
      argon2.hash(techTwoPassword, { type: argon2.argon2id }),
      argon2.hash(techThreePassword, { type: argon2.argon2id }),
      argon2.hash(inactiveTechPassword, { type: argon2.argon2id }),
    ]);

    const [disp, t1, t2, t3, inactive] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'S3 Dispatcher',
          email: dispatcherEmail,
          passwordHash: dispHash,
          role: UserRole.DISPATCHER,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Amit Kumar',
          email: techOneEmail,
          passwordHash: t1Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Bina Verma',
          email: techTwoEmail,
          passwordHash: t2Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Chetan Patel',
          email: techThreeEmail,
          passwordHash: t3Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Inactive Tech',
          email: inactiveTechEmail,
          passwordHash: inactiveHash,
          role: UserRole.TECHNICIAN,
          isActive: false,
        },
      }),
    ]);

    dispatcherId = disp.id;
    techOneId = t1.id;
    techTwoId = t2.id;
    techThreeId = t3.id;
    inactiveTechId = inactive.id;

    const dispLogin = await request(server1)
      .post('/auth/login')
      .send({ email: dispatcherEmail, password: dispatcherPassword })
      .expect(200);
    dispatcherToken = dispLogin.body.accessToken as string;

    const t1Login = await request(server1)
      .post('/auth/login')
      .send({ email: techOneEmail, password: techOnePassword })
      .expect(200);
    techOneToken = t1Login.body.accessToken as string;
  });

  afterAll(async () => {
    if (prisma) {
      await truncateAllTables(prisma);
    }
    if (app1) {
      await app1.close();
    }
    if (app2) {
      await app2.close();
    }
  });

  async function resetJobTablesOnly(): Promise<void> {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs" RESTART IDENTITY CASCADE`,
    );
  }

  function spyTransactionWithFailedEventInsert(errorMessage: string) {
    const originalTx = prisma.$transaction.bind(prisma);
    return jest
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
                        throw new Error(errorMessage);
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
              return typeof value === 'function' ? value.bind(target) : value;
            },
          });
          return (fn as (client: unknown) => Promise<unknown>)(wrappedTx);
        });
      });
  }

  describe('1. Active Technician Listing & Technician My Jobs Scoping', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('lists only active TECHNICIAN users ordered deterministically without sensitive fields', async () => {
      await request(server1).get('/technicians').expect(401);
      await request(server1)
        .get('/technicians')
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(403);

      const res = await request(server1)
        .get('/technicians')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      expect(res.body).toEqual([
        {
          id: techOneId,
          name: 'Amit Kumar',
          email: techOneEmail,
          isActive: true,
        },
        {
          id: techTwoId,
          name: 'Bina Verma',
          email: techTwoEmail,
          isActive: true,
        },
        {
          id: techThreeId,
          name: 'Chetan Patel',
          email: techThreeEmail,
          isActive: true,
        },
      ]);

      for (const row of res.body as Array<Record<string, unknown>>) {
        expect(row.passwordHash).toBeUndefined();
      }
    });

    it('returns only active, non-archived assigned jobs on GET /jobs/my and enforces strict scoping', async () => {
      const assignedActive = await createJobViaApi(server1, {
        customerName: 'My Active Customer',
        scheduledStartAt: '2026-12-16T09:00:00+05:30',
      });
      const assignedArchived = await createJobViaApi(server1, {
        customerName: 'My Archived Customer',
        scheduledStartAt: '2026-12-16T11:00:00+05:30',
      });
      const otherTechJob = await createJobViaApi(server1, {
        customerName: 'Other Tech Customer',
        scheduledStartAt: '2026-12-16T09:00:00+05:30',
      });
      const historicallyUnassigned = await createJobViaApi(server1, {
        customerName: 'Formerly Assigned Customer',
        scheduledStartAt: '2026-12-16T13:00:00+05:30',
      });

      await request(server1)
        .post(`/jobs/${assignedActive.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);

      await request(server1)
        .post(`/jobs/${assignedArchived.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);

      await request(server1)
        .post(`/jobs/${assignedArchived.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      await request(server1)
        .post(`/jobs/${otherTechJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      const tempAssign = await request(server1)
        .post(`/jobs/${historicallyUnassigned.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);

      const tempAssignmentId = tempAssign.body.assignedTechnicians[0]
        .assignmentId as string;

      await request(server1)
        .delete(`/jobs/${historicallyUnassigned.id}/assignments/${tempAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      // Unauthenticated and dispatcher calls blocked
      await request(server1).get('/jobs/my').expect(401);
      await request(server1)
        .get('/jobs/my')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(403);

      // Tampered query params rejected
      await request(server1)
        .get(`/jobs/my?technicianId=${techTwoId}`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(400);
      await request(server1)
        .get('/jobs/my?includeArchived=true')
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(400);

      const myJobs = await request(server1)
        .get('/jobs/my')
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(200);

      expect(myJobs.body.meta.total).toBe(1);
      expect(myJobs.body.data).toHaveLength(1);
      expect(myJobs.body.data[0].id).toBe(assignedActive.id);
      expect(myJobs.body.data[0].assignedTechnicians).toEqual([
        expect.objectContaining({
          id: techOneId,
          name: 'Amit Kumar',
          assignmentId: expect.any(String),
        }),
      ]);
    });
  });

  describe('2. Assignment APIs, Validation, Status Consistency & Rollback', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('assigns multiple technicians, enforces RBAC/input validation, and preserves status progression', async () => {
      const job = await createJobViaApi(server1, {
        customerName: 'Multi-Tech Job',
        scheduledStartAt: '2026-12-17T09:00:00+05:30',
      });

      // Auth & RBAC
      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .send({ technicianId: techOneId })
        .expect(401);

      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ technicianId: techOneId })
        .expect(403);

      // Forged assignedById rejected
      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId, assignedById: techOneId })
        .expect(400);

      // Malformed UUID rejected
      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: 'not-a-uuid' })
        .expect(400);

      // Missing job -> 404
      await request(server1)
        .post('/jobs/00000000-0000-4000-8000-000000000999/assignments')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(404);

      // Missing technician -> 404
      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: '00000000-0000-4000-8000-000000000888' })
        .expect(404);

      // Dispatcher cannot be assigned -> 400
      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: dispatcherId })
        .expect(400);

      // Inactive technician rejected -> 409
      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: inactiveTechId })
        .expect(409);

      // First valid assignment transitions UNASSIGNED -> ASSIGNED without incrementing scheduleVersion
      const firstRes = await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);

      expect(firstRes.body.status).toBe(JobStatus.ASSIGNED);
      expect(firstRes.body.scheduleVersion).toBe(1);
      expect(firstRes.body.assignedTechnicians).toHaveLength(1);
      expect(firstRes.body.assignedTechnicians[0]).toEqual({
        assignmentId: expect.any(String),
        id: techOneId,
        name: 'Amit Kumar',
        assignedAt: expect.any(String),
      });

      // Duplicate active assignment -> 409
      await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(409);

      // Second technician added -> status remains ASSIGNED
      const secondRes = await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      expect(secondRes.body.status).toBe(JobStatus.ASSIGNED);
      expect(secondRes.body.scheduleVersion).toBe(1);
      expect(secondRes.body.assignedTechnicians).toHaveLength(2);

      // Adding a third technician to an ON_SITE job must not regress status
      await prisma.job.update({
        where: { id: job.id },
        data: { status: JobStatus.ON_SITE },
      });

      const thirdRes = await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techThreeId })
        .expect(201);

      expect(thirdRes.body.status).toBe(JobStatus.ON_SITE);
      expect(thirdRes.body.assignedTechnicians).toHaveLength(3);

      // Verify immutable assignment rows and events
      const assignments = await prisma.jobAssignment.findMany({
        where: { jobId: job.id },
      });
      expect(assignments).toHaveLength(3);
      for (const a of assignments) {
        expect(a.assignedById).toBe(dispatcherId);
        expect(a.unassignedAt).toBeNull();
      }

      const events = await prisma.jobEvent.findMany({
        where: { jobId: job.id, eventType: JobEventType.TECHNICIAN_ASSIGNED },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      expect(events).toHaveLength(3);
      expect(events[0].actorId).toBe(dispatcherId);
      expect(events[0].previousStatus).toBe(JobStatus.UNASSIGNED);
      expect(events[0].newStatus).toBe(JobStatus.ASSIGNED);
      expect(events[0].metadata).toEqual(
        expect.objectContaining({
          technicianId: techOneId,
          technicianName: 'Amit Kumar',
          statusChanged: true,
        }),
      );
      expect(events[1].actorId).toBe(dispatcherId);
      expect(events[1].previousStatus).toBeNull();
      expect(events[1].newStatus).toBeNull();
      expect(events[2].previousStatus).toBeNull();
      expect(events[2].newStatus).toBeNull();
    });

    it('rejects assignment mutations on archived and completed jobs and rolls back failed transactions cleanly', async () => {
      const archivedJob = await createJobViaApi(server1);
      await request(server1)
        .post(`/jobs/${archivedJob.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      await request(server1)
        .post(`/jobs/${archivedJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(409);

      const completedJob = await prisma.job.create({
        data: {
          customerName: 'Completed Customer',
          siteAddress: 'Done Street',
          workDescription: 'Fixed leak',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date('2026-12-17T10:00:00.000Z'),
          estimatedDurationMinutes: 60,
          status: JobStatus.COMPLETED,
          completionNote: 'Replaced valve',
          completedAt: new Date('2026-12-17T11:00:00.000Z'),
          createdById: dispatcherId,
        },
      });

      await request(server1)
        .post(`/jobs/${completedJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(409);

      // Rollback test: simulated event creation failure inside transaction leaves zero assignment or status change
      const rollbackJob = await createJobViaApi(server1);
      const txSpy = spyTransactionWithFailedEventInsert(
        'Simulated assignment event failure',
      );

      await expect(
        assignmentsService.assign(
          rollbackJob.id,
          { technicianId: techOneId },
          {
            id: dispatcherId,
            name: 'S3 Dispatcher',
            email: dispatcherEmail,
            role: UserRole.DISPATCHER,
          },
        ),
      ).rejects.toThrow('Simulated assignment event failure');

      txSpy.mockRestore();

      const persistedJob = await prisma.job.findUniqueOrThrow({
        where: { id: rollbackJob.id },
      });
      expect(persistedJob.status).toBe(JobStatus.UNASSIGNED);
      expect(
        await prisma.jobAssignment.count({ where: { jobId: rollbackJob.id } }),
      ).toBe(0);
      expect(
        await prisma.jobEvent.count({
          where: {
            jobId: rollbackJob.id,
            eventType: JobEventType.TECHNICIAN_ASSIGNED,
          },
        }),
      ).toBe(0);
    });
  });

  describe('3. Unassignment & Decision 14 Policy', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('preserves history, reverts ASSIGNED -> UNASSIGNED on last tech, and blocks last-tech removal on EN_ROUTE / ON_SITE', async () => {
      const job = await createJobViaApi(server1);

      const assign1 = await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      const assignment1Id = assign1.body.assignedTechnicians[0]
        .assignmentId as string;

      const assign2 = await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);
      const assignment2Id = assign2.body.assignedTechnicians.find(
        (t: { id: string }) => t.id === techTwoId,
      ).assignmentId as string;

      // Technician role cannot unassign
      await request(server1)
        .delete(`/jobs/${job.id}/assignments/${assignment1Id}`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(403);

      // Removing one of 2 technicians keeps status ASSIGNED
      const removeFirst = await request(server1)
        .delete(`/jobs/${job.id}/assignments/${assignment1Id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(removeFirst.body.status).toBe(JobStatus.ASSIGNED);
      expect(removeFirst.body.assignedTechnicians).toHaveLength(1);

      // Duplicate unassignment returns 409
      await request(server1)
        .delete(`/jobs/${job.id}/assignments/${assignment1Id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(409);

      // Assignment from another job returns 404
      const otherJob = await createJobViaApi(server1, {
        scheduledStartAt: '2026-12-18T12:00:00+05:30',
      });
      await request(server1)
        .delete(`/jobs/${otherJob.id}/assignments/${assignment2Id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(404);

      // EN_ROUTE with 1 technician -> removing last technician blocked with 409 and zero events
      await prisma.job.update({
        where: { id: job.id },
        data: { status: JobStatus.EN_ROUTE },
      });
      const eventsBeforeBlocked = await prisma.jobEvent.count({
        where: { jobId: job.id },
      });
      await request(server1)
        .delete(`/jobs/${job.id}/assignments/${assignment2Id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(409);
      expect(
        await prisma.jobEvent.count({ where: { jobId: job.id } }),
      ).toBe(eventsBeforeBlocked);

      // ON_SITE with 1 technician -> blocked with 409
      await prisma.job.update({
        where: { id: job.id },
        data: { status: JobStatus.ON_SITE },
      });
      await request(server1)
        .delete(`/jobs/${job.id}/assignments/${assignment2Id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(409);

      // Revert back to ASSIGNED -> removing final technician transitions status to UNASSIGNED
      await prisma.job.update({
        where: { id: job.id },
        data: { status: JobStatus.ASSIGNED },
      });

      const removeLast = await request(server1)
        .delete(`/jobs/${job.id}/assignments/${assignment2Id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      expect(removeLast.body.status).toBe(JobStatus.UNASSIGNED);
      expect(removeLast.body.assignedTechnicians).toEqual([]);

      const unassignEvents = await prisma.jobEvent.findMany({
        where: { jobId: job.id, eventType: JobEventType.TECHNICIAN_UNASSIGNED },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      expect(unassignEvents).toHaveLength(2);
      expect(unassignEvents[0].actorId).toBe(dispatcherId);
      expect(unassignEvents[0].previousStatus).toBeNull();
      expect(unassignEvents[0].newStatus).toBeNull();
      expect(unassignEvents[1].actorId).toBe(dispatcherId);
      expect(unassignEvents[1].previousStatus).toBe(JobStatus.ASSIGNED);
      expect(unassignEvents[1].newStatus).toBe(JobStatus.UNASSIGNED);
      expect(unassignEvents[1].metadata).toEqual(
        expect.objectContaining({
          assignmentId: assignment2Id,
          technicianId: techTwoId,
          remainingTechnicianCount: 0,
          statusChanged: true,
        }),
      );

      // Soft-unassigned rows still exist with audit columns populated
      const historyRows = await prisma.jobAssignment.findMany({
        where: { jobId: job.id },
        orderBy: { assignedAt: 'asc' },
      });
      expect(historyRows).toHaveLength(2);
      for (const row of historyRows) {
        expect(row.unassignedById).toBe(dispatcherId);
        expect(row.unassignedAt).not.toBeNull();
      }

      // Technician can be re-assigned to the same job after soft unassignment (new row)
      const reAdd = await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      expect(reAdd.body.status).toBe(JobStatus.ASSIGNED);
      expect(
        await prisma.jobAssignment.count({ where: { jobId: job.id } }),
      ).toBe(3);

      // Failed unassignment transaction rolls back assignment update and creates no event
      const activeIdForRollback = reAdd.body.assignedTechnicians[0]
        .assignmentId as string;
      const eventsBeforeRollback = await prisma.jobEvent.count({
        where: { jobId: job.id },
      });
      const txSpy = spyTransactionWithFailedEventInsert(
        'Simulated unassign event failure',
      );

      await expect(
        assignmentsService.unassign(job.id, activeIdForRollback, {
          id: dispatcherId,
          name: 'S3 Dispatcher',
          email: dispatcherEmail,
          role: UserRole.DISPATCHER,
        }),
      ).rejects.toThrow('Simulated unassign event failure');
      txSpy.mockRestore();

      const stillActiveAfterRollback =
        await prisma.jobAssignment.findUniqueOrThrow({
          where: { id: activeIdForRollback },
        });
      expect(stillActiveAfterRollback.unassignedAt).toBeNull();
      expect(await prisma.jobEvent.count({ where: { jobId: job.id } })).toBe(
        eventsBeforeRollback,
      );
    });
  });

  describe('4. Atomic Technician Reassignment', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('atomically replaces technicians on ASSIGNED and EN_ROUTE/ON_SITE jobs and preserves old assignment on failure', async () => {
      const job = await createJobViaApi(server1, {
        customerName: 'Reassign Target',
        scheduledStartAt: '2026-12-19T09:00:00+05:30',
      });
      const overlappingJob = await createJobViaApi(server1, {
        customerName: 'Busy Customer',
        scheduledStartAt: '2026-12-19T09:30:00+05:30',
      });

      const assignInitial = await request(server1)
        .post(`/jobs/${job.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      const initialAssignmentId = assignInitial.body.assignedTechnicians[0]
        .assignmentId as string;

      // Tech Two has an overlapping booking
      await request(server1)
        .post(`/jobs/${overlappingJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      // Reassign to busy Tech Two -> 409, old assignment intact, zero new events
      const eventsBefore = await prisma.jobEvent.count({ where: { jobId: job.id } });
      const busyReassign = await request(server1)
        .patch(`/jobs/${job.id}/assignments/${initialAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(409);

      expect(busyReassign.body.code).toBe('SCHEDULING_CONFLICT');
      expect(busyReassign.body.conflict.technicianName).toBe('Bina Verma');
      expect(busyReassign.body.conflict.conflictingJobId).toBe(overlappingJob.id);

      const stillActive = await prisma.jobAssignment.findUniqueOrThrow({
        where: { id: initialAssignmentId },
      });
      expect(stillActive.unassignedAt).toBeNull();
      expect(await prisma.jobEvent.count({ where: { jobId: job.id } })).toBe(
        eventsBefore,
      );

      // Reassign to inactive user -> 409
      await request(server1)
        .patch(`/jobs/${job.id}/assignments/${initialAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: inactiveTechId })
        .expect(409);

      // Reassign to same technician -> 409
      await request(server1)
        .patch(`/jobs/${job.id}/assignments/${initialAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(409);

      // Reassign using assignment ID belonging to another job -> 404
      await request(server1)
        .patch(`/jobs/${overlappingJob.id}/assignments/${initialAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techThreeId })
        .expect(404);

      // Advance job to ON_SITE and reassign atomically to free Tech Three -> succeeds and preserves ON_SITE
      await prisma.job.update({
        where: { id: job.id },
        data: { status: JobStatus.ON_SITE },
      });

      const reassignOk = await request(server1)
        .patch(`/jobs/${job.id}/assignments/${initialAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techThreeId })
        .expect(200);

      expect(reassignOk.body.status).toBe(JobStatus.ON_SITE);
      expect(reassignOk.body.assignedTechnicians).toHaveLength(1);
      expect(reassignOk.body.assignedTechnicians[0].id).toBe(techThreeId);

      // Reassigning the already-unassigned old assignment returns 409
      await request(server1)
        .patch(`/jobs/${job.id}/assignments/${initialAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(409);

      const oldRow = await prisma.jobAssignment.findUniqueOrThrow({
        where: { id: initialAssignmentId },
      });
      expect(oldRow.unassignedById).toBe(dispatcherId);
      expect(oldRow.unassignedAt).not.toBeNull();

      const jobEvents = await prisma.jobEvent.findMany({
        where: { jobId: job.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      expect(jobEvents.map((e) => e.eventType)).toEqual([
        JobEventType.JOB_CREATED,
        JobEventType.TECHNICIAN_ASSIGNED,
        JobEventType.TECHNICIAN_UNASSIGNED,
        JobEventType.TECHNICIAN_ASSIGNED,
      ]);

      // Transaction rollback on reassign preserves active assignment and writes zero events
      const currentAssignmentId = reassignOk.body.assignedTechnicians[0]
        .assignmentId as string;
      const txSpy = spyTransactionWithFailedEventInsert(
        'Simulated reassign event failure',
      );

      await expect(
        assignmentsService.reassign(
          job.id,
          currentAssignmentId,
          { technicianId: techOneId },
          {
            id: dispatcherId,
            name: 'S3 Dispatcher',
            email: dispatcherEmail,
            role: UserRole.DISPATCHER,
          },
        ),
      ).rejects.toThrow('Simulated reassign event failure');
      txSpy.mockRestore();

      const activeAfterRollback = await prisma.jobAssignment.findMany({
        where: { jobId: job.id, unassignedAt: null },
      });
      expect(activeAfterRollback).toHaveLength(1);
      expect(activeAfterRollback[0].id).toBe(currentAssignmentId);
      expect(activeAfterRollback[0].technicianId).toBe(techThreeId);
    });
  });

  describe('5. Overlap Boundary Matrix & JobsService.update() Integration', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('enforces all half-open boundary intervals, timezone equivalence, and completed/archived non-blocking rules', async () => {
      // Existing job: 09:00 - 10:00 (+05:30)
      const baseJob = await createJobViaApi(server1, {
        customerName: 'Base Window',
        scheduledStartAt: '2026-12-20T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });

      await request(server1)
        .post(`/jobs/${baseJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);

      const overlapCases = [
        {
          name: '09:30-10:30 overlaps 09:00-10:00',
          start: '2026-12-20T09:30:00+05:30',
          duration: 60,
          expected: 409,
        },
        {
          name: '09:00-09:30 overlaps 09:00-10:00',
          start: '2026-12-20T09:00:00+05:30',
          duration: 30,
          expected: 409,
        },
        {
          name: '08:30-09:30 overlaps 09:00-10:00',
          start: '2026-12-20T08:30:00+05:30',
          duration: 60,
          expected: 409,
        },
        {
          name: 'equivalent UTC instant (03:30Z) overlaps 09:00+05:30',
          start: '2026-12-20T03:30:00Z',
          duration: 30,
          expected: 409,
        },
        {
          name: '10:00-11:00 adjacent after allowed',
          start: '2026-12-20T10:00:00+05:30',
          duration: 60,
          expected: 201,
        },
        {
          name: '08:00-09:00 adjacent before allowed',
          start: '2026-12-20T08:00:00+05:30',
          duration: 60,
          expected: 201,
        },
        {
          name: 'Day 2 09:00-10:00 allowed',
          start: '2026-12-21T09:00:00+05:30',
          duration: 60,
          expected: 201,
        },
      ];

      for (const tc of overlapCases) {
        const candidate = await createJobViaApi(server1, {
          customerName: tc.name,
          scheduledStartAt: tc.start,
          estimatedDurationMinutes: tc.duration,
        });

        await request(server1)
          .post(`/jobs/${candidate.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId })
          .expect(tc.expected);
      }

      // Contained inside wider 09:00-11:00 window (Day 3)
      const wideJob = await createJobViaApi(server1, {
        customerName: 'Wide Window',
        scheduledStartAt: '2026-12-22T09:00:00+05:30',
        estimatedDurationMinutes: 120,
      });
      await request(server1)
        .post(`/jobs/${wideJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      const innerJob = await createJobViaApi(server1, {
        customerName: 'Inner Window',
        scheduledStartAt: '2026-12-22T09:30:00+05:30',
        estimatedDurationMinutes: 30,
      });
      await request(server1)
        .post(`/jobs/${innerJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(409);

      // Completed and archived jobs do NOT consume technician availability
      const completedOther = await prisma.job.create({
        data: {
          customerName: 'Completed Non-Blocking',
          siteAddress: 'Old Site',
          workDescription: 'Done',
          priority: JobPriority.LOW,
          scheduledStartAt: new Date('2026-12-23T09:00:00+05:30'),
          estimatedDurationMinutes: 60,
          status: JobStatus.COMPLETED,
          completionNote: 'Completed work',
          completedAt: new Date('2026-12-23T10:00:00+05:30'),
          createdById: dispatcherId,
          assignments: {
            create: {
              technicianId: techThreeId,
              assignedById: dispatcherId,
            },
          },
        },
      });
      expect(completedOther.id).toBeDefined();

      const archivedOther = await createJobViaApi(server1, {
        customerName: 'Archived Non-Blocking',
        scheduledStartAt: '2026-12-23T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      await request(server1)
        .post(`/jobs/${archivedOther.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techThreeId })
        .expect(201);
      await request(server1)
        .post(`/jobs/${archivedOther.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      const newActiveSameSlot = await createJobViaApi(server1, {
        customerName: 'Fresh Booking Same Slot',
        scheduledStartAt: '2026-12-23T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      await request(server1)
        .post(`/jobs/${newActiveSameSlot.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techThreeId })
        .expect(201);

      // Restoring archivedOther while techThree is now booked on newActiveSameSlot -> 409!
      await request(server1)
        .post(`/jobs/${archivedOther.id}/restore`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(409);
    });

    it('validates schedule changes in PATCH /jobs/:id across all assigned technicians and permits unassigned/descriptive edits', async () => {
      // Job A: 09:00-10:00 assigned to Tech 1 and Tech 2
      const jobA = await createJobViaApi(server1, {
        customerName: 'Shared Job A',
        scheduledStartAt: '2026-12-24T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      await request(server1)
        .post(`/jobs/${jobA.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      await request(server1)
        .post(`/jobs/${jobA.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      // Job B: 10:00-11:00 assigned ONLY to Tech 2
      const jobB = await createJobViaApi(server1, {
        customerName: 'Tech Two Job B',
        scheduledStartAt: '2026-12-24T10:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      await request(server1)
        .post(`/jobs/${jobB.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      // Extending Job A duration from 60 -> 90 (09:00-10:30) conflicts with Tech 2's Job B -> entire update fails (409)
      const durationConflict = await request(server1)
        .patch(`/jobs/${jobA.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          customerName: 'Should Rollback Name',
          estimatedDurationMinutes: 90,
        })
        .expect(409);

      expect(durationConflict.body.code).toBe('SCHEDULING_CONFLICT');
      expect(durationConflict.body.conflict.technicianId).toBe(techTwoId);

      // Moving Job A start time to 10:30 also conflicts with Tech 2's Job B
      await request(server1)
        .patch(`/jobs/${jobA.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduledStartAt: '2026-12-24T10:30:00+05:30' })
        .expect(409);

      const persistedA = await prisma.job.findUniqueOrThrow({
        where: { id: jobA.id },
      });
      expect(persistedA.customerName).toBe('Shared Job A');
      expect(persistedA.scheduleVersion).toBe(1);

      // Descriptive edit on Job A succeeds without conflict check
      await request(server1)
        .patch(`/jobs/${jobA.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ customerName: 'Shared Job A Updated' })
        .expect(200);

      // Moving Job A away from conflict (11:00-12:00) succeeds and increments scheduleVersion
      const movedRes = await request(server1)
        .patch(`/jobs/${jobA.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduledStartAt: '2026-12-24T11:00:00+05:30' })
        .expect(200);
      expect(movedRes.body.scheduleVersion).toBe(2);

      // Unassigned job can be rescheduled onto 10:00-11:00 without technician conflict checks
      const unassignedJob = await createJobViaApi(server1, {
        customerName: 'Unassigned Job',
        scheduledStartAt: '2026-12-24T14:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const movedUnassigned = await request(server1)
        .patch(`/jobs/${unassignedJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduledStartAt: '2026-12-24T10:00:00+05:30' })
        .expect(200);
      expect(movedUnassigned.body.scheduleVersion).toBe(2);
    });
  });

  describe('6. Multi-Instance PostgreSQL Concurrency Suite', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('Test A (Double booking): allows only one of two concurrent overlapping assignments', async () => {
      const jobA = await createJobViaApi(server1, {
        customerName: 'Concurrent Job A',
        scheduledStartAt: '2026-12-25T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const jobB = await createJobViaApi(server2, {
        customerName: 'Concurrent Job B',
        scheduledStartAt: '2026-12-25T09:30:00+05:30',
        estimatedDurationMinutes: 60,
      });

      const [resA, resB] = await Promise.all([
        request(server1)
          .post(`/jobs/${jobA.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
        request(server2)
          .post(`/jobs/${jobB.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
      ]);

      expect([resA.status, resB.status].sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);

      const activeForTechOne = await prisma.jobAssignment.findMany({
        where: { technicianId: techOneId, unassignedAt: null },
      });
      expect(activeForTechOne).toHaveLength(1);

      const winnerJobId = resA.status === 201 ? jobA.id : jobB.id;
      const loserJobId = resA.status === 201 ? jobB.id : jobA.id;
      expect(activeForTechOne[0].jobId).toBe(winnerJobId);

      const winnerJob = await prisma.job.findUniqueOrThrow({
        where: { id: winnerJobId },
      });
      const loserJob = await prisma.job.findUniqueOrThrow({
        where: { id: loserJobId },
      });
      expect(winnerJob.status).toBe(JobStatus.ASSIGNED);
      expect(loserJob.status).toBe(JobStatus.UNASSIGNED);

      expect(
        await prisma.jobEvent.count({
          where: {
            jobId: winnerJobId,
            eventType: JobEventType.TECHNICIAN_ASSIGNED,
          },
        }),
      ).toBe(1);
      expect(
        await prisma.jobEvent.count({
          where: {
            jobId: loserJobId,
            eventType: JobEventType.TECHNICIAN_ASSIGNED,
          },
        }),
      ).toBe(0);
    });

    it('Test B (Same job, same technician): prevents duplicate active assignment under concurrency', async () => {
      const job = await createJobViaApi(server1);

      const [r1, r2] = await Promise.all([
        request(server1)
          .post(`/jobs/${job.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
        request(server2)
          .post(`/jobs/${job.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
      ]);

      expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([201, 409]);

      const rows = await prisma.jobAssignment.findMany({
        where: { jobId: job.id, technicianId: techOneId, unassignedAt: null },
      });
      expect(rows).toHaveLength(1);
      expect(
        await prisma.jobEvent.count({
          where: { jobId: job.id, eventType: JobEventType.TECHNICIAN_ASSIGNED },
        }),
      ).toBe(1);
    });

    it('Test C (Multiple technicians, same job): allows both distinct concurrent assignments cleanly', async () => {
      const job = await createJobViaApi(server1);

      const [r1, r2] = await Promise.all([
        request(server1)
          .post(`/jobs/${job.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
        request(server2)
          .post(`/jobs/${job.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techTwoId }),
      ]);

      expect(r1.status).toBe(201);
      expect(r2.status).toBe(201);

      const persistedJob = await prisma.job.findUniqueOrThrow({
        where: { id: job.id },
      });
      expect(persistedJob.status).toBe(JobStatus.ASSIGNED);

      const activeAssignments = await prisma.jobAssignment.findMany({
        where: { jobId: job.id, unassignedAt: null },
      });
      expect(activeAssignments).toHaveLength(2);
      expect(
        await prisma.jobEvent.count({
          where: { jobId: job.id, eventType: JobEventType.TECHNICIAN_ASSIGNED },
        }),
      ).toBe(2);
    });

    it('Test D (Schedule update vs assignment): prevents overlapping committed schedule via technician lock', async () => {
      const job1 = await createJobViaApi(server1, {
        customerName: 'Rescheduled Job 1',
        scheduledStartAt: '2026-12-26T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const job2 = await createJobViaApi(server1, {
        customerName: 'Assigned Job 2',
        scheduledStartAt: '2026-12-26T11:00:00+05:30',
        estimatedDurationMinutes: 60,
      });

      await request(server1)
        .post(`/jobs/${job1.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);

      const [updateRes, assignRes] = await Promise.all([
        request(server1)
          .patch(`/jobs/${job1.id}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ scheduledStartAt: '2026-12-26T11:00:00+05:30' }),
        request(server2)
          .post(`/jobs/${job2.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
      ]);

      const successes = [updateRes.status === 200, assignRes.status === 201].filter(
        Boolean,
      ).length;
      expect(successes).toBe(1);
      if (updateRes.status === 200) {
        expect(assignRes.status).toBe(409);
      } else {
        expect(updateRes.status).toBe(409);
      }

      const activeJobsForTech = await prisma.job.findMany({
        where: {
          archivedAt: null,
          status: { not: JobStatus.COMPLETED },
          assignments: { some: { technicianId: techOneId, unassignedAt: null } },
        },
      });
      expect(activeJobsForTech).toHaveLength(1);
    });

    it('Test E (Concurrent schedule changes): serializes shared-technician reschedules across two jobs', async () => {
      const job1 = await createJobViaApi(server1, {
        customerName: 'Schedule Race 1',
        scheduledStartAt: '2026-12-27T08:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const job2 = await createJobViaApi(server1, {
        customerName: 'Schedule Race 2',
        scheduledStartAt: '2026-12-27T14:00:00+05:30',
        estimatedDurationMinutes: 60,
      });

      await request(server1)
        .post(`/jobs/${job1.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      await request(server1)
        .post(`/jobs/${job2.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);

      const [res1, res2] = await Promise.all([
        request(server1)
          .patch(`/jobs/${job1.id}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ scheduledStartAt: '2026-12-27T11:00:00+05:30' }),
        request(server2)
          .patch(`/jobs/${job2.id}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ scheduledStartAt: '2026-12-27T11:30:00+05:30' }),
      ]);

      expect([res1.status, res2.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);

      const [p1, p2] = await Promise.all([
        prisma.job.findUniqueOrThrow({ where: { id: job1.id } }),
        prisma.job.findUniqueOrThrow({ where: { id: job2.id } }),
      ]);
      const p1End =
        p1.scheduledStartAt.getTime() + p1.estimatedDurationMinutes * 60_000;
      const p2End =
        p2.scheduledStartAt.getTime() + p2.estimatedDurationMinutes * 60_000;
      const overlaps =
        p1.scheduledStartAt.getTime() < p2End &&
        p1End > p2.scheduledStartAt.getTime();
      expect(overlaps).toBe(false);
    });

    it('Test F (Reassignment race): avoids deadlocks on opposite-order locks and blocks double-booking', async () => {
      // Scenario 1: two overlapping jobs concurrently reassign to shared Tech Three
      const job1 = await createJobViaApi(server1, {
        customerName: 'Reassign Race 1',
        scheduledStartAt: '2026-12-28T09:00:00+05:30',
      });
      const job2 = await createJobViaApi(server1, {
        customerName: 'Reassign Race 2',
        scheduledStartAt: '2026-12-28T09:30:00+05:30',
      });

      const a1Res = await request(server1)
        .post(`/jobs/${job1.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      const a2Res = await request(server1)
        .post(`/jobs/${job2.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      const a1Id = a1Res.body.assignedTechnicians[0].assignmentId as string;
      const a2Id = a2Res.body.assignedTechnicians[0].assignmentId as string;

      const [race1, race2] = await Promise.all([
        request(server1)
          .patch(`/jobs/${job1.id}/assignments/${a1Id}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techThreeId }),
        request(server2)
          .patch(`/jobs/${job2.id}/assignments/${a2Id}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techThreeId }),
      ]);

      expect([race1.status, race2.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);

      expect(
        await prisma.jobAssignment.count({
          where: { technicianId: techThreeId, unassignedAt: null },
        }),
      ).toBe(1);

      // Loser job keeps its original active assignment untouched
      const loserJobId = race1.status === 200 ? job2.id : job1.id;
      const loserExpectedTechId = race1.status === 200 ? techTwoId : techOneId;
      const loserActive = await prisma.jobAssignment.findMany({
        where: { jobId: loserJobId, unassignedAt: null },
      });
      expect(loserActive).toHaveLength(1);
      expect(loserActive[0].technicianId).toBe(loserExpectedTechId);

      // Scenario 2: opposite-order shared technician locking (Tech1 -> Tech2 vs Tech2 -> Tech1) on non-overlapping jobs
      const nonOverlapA = await createJobViaApi(server1, {
        customerName: 'Swap Non-Overlap A',
        scheduledStartAt: '2026-12-29T08:00:00+05:30',
      });
      const nonOverlapB = await createJobViaApi(server1, {
        customerName: 'Swap Non-Overlap B',
        scheduledStartAt: '2026-12-29T12:00:00+05:30',
      });

      const swapARes = await request(server1)
        .post(`/jobs/${nonOverlapA.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      const swapBRes = await request(server1)
        .post(`/jobs/${nonOverlapB.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techTwoId })
        .expect(201);

      const swapAId = swapARes.body.assignedTechnicians[0].assignmentId as string;
      const swapBId = swapBRes.body.assignedTechnicians[0].assignmentId as string;

      const [swap1, swap2] = await Promise.all([
        request(server1)
          .patch(`/jobs/${nonOverlapA.id}/assignments/${swapAId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techTwoId }),
        request(server2)
          .patch(`/jobs/${nonOverlapB.id}/assignments/${swapBId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
      ]);

      expect(swap1.status).toBe(200);
      expect(swap2.status).toBe(200);
    });

    it('Test G (Last technician removal & archive race): preserves Decision 14 and archive invariants', async () => {
      // 1. Concurrent removal of last assignment on ASSIGNED job -> [200, 409], status UNASSIGNED
      const assignedJob = await createJobViaApi(server1, {
        scheduledStartAt: '2026-12-30T08:00:00+05:30',
      });
      const assignRes = await request(server1)
        .post(`/jobs/${assignedJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      const assignmentId = assignRes.body.assignedTechnicians[0]
        .assignmentId as string;

      const [del1, del2] = await Promise.all([
        request(server1)
          .delete(`/jobs/${assignedJob.id}/assignments/${assignmentId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
        request(server2)
          .delete(`/jobs/${assignedJob.id}/assignments/${assignmentId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
      ]);

      expect([del1.status, del2.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      const finalAssignedJob = await prisma.job.findUniqueOrThrow({
        where: { id: assignedJob.id },
      });
      expect(finalAssignedJob.status).toBe(JobStatus.UNASSIGNED);
      expect(
        await prisma.jobEvent.count({
          where: {
            jobId: assignedJob.id,
            eventType: JobEventType.TECHNICIAN_UNASSIGNED,
          },
        }),
      ).toBe(1);

      // 2. Unassign racing with new assign on EN_ROUTE job: never reaches 0 technicians
      const enRouteJob = await createJobViaApi(server1, {
        scheduledStartAt: '2026-12-30T11:00:00+05:30',
      });
      const enRouteAssign = await request(server1)
        .post(`/jobs/${enRouteJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
      const enRouteAssignmentId = enRouteAssign.body.assignedTechnicians[0]
        .assignmentId as string;

      await prisma.job.update({
        where: { id: enRouteJob.id },
        data: { status: JobStatus.EN_ROUTE },
      });

      const [removeEnRoute, addEnRoute] = await Promise.all([
        request(server1)
          .delete(`/jobs/${enRouteJob.id}/assignments/${enRouteAssignmentId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
        request(server2)
          .post(`/jobs/${enRouteJob.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techTwoId }),
      ]);

      expect(addEnRoute.status).toBe(201);
      expect([200, 409]).toContain(removeEnRoute.status);

      const remainingEnRouteActive = await prisma.jobAssignment.count({
        where: { jobId: enRouteJob.id, unassignedAt: null },
      });
      expect(remainingEnRouteActive).toBeGreaterThanOrEqual(1);

      // 3. Assignment racing with archive on the same job
      const raceArchiveJob = await createJobViaApi(server1, {
        scheduledStartAt: '2026-12-30T15:00:00+05:30',
      });
      const [assignRace, archiveRace] = await Promise.all([
        request(server1)
          .post(`/jobs/${raceArchiveJob.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techThreeId }),
        request(server2)
          .post(`/jobs/${raceArchiveJob.id}/archive`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
      ]);

      expect(archiveRace.status).toBe(200);
      expect([201, 409]).toContain(assignRace.status);

      const persistedArchiveRace = await prisma.job.findUniqueOrThrow({
        where: { id: raceArchiveJob.id },
      });
      expect(persistedArchiveRace.archivedAt).not.toBeNull();

      const activeAfterArchiveRace = await prisma.jobAssignment.count({
        where: { jobId: raceArchiveJob.id, unassignedAt: null },
      });
      expect(activeAfterArchiveRace).toBe(assignRace.status === 201 ? 1 : 0);
    });
  });
});
