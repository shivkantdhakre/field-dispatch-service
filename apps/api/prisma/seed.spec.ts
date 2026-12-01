import { JobEventType, JobStatus } from '@prisma/client';
import { sanitizeEventMetadata } from '../src/events/event-metadata.sanitizer';
import {
  computeWindowEnd,
  doHalfOpenWindowsOverlap,
} from '../src/scheduling/scheduling.service';
import {
  assertSeedDatasetIntegrity,
  buildDemoDatasetPlan,
  seedUuid,
} from './demo-dataset';
import {
  assertSeedAllowed,
  parseAdditionalTechniciansEnv,
  parseSeedDatabaseUrl,
} from './seed';

describe('Demo Seed Guards & Dataset Integrity (unit)', () => {
  const dispatcher = { id: seedUuid('user', 'disp'), name: 'Meera Deshmukh' };
  const technicians = [
    { id: seedUuid('user', 'tech-1'), name: 'Arjun Nair' },
    { id: seedUuid('user', 'tech-2'), name: 'Priya Sharma' },
    { id: seedUuid('user', 'tech-3'), name: 'Rohan Das' },
    { id: seedUuid('user', 'tech-4'), name: 'Ananya Iyer' },
    { id: seedUuid('user', 'tech-5'), name: 'Vikram Patel' },
  ];

  it('enforces ALLOW_PRODUCTION_SEED=true and SEED_TARGET_DATABASE confirmation in production', () => {
    const prodDbUrl =
      'postgresql://demo_user:secret@ep-calm-water-123.ap-south-1.aws.neon.tech/field_dispatch_demo?sslmode=require';

    expect(() =>
      assertSeedAllowed({
        NODE_ENV: 'production',
        DATABASE_URL: prodDbUrl,
      }),
    ).toThrow(/ALLOW_PRODUCTION_SEED=true/i);

    expect(() =>
      assertSeedAllowed({
        NODE_ENV: 'production',
        ALLOW_PRODUCTION_SEED: 'true',
        DATABASE_URL: prodDbUrl,
      }),
    ).toThrow(/SEED_TARGET_DATABASE/i);

    expect(() =>
      assertSeedAllowed({
        NODE_ENV: 'production',
        ALLOW_PRODUCTION_SEED: 'true',
        DATABASE_URL: prodDbUrl,
        SEED_TARGET_DATABASE: 'wrong_database',
      }),
    ).toThrow(/does not match SEED_TARGET_DATABASE/i);

    expect(() =>
      assertSeedAllowed({
        NODE_ENV: 'production',
        ALLOW_PRODUCTION_SEED: 'true',
        DATABASE_URL:
          'postgresql://dispatch:secret@pg.example.com/field_service_dispatch_test',
        SEED_TARGET_DATABASE: 'field_service_dispatch_test',
      }),
    ).toThrow(/_test database/i);

    expect(() =>
      assertSeedAllowed({
        NODE_ENV: 'production',
        ALLOW_PRODUCTION_SEED: 'true',
        DATABASE_URL:
          'postgresql://dispatch:secret@localhost:5432/field_dispatch_demo',
        SEED_TARGET_DATABASE: 'field_dispatch_demo',
      }),
    ).toThrow(/loopback/i);

    expect(() =>
      assertSeedAllowed({
        NODE_ENV: 'production',
        ALLOW_PRODUCTION_SEED: 'true',
        DATABASE_URL: prodDbUrl,
        SEED_TARGET_DATABASE: 'field_dispatch_demo',
      }),
    ).not.toThrow();
  });

  it('parses SEED_ADDITIONAL_TECHNICIANS safely and rejects invalid or insufficient technician rosters', () => {
    expect(() => parseAdditionalTechniciansEnv({})).toThrow(
      /SEED_ADDITIONAL_TECHNICIANS/,
    );
    expect(() =>
      parseAdditionalTechniciansEnv({ SEED_ADDITIONAL_TECHNICIANS: 'not-json' }),
    ).toThrow(/valid JSON/i);
    expect(() =>
      parseAdditionalTechniciansEnv({
        SEED_ADDITIONAL_TECHNICIANS: JSON.stringify([
          { name: 'Only One', email: 'one@demo.local', password: 'StrongPassword!123' },
        ]),
      }),
    ).toThrow(/at least 4/i);

    expect(() =>
      parseAdditionalTechniciansEnv({
        NODE_ENV: 'production',
        SEED_ADDITIONAL_TECHNICIANS: JSON.stringify([
          { name: 'T2', email: 't2@demo.local', password: 'replace_with_real_password' },
          { name: 'T3', email: 't3@demo.local', password: 'StrongPassword!234' },
          { name: 'T4', email: 't4@demo.local', password: 'StrongPassword!345' },
          { name: 'T5', email: 't5@demo.local', password: 'StrongPassword!456' },
        ]),
      }),
    ).toThrow(/placeholder password/i);

    expect(parseSeedDatabaseUrl('postgresql://u:p@db.neon.tech/demo_db?sslmode=require')).toEqual({
      host: 'db.neon.tech',
      databaseName: 'demo_db',
    });
  });

  it('builds a valid, non-overlapping 37-job dataset at early morning, midday, and late-night Asia/Kolkata times', () => {
    const wallClocks = [
      new Date('2026-12-01T00:05:00+05:30'),
      new Date('2026-12-01T16:40:00+05:30'),
      new Date('2026-12-01T23:55:00+05:30'),
    ];

    for (const now of wallClocks) {
      const plan = buildDemoDatasetPlan({
        now,
        timeZone: 'Asia/Kolkata',
        dispatcher,
        technicians,
      });

      expect(plan.jobs.length).toBeGreaterThanOrEqual(30);
      expect(plan.jobs.length).toBeLessThanOrEqual(40);
      expect(() => assertSeedDatasetIntegrity(plan)).not.toThrow();

      // Verify Vikram (tech 5) has 0 active non-completed, non-archived jobs
      const vikramActiveJobs = plan.jobs.filter(
        (job) =>
          job.archivedAt === null &&
          job.status !== JobStatus.COMPLETED &&
          job.assignments.some(
            (a) => a.technicianId === technicians[4].id && a.unassignedAt === null,
          ),
      );
      expect(vikramActiveJobs).toHaveLength(0);

      // Verify visible late alerts, dismissed v1 alert, and re-alerting v2 job
      const eligibleLateJobs = plan.jobs.filter(
        (job) =>
          job.archivedAt === null &&
          job.status !== JobStatus.COMPLETED &&
          computeWindowEnd(
            job.scheduledStartAt,
            job.estimatedDurationMinutes,
          ).getTime() <= now.getTime(),
      );
      const visibleLate = eligibleLateJobs.filter(
        (job) =>
          !job.dismissals.some((d) => d.scheduleVersion === job.scheduleVersion),
      );
      const dismissedCurrent = eligibleLateJobs.filter((job) =>
        job.dismissals.some((d) => d.scheduleVersion === job.scheduleVersion),
      );
      const realerted = visibleLate.filter(
        (job) => job.scheduleVersion > 1 && job.dismissals.length > 0,
      );

      expect(visibleLate.length).toBeGreaterThanOrEqual(2);
      expect(dismissedCurrent.length).toBeGreaterThanOrEqual(1);
      expect(realerted.length).toBeGreaterThanOrEqual(1);

      // Verify completed jobs & metadata allowlists
      for (const job of plan.jobs) {
        for (const event of job.events) {
          expect(
            sanitizeEventMetadata(
              event.eventType,
              event.metadata as never,
            ),
          ).toEqual(event.metadata);
        }
      }
    }
  });

  it('rejects overlapping technician schedules, missing completion parts, and invalid metadata in integrity validator', () => {
    const wallClock = new Date('2026-12-01T16:40:00+05:30');

    // Overlap check: force job-21 and job-22 to overlap on Arjun
    const overlapPlan = buildDemoDatasetPlan({
      now: wallClock,
      timeZone: 'Asia/Kolkata',
      dispatcher,
      technicians,
    });
    const j21 = overlapPlan.jobs.find((j) => j.key === 'job-21-future-d1-arjun-1')!;
    const j22 = overlapPlan.jobs.find(
      (j) => j.key === 'job-22-future-d1-arjun-2-adjacent',
    )!;
    expect(
      doHalfOpenWindowsOverlap(
        j21.scheduledStartAt,
        computeWindowEnd(j21.scheduledStartAt, j21.estimatedDurationMinutes),
        j22.scheduledStartAt,
        computeWindowEnd(j22.scheduledStartAt, j22.estimatedDurationMinutes),
      ),
    ).toBe(false);
    j22.scheduledStartAt = new Date(j21.scheduledStartAt.getTime() + 15 * 60_000);
    expect(() => assertSeedDatasetIntegrity(overlapPlan)).toThrow(/Overlapping/i);

    // Completed job missing parts
    const missingPartPlan = buildDemoDatasetPlan({
      now: wallClock,
      timeZone: 'Asia/Kolkata',
      dispatcher,
      technicians,
    });
    const completedJob = missingPartPlan.jobs.find(
      (j) => j.status === JobStatus.COMPLETED,
    )!;
    completedJob.partUsages = [];
    expect(() => assertSeedDatasetIntegrity(missingPartPlan)).toThrow(/part/i);

    // Disallowed metadata key
    const badMetaPlan = buildDemoDatasetPlan({
      now: wallClock,
      timeZone: 'Asia/Kolkata',
      dispatcher,
      technicians,
    });
    badMetaPlan.jobs[0].events.push({
      id: seedUuid('event', 'extra-bad'),
      eventSequence: badMetaPlan.jobs[0].events.length + 1,
      actorId: dispatcher.id,
      eventType: JobEventType.NOTE_ADDED,
      previousStatus: null,
      newStatus: null,
      metadata: { note: 'ok', leakedSecret: 'nope' },
      createdAt: new Date('2026-12-01T10:00:00Z'),
    });
    expect(() => assertSeedDatasetIntegrity(badMetaPlan)).toThrow(/sanitizeEventMetadata/i);
  });
});
