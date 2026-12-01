import { ConflictException, INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JobEventType, JobPriority, JobStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JobEventService } from '../src/events/job-event.service';
import { JobsService } from '../src/jobs/jobs.service';
import { PartsService } from '../src/parts/parts.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  truncateAllTables,
} from './helpers/test-db';

describe('Session 4 Lifecycle, Parts Used, Notes, Timeline & Concurrency (e2e)', () => {
  let app1: INestApplication;
  let app2: INestApplication;
  let server1: App;
  let server2: App;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let jobsService: JobsService;
  let partsService: PartsService;
  let jobEventService: JobEventService;

  const dispatcherEmail = 's4.disp@dispatch.local';
  const dispatcherPassword = 'S4DispatcherPassword!123';
  const techOneEmail = 's4.tech1@dispatch.local';
  const techOnePassword = 'S4TechOnePassword!123';
  const techTwoEmail = 's4.tech2@dispatch.local';
  const techTwoPassword = 'S4TechTwoPassword!123';
  const inactiveTechEmail = 's4.inactive@dispatch.local';
  const inactiveTechPassword = 'S4InactivePassword!123';

  let dispatcherId: string;
  let techOneId: string;
  let techTwoId: string;
  let inactiveTechId: string;

  let dispatcherToken: string;
  let techOneToken: string;
  let techTwoToken: string;
  let inactiveTechToken: string;

  async function resetJobTablesOnly(): Promise<void> {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs" RESTART IDENTITY CASCADE`,
    );
  }

  async function createJob(
    overrides?: Partial<{
      customerName: string;
      siteAddress: string;
      description: string;
      priority: JobPriority;
      scheduledStartAt: string;
      estimatedDurationMinutes: number;
    }>,
  ) {
    const res = await request(server1)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: overrides?.customerName ?? 'S4 Test Customer',
        siteAddress: overrides?.siteAddress ?? '101 Lifecycle Road',
        description: overrides?.description ?? 'Repair HVAC unit',
        priority: overrides?.priority ?? JobPriority.NORMAL,
        scheduledStartAt:
          overrides?.scheduledStartAt ?? '2026-12-20T09:00:00+05:30',
        estimatedDurationMinutes: overrides?.estimatedDurationMinutes ?? 60,
      })
      .expect(201);

    return res.body as {
      id: string;
      status: JobStatus;
      updatedAt: string;
      completedAt: string | null;
      completionNote: string | null;
      assignedTechnicians: Array<{
        assignmentId: string;
        id: string;
        name: string;
      }>;
    };
  }

  async function assignTechnician(jobId: string, technicianId: string) {
    const res = await request(server1)
      .post(`/jobs/${jobId}/assignments`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ technicianId })
      .expect(201);

    return res.body as {
      id: string;
      status: JobStatus;
      updatedAt: string;
      assignedTechnicians: Array<{
        assignmentId: string;
        id: string;
        name: string;
      }>;
    };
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

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    app1 = await createTestApp();
    app2 = await createTestApp();
    server1 = app1.getHttpServer() as App;
    server2 = app2.getHttpServer() as App;
    prisma = app1.get(PrismaService);
    jwtService = app1.get(JwtService);
    jobsService = app1.get(JobsService);
    partsService = app1.get(PartsService);
    jobEventService = app1.get(JobEventService);

    await truncateAllTables(prisma);

    const [dispHash, t1Hash, t2Hash, inactiveHash] = await Promise.all([
      argon2.hash(dispatcherPassword, { type: argon2.argon2id }),
      argon2.hash(techOnePassword, { type: argon2.argon2id }),
      argon2.hash(techTwoPassword, { type: argon2.argon2id }),
      argon2.hash(inactiveTechPassword, { type: argon2.argon2id }),
    ]);

    const [disp, t1, t2, inactive] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'S4 Dispatcher',
          email: dispatcherEmail,
          passwordHash: dispHash,
          role: UserRole.DISPATCHER,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'S4 Tech One',
          email: techOneEmail,
          passwordHash: t1Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'S4 Tech Two',
          email: techTwoEmail,
          passwordHash: t2Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'S4 Inactive Tech',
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

    const t2Login = await request(server1)
      .post('/auth/login')
      .send({ email: techTwoEmail, password: techTwoPassword })
      .expect(200);
    techTwoToken = t2Login.body.accessToken as string;

    inactiveTechToken = await jwtService.signAsync({ sub: inactiveTechId });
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

  beforeEach(async () => {
    await resetJobTablesOnly();
  });

  describe('A. Job Lifecycle State Machine', () => {
    it('advances ASSIGNED -> EN_ROUTE -> ON_SITE -> COMPLETED with parts & note and records accurate events', async () => {
      const created = await createJob();
      const assigned = await assignTechnician(created.id, techOneId);
      expect(assigned.status).toBe(JobStatus.ASSIGNED);

      // ASSIGNED -> EN_ROUTE
      const enRouteRes = await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: assigned.updatedAt,
        })
        .expect(200);
      expect(enRouteRes.body.status).toBe(JobStatus.EN_ROUTE);
      expect(enRouteRes.body.completedAt).toBeNull();

      // EN_ROUTE -> ON_SITE
      const onSiteRes = await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.ON_SITE,
          expectedUpdatedAt: enRouteRes.body.updatedAt,
        })
        .expect(200);
      expect(onSiteRes.body.status).toBe(JobStatus.ON_SITE);

      // Record required part
      await request(server1)
        .post(`/jobs/${created.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Compressor Relay', quantity: '2' })
        .expect(201);

      // ON_SITE -> COMPLETED
      const completedRes = await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: '  Replaced compressor relay and tested cooling.  ',
          expectedUpdatedAt: onSiteRes.body.updatedAt,
        })
        .expect(200);

      expect(completedRes.body.status).toBe(JobStatus.COMPLETED);
      expect(completedRes.body.completionNote).toBe(
        'Replaced compressor relay and tested cooling.',
      );
      expect(completedRes.body.completedAt).toEqual(expect.any(String));

      const events = await prisma.jobEvent.findMany({
        where: { jobId: created.id },
        orderBy: { eventSequence: 'asc' },
      });

      expect(events.map((e) => e.eventType)).toEqual([
        JobEventType.JOB_CREATED,
        JobEventType.TECHNICIAN_ASSIGNED,
        JobEventType.STATUS_CHANGED,
        JobEventType.STATUS_CHANGED,
        JobEventType.PART_RECORDED,
        JobEventType.JOB_COMPLETED,
      ]);

      expect(events[2]).toMatchObject({
        eventSequence: 3,
        eventType: JobEventType.STATUS_CHANGED,
        previousStatus: JobStatus.ASSIGNED,
        newStatus: JobStatus.EN_ROUTE,
        actorId: techOneId,
      });
      expect(events[3]).toMatchObject({
        eventSequence: 4,
        eventType: JobEventType.STATUS_CHANGED,
        previousStatus: JobStatus.EN_ROUTE,
        newStatus: JobStatus.ON_SITE,
        actorId: techOneId,
      });
      expect(events[5]).toMatchObject({
        eventSequence: 6,
        eventType: JobEventType.JOB_COMPLETED,
        previousStatus: JobStatus.ON_SITE,
        newStatus: JobStatus.COMPLETED,
        actorId: techOneId,
        metadata: expect.objectContaining({
          completionNote: 'Replaced compressor relay and tested cooling.',
          partsCount: 1,
        }),
      });
    });

    it('rejects every invalid skipped, backward, same-state, UNASSIGNED, COMPLETED, and archived transition', async () => {
      // 1. UNASSIGNED job: HTTP tech receives 404 concealment; service rejects UNASSIGNED transition with 409
      const unassignedJob = await createJob();
      for (const target of [
        JobStatus.EN_ROUTE,
        JobStatus.ON_SITE,
        JobStatus.COMPLETED,
      ]) {
        await request(server1)
          .patch(`/jobs/${unassignedJob.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: target,
            expectedUpdatedAt: unassignedJob.updatedAt,
            ...(target === JobStatus.COMPLETED
              ? { completionNote: 'Should not pass' }
              : {}),
          })
          .expect(404);
      }

      // Service-level guard when status is UNASSIGNED even if assignment row existed
      await prisma.jobAssignment.create({
        data: {
          jobId: unassignedJob.id,
          technicianId: techOneId,
          assignedById: dispatcherId,
        },
      });
      await expect(
        jobsService.transitionStatus(
          unassignedJob.id,
          {
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: unassignedJob.updatedAt,
          },
          {
            id: techOneId,
            name: 'S4 Tech One',
            email: techOneEmail,
            role: UserRole.TECHNICIAN,
          },
        ),
      ).rejects.toThrow(ConflictException);

      // 2. ASSIGNED invalid transitions
      const job = await createJob({
        scheduledStartAt: '2026-12-21T09:00:00+05:30',
      });
      let current = await assignTechnician(job.id, techOneId);
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Valve', quantity: '1' })
        .expect(201);

      for (const invalidTarget of [
        JobStatus.UNASSIGNED,
        JobStatus.ASSIGNED,
        JobStatus.ON_SITE,
        JobStatus.COMPLETED,
      ]) {
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: invalidTarget,
            expectedUpdatedAt: current.updatedAt,
            ...(invalidTarget === JobStatus.COMPLETED
              ? { completionNote: 'Skipped' }
              : {}),
          })
          .expect(409);
      }

      // Advance to EN_ROUTE
      current = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: current.updatedAt,
          })
          .expect(200)
      ).body;

      // 3. EN_ROUTE invalid transitions
      for (const invalidTarget of [
        JobStatus.UNASSIGNED,
        JobStatus.ASSIGNED,
        JobStatus.EN_ROUTE,
        JobStatus.COMPLETED,
      ]) {
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: invalidTarget,
            expectedUpdatedAt: current.updatedAt,
            ...(invalidTarget === JobStatus.COMPLETED
              ? { completionNote: 'Skipped' }
              : {}),
          })
          .expect(409);
      }

      // Advance to ON_SITE
      current = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.ON_SITE,
            expectedUpdatedAt: current.updatedAt,
          })
          .expect(200)
      ).body;

      // 4. ON_SITE invalid transitions
      for (const invalidTarget of [
        JobStatus.UNASSIGNED,
        JobStatus.ASSIGNED,
        JobStatus.EN_ROUTE,
        JobStatus.ON_SITE,
      ]) {
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: invalidTarget,
            expectedUpdatedAt: current.updatedAt,
          })
          .expect(409);
      }

      // 5. Archived job cannot transition
      const archivedRes = await request(server1)
        .post(`/jobs/${job.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'Archived job attempt',
          expectedUpdatedAt: archivedRes.body.updatedAt,
        })
        .expect(409);

      // Restore and complete
      const restoredRes = await request(server1)
        .post(`/jobs/${job.id}/restore`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      const completedRes = await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'Done properly',
          expectedUpdatedAt: restoredRes.body.updatedAt,
        })
        .expect(200);

      // 6. COMPLETED is terminal for all target statuses
      for (const anyStatus of Object.values(JobStatus)) {
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: anyStatus,
            expectedUpdatedAt: completedRes.body.updatedAt,
            ...(anyStatus === JobStatus.COMPLETED
              ? { completionNote: 'Retry complete' }
              : {}),
          })
          .expect(409);
      }
    });

    it('enforces RBAC, expectedUpdatedAt, forged-field rejection, multi-tech collaboration, and removed/inactive tech checks', async () => {
      const created = await createJob();
      const assigned = await assignTechnician(created.id, techOneId);
      const bothAssigned = await assignTechnician(created.id, techTwoId);
      const techOneAssignmentId = bothAssigned.assignedTechnicians.find(
        (t) => t.id === techOneId,
      )!.assignmentId;

      // Dispatcher cannot advance lifecycle
      await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: bothAssigned.updatedAt,
        })
        .expect(403);

      // Inactive technician rejected at JWT validation (401)
      await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${inactiveTechToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: bothAssigned.updatedAt,
        })
        .expect(401);

      // Missing expectedUpdatedAt rejected (400)
      await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ status: JobStatus.EN_ROUTE })
        .expect(400);

      // Forged fields rejected (400)
      await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: bothAssigned.updatedAt,
          actorId: techTwoId,
          completedAt: '2026-12-20T10:00:00Z',
        })
        .expect(400);

      // completionNote disallowed on non-COMPLETED transition (400)
      await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: bothAssigned.updatedAt,
          completionNote: 'Too early',
        })
        .expect(400);

      // Stale expectedUpdatedAt returns 409
      await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: created.updatedAt, // stale pre-assignment timestamp
        })
        .expect(409);

      // Tech One advances ASSIGNED -> EN_ROUTE
      const enRouteRes = await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: bothAssigned.updatedAt,
        })
        .expect(200);

      // Multi-technician: Tech Two advances shared job EN_ROUTE -> ON_SITE
      const onSiteRes = await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techTwoToken}`)
        .send({
          status: JobStatus.ON_SITE,
          expectedUpdatedAt: enRouteRes.body.updatedAt,
        })
        .expect(200);
      expect(onSiteRes.body.status).toBe(JobStatus.ON_SITE);

      // Remove Tech One: Tech One immediately receives 404 concealment
      await request(server1)
        .delete(`/jobs/${created.id}/assignments/${techOneAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      await request(server1)
        .patch(`/jobs/${created.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'Removed tech attempt',
          expectedUpdatedAt: onSiteRes.body.updatedAt,
        })
        .expect(404);
      expect(assigned.id).toBe(created.id);
    });
  });

  describe('B. Completion Gate & Scheduling Availability Release', () => {
    it('enforces completionNote and >=1 PartUsage gate, rollback on event insert failure, and releases technician availability', async () => {
      const job = await createJob({
        scheduledStartAt: '2026-12-22T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const assigned = await assignTechnician(job.id, techOneId);

      const enRoute = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: assigned.updatedAt,
          })
          .expect(200)
      ).body;

      const onSite = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.ON_SITE,
            expectedUpdatedAt: enRoute.updatedAt,
          })
          .expect(200)
      ).body;

      // Missing completionNote -> 400
      await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          expectedUpdatedAt: onSite.updatedAt,
        })
        .expect(400);

      // Whitespace-only completionNote -> 400
      await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: '    \n\t   ',
          expectedUpdatedAt: onSite.updatedAt,
        })
        .expect(400);

      // Overlong completionNote (4001 chars) -> 400
      await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'x'.repeat(4001),
          expectedUpdatedAt: onSite.updatedAt,
        })
        .expect(400);

      // Zero parts -> 409 and state stays ON_SITE with null completedAt/completionNote
      await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'Tried without parts',
          expectedUpdatedAt: onSite.updatedAt,
        })
        .expect(409);

      const afterZeroParts = await prisma.job.findUniqueOrThrow({
        where: { id: job.id },
      });
      expect(afterZeroParts.status).toBe(JobStatus.ON_SITE);
      expect(afterZeroParts.completedAt).toBeNull();
      expect(afterZeroParts.completionNote).toBeNull();

      // Overlapping job is blocked while ON_SITE
      const overlappingJob = await createJob({
        customerName: 'Overlap While On Site',
        scheduledStartAt: '2026-12-22T09:30:00+05:30',
        estimatedDurationMinutes: 60,
      });
      await request(server1)
        .post(`/jobs/${overlappingJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(409);

      // Record 2 parts
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Capacitor', quantity: '1' })
        .expect(201);
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Copper Tubing', quantity: '2.50' })
        .expect(201);

      const latestBeforeComplete = await prisma.job.findUniqueOrThrow({
        where: { id: job.id },
      });
      const seqBeforeFail = latestBeforeComplete.lastEventSequence;

      // Simulated event insert failure rolls back completion atomically
      const spy = spyTransactionWithFailedEventInsert(
        'Simulated JOB_COMPLETED event failure',
      );
      await expect(
        jobsService.transitionStatus(
          job.id,
          {
            status: JobStatus.COMPLETED,
            completionNote: 'Rollback test',
            expectedUpdatedAt: latestBeforeComplete.updatedAt.toISOString(),
          },
          {
            id: techOneId,
            name: 'S4 Tech One',
            email: techOneEmail,
            role: UserRole.TECHNICIAN,
          },
        ),
      ).rejects.toThrow('Simulated JOB_COMPLETED event failure');
      spy.mockRestore();

      const afterRollback = await prisma.job.findUniqueOrThrow({
        where: { id: job.id },
      });
      expect(afterRollback.status).toBe(JobStatus.ON_SITE);
      expect(afterRollback.completedAt).toBeNull();
      expect(afterRollback.completionNote).toBeNull();
      expect(afterRollback.lastEventSequence).toBe(seqBeforeFail);

      // Max length completion note (4000 chars) succeeds
      const maxNote = 'A'.repeat(4000);
      const completed = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.COMPLETED,
            completionNote: maxNote,
            expectedUpdatedAt: afterRollback.updatedAt.toISOString(),
          })
          .expect(200)
      ).body;

      expect(completed.status).toBe(JobStatus.COMPLETED);
      expect(completed.completionNote).toBe(maxNote);
      expect(completed.completedAt).toEqual(expect.any(String));

      const completedEvent = await prisma.jobEvent.findFirstOrThrow({
        where: { jobId: job.id, eventType: JobEventType.JOB_COMPLETED },
      });
      expect(completedEvent.metadata).toEqual(
        expect.objectContaining({
          partsCount: 2,
          completionNote: maxNote,
        }),
      );

      // Completed job no longer blocks overlapping assignment for Tech One
      await request(server1)
        .post(`/jobs/${overlappingJob.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techOneId })
        .expect(201);
    });
  });

  describe('C. Parts-Used Recording & Validation', () => {
    it('validates quantities, partName, RBAC, job states, pagination, and atomic rollback', async () => {
      const unassignedJob = await createJob();
      const job = await createJob({
        scheduledStartAt: '2026-12-23T09:00:00+05:30',
      });
      await assignTechnician(job.id, techOneId);

      // Wrong technician / unassigned job concealed with 404
      await request(server1)
        .post(`/jobs/${unassignedJob.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Filter', quantity: '1' })
        .expect(404);
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techTwoToken}`)
        .send({ partName: 'Filter', quantity: '1' })
        .expect(404);
      await request(server1)
        .get(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techTwoToken}`)
        .expect(404);

      // Dispatcher cannot record parts (403)
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ partName: 'Filter', quantity: '1' })
        .expect(403);

      // Invalid quantities -> 400
      for (const badQty of [
        '0',
        '0.00',
        '-1',
        '-0.01',
        '1.234',
        '0.001',
        '100000000',
        '100000000.00',
        '.5',
        '1.',
        '+1',
        '1e3',
        'abc',
        '',
        '   ',
        0,
        -2,
        1.234,
      ]) {
        await request(server1)
          .post(`/jobs/${job.id}/parts`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({ partName: 'Relay', quantity: badQty })
          .expect(400);
      }

      // Invalid part names & forged fields -> 400
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: '   ', quantity: '1' })
        .expect(400);
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'P'.repeat(201), quantity: '1' })
        .expect(400);
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          partName: 'Relay',
          quantity: '1',
          recordedById: dispatcherId,
          jobId: unassignedJob.id,
        })
        .expect(400);

      // Valid integer, decimal, boundary 0.01, max 99999999.99, and 200-char name
      const p1 = await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: '  Seal Kit  ', quantity: '0.01' })
        .expect(201);
      expect(p1.body).toMatchObject({
        jobId: job.id,
        partName: 'Seal Kit',
        quantity: '0.01',
        recordedBy: { id: techOneId, name: 'S4 Tech One' },
      });

      const p2 = await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'M'.repeat(200), quantity: '99999999.99' })
        .expect(201);
      expect(p2.body.quantity).toBe('99999999.99');

      const p3 = await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Fuse', quantity: 2 })
        .expect(201);
      expect(p3.body.quantity).toBe('2.00');

      // Dispatcher & assigned tech read bounded paginated parts in deterministic order
      const dispPartsPage1 = await request(server1)
        .get(`/jobs/${job.id}/parts?page=1&pageSize=2`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(dispPartsPage1.body.meta).toEqual({
        page: 1,
        pageSize: 2,
        total: 3,
        totalPages: 2,
      });
      expect(dispPartsPage1.body.data.map((p: { id: string }) => p.id)).toEqual([
        p3.body.id,
        p2.body.id,
      ]);

      const techPartsPage2 = await request(server1)
        .get(`/jobs/${job.id}/parts?page=2&pageSize=2`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(200);
      expect(techPartsPage2.body.data.map((p: { id: string }) => p.id)).toEqual([
        p1.body.id,
      ]);

      // Atomic rollback on PART_RECORDED event insert failure
      const countBeforeRollback = await prisma.partUsage.count({
        where: { jobId: job.id },
      });
      const seqBeforeRollback = (
        await prisma.job.findUniqueOrThrow({ where: { id: job.id } })
      ).lastEventSequence;

      const spy = spyTransactionWithFailedEventInsert(
        'Simulated PART_RECORDED failure',
      );
      await expect(
        partsService.recordPart(
          job.id,
          { partName: 'Should Rollback', quantity: '1.50' },
          {
            id: techOneId,
            name: 'S4 Tech One',
            email: techOneEmail,
            role: UserRole.TECHNICIAN,
          },
        ),
      ).rejects.toThrow('Simulated PART_RECORDED failure');
      spy.mockRestore();

      expect(
        await prisma.partUsage.count({ where: { jobId: job.id } }),
      ).toBe(countBeforeRollback);
      expect(
        (await prisma.job.findUniqueOrThrow({ where: { id: job.id } }))
          .lastEventSequence,
      ).toBe(seqBeforeRollback);

      // Archived job rejects part recording (409)
      await request(server1)
        .post(`/jobs/${job.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Bolt', quantity: '1' })
        .expect(409);

      // Restore, advance to COMPLETED, verify completed job rejects part recording (409)
      const restored = await request(server1)
        .post(`/jobs/${job.id}/restore`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const enRoute = await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.EN_ROUTE,
          expectedUpdatedAt: restored.body.updatedAt,
        })
        .expect(200);
      const onSite = await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.ON_SITE,
          expectedUpdatedAt: enRoute.body.updatedAt,
        })
        .expect(200);
      await request(server1)
        .patch(`/jobs/${job.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'Completed',
          expectedUpdatedAt: onSite.body.updatedAt,
        })
        .expect(200);

      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Late Part', quantity: '1' })
        .expect(409);
    });
  });

  describe('D. Notes & Immutable Timeline Ordering', () => {
    it('validates note permissions, completed supplemental notes, archived rejections, and deterministic eventSequence DESC pagination', async () => {
      const job = await createJob({
        scheduledStartAt: '2026-12-24T09:00:00+05:30',
      });
      await request(server1)
        .patch(`/jobs/${job.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ description: 'Repair HVAC unit & verify airflow' })
        .expect(200);
      const assigned = await assignTechnician(job.id, techOneId);
      const withTechTwo = await assignTechnician(job.id, techTwoId);
      const techTwoAssignmentId = withTechTwo.assignedTechnicians.find(
        (t) => t.id === techTwoId,
      )!.assignmentId;
      await request(server1)
        .delete(`/jobs/${job.id}/assignments/${techTwoAssignmentId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      // Validation checks
      await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ note: '   \n\t  ' })
        .expect(400);
      await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ note: 'N'.repeat(4001) })
        .expect(400);
      await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ note: 'Valid', actorId: techOneId })
        .expect(400);

      // Removed technician (techTwo) and unassigned tech cannot add note or read timeline (404 concealment)
      await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${techTwoToken}`)
        .send({ note: 'Unauthorized note' })
        .expect(404);
      await request(server1)
        .get(`/jobs/${job.id}/events`)
        .set('Authorization', `Bearer ${techTwoToken}`)
        .expect(404);

      // Dispatcher & assigned tech can add notes (max length 4000 allowed)
      const dispNote = await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ note: '  Gate code is 4488.  ' })
        .expect(201);
      expect(dispNote.body).toMatchObject({
        eventType: JobEventType.NOTE_ADDED,
        metadata: { note: 'Gate code is 4488.' },
        actor: { id: dispatcherId, name: 'S4 Dispatcher' },
      });

      const techNote = await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ note: 'N'.repeat(4000) })
        .expect(201);
      expect(techNote.body.eventType).toBe(JobEventType.NOTE_ADDED);

      // Archived job rejects notes (409) but remains readable by dispatcher & assigned tech
      await request(server1)
        .post(`/jobs/${job.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ note: 'While archived' })
        .expect(409);
      await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ note: 'Tech while archived' })
        .expect(409);
      await request(server1)
        .get(`/jobs/${job.id}/events`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .expect(200);

      // Restore, complete job, verify supplemental note on completed job preserves terminal status
      const restored = (
        await request(server1)
          .post(`/jobs/${job.id}/restore`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .expect(200)
      ).body;
      const enRoute = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: restored.updatedAt,
          })
          .expect(200)
      ).body;
      const onSite = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.ON_SITE,
            expectedUpdatedAt: enRoute.updatedAt,
          })
          .expect(200)
      ).body;
      await request(server1)
        .post(`/jobs/${job.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Thermostat', quantity: '1' })
        .expect(201);
      const completed = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.COMPLETED,
            completionNote: 'Replaced thermostat.',
            expectedUpdatedAt: onSite.updatedAt,
          })
          .expect(200)
      ).body;

      await request(server1)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ note: 'Follow-up invoice verified.' })
        .expect(201);

      const jobAfterPostCompleteNote = await prisma.job.findUniqueOrThrow({
        where: { id: job.id },
      });
      expect(jobAfterPostCompleteNote.status).toBe(JobStatus.COMPLETED);
      expect(jobAfterPostCompleteNote.completedAt?.toISOString()).toBe(
        completed.completedAt,
      );
      expect(jobAfterPostCompleteNote.completionNote).toBe(
        'Replaced thermostat.',
      );

      // Insert two NOTE_ADDED events sharing identical PostgreSQL CURRENT_TIMESTAMP
      // to verify GET /jobs/:jobId/events orders strictly by eventSequence DESC
      await prisma.$transaction(async (tx) => {
        for (const text of ['Tie A', 'Tie B']) {
          const [{ seq }] = await tx.$queryRaw<Array<{ seq: number }>>`
            UPDATE "jobs"
            SET "last_event_sequence" = "last_event_sequence" + 1
            WHERE "id" = ${job.id}::uuid
            RETURNING "last_event_sequence" AS "seq"
          `;
          await tx.$executeRaw`
            INSERT INTO "job_events" ("job_id", "event_sequence", "actor_id", "event_type", "metadata", "created_at")
            VALUES (${job.id}::uuid, ${seq}, ${dispatcherId}::uuid, 'NOTE_ADDED'::"JobEventType", ${JSON.stringify({ note: text })}::jsonb, '2026-12-24T12:00:00.000Z'::timestamptz)
          `;
        }
      });

      // Timeline pagination & bounds validation
      await request(server1)
        .get(`/jobs/${job.id}/events?pageSize=101`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(400);

      const page1 = await request(server1)
        .get(`/jobs/${job.id}/events?page=1&pageSize=6`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const page2 = await request(server1)
        .get(`/jobs/${job.id}/events?page=2&pageSize=6`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const page3 = await request(server1)
        .get(`/jobs/${job.id}/events?page=3&pageSize=6`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      const combined = [
        ...page1.body.data,
        ...page2.body.data,
        ...page3.body.data,
      ] as Array<{
        id: string;
        eventSequence: number;
        eventType: JobEventType;
        metadata: Record<string, unknown>;
        actor: { id: string; name: string; email?: string; passwordHash?: string };
      }>;

      expect(page1.body.meta.total).toBe(16);
      expect(combined).toHaveLength(16);
      expect(combined.map((e) => e.eventSequence)).toEqual([
        16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
      ]);
      // Verify all 10 required Session 2/3/4 event types are present
      const eventTypes = new Set(combined.map((e) => e.eventType));
      expect(eventTypes).toEqual(
        new Set([
          JobEventType.JOB_CREATED,
          JobEventType.JOB_UPDATED,
          JobEventType.TECHNICIAN_ASSIGNED,
          JobEventType.TECHNICIAN_UNASSIGNED,
          JobEventType.NOTE_ADDED,
          JobEventType.JOB_ARCHIVED,
          JobEventType.JOB_RESTORED,
          JobEventType.STATUS_CHANGED,
          JobEventType.PART_RECORDED,
          JobEventType.JOB_COMPLETED,
        ]),
      );
      // Tie B (seq 16) strictly precedes Tie A (seq 15) despite identical createdAt
      expect(combined[0].metadata).toEqual({ note: 'Tie B' });
      expect(combined[1].metadata).toEqual({ note: 'Tie A' });
      // No sensitive fields leaked on actor
      expect(combined[0].actor.email).toBeUndefined();
      expect(combined[0].actor.passwordHash).toBeUndefined();
      expect(assigned.id).toBe(job.id);
      expect(jobEventService).toBeDefined();
    });

    it('sanitizes persisted event metadata via strict per-event-type allowlists without leaking injected top-level or nested fields', async () => {
      const job = await createJob({
        scheduledStartAt: '2026-12-24T13:00:00+05:30',
      });
      await assignTechnician(job.id, techOneId);

      // Inject events with unexpected top-level and nested secret/internal fields into PostgreSQL
      await prisma.$transaction(async (tx) => {
        const injectEvent = async (
          eventType: JobEventType,
          metadata: Record<string, unknown>,
          previousStatus?: JobStatus,
          newStatus?: JobStatus,
        ) => {
          const [{ seq }] = await tx.$queryRaw<Array<{ seq: number }>>`
            UPDATE "jobs"
            SET "last_event_sequence" = "last_event_sequence" + 1
            WHERE "id" = ${job.id}::uuid
            RETURNING "last_event_sequence" AS "seq"
          `;
          await tx.jobEvent.create({
            data: {
              jobId: job.id,
              eventSequence: seq,
              actorId: dispatcherId,
              eventType,
              previousStatus: previousStatus ?? null,
              newStatus: newStatus ?? null,
              metadata: metadata as never,
            },
          });
        };

        await injectEvent(JobEventType.JOB_UPDATED, {
          changedFields: ['customerName', 'passwordHash', 'secretKey'],
          changes: {
            customerName: {
              before: 'Old Customer',
              after: 'New Customer',
              secretNested: 'must-strip',
            },
            description: {
              before: { injectedObject: 'must-strip' },
              after: 'Safe description',
            },
            passwordHash: {
              before: 'hash1',
              after: 'hash2',
            },
          },
          scheduleChanged: false,
          previousScheduleVersion: 1,
          newScheduleVersion: 1,
          apiToken: 'top-secret-token',
          nestedLeak: { dbUrl: 'postgres://secret' },
        });

        await injectEvent(JobEventType.PART_RECORDED, {
          partUsageId: '00000000-0000-4000-8000-000000000111',
          partName: 'Control Board',
          quantity: '1.50',
          supplierCost: 450,
          internalPricing: { margin: 0.4 },
        });

        await injectEvent(JobEventType.NOTE_ADDED, {
          note: 'Checked thermostat wiring.',
          passwordHash: '$argon2id$leak',
          nestedSecrets: { sessionCookie: 'abc' },
        });

        await injectEvent(
          JobEventType.STATUS_CHANGED,
          {
            previousStatus: JobStatus.ASSIGNED,
            newStatus: JobStatus.EN_ROUTE,
            internalTrace: { host: '10.0.0.5' },
          },
          JobStatus.ASSIGNED,
          JobStatus.EN_ROUTE,
        );

        await injectEvent(JobEventType.TECHNICIAN_ASSIGNED, {
          assignmentId: '00000000-0000-4000-8000-000000000222',
          technicianId: techOneId,
          technicianName: 'S4 Tech One',
          assignedAt: '2026-12-24T08:00:00.000Z',
          reassignedFromAssignmentId: '00000000-0000-4000-8000-000000000221',
          reassignedFromTechnicianId: techTwoId,
          reassignedFromTechnicianName: 'S4 Tech Two',
          reason: 'reassignment',
          technicianEmail: 'private@dispatch.local',
        });
      });

      const res = await request(server1)
        .get(`/jobs/${job.id}/events?page=1&pageSize=25`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      const byType = new Map<JobEventType, Record<string, unknown>>();
      for (const item of res.body.data as Array<{
        eventType: JobEventType;
        metadata: Record<string, unknown>;
      }>) {
        if (!byType.has(item.eventType)) {
          byType.set(item.eventType, item.metadata);
        }
      }

      expect(byType.get(JobEventType.JOB_UPDATED)).toEqual({
        changedFields: ['customerName'],
        changes: {
          customerName: { before: 'Old Customer', after: 'New Customer' },
          description: { after: 'Safe description' },
        },
        scheduleChanged: false,
        previousScheduleVersion: 1,
        newScheduleVersion: 1,
      });

      expect(byType.get(JobEventType.PART_RECORDED)).toEqual({
        partUsageId: '00000000-0000-4000-8000-000000000111',
        partName: 'Control Board',
        quantity: '1.50',
      });

      expect(byType.get(JobEventType.NOTE_ADDED)).toEqual({
        note: 'Checked thermostat wiring.',
      });

      expect(byType.get(JobEventType.STATUS_CHANGED)).toEqual({
        previousStatus: JobStatus.ASSIGNED,
        newStatus: JobStatus.EN_ROUTE,
      });

      expect(byType.get(JobEventType.TECHNICIAN_ASSIGNED)).toEqual({
        assignmentId: '00000000-0000-4000-8000-000000000222',
        technicianId: techOneId,
        technicianName: 'S4 Tech One',
        assignedAt: '2026-12-24T08:00:00.000Z',
        reassignedFromAssignmentId: '00000000-0000-4000-8000-000000000221',
        reassignedFromTechnicianId: techTwoId,
        reassignedFromTechnicianName: 'S4 Tech Two',
        reason: 'reassignment',
      });
    });

    it('paginates more than 100 parts and more than 100 notes across pages with zero skipped or duplicated records', async () => {
      const job = await createJob({
        customerName: 'Pagination Volume Customer',
        scheduledStartAt: '2026-12-24T16:00:00+05:30',
      });
      await assignTechnician(job.id, techOneId);

      const baseTime = new Date('2026-12-24T10:00:00.000Z').getTime();
      const totalItems = 105;

      // Seed 105 PartUsage rows (with tie timestamps as well as distinct timestamps) and 105 NOTE_ADDED events
      await prisma.$transaction(async (tx) => {
        for (let i = 1; i <= totalItems; i++) {
          // Include intentional identical timestamps on items 50 & 51 to verify deterministic UUID tie-breaking
          const offsetSeconds = i === 51 ? 50 : i;
          await tx.partUsage.create({
            data: {
              jobId: job.id,
              partName: `Part ${String(i).padStart(3, '0')}`,
              quantity: '1.00',
              recordedById: techOneId,
              createdAt: new Date(baseTime + offsetSeconds * 1000),
            },
          });

          const [{ seq }] = await tx.$queryRaw<Array<{ seq: number }>>`
            UPDATE "jobs"
            SET "last_event_sequence" = "last_event_sequence" + 1
            WHERE "id" = ${job.id}::uuid
            RETURNING "last_event_sequence" AS "seq"
          `;
          await tx.jobEvent.create({
            data: {
              jobId: job.id,
              eventSequence: seq,
              actorId: dispatcherId,
              eventType: JobEventType.NOTE_ADDED,
              metadata: { note: `Note ${String(i).padStart(3, '0')}` },
            },
          });
        }
      });

      const fetchedPartIds: string[] = [];
      for (let page = 1; page <= 5; page++) {
        const res = await request(server1)
          .get(`/jobs/${job.id}/parts?page=${page}&pageSize=25`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .expect(200);
        expect(res.body.meta.total).toBe(105);
        expect(res.body.meta.totalPages).toBe(5);
        expect(res.body.data).toHaveLength(page < 5 ? 25 : 5);
        for (const p of res.body.data as Array<{ id: string }>) {
          fetchedPartIds.push(p.id);
        }
      }
      expect(fetchedPartIds).toHaveLength(105);
      expect(new Set(fetchedPartIds).size).toBe(105);

      const fetchedNoteSeqs: number[] = [];
      for (let page = 1; page <= 5; page++) {
        const res = await request(server1)
          .get(
            `/jobs/${job.id}/events?eventType=NOTE_ADDED&page=${page}&pageSize=25`,
          )
          .set('Authorization', `Bearer ${techOneToken}`)
          .expect(200);
        expect(res.body.meta.total).toBe(105);
        expect(res.body.meta.totalPages).toBe(5);
        expect(res.body.data).toHaveLength(page < 5 ? 25 : 5);
        for (const e of res.body.data as Array<{ eventSequence: number }>) {
          fetchedNoteSeqs.push(e.eventSequence);
        }
      }
      expect(fetchedNoteSeqs).toHaveLength(105);
      expect(new Set(fetchedNoteSeqs).size).toBe(105);
      // Verify strictly descending sequence order across all 5 pages
      for (let i = 1; i < fetchedNoteSeqs.length; i++) {
        expect(fetchedNoteSeqs[i]).toBeLessThan(fetchedNoteSeqs[i - 1]);
      }
    });
  });

  describe('E. Multi-Instance Concurrency & Locking Guarantees', () => {
    it('prevents duplicate status transitions when two instances race with the same expectedUpdatedAt', async () => {
      const job = await createJob({
        scheduledStartAt: '2026-12-25T09:00:00+05:30',
      });
      const assigned = await assignTechnician(job.id, techOneId);
      await assignTechnician(job.id, techTwoId);

      const fresh = await prisma.job.findUniqueOrThrow({ where: { id: job.id } });

      const [r1, r2] = await Promise.all([
        request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: fresh.updatedAt.toISOString(),
          }),
        request(server2)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techTwoToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: fresh.updatedAt.toISOString(),
          }),
      ]);

      expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 409]);

      // Concurrent progression race: ON_SITE vs COMPLETED without parts on newly EN_ROUTE job
      const winnerBody = r1.status === 200 ? r1.body : r2.body;
      const [onSiteRes, prematureCompleteRes] = await Promise.all([
        request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.ON_SITE,
            expectedUpdatedAt: winnerBody.updatedAt,
          }),
        request(server2)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techTwoToken}`)
          .send({
            status: JobStatus.COMPLETED,
            completionNote: 'Cannot skip or complete without parts',
            expectedUpdatedAt: winnerBody.updatedAt,
          }),
      ]);

      expect(prematureCompleteRes.status).toBe(409);
      expect([200, 409]).toContain(onSiteRes.status);

      const statusEvents = await prisma.jobEvent.findMany({
        where: { jobId: job.id, eventType: JobEventType.STATUS_CHANGED },
      });
      expect(statusEvents).toHaveLength(onSiteRes.status === 200 ? 2 : 1);
      expect(assigned.id).toBe(job.id);
    });

    it('serializes concurrent part recording and completion so completion never passes with uncommitted parts', async () => {
      const job = await createJob({
        scheduledStartAt: '2026-12-26T09:00:00+05:30',
      });
      const assigned = await assignTechnician(job.id, techOneId);
      const enRoute = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: assigned.updatedAt,
          })
          .expect(200)
      ).body;
      const onSite = (
        await request(server1)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.ON_SITE,
            expectedUpdatedAt: enRoute.updatedAt,
          })
          .expect(200)
      ).body;

      // Race 1 (0 initial parts): Tech One records first part on server1 while Tech One attempts completion on server2
      const [partRes, completeRes] = await Promise.all([
        request(server1)
          .post(`/jobs/${job.id}/parts`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({ partName: 'Contactor', quantity: '1' }),
        request(server2)
          .patch(`/jobs/${job.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.COMPLETED,
            completionNote: 'Race completion',
            expectedUpdatedAt: onSite.updatedAt,
          }),
      ]);

      expect(partRes.status).toBe(201);
      expect([200, 409]).toContain(completeRes.status);

      const persistedJob = await prisma.job.findUniqueOrThrow({
        where: { id: job.id },
      });
      const persistedParts = await prisma.partUsage.count({
        where: { jobId: job.id },
      });
      expect(persistedParts).toBe(1);
      expect(persistedJob.status).toBe(
        completeRes.status === 200 ? JobStatus.COMPLETED : JobStatus.ON_SITE,
      );

      // Verify uncommitted part in rolled-back tx1 cannot allow server2 completion to pass gate
      const jobUncommitted = await createJob({
        customerName: 'Uncommitted Part Gate',
        scheduledStartAt: '2026-12-26T12:00:00+05:30',
      });
      const assignedUnc = await assignTechnician(jobUncommitted.id, techOneId);
      const enRouteUnc = (
        await request(server1)
          .patch(`/jobs/${jobUncommitted.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: assignedUnc.updatedAt,
          })
          .expect(200)
      ).body;
      const onSiteUnc = (
        await request(server1)
          .patch(`/jobs/${jobUncommitted.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.ON_SITE,
            expectedUpdatedAt: enRouteUnc.updatedAt,
          })
          .expect(200)
      ).body;

      let tx1Locked!: () => void;
      const tx1LockedPromise = new Promise<void>((resolve) => {
        tx1Locked = resolve;
      });
      let releaseTx1!: () => void;
      const releaseTx1Promise = new Promise<void>((resolve) => {
        releaseTx1 = resolve;
      });

      const tx1Promise = prisma
        .$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "jobs" WHERE "id" = ${jobUncommitted.id}::uuid FOR UPDATE`;
          await tx.partUsage.create({
            data: {
              jobId: jobUncommitted.id,
              partName: 'Uncommitted Gasket',
              quantity: '1.00',
              recordedById: techOneId,
            },
          });
          tx1Locked();
          await releaseTx1Promise;
          throw new Error('Abort uncommitted part tx');
        })
        .catch(() => 'rolled_back');

      await tx1LockedPromise;
      const completionDuringUncommitted = request(server2)
        .patch(`/jobs/${jobUncommitted.id}/status`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'Must not see uncommitted part',
          expectedUpdatedAt: onSiteUnc.updatedAt,
        });

      await new Promise((r) => setTimeout(r, 150));
      releaseTx1();

      const [tx1Outcome, uncCompleteRes] = await Promise.all([
        tx1Promise,
        completionDuringUncommitted,
      ]);
      expect(tx1Outcome).toBe('rolled_back');
      expect(uncCompleteRes.status).toBe(409);

      const persistedUnc = await prisma.job.findUniqueOrThrow({
        where: { id: jobUncommitted.id },
      });
      expect(persistedUnc.status).toBe(JobStatus.ON_SITE);
      expect(
        await prisma.partUsage.count({ where: { jobId: jobUncommitted.id } }),
      ).toBe(0);

      // Verify contiguous sequences 1..N with zero gaps across both jobs
      for (const jId of [job.id, jobUncommitted.id]) {
        const events = await prisma.jobEvent.findMany({
          where: { jobId: jId },
          orderBy: { eventSequence: 'asc' },
        });
        expect(events.map((e) => e.eventSequence)).toEqual(
          events.map((_, idx) => idx + 1),
        );
      }
    });

    it('preserves contiguous eventSequence uniqueness and zero gaps across concurrent parts, notes, and failed transactions', async () => {
      const job = await createJob({
        customerName: 'Sequence Integrity Job',
        scheduledStartAt: '2026-12-28T09:00:00+05:30',
      });
      await assignTechnician(job.id, techOneId);

      // Concurrent parts + notes across both app instances
      const concurrentOps = await Promise.all([
        request(server1)
          .post(`/jobs/${job.id}/parts`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({ partName: 'Part A', quantity: '1' }),
        request(server2)
          .post(`/jobs/${job.id}/parts`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({ partName: 'Part B', quantity: '2.50' }),
        request(server1)
          .post(`/jobs/${job.id}/notes`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ note: 'Dispatcher note 1' }),
        request(server2)
          .post(`/jobs/${job.id}/notes`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({ note: 'Technician note 1' }),
        request(server1)
          .post(`/jobs/${job.id}/notes`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ note: 'Dispatcher note 2' }),
      ]);
      expect(concurrentOps.every((res) => res.status === 201)).toBe(true);

      // Simulate failed NOTE_ADDED event insert and verify zero sequence gaps
      const seqBeforeFail = (
        await prisma.job.findUniqueOrThrow({ where: { id: job.id } })
      ).lastEventSequence;

      const spy = spyTransactionWithFailedEventInsert(
        'Simulated NOTE_ADDED failure',
      );
      await expect(
        jobEventService.addNote(
          job.id,
          { note: 'Should roll back' },
          {
            id: dispatcherId,
            name: 'S4 Dispatcher',
            email: dispatcherEmail,
            role: UserRole.DISPATCHER,
          },
        ),
      ).rejects.toThrow('Simulated NOTE_ADDED failure');
      spy.mockRestore();

      const seqAfterFail = (
        await prisma.job.findUniqueOrThrow({ where: { id: job.id } })
      ).lastEventSequence;
      expect(seqAfterFail).toBe(seqBeforeFail);

      // Next note gets seqBeforeFail + 1 cleanly
      const nextNote = await request(server2)
        .post(`/jobs/${job.id}/notes`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ note: 'After rollback' })
        .expect(201);
      expect(nextNote.body.eventSequence).toBe(seqBeforeFail + 1);

      const events = await prisma.jobEvent.findMany({
        where: { jobId: job.id },
        orderBy: { eventSequence: 'asc' },
      });
      // 1 JOB_CREATED + 1 TECHNICIAN_ASSIGNED + 5 concurrent + 1 post-rollback = 8
      expect(events).toHaveLength(8);
      expect(events.map((e) => e.eventSequence)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8,
      ]);
    });

    it('coordinates concurrent completion and overlapping assignment across two instances without deadlocks or availability inconsistencies', async () => {
      const job1 = await createJob({
        customerName: 'Completion Race Job 1',
        scheduledStartAt: '2026-12-27T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const job2 = await createJob({
        customerName: 'Overlap Assign Job 2',
        scheduledStartAt: '2026-12-27T09:30:00+05:30',
        estimatedDurationMinutes: 60,
      });

      const assigned1 = await assignTechnician(job1.id, techOneId);
      const enRoute1 = (
        await request(server1)
          .patch(`/jobs/${job1.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.EN_ROUTE,
            expectedUpdatedAt: assigned1.updatedAt,
          })
          .expect(200)
      ).body;
      const onSite1 = (
        await request(server1)
          .patch(`/jobs/${job1.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.ON_SITE,
            expectedUpdatedAt: enRoute1.updatedAt,
          })
          .expect(200)
      ).body;
      await request(server1)
        .post(`/jobs/${job1.id}/parts`)
        .set('Authorization', `Bearer ${techOneToken}`)
        .send({ partName: 'Blower Motor', quantity: '1' })
        .expect(201);

      const [completeRes, assignOverlapRes] = await Promise.all([
        request(server1)
          .patch(`/jobs/${job1.id}/status`)
          .set('Authorization', `Bearer ${techOneToken}`)
          .send({
            status: JobStatus.COMPLETED,
            completionNote: 'Motor replaced',
            expectedUpdatedAt: onSite1.updatedAt,
          }),
        request(server2)
          .post(`/jobs/${job2.id}/assignments`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ technicianId: techOneId }),
      ]);

      expect(completeRes.status).toBe(200);
      expect([201, 409]).toContain(assignOverlapRes.status);

      // Whichever order serialized, active non-completed overlapping jobs for Tech One <= 1
      const activeNonCompletedForTech = await prisma.job.findMany({
        where: {
          archivedAt: null,
          status: { not: JobStatus.COMPLETED },
          assignments: {
            some: { technicianId: techOneId, unassignedAt: null },
          },
        },
      });
      expect(activeNonCompletedForTech).toHaveLength(
        assignOverlapRes.status === 201 ? 1 : 0,
      );
    });
  });
});
