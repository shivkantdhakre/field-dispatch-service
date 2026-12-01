import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication, NotFoundException } from '@nestjs/common';
import { JobEventType, JobPriority, JobStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { JobEventService } from '../src/events/job-event.service';
import { JobsService } from '../src/jobs/jobs.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  truncateAllTables,
} from './helpers/test-db';

describe('Session 3.1 Deterministic Per-Job Event Ordering (e2e)', () => {
  let app1: INestApplication;
  let app2: INestApplication;
  let server1: App;
  let server2: App;
  let prisma: PrismaService;
  let jobsService: JobsService;
  let assignmentsService: AssignmentsService;
  let jobEventService: JobEventService;

  const dispatcherEmail = 's31.disp@dispatch.local';
  const dispatcherPassword = 'S31DispatcherPassword!123';

  let dispatcherId: string;
  let techIds: string[] = [];
  let dispatcherToken: string;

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

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    app1 = await createTestApp();
    app2 = await createTestApp();
    server1 = app1.getHttpServer() as App;
    server2 = app2.getHttpServer() as App;
    prisma = app1.get(PrismaService);
    jobsService = app1.get(JobsService);
    assignmentsService = app1.get(AssignmentsService);
    jobEventService = app1.get(JobEventService);

    await truncateAllTables(prisma);

    const passwordHash = await argon2.hash(dispatcherPassword, {
      type: argon2.argon2id,
    });

    const disp = await prisma.user.create({
      data: {
        name: 'S3.1 Dispatcher',
        email: dispatcherEmail,
        passwordHash,
        role: UserRole.DISPATCHER,
        isActive: true,
      },
    });
    dispatcherId = disp.id;

    const createdTechs = await Promise.all(
      [1, 2, 3, 4].map((num) =>
        prisma.user.create({
          data: {
            name: `S3.1 Tech ${num}`,
            email: `s31.tech${num}@dispatch.local`,
            passwordHash,
            role: UserRole.TECHNICIAN,
            isActive: true,
          },
        }),
      ),
    );
    techIds = createdTechs.map((t) => t.id);

    const loginRes = await request(server1)
      .post('/auth/login')
      .send({ email: dispatcherEmail, password: dispatcherPassword })
      .expect(200);
    dispatcherToken = loginRes.body.accessToken as string;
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

  it('4.1 Sequential event allocation: assigns strictly increasing sequences 1..N across service flows', async () => {
    const createRes = await request(server1)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'Seq Customer',
        siteAddress: '10 Sequence Road',
        description: 'Check compressor',
        priority: JobPriority.NORMAL,
        scheduledStartAt: '2026-12-20T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      })
      .expect(201);
    const jobId = createRes.body.id as string;

    // Event 2: JOB_UPDATED
    await request(server1)
      .patch(`/jobs/${jobId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ priority: JobPriority.URGENT })
      .expect(200);

    // Event 3: TECHNICIAN_ASSIGNED
    const assignRes = await request(server1)
      .post(`/jobs/${jobId}/assignments`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ technicianId: techIds[0] })
      .expect(201);
    const assignmentId = assignRes.body.assignedTechnicians[0]
      .assignmentId as string;

    // Event 4: JOB_ARCHIVED
    await request(server1)
      .post(`/jobs/${jobId}/archive`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .expect(200);

    // Event 5: JOB_RESTORED
    await request(server1)
      .post(`/jobs/${jobId}/restore`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .expect(200);

    // Event 6: TECHNICIAN_UNASSIGNED
    await request(server1)
      .delete(`/jobs/${jobId}/assignments/${assignmentId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .expect(200);

    const jobRow = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
    const events = await prisma.jobEvent.findMany({
      where: { jobId },
      orderBy: { eventSequence: 'asc' },
    });

    expect(events).toHaveLength(6);
    expect(events.map((e) => e.eventSequence)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(events.map((e) => e.eventType)).toEqual([
      JobEventType.JOB_CREATED,
      JobEventType.JOB_UPDATED,
      JobEventType.TECHNICIAN_ASSIGNED,
      JobEventType.JOB_ARCHIVED,
      JobEventType.JOB_RESTORED,
      JobEventType.TECHNICIAN_UNASSIGNED,
    ]);
    expect(jobRow.lastEventSequence).toBe(6);
  });

  it('4.2 Reassignment ordering: orders TECHNICIAN_UNASSIGNED before TECHNICIAN_ASSIGNED by eventSequence', async () => {
    const createRes = await request(server1)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'Reassign Order Customer',
        siteAddress: '20 Sequence Road',
        description: 'Valve inspection',
        priority: JobPriority.HIGH,
        scheduledStartAt: '2026-12-21T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      })
      .expect(201);
    const jobId = createRes.body.id as string;

    const assignRes = await request(server1)
      .post(`/jobs/${jobId}/assignments`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ technicianId: techIds[0] })
      .expect(201);
    const oldAssignmentId = assignRes.body.assignedTechnicians[0]
      .assignmentId as string;

    const reassignRes = await request(server1)
      .patch(`/jobs/${jobId}/assignments/${oldAssignmentId}`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ technicianId: techIds[1] })
      .expect(200);
    const newAssignmentId = reassignRes.body.assignedTechnicians[0]
      .assignmentId as string;

    const events = await prisma.jobEvent.findMany({
      where: { jobId },
      orderBy: { eventSequence: 'asc' },
    });

    expect(events.map((e) => e.eventSequence)).toEqual([1, 2, 3, 4]);
    expect(events.map((e) => e.eventType)).toEqual([
      JobEventType.JOB_CREATED,
      JobEventType.TECHNICIAN_ASSIGNED,
      JobEventType.TECHNICIAN_UNASSIGNED,
      JobEventType.TECHNICIAN_ASSIGNED,
    ]);

    const unassignEvent = events[2];
    const assignEvent = events[3];
    expect(unassignEvent.eventSequence).toBe(3);
    expect(assignEvent.eventSequence).toBe(4);
    expect(unassignEvent.metadata).toEqual(
      expect.objectContaining({
        assignmentId: oldAssignmentId,
        technicianId: techIds[0],
        reassignedToAssignmentId: newAssignmentId,
        reassignedToTechnicianId: techIds[1],
        reason: 'reassignment',
      }),
    );
    expect(assignEvent.metadata).toEqual(
      expect.objectContaining({
        assignmentId: newAssignmentId,
        technicianId: techIds[1],
        reassignedFromAssignmentId: oldAssignmentId,
        reassignedFromTechnicianId: techIds[0],
        reason: 'reassignment',
      }),
    );

    const assignments = await prisma.jobAssignment.findMany({
      where: { jobId },
      orderBy: { assignedAt: 'asc' },
    });
    const oldRow = assignments.find((a) => a.id === oldAssignmentId);
    const newRow = assignments.find((a) => a.id === newAssignmentId);
    expect(oldRow?.unassignedAt).not.toBeNull();
    expect(newRow?.unassignedAt).toBeNull();
    expect(newRow?.technicianId).toBe(techIds[1]);
  });

  it('4.3 Multiple events in one transaction: allocates consecutive sequences even with identical createdAt', async () => {
    const createRes = await request(server1)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'Multi-Event Same Tx Customer',
        siteAddress: '30 Sequence Road',
        description: 'Boiler check',
        priority: JobPriority.NORMAL,
        scheduledStartAt: '2026-12-22T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      })
      .expect(201);
    const jobId = createRes.body.id as string;

    await prisma.$transaction(async (tx) => {
      await jobEventService.recordEvent(tx, {
        jobId,
        actorId: dispatcherId,
        eventType: JobEventType.NOTE_ADDED,
        metadata: { note: 'First in same tx' },
      });
      await jobEventService.recordEvent(tx, {
        jobId,
        actorId: dispatcherId,
        eventType: JobEventType.STATUS_CHANGED,
        previousStatus: JobStatus.UNASSIGNED,
        newStatus: JobStatus.ASSIGNED,
        metadata: { note: 'Second in same tx' },
      });
      await jobEventService.recordEvent(tx, {
        jobId,
        actorId: dispatcherId,
        eventType: JobEventType.NOTE_ADDED,
        metadata: { note: 'Third in same tx' },
      });

      // Also verify two events stamped with identical PostgreSQL CURRENT_TIMESTAMP
      // within the same transaction receive distinct consecutive sequences (5 and 6)
      for (const note of ['Same ts #1', 'Same ts #2']) {
        const [{ seq }] = await tx.$queryRaw<Array<{ seq: number }>>`
          UPDATE "jobs"
          SET "last_event_sequence" = "last_event_sequence" + 1
          WHERE "id" = ${jobId}::uuid
          RETURNING "last_event_sequence" AS "seq"
        `;
        await tx.$executeRaw`
          INSERT INTO "job_events" ("job_id", "event_sequence", "actor_id", "event_type", "metadata", "created_at")
          VALUES (${jobId}::uuid, ${seq}, ${dispatcherId}::uuid, 'NOTE_ADDED'::"JobEventType", ${JSON.stringify({ note })}::jsonb, CURRENT_TIMESTAMP)
        `;
      }
    });

    const events = await prisma.jobEvent.findMany({
      where: { jobId },
      orderBy: { eventSequence: 'asc' },
    });
    expect(events).toHaveLength(6);
    expect(events.map((e) => e.eventSequence)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(events[4].createdAt.getTime()).toBe(events[5].createdAt.getTime());

    const jobRow = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(jobRow.lastEventSequence).toBe(6);

    // Reject missing jobId with NotFoundException
    await expect(
      prisma.$transaction((tx) =>
        jobEventService.recordEvent(tx, {
          jobId: '00000000-0000-4000-8000-000000000999',
          actorId: dispatcherId,
          eventType: JobEventType.NOTE_ADDED,
          metadata: {},
        }),
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('4.4 Concurrent event allocation: prevents duplicates and sequence gaps across two app instances and parallel txs', async () => {
    const createRes = await request(server1)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'Concurrent Sequence Customer',
        siteAddress: '40 Sequence Road',
        description: 'Concurrent test',
        priority: JobPriority.NORMAL,
        scheduledStartAt: '2026-12-23T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      })
      .expect(201);
    const jobId = createRes.body.id as string;

    // Run 5 concurrent API mutations against the same job across server1 and server2
    const results = await Promise.all([
      request(server1)
        .post(`/jobs/${jobId}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techIds[0] }),
      request(server2)
        .post(`/jobs/${jobId}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techIds[1] }),
      request(server1)
        .post(`/jobs/${jobId}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techIds[2] }),
      request(server2)
        .post(`/jobs/${jobId}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: techIds[3] }),
      request(server1)
        .patch(`/jobs/${jobId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ description: 'Updated concurrently' }),
    ]);

    expect(results.slice(0, 4).map((r) => r.status)).toEqual([
      201, 201, 201, 201,
    ]);
    expect(results[4].status).toBe(200);

    // Also run 4 parallel direct transactions calling jobEventService.recordEvent
    await Promise.all(
      [1, 2, 3, 4].map((idx) =>
        prisma.$transaction((tx) =>
          jobEventService.recordEvent(tx, {
            jobId,
            actorId: dispatcherId,
            eventType: JobEventType.NOTE_ADDED,
            metadata: { parallelWorker: idx },
          }),
        ),
      ),
    );

    const events = await prisma.jobEvent.findMany({
      where: { jobId },
      orderBy: { eventSequence: 'asc' },
    });
    const jobRow = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });

    // 1 JOB_CREATED + 4 TECHNICIAN_ASSIGNED + 1 JOB_UPDATED + 4 NOTE_ADDED = 10
    expect(events).toHaveLength(10);
    expect(events.map((e) => e.eventSequence)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(jobRow.lastEventSequence).toBe(10);
  });

  it('4.5 Transaction rollback: rolls back last_event_sequence increment leaving zero sequence gaps', async () => {
    const createRes = await request(server1)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'Rollback Sequence Customer',
        siteAddress: '50 Sequence Road',
        description: 'Rollback check',
        priority: JobPriority.NORMAL,
        scheduledStartAt: '2026-12-24T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      })
      .expect(201);
    const jobId = createRes.body.id as string;

    const actor = {
      id: dispatcherId,
      name: 'S3.1 Dispatcher',
      email: dispatcherEmail,
      role: UserRole.DISPATCHER,
    };

    // Simulate jobEvent.create failure AFTER last_event_sequence increment in assign()
    const assignSpy = spyTransactionWithFailedEventInsert(
      'Simulated event insert failure in assign',
    );
    await expect(
      assignmentsService.assign(jobId, { technicianId: techIds[0] }, actor),
    ).rejects.toThrow('Simulated event insert failure in assign');
    assignSpy.mockRestore();

    // Simulate jobEvent.create failure AFTER last_event_sequence increment in update()
    const updateSpy = spyTransactionWithFailedEventInsert(
      'Simulated event insert failure in update',
    );
    await expect(
      jobsService.update(jobId, { customerName: 'Should Rollback' }, actor),
    ).rejects.toThrow('Simulated event insert failure in update');
    updateSpy.mockRestore();

    // Counter and domain state must be completely unchanged at sequence 1
    const jobAfterRollbacks = await prisma.job.findUniqueOrThrow({
      where: { id: jobId },
    });
    expect(jobAfterRollbacks.lastEventSequence).toBe(1);
    expect(jobAfterRollbacks.status).toBe(JobStatus.UNASSIGNED);
    expect(jobAfterRollbacks.customerName).toBe('Rollback Sequence Customer');
    expect(await prisma.jobEvent.count({ where: { jobId } })).toBe(1);

    // Next committed operation gets sequence 2 with zero gap
    await request(server1)
      .post(`/jobs/${jobId}/assignments`)
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({ technicianId: techIds[0] })
      .expect(201);

    const events = await prisma.jobEvent.findMany({
      where: { jobId },
      orderBy: { eventSequence: 'asc' },
    });
    expect(events.map((e) => e.eventSequence)).toEqual([1, 2]);
    const finalJob = await prisma.job.findUniqueOrThrow({
      where: { id: jobId },
    });
    expect(finalJob.lastEventSequence).toBe(2);
  });

  it('4.6 Migration & DB invariants: enforces unique (job_id, event_sequence), backfill logic, and append-only trigger', async () => {
    // 1. Verify applied live constraints and enabled append-only trigger on public schema
    const uniqueIdx = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'job_events'
        AND indexname = 'uq_job_events_job_sequence'
    `;
    expect(uniqueIdx).toHaveLength(1);

    const triggerRow = await prisma.$queryRaw<Array<{ tgenabled: string }>>`
      SELECT tgenabled::text AS "tgenabled"
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      WHERE c.relname = 'job_events'
        AND t.tgname = 'trg_job_events_append_only'
    `;
    expect(triggerRow).toEqual([{ tgenabled: 'O' }]);

    // 2. Verify live unique (job_id, event_sequence) and append-only trigger on real rows
    const created = await request(server1)
      .post('/jobs')
      .set('Authorization', `Bearer ${dispatcherToken}`)
      .send({
        customerName: 'DB Constraint Customer',
        siteAddress: '60 Sequence Road',
        description: 'Constraint check',
        priority: JobPriority.NORMAL,
        scheduledStartAt: '2026-12-25T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      })
      .expect(201);
    const jobId = created.body.id as string;

    const firstEvent = await prisma.jobEvent.findFirstOrThrow({
      where: { jobId },
    });

    await expect(
      prisma.jobEvent.create({
        data: {
          jobId,
          eventSequence: 1,
          actorId: dispatcherId,
          eventType: JobEventType.NOTE_ADDED,
          metadata: {},
        },
      }),
    ).rejects.toThrow(/uq_job_events_job_sequence|Unique constraint/i);

    await expect(
      prisma.$executeRaw`UPDATE "job_events" SET "event_sequence" = 99 WHERE "id" = ${firstEvent.id}::uuid`,
    ).rejects.toThrow(/append-only/i);

    await expect(
      prisma.$executeRaw`DELETE FROM "job_events" WHERE "id" = ${firstEvent.id}::uuid`,
    ).rejects.toThrow(/append-only/i);

    // 3. Verify historical backfill semantics on temporary pre-migration tables inside a rolled-back tx
    const rolledBackSentinel = 'MIGRATION_TEST_ROLLBACK_OK';
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`
          CREATE TEMP TABLE "tmp_jobs" (
            "id" UUID PRIMARY KEY,
            "last_event_sequence" INTEGER NOT NULL DEFAULT 0
          ) ON COMMIT DROP;
        `);
        await tx.$executeRawUnsafe(`
          CREATE TEMP TABLE "tmp_job_events" (
            "id" UUID PRIMARY KEY,
            "job_id" UUID NOT NULL REFERENCES "tmp_jobs"("id"),
            "event_sequence" INTEGER,
            "created_at" TIMESTAMPTZ(6) NOT NULL
          ) ON COMMIT DROP;
        `);
        await tx.$executeRawUnsafe(`
          CREATE TRIGGER "trg_tmp_job_events_append_only"
          BEFORE UPDATE OR DELETE ON "tmp_job_events"
          FOR EACH ROW
          EXECUTE FUNCTION "prevent_job_events_mutation"();
        `);

        const jobWithEvents = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
        const jobWithoutEvents = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

        await tx.$executeRawUnsafe(
          `INSERT INTO "tmp_jobs" ("id") VALUES ('${jobWithEvents}'), ('${jobWithoutEvents}')`,
        );
        // Two events sharing exact same created_at + one later event
        await tx.$executeRawUnsafe(`
          INSERT INTO "tmp_job_events" ("id", "job_id", "created_at") VALUES
            ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', '${jobWithEvents}', '2026-12-01T10:00:00Z'),
            ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', '${jobWithEvents}', '2026-12-01T10:00:00Z'),
            ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', '${jobWithEvents}', '2026-12-01T10:05:00Z');
        `);

        // Run migration backfill pattern
        await tx.$executeRawUnsafe(
          `ALTER TABLE "tmp_job_events" DISABLE TRIGGER "trg_tmp_job_events_append_only"`,
        );
        await tx.$executeRawUnsafe(`
          WITH ranked_events AS (
            SELECT
              "id",
              ROW_NUMBER() OVER (
                PARTITION BY "job_id"
                ORDER BY "created_at" ASC, "id" ASC
              )::INTEGER AS "seq"
            FROM "tmp_job_events"
          )
          UPDATE "tmp_job_events" je
          SET "event_sequence" = re."seq"
          FROM ranked_events re
          WHERE je."id" = re."id";
        `);
        await tx.$executeRawUnsafe(
          `ALTER TABLE "tmp_job_events" ENABLE TRIGGER "trg_tmp_job_events_append_only"`,
        );
        await tx.$executeRawUnsafe(`
          UPDATE "tmp_jobs" j
          SET "last_event_sequence" = COALESCE(
            (SELECT MAX(je."event_sequence") FROM "tmp_job_events" je WHERE je."job_id" = j."id"),
            0
          );
        `);
        await tx.$executeRawUnsafe(
          `ALTER TABLE "tmp_job_events" ALTER COLUMN "event_sequence" SET NOT NULL`,
        );
        await tx.$executeRawUnsafe(
          `CREATE UNIQUE INDEX "uq_tmp_job_events_job_sequence" ON "tmp_job_events"("job_id", "event_sequence")`,
        );

        const backfilled = await tx.$queryRawUnsafe<
          Array<{ id: string; event_sequence: number }>
        >(
          `SELECT "id"::text, "event_sequence" FROM "tmp_job_events" ORDER BY "event_sequence" ASC`,
        );
        expect(backfilled).toEqual([
          { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', event_sequence: 1 },
          { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', event_sequence: 2 },
          { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', event_sequence: 3 },
        ]);

        const counters = await tx.$queryRawUnsafe<
          Array<{ id: string; last_event_sequence: number }>
        >(
          `SELECT "id"::text, "last_event_sequence" FROM "tmp_jobs" ORDER BY "id" ASC`,
        );
        expect(counters).toEqual([
          { id: jobWithEvents, last_event_sequence: 3 },
          { id: jobWithoutEvents, last_event_sequence: 0 },
        ]);

        throw new Error(rolledBackSentinel);
      }),
    ).rejects.toThrow(rolledBackSentinel);
  });

  it('4.7 Migration atomicity & failure-path rollback: wraps DISABLE/ENABLE TRIGGER in explicit BEGIN/COMMIT and rolls back mid-migration failures', async () => {
    const migrationPath = resolve(
      __dirname,
      '../prisma/migrations/20261201030000_add_job_event_sequence/migration.sql',
    );
    const migrationSql = readFileSync(migrationPath, 'utf8');
    const strippedSql = migrationSql
      .replace(/--.*$/gm, '')
      .trim();

    expect(strippedSql.startsWith('BEGIN;')).toBe(true);
    expect(strippedSql.endsWith('COMMIT;')).toBe(true);

    const beginIdx = strippedSql.indexOf('BEGIN;');
    const disableIdx = strippedSql.indexOf(
      'ALTER TABLE "job_events" DISABLE TRIGGER "trg_job_events_append_only";',
    );
    const backfillIdx = strippedSql.indexOf('UPDATE "job_events"');
    const enableIdx = strippedSql.indexOf(
      'ALTER TABLE "job_events" ENABLE TRIGGER "trg_job_events_append_only";',
    );
    const commitIdx = strippedSql.lastIndexOf('COMMIT;');

    expect(beginIdx).toBeGreaterThanOrEqual(0);
    expect(disableIdx).toBeGreaterThan(beginIdx);
    expect(backfillIdx).toBeGreaterThan(disableIdx);
    expect(enableIdx).toBeGreaterThan(backfillIdx);
    expect(commitIdx).toBeGreaterThan(enableIdx);

    const innerBody = strippedSql
      .slice('BEGIN;'.length, commitIdx)
      .trim();
    const statements = innerBody
      .split(/;\s*(?:\r?\n|$)/)
      .map((s) => s.trim())
      .filter(Boolean);

    const disableStmtIdx = statements.findIndex((s) =>
      s.includes('DISABLE TRIGGER "trg_job_events_append_only"'),
    );
    expect(disableStmtIdx).toBeGreaterThan(0);

    const schemaName = 'mig_verify_tmp';
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schemaName}"`);

    try {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE "${schemaName}"."jobs" (
          "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          "customer_name" VARCHAR(200) NOT NULL
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TABLE "${schemaName}"."job_events" (
          "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          "job_id" UUID NOT NULL REFERENCES "${schemaName}"."jobs"("id"),
          "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER "trg_job_events_append_only"
        BEFORE UPDATE OR DELETE ON "${schemaName}"."job_events"
        FOR EACH ROW
        EXECUTE FUNCTION "public"."prevent_job_events_mutation"();
      `);

      const jobA = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
      const jobB = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
      await prisma.$executeRawUnsafe(
        `INSERT INTO "${schemaName}"."jobs" ("id", "customer_name") VALUES ('${jobA}', 'Alpha'), ('${jobB}', 'Beta')`,
      );
      await prisma.$executeRawUnsafe(`
        INSERT INTO "${schemaName}"."job_events" ("id", "job_id", "created_at") VALUES
          ('dddddddd-dddd-4ddd-8ddd-ddddddddddd2', '${jobA}', '2026-12-01T10:00:00Z'),
          ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', '${jobA}', '2026-12-01T10:00:00Z'),
          ('dddddddd-dddd-4ddd-8ddd-ddddddddddd3', '${jobA}', '2026-12-01T10:05:00Z');
      `);

      // Deliberate failure right AFTER DISABLE TRIGGER inside atomic transaction
      await expect(
        prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(
            `SET LOCAL search_path TO "${schemaName}", "public"`,
          );
          for (let i = 0; i <= disableStmtIdx; i++) {
            await tx.$executeRawUnsafe(statements[i]);
          }
          await tx.$executeRawUnsafe(
            `DO $$ BEGIN RAISE EXCEPTION 'SIMULATED_MID_MIGRATION_FAILURE'; END $$;`,
          );
        }),
      ).rejects.toThrow(/SIMULATED_MID_MIGRATION_FAILURE/);

      // Trigger MUST remain enabled and zero partial columns/indexes may exist
      const trigAfterFail = await prisma.$queryRawUnsafe<
        Array<{ tgenabled: string }>
      >(`
        SELECT t.tgenabled::text AS "tgenabled"
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = '${schemaName}'
          AND c.relname = 'job_events'
          AND t.tgname = 'trg_job_events_append_only'
      `);
      expect(trigAfterFail).toEqual([{ tgenabled: 'O' }]);

      const partialCols = await prisma.$queryRawUnsafe<
        Array<{ column_name: string }>
      >(`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = '${schemaName}'
          AND column_name IN ('last_event_sequence', 'event_sequence')
      `);
      expect(partialCols).toHaveLength(0);

      const partialIndexes = await prisma.$queryRawUnsafe<
        Array<{ indexname: string }>
      >(`
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = '${schemaName}'
          AND indexname = 'uq_job_events_job_sequence'
      `);
      expect(partialIndexes).toHaveLength(0);

      await expect(
        prisma.$executeRawUnsafe(
          `UPDATE "${schemaName}"."job_events" SET "created_at" = NOW()`,
        ),
      ).rejects.toThrow(/append-only/i);

      // Re-run complete migration cleanly in one transaction and verify final state
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          `SET LOCAL search_path TO "${schemaName}", "public"`,
        );
        for (const stmt of statements) {
          await tx.$executeRawUnsafe(stmt);
        }
      });

      const backfilled = await prisma.$queryRawUnsafe<
        Array<{ id: string; event_sequence: number }>
      >(
        `SELECT "id"::text, "event_sequence" FROM "${schemaName}"."job_events" ORDER BY "event_sequence" ASC`,
      );
      expect(backfilled).toEqual([
        { id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', event_sequence: 1 },
        { id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', event_sequence: 2 },
        { id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3', event_sequence: 3 },
      ]);

      const jobCounters = await prisma.$queryRawUnsafe<
        Array<{ id: string; last_event_sequence: number }>
      >(
        `SELECT "id"::text, "last_event_sequence" FROM "${schemaName}"."jobs" ORDER BY "id" ASC`,
      );
      expect(jobCounters).toEqual([
        { id: jobA, last_event_sequence: 3 },
        { id: jobB, last_event_sequence: 0 },
      ]);

      const trigAfterSuccess = await prisma.$queryRawUnsafe<
        Array<{ tgenabled: string }>
      >(`
        SELECT t.tgenabled::text AS "tgenabled"
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = '${schemaName}'
          AND c.relname = 'job_events'
          AND t.tgname = 'trg_job_events_append_only'
      `);
      expect(trigAfterSuccess).toEqual([{ tgenabled: 'O' }]);
    } finally {
      await prisma.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`,
      );
    }
  });
});
