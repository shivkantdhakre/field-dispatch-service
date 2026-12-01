import { INestApplication } from '@nestjs/common';
import {
  JobEventType,
  JobPriority,
  JobStatus,
  UserRole,
} from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import {
  addCalendarDays,
  formatDateInTimezone,
  localMidnightToUtc,
} from '../src/common/utils/timezone.util';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  truncateAllTables,
} from './helpers/test-db';

const BUSINESS_TZ = 'Asia/Kolkata';

function parseCsvDocument(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current);
      current = '';
    } else if (ch === '\r' && csv[i + 1] === '\n') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
      i += 1;
    } else if (ch === '\n') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

describe('Session 5 Search/Filter/Sort, Dashboard, Bulk Assign, CSV Export & Late Alerts (e2e)', () => {
  let app1: INestApplication;
  let app2: INestApplication;
  let server1: App;
  let server2: App;
  let prisma: PrismaService;

  const dispEmail = 's5.disp@dispatch.local';
  const dispPass = 'S5DispatcherPassword!123';
  const dispTwoEmail = 's5.disp2@dispatch.local';
  const dispTwoPass = 'S5Dispatcher2Password!123';
  const tech1Email = 's5.tech1@dispatch.local';
  const tech1Pass = 'S5Tech1Password!123';
  const tech2Email = 's5.tech2@dispatch.local';
  const tech2Pass = 'S5Tech2Password!123';
  const tech3Email = 's5.tech3@dispatch.local';
  const tech3Pass = 'S5Tech3Password!123';
  const inactiveEmail = 's5.inactive@dispatch.local';
  const inactivePass = 'S5InactivePassword!123';

  let dispatcherId: string;
  let tech1Id: string;
  let tech2Id: string;
  let tech3Id: string;
  let inactiveTechId: string;

  let dispatcherToken: string;
  let dispatcherTwoToken: string;
  let tech1Token: string;

  async function resetJobTablesOnly(): Promise<void> {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE "late_alert_dismissals", "part_usages", "job_events", "job_assignments", "jobs" RESTART IDENTITY CASCADE`,
    );
  }

  async function getDbNow(): Promise<Date> {
    const rows = await prisma.$queryRaw<Array<{ now: Date }>>`
      SELECT clock_timestamp() AS "now"
    `;
    return rows[0]?.now ?? new Date();
  }

  async function createJobViaApi(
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
        customerName: overrides?.customerName ?? 'Default Customer',
        siteAddress: overrides?.siteAddress ?? '101 Main Road',
        description: overrides?.description ?? 'Standard HVAC check',
        priority: overrides?.priority ?? JobPriority.NORMAL,
        scheduledStartAt:
          overrides?.scheduledStartAt ?? '2026-12-10T09:00:00+05:30',
        estimatedDurationMinutes: overrides?.estimatedDurationMinutes ?? 60,
      })
      .expect(201);

    return res.body as {
      id: string;
      customerName: string;
      status: JobStatus;
      scheduleVersion: number;
      updatedAt: string;
    };
  }

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    app1 = await createTestApp();
    app2 = await createTestApp();
    server1 = app1.getHttpServer() as App;
    server2 = app2.getHttpServer() as App;
    prisma = app1.get(PrismaService);

    await truncateAllTables(prisma);

    const [d1Hash, d2Hash, t1Hash, t2Hash, t3Hash, inactiveHash] =
      await Promise.all([
        argon2.hash(dispPass, { type: argon2.argon2id }),
        argon2.hash(dispTwoPass, { type: argon2.argon2id }),
        argon2.hash(tech1Pass, { type: argon2.argon2id }),
        argon2.hash(tech2Pass, { type: argon2.argon2id }),
        argon2.hash(tech3Pass, { type: argon2.argon2id }),
        argon2.hash(inactivePass, { type: argon2.argon2id }),
      ]);

    const [d1, d2, t1, t2, t3, inactive] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'S5 Dispatcher One',
          email: dispEmail,
          passwordHash: d1Hash,
          role: UserRole.DISPATCHER,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'S5 Dispatcher Two',
          email: dispTwoEmail,
          passwordHash: d2Hash,
          role: UserRole.DISPATCHER,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Arjun Verma',
          email: tech1Email,
          passwordHash: t1Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Bhavna Rao',
          email: tech2Email,
          passwordHash: t2Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Chirag Mehta',
          email: tech3Email,
          passwordHash: t3Hash,
          role: UserRole.TECHNICIAN,
          isActive: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Dormant Tech',
          email: inactiveEmail,
          passwordHash: inactiveHash,
          role: UserRole.TECHNICIAN,
          isActive: false,
        },
      }),
    ]);

    dispatcherId = d1.id;
    tech1Id = t1.id;
    tech2Id = t2.id;
    tech3Id = t3.id;
    inactiveTechId = inactive.id;
    void d2;

    const [l1, l2, l3] = await Promise.all([
      request(server1)
        .post('/auth/login')
        .send({ email: dispEmail, password: dispPass })
        .expect(200),
      request(server1)
        .post('/auth/login')
        .send({ email: dispTwoEmail, password: dispTwoPass })
        .expect(200),
      request(server1)
        .post('/auth/login')
        .send({ email: tech1Email, password: tech1Pass })
        .expect(200),
    ]);

    dispatcherToken = l1.body.accessToken as string;
    dispatcherTwoToken = l2.body.accessToken as string;
    tech1Token = l3.body.accessToken as string;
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

  describe('A. Server-side Search, Filtering, Sorting & Pagination', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('filters by text search, exact UUID, status, priority, active technician, and APP_TIMEZONE date boundaries', async () => {
      const j1 = await createJobViaApi({
        customerName: 'Alpha Bakery',
        siteAddress: '42 Connaught Place, Delhi',
        description: 'Walk-in freezer thermostat calibration',
        priority: JobPriority.URGENT,
        scheduledStartAt: '2026-12-01T18:29:59.000Z', // 2026-12-01 23:59:59 IST
        estimatedDurationMinutes: 45,
      });

      const j2 = await createJobViaApi({
        customerName: 'Beta Dental Clinic',
        siteAddress: '77 Marine Drive, Mumbai',
        description: 'Autoclave valve replacement',
        priority: JobPriority.HIGH,
        scheduledStartAt: '2026-12-01T18:30:00.000Z', // 2026-12-02 00:00:00 IST
        estimatedDurationMinutes: 60,
      });

      const j3 = await createJobViaApi({
        customerName: 'Gamma Logistics',
        siteAddress: '99 Industrial Estate, Pune',
        description: 'Chiller compressor repair',
        priority: JobPriority.LOW,
        scheduledStartAt: '2026-12-03T10:00:00+05:30',
        estimatedDurationMinutes: 90,
      });

      const jArchived = await createJobViaApi({
        customerName: 'Alpha Archived Plant',
        siteAddress: '10 Archive Lane',
        description: 'Archived chiller work',
        priority: JobPriority.URGENT,
        scheduledStartAt: '2026-12-01T10:00:00+05:30',
        estimatedDurationMinutes: 30,
      });

      // Assign tech1 to j1, assign then unassign tech1 on j3, assign tech2 to j3
      await request(server1)
        .post(`/jobs/${j1.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: tech1Id })
        .expect(201);

      const tempAssign = await request(server1)
        .post(`/jobs/${j3.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: tech1Id })
        .expect(201);
      const tempAssignId = tempAssign.body.assignedTechnicians[0]
        .assignmentId as string;

      await request(server1)
        .delete(`/jobs/${j3.id}/assignments/${tempAssignId}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      await request(server1)
        .post(`/jobs/${j3.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: tech2Id })
        .expect(201);

      await request(server1)
        .post(`/jobs/${jArchived.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      // Search by customer, site address, description (case-insensitive + trimmed)
      const byCustomer = await request(server1)
        .get('/jobs?search=%20%20beta%20dental%20')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(byCustomer.body.data.map((j: { id: string }) => j.id)).toEqual([
        j2.id,
      ]);

      const bySite = await request(server1)
        .get('/jobs?search=CONNAUGHT')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(bySite.body.data.map((j: { id: string }) => j.id)).toEqual([
        j1.id,
      ]);

      const byDesc = await request(server1)
        .get('/jobs?search=compressor')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(byDesc.body.data.map((j: { id: string }) => j.id)).toEqual([
        j3.id,
      ]);

      // Exact UUID search
      const byUuid = await request(server1)
        .get(`/jobs?search=${j2.id.toUpperCase()}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(byUuid.body.data.map((j: { id: string }) => j.id)).toEqual([
        j2.id,
      ]);

      // Status filter
      const unassignedOnly = await request(server1)
        .get('/jobs?status=UNASSIGNED')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(
        unassignedOnly.body.data.map((j: { id: string }) => j.id),
      ).toEqual([j2.id]);

      // Priority filter
      const urgentOnly = await request(server1)
        .get('/jobs?priority=URGENT')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(urgentOnly.body.data.map((j: { id: string }) => j.id)).toEqual([
        j1.id,
      ]);

      // Active technician filter excludes historically unassigned j3 for tech1
      const tech1Jobs = await request(server1)
        .get(`/jobs?technicianId=${tech1Id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(tech1Jobs.body.data.map((j: { id: string }) => j.id)).toEqual([
        j1.id,
      ]);

      // APP_TIMEZONE date boundaries: 2026-12-01 includes j1 (18:29:59Z) and excludes j2 (18:30:00Z)
      const dec1 = await request(server1)
        .get('/jobs?scheduledDateFrom=2026-12-01&scheduledDateTo=2026-12-01')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(dec1.body.data.map((j: { id: string }) => j.id)).toEqual([j1.id]);

      const dec2 = await request(server1)
        .get('/jobs?scheduledDateFrom=2026-12-02&scheduledDateTo=2026-12-02')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(dec2.body.data.map((j: { id: string }) => j.id)).toEqual([j2.id]);

      // Combined filters + includeArchived
      const combinedArchived = await request(server1)
        .get(
          '/jobs?search=alpha&priority=URGENT&includeArchived=true&scheduledDateFrom=2026-12-01&scheduledDateTo=2026-12-01',
        )
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(
        combinedArchived.body.data.map((j: { id: string }) => j.id),
      ).toEqual([jArchived.id, j1.id]);

      // Technician restrictions
      await request(server1)
        .get(`/jobs?technicianId=${tech2Id}`)
        .set('Authorization', `Bearer ${tech1Token}`)
        .expect(400);

      await request(server1)
        .get('/jobs?includeArchived=true')
        .set('Authorization', `Bearer ${tech1Token}`)
        .expect(403);
    });

    it('rejects invalid query params and maintains deterministic sorting across pages', async () => {
      for (const badQuery of [
        '/jobs?status=UNKNOWN',
        '/jobs?priority=CRITICAL',
        '/jobs?technicianId=not-a-uuid',
        '/jobs?scheduledDateFrom=2026-02-29',
        '/jobs?scheduledDateTo=2026-04-31',
        '/jobs?scheduledDateFrom=2026-12-05&scheduledDateTo=2026-12-01',
        '/jobs?sortBy=passwordHash',
        '/jobs?sortOrder=random',
        '/jobs?page=0',
        '/jobs?pageSize=101',
        `/jobs?search=${'a'.repeat(201)}`,
      ]) {
        await request(server1)
          .get(badQuery)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .expect(400);
      }

      // Create 5 jobs with tied scheduledStartAt timestamps to prove deterministic pagination
      const tiedTime = '2026-12-12T10:00:00+05:30';
      const createdIds: string[] = [];
      for (const name of ['Charlie', 'Alpha', 'Echo', 'Bravo', 'Delta']) {
        const created = await createJobViaApi({
          customerName: `${name} Co`,
          scheduledStartAt: tiedTime,
        });
        createdIds.push(created.id);
      }

      // Sort by customerName DESC across page 1 (2), page 2 (2), page 3 (1)
      const p1 = await request(server1)
        .get('/jobs?sortBy=customerName&sortOrder=desc&page=1&pageSize=2')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const p2 = await request(server1)
        .get('/jobs?sortBy=customerName&sortOrder=desc&page=2&pageSize=2')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const p3 = await request(server1)
        .get('/jobs?sortBy=customerName&sortOrder=desc&page=3&pageSize=2')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      const orderedNames = [
        ...p1.body.data,
        ...p2.body.data,
        ...p3.body.data,
      ].map((j: { customerName: string }) => j.customerName);
      expect(orderedNames).toEqual([
        'Echo Co',
        'Delta Co',
        'Charlie Co',
        'Bravo Co',
        'Alpha Co',
      ]);

      // Default sort stability with tied scheduledStartAt across pages
      const def1 = await request(server1)
        .get('/jobs?page=1&pageSize=3')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const def2 = await request(server1)
        .get('/jobs?page=2&pageSize=3')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      const defIds = [...def1.body.data, ...def2.body.data].map(
        (j: { id: string }) => j.id,
      );
      expect(new Set(defIds).size).toBe(5);
      expect(defIds.sort()).toEqual([...createdIds].sort());
    });
  });

  describe('B. Dispatcher Dashboard Summary, Workload & 14-Day Chart', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('computes accurate KPIs, status breakdown, technician workload, and 14-day APP_TIMEZONE trend', async () => {
      // RBAC check
      await request(server1).get('/dashboard/summary').expect(401);
      await request(server1)
        .get('/dashboard/summary')
        .set('Authorization', `Bearer ${tech1Token}`)
        .expect(403);

      const dbNow = await getDbNow();
      const todayDate = formatDateInTimezone(dbNow, BUSINESS_TZ);
      const yesterdayDate = addCalendarDays(todayDate, -1);
      const threeDaysAgoDate = addCalendarDays(todayDate, -3);
      const fourteenDaysAgoDate = addCalendarDays(todayDate, -14);

      const todayMidnightUtc = localMidnightToUtc(todayDate, BUSINESS_TZ);
      const yesterdayLastMsUtc = new Date(todayMidnightUtc.getTime() - 1);
      const threeDaysAgoUtc = new Date(
        localMidnightToUtc(threeDaysAgoDate, BUSINESS_TZ).getTime() +
          60 * 60_000, // 01:00 IST (previous UTC day!)
      );
      const fourteenDaysAgoUtc = new Date(
        localMidnightToUtc(fourteenDaysAgoDate, BUSINESS_TZ).getTime() +
          12 * 3_600_000,
      );

      // 1. Active UNASSIGNED job (also late -> ended 10 min ago)
      const lateUnassigned = await prisma.job.create({
        data: {
          customerName: 'Late Unassigned Job',
          siteAddress: '1 Delay St',
          workDescription: 'Pump repair',
          priority: JobPriority.URGENT,
          scheduledStartAt: new Date(dbNow.getTime() - 70 * 60_000),
          estimatedDurationMinutes: 60,
          status: JobStatus.UNASSIGNED,
          createdById: dispatcherId,
        },
      });

      // 2. Active ASSIGNED job (shared by tech1 & tech2 -> counts once per tech!)
      const sharedAssigned = await prisma.job.create({
        data: {
          customerName: 'Shared Assigned Job',
          siteAddress: '2 Team St',
          workDescription: 'Chiller overhaul',
          priority: JobPriority.HIGH,
          scheduledStartAt: new Date(dbNow.getTime() + 3600_000),
          estimatedDurationMinutes: 60,
          status: JobStatus.ASSIGNED,
          createdById: dispatcherId,
          assignments: {
            create: [
              {
                technicianId: tech1Id,
                assignedById: dispatcherId,
                assignedAt: new Date(dbNow.getTime() - 2000),
              },
              {
                technicianId: tech2Id,
                assignedById: dispatcherId,
                assignedAt: new Date(dbNow.getTime() - 1000),
              },
            ],
          },
        },
      });

      // 3. Active EN_ROUTE job (assigned to tech1 + historical unassigned tech3!)
      await prisma.job.create({
        data: {
          customerName: 'En Route Job',
          siteAddress: '3 Travel Ave',
          workDescription: 'Boiler check',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(dbNow.getTime() + 7200_000),
          estimatedDurationMinutes: 45,
          status: JobStatus.EN_ROUTE,
          createdById: dispatcherId,
          assignments: {
            create: [
              { technicianId: tech1Id, assignedById: dispatcherId },
              {
                technicianId: tech3Id,
                assignedById: dispatcherId,
                assignedAt: new Date(dbNow.getTime() - 10_000),
                unassignedById: dispatcherId,
                unassignedAt: new Date(dbNow.getTime() - 5_000),
              },
            ],
          },
        },
      });

      // 4. Active ON_SITE job (not assigned to tech3 -> assigned to tech2)
      await prisma.job.create({
        data: {
          customerName: 'On Site Job',
          siteAddress: '4 Site Blvd',
          workDescription: 'Panel fix',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(dbNow.getTime() + 10_800_000),
          estimatedDurationMinutes: 45,
          status: JobStatus.ON_SITE,
          createdById: dispatcherId,
          assignments: {
            create: [{ technicianId: tech2Id, assignedById: dispatcherId }],
          },
        },
      });

      // 5. Completed TODAY (exact IST midnight UTC instant!) — assigned to tech3 to confirm completed doesn't count as workload!
      await prisma.job.create({
        data: {
          customerName: 'Completed Today Exact Midnight',
          siteAddress: '5 Done Rd',
          workDescription: 'Completed job 1',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(todayMidnightUtc.getTime() - 86_400_000), // scheduled yesterday!
          estimatedDurationMinutes: 30,
          status: JobStatus.COMPLETED,
          completionNote: 'Done at IST midnight',
          completedAt: todayMidnightUtc,
          createdById: dispatcherId,
          assignments: {
            create: [{ technicianId: tech3Id, assignedById: dispatcherId }],
          },
        },
      });

      // 6. Completed YESTERDAY (1 ms before IST midnight today!)
      await prisma.job.create({
        data: {
          customerName: 'Completed Yesterday Boundary',
          siteAddress: '6 Prev Rd',
          workDescription: 'Completed yesterday',
          priority: JobPriority.LOW,
          scheduledStartAt: new Date(todayMidnightUtc.getTime() - 3600_000),
          estimatedDurationMinutes: 30,
          status: JobStatus.COMPLETED,
          completionNote: 'Just before midnight',
          completedAt: yesterdayLastMsUtc,
          createdById: dispatcherId,
        },
      });

      // 7. Completed 3 days ago at 01:00 IST (19:30 UTC previous day -> tests UTC date vs IST date)
      await prisma.job.create({
        data: {
          customerName: 'Completed 3 Days Ago IST',
          siteAddress: '7 History Rd',
          workDescription: 'Completed across UTC boundary',
          priority: JobPriority.NORMAL,
          scheduledStartAt: threeDaysAgoUtc,
          estimatedDurationMinutes: 30,
          status: JobStatus.COMPLETED,
          completionNote: 'Cross-UTC boundary completion',
          completedAt: threeDaysAgoUtc,
          createdById: dispatcherId,
        },
      });

      // 8. Completed 14 days ago (OUTSIDE 14-day window)
      await prisma.job.create({
        data: {
          customerName: 'Completed Too Old',
          siteAddress: '8 Old Rd',
          workDescription: 'Outside 14-day window',
          priority: JobPriority.LOW,
          scheduledStartAt: fourteenDaysAgoUtc,
          estimatedDurationMinutes: 30,
          status: JobStatus.COMPLETED,
          completionNote: 'Old',
          completedAt: fourteenDaysAgoUtc,
          createdById: dispatcherId,
        },
      });

      // 9. Archived UNASSIGNED job (excluded from KPIs, breakdown, workload, and late alerts)
      await prisma.job.create({
        data: {
          customerName: 'Archived Late Ignored',
          siteAddress: '9 Archive St',
          workDescription: 'Archived',
          priority: JobPriority.HIGH,
          scheduledStartAt: new Date(dbNow.getTime() - 120 * 60_000),
          estimatedDurationMinutes: 30,
          status: JobStatus.UNASSIGNED,
          archivedAt: dbNow,
          createdById: dispatcherId,
          assignments: {
            create: [{ technicianId: tech3Id, assignedById: dispatcherId }],
          },
        },
      });

      const res = await request(server1)
        .get('/dashboard/summary')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      expect(res.body.timezone).toBe(BUSINESS_TZ);
      expect(res.body.todayDate).toBe(todayDate);
      expect(res.body.completionWindow).toEqual({
        fromDate: addCalendarDays(todayDate, -13),
        toDate: todayDate,
      });

      expect(res.body.kpis).toEqual({
        activeJobs: 4, // 1 UNASSIGNED + 1 ASSIGNED + 1 EN_ROUTE + 1 ON_SITE
        unassignedJobs: 1,
        inProgressJobs: 2, // 1 EN_ROUTE + 1 ON_SITE
        completedToday: 1,
        lateJobs: 1, // lateUnassigned only
      });

      expect(res.body.statusBreakdown).toEqual([
        { status: JobStatus.UNASSIGNED, count: 1 },
        { status: JobStatus.ASSIGNED, count: 1 },
        { status: JobStatus.EN_ROUTE, count: 1 },
        { status: JobStatus.ON_SITE, count: 1 },
        { status: JobStatus.COMPLETED, count: 4 }, // 4 non-archived completed jobs
      ]);

      // Workload: tech1 = 2 (sharedAssigned + EnRoute), tech2 = 2 (sharedAssigned + OnSite), tech3 = 0 (inactive excluded)
      expect(res.body.technicianWorkload).toEqual([
        { id: tech1Id, name: 'Arjun Verma', activeJobCount: 2 },
        { id: tech2Id, name: 'Bhavna Rao', activeJobCount: 2 },
        { id: tech3Id, name: 'Chirag Mehta', activeJobCount: 0 },
      ]);
      for (const row of res.body.technicianWorkload as Array<
        Record<string, unknown>
      >) {
        expect(row.email).toBeUndefined();
        expect(row.passwordHash).toBeUndefined();
      }

      // 14-day trend: exactly 14 chronological buckets
      expect(res.body.completionTrend).toHaveLength(14);
      const trendMap = new Map<string, number>(
        (
          res.body.completionTrend as Array<{ date: string; count: number }>
        ).map((d) => [d.date, d.count]),
      );
      expect(trendMap.get(todayDate)).toBe(1);
      expect(trendMap.get(yesterdayDate)).toBe(1);
      expect(trendMap.get(threeDaysAgoDate)).toBe(1);
      expect(trendMap.has(fourteenDaysAgoDate)).toBe(false);
      // Zero-count days included
      expect(trendMap.get(addCalendarDays(todayDate, -2))).toBe(0);

      // Dismiss late alert -> dashboard lateJobs drops from 1 to 0
      await request(server1)
        .post(`/late-alerts/${lateUnassigned.id}/dismiss`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduleVersion: 1 })
        .expect(200);

      const afterDismiss = await request(server1)
        .get('/dashboard/summary')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(afterDismiss.body.kpis.lateJobs).toBe(0);
      void sharedAssigned;
    });
  });

  describe('C. Bulk Technician Assignment & Partial Success Concurrency', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('validates request-level payloads, technician eligibility, RBAC, and duplicates before processing', async () => {
      const job = await createJobViaApi();

      await request(server1)
        .post('/jobs/bulk-assign')
        .send({ jobIds: [job.id], technicianId: tech1Id })
        .expect(401);

      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${tech1Token}`)
        .send({ jobIds: [job.id], technicianId: tech1Id })
        .expect(403);

      // Empty selection & >50 & duplicates & forged fields
      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ jobIds: [], technicianId: tech1Id })
        .expect(400);

      const fiftyOneIds = Array.from(
        { length: 51 },
        (_, idx) => `00000000-0000-4000-8000-${String(idx).padStart(12, '0')}`,
      );
      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ jobIds: fiftyOneIds, technicianId: tech1Id })
        .expect(400);

      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ jobIds: [job.id, job.id.toUpperCase()], technicianId: tech1Id })
        .expect(400);

      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          jobIds: [job.id],
          technicianId: tech1Id,
          actorId: dispatcherId,
        })
        .expect(400);

      // Dispatcher supplied as target technician -> 400
      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ jobIds: [job.id], technicianId: dispatcherId })
        .expect(400);

      // Inactive technician -> 409
      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ jobIds: [job.id], technicianId: inactiveTechId })
        .expect(409);

      // Unknown technician -> 404
      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          jobIds: [job.id],
          technicianId: '00000000-0000-4000-8000-000000000999',
        })
        .expect(404);

      // Job remains UNASSIGNED after request-level rejections
      const reloaded = await prisma.job.findUniqueOrThrow({
        where: { id: job.id },
      });
      expect(reloaded.status).toBe(JobStatus.UNASSIGNED);
    });

    it('processes partial-success outcomes deterministically, prevents in-batch overlap double booking, and isolates rollbacks', async () => {
      const ok1 = await createJobViaApi({
        customerName: 'Bulk Ok 1',
        scheduledStartAt: '2026-12-20T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const overlapping = await createJobViaApi({
        customerName: 'Bulk Overlap',
        scheduledStartAt: '2026-12-20T09:30:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const alreadyAssigned = await createJobViaApi({
        customerName: 'Bulk Already Assigned',
        scheduledStartAt: '2026-12-20T11:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const archived = await createJobViaApi({
        customerName: 'Bulk Archived',
        scheduledStartAt: '2026-12-20T13:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const completed = await createJobViaApi({
        customerName: 'Bulk Completed',
        scheduledStartAt: '2026-12-20T15:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const ok2 = await createJobViaApi({
        customerName: 'Bulk Ok 2',
        scheduledStartAt: '2026-12-20T17:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const unknownId = '00000000-0000-4000-8000-000000000777';

      await request(server1)
        .post(`/jobs/${alreadyAssigned.id}/assignments`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ technicianId: tech1Id })
        .expect(201);

      await request(server1)
        .post(`/jobs/${archived.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      await prisma.job.update({
        where: { id: completed.id },
        data: {
          status: JobStatus.COMPLETED,
          completionNote: 'Completed',
          completedAt: new Date(),
        },
      });

      const bulkRes = await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          jobIds: [
            ok1.id,
            overlapping.id,
            alreadyAssigned.id,
            archived.id,
            completed.id,
            unknownId,
            ok2.id,
          ],
          technicianId: tech1Id,
        })
        .expect(200);

      expect(bulkRes.body.summary).toEqual({
        total: 7,
        succeeded: 2,
        failed: 5,
      });

      expect(bulkRes.body.results).toEqual([
        expect.objectContaining({ jobId: ok1.id, success: true }),
        expect.objectContaining({
          jobId: overlapping.id,
          success: false,
          code: 'SCHEDULE_CONFLICT',
        }),
        expect.objectContaining({
          jobId: alreadyAssigned.id,
          success: false,
          code: 'ALREADY_ASSIGNED',
        }),
        expect.objectContaining({
          jobId: archived.id,
          success: false,
          code: 'JOB_ARCHIVED',
        }),
        expect.objectContaining({
          jobId: completed.id,
          success: false,
          code: 'JOB_COMPLETED',
        }),
        expect.objectContaining({
          jobId: unknownId,
          success: false,
          code: 'JOB_NOT_FOUND',
        }),
        expect.objectContaining({ jobId: ok2.id, success: true }),
      ]);

      // Verify ok1 and ok2 persisted & transitioned without double-booking overlapping
      const [ok1Db, overlapDb, ok2Db] = await Promise.all([
        prisma.job.findUniqueOrThrow({ where: { id: ok1.id } }),
        prisma.job.findUniqueOrThrow({ where: { id: overlapping.id } }),
        prisma.job.findUniqueOrThrow({ where: { id: ok2.id } }),
      ]);
      expect(ok1Db.status).toBe(JobStatus.ASSIGNED);
      expect(overlapDb.status).toBe(JobStatus.UNASSIGNED);
      expect(ok2Db.status).toBe(JobStatus.ASSIGNED);

      // Verify event rollback on job #2 inside bulk does not roll back job #1
      const rollbackOk = await createJobViaApi({
        customerName: 'Rollback Safe 1',
        scheduledStartAt: '2026-12-21T09:00:00+05:30',
      });
      const rollbackFail = await createJobViaApi({
        customerName: 'Rollback Target 2',
        scheduledStartAt: '2026-12-21T12:00:00+05:30',
      });

      // Make rollbackFail fail via event insert exception after first tx succeeds
      const originalTx = prisma.$transaction.bind(prisma);
      let txCount = 0;
      const txSpy = jest
        .spyOn(prisma, '$transaction')
        .mockImplementation(async (fn: unknown, opts?: unknown) => {
          txCount += 1;
          if (txCount === 2) {
            return originalTx(async (tx) => {
              const wrappedTx = new Proxy(tx, {
                get(target, prop, receiver) {
                  if (prop === 'jobEvent') {
                    return new Proxy(target.jobEvent, {
                      get(eventTarget, eventProp, eventReceiver) {
                        if (eventProp === 'create') {
                          return async () => {
                            throw new Error('Simulated infra event failure');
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
            }, opts as never);
          }
          return originalTx(fn as never, opts as never);
        });

      await request(server1)
        .post('/jobs/bulk-assign')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          jobIds: [rollbackOk.id, rollbackFail.id],
          technicianId: tech2Id,
        })
        .expect(500);

      txSpy.mockRestore();

      // Job #1 stayed committed; Job #2 rolled back completely with zero assignments
      const [rb1Assignments, rb2Assignments] = await Promise.all([
        prisma.jobAssignment.count({
          where: { jobId: rollbackOk.id, unassignedAt: null },
        }),
        prisma.jobAssignment.count({
          where: { jobId: rollbackFail.id, unassignedAt: null },
        }),
      ]);
      expect(rb1Assignments).toBe(1);
      expect(rb2Assignments).toBe(0);
    });

    it('serializes concurrent bulk-assign requests across two API instances without double-booking', async () => {
      const jobA = await createJobViaApi({
        customerName: 'Concurrent Bulk A',
        scheduledStartAt: '2026-12-22T09:00:00+05:30',
        estimatedDurationMinutes: 60,
      });
      const jobB = await createJobViaApi({
        customerName: 'Concurrent Bulk B',
        scheduledStartAt: '2026-12-22T09:30:00+05:30',
        estimatedDurationMinutes: 60,
      });

      const [res1, res2] = await Promise.all([
        request(server1)
          .post('/jobs/bulk-assign')
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ jobIds: [jobA.id], technicianId: tech3Id }),
        request(server2)
          .post('/jobs/bulk-assign')
          .set('Authorization', `Bearer ${dispatcherTwoToken}`)
          .send({ jobIds: [jobB.id], technicianId: tech3Id }),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);

      const totalSucceeded =
        res1.body.summary.succeeded + res2.body.summary.succeeded;
      const totalFailed = res1.body.summary.failed + res2.body.summary.failed;
      expect(totalSucceeded).toBe(1);
      expect(totalFailed).toBe(1);

      const failedResult =
        res1.body.summary.failed === 1
          ? res1.body.results[0]
          : res2.body.results[0];
      expect(failedResult.code).toBe('SCHEDULE_CONFLICT');

      const activeTech3Count = await prisma.jobAssignment.count({
        where: { technicianId: tech3Id, unassignedAt: null },
      });
      expect(activeTech3Count).toBe(1);
    });
  });

  describe('D. Daily Dispatch CSV Export & Formula Injection Safety', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('exports RFC 4180 CSV in APP_TIMEZONE with formula-injection protection, headers, and RBAC', async () => {
      await request(server1).get('/reports/daily-dispatch.csv').expect(401);
      await request(server1)
        .get('/reports/daily-dispatch.csv')
        .set('Authorization', `Bearer ${tech1Token}`)
        .expect(403);

      for (const badDate of ['2026-02-29', '2026-04-31', 'invalid', '']) {
        await request(server1)
          .get(`/reports/daily-dispatch.csv?date=${badDate}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .expect(400);
      }

      // Empty export test
      const emptyRes = await request(server1)
        .get('/reports/daily-dispatch.csv?date=2026-12-25')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(emptyRes.headers['content-type']).toMatch(/text\/csv/i);
      expect(emptyRes.headers['content-type']).toMatch(/charset=utf-8/i);
      expect(emptyRes.headers['content-disposition']).toBe(
        'attachment; filename="dispatch-2026-12-25.csv"',
      );
      expect(emptyRes.headers['cache-control']).toBe('no-store');
      const emptyRows = parseCsvDocument(emptyRes.text);
      expect(emptyRows).toHaveLength(1);
      expect(emptyRows[0]).toEqual([
        'Job ID',
        'Job Reference',
        'Customer',
        'Site Address',
        'Scheduled Start (Asia/Kolkata)',
        'Estimated Duration (minutes)',
        'Priority',
        'Status',
        'Assigned Technicians',
        'Work Description',
      ]);

      // Seed jobs around IST midnight 2026-12-10
      // 2026-12-09T18:30:00Z = 2026-12-10 00:00:00 IST (INCLUDED)
      const midnightStartJob = await createJobViaApi({
        customerName: '=CMD("calc")',
        siteAddress: 'Suite "101", Delhi — दिल्ली',
        description: 'Line 1\nLine 2\r\n+SUM(A1:A2)',
        priority: JobPriority.URGENT,
        scheduledStartAt: '2026-12-09T18:30:00.000Z',
        estimatedDurationMinutes: 45,
      });

      // Completed job on 2026-12-10 IST (INCLUDED) with multiple technicians
      const completedSameDay = await createJobViaApi({
        customerName: '@Completed, Co',
        siteAddress: '-100 Park Rd',
        description: 'Completed filter work',
        priority: JobPriority.HIGH,
        scheduledStartAt: '2026-12-10T10:00:00+05:30',
        estimatedDurationMinutes: 90,
      });
      await prisma.jobAssignment.createMany({
        data: [
          {
            jobId: completedSameDay.id,
            technicianId: tech1Id,
            assignedById: dispatcherId,
            assignedAt: new Date('2026-12-10T04:00:00Z'),
          },
          {
            jobId: completedSameDay.id,
            technicianId: tech2Id,
            assignedById: dispatcherId,
            assignedAt: new Date('2026-12-10T04:01:00Z'),
          },
        ],
      });
      await prisma.job.update({
        where: { id: completedSameDay.id },
        data: {
          status: JobStatus.COMPLETED,
          completionNote: 'Done',
          completedAt: new Date(),
        },
      });

      // 2026-12-10T18:29:59Z = 2026-12-10 23:59:59 IST (INCLUDED) — insert via Prisma to keep leading tab
      const endOfDayJob = await prisma.job.create({
        data: {
          customerName: 'Late Night Customer',
          siteAddress: '\tTab Address',
          workDescription: 'Normal job',
          priority: JobPriority.LOW,
          scheduledStartAt: new Date('2026-12-10T18:29:59.000Z'),
          estimatedDurationMinutes: 30,
          status: JobStatus.UNASSIGNED,
          createdById: dispatcherId,
        },
      });

      // Archived job on 2026-12-10 IST (EXCLUDED)
      const archivedSameDay = await createJobViaApi({
        customerName: 'Archived Excluded',
        scheduledStartAt: '2026-12-10T11:00:00+05:30',
      });
      await request(server1)
        .post(`/jobs/${archivedSameDay.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      // 2026-12-09T18:29:59Z = 2026-12-09 23:59:59 IST (EXCLUDED from Dec 10)
      await createJobViaApi({
        customerName: 'Prev Day Excluded',
        scheduledStartAt: '2026-12-09T18:29:59.000Z',
      });

      // 2026-12-10T18:30:00Z = 2026-12-11 00:00:00 IST (EXCLUDED from Dec 10)
      await createJobViaApi({
        customerName: 'Next Day Excluded',
        scheduledStartAt: '2026-12-10T18:30:00.000Z',
      });

      const res = await request(server1)
        .get('/reports/daily-dispatch.csv?date=2026-12-10')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      const parsed = parseCsvDocument(res.text);
      expect(parsed).toHaveLength(4); // header + 3 jobs

      expect(parsed[1]).toEqual([
        midnightStartJob.id,
        `#${midnightStartJob.id.slice(0, 8).toUpperCase()}`,
        '\'=CMD("calc")',
        'Suite "101", Delhi — दिल्ली',
        '2026-12-10 00:00',
        '45',
        'URGENT',
        'UNASSIGNED',
        '',
        'Line 1\nLine 2\r\n+SUM(A1:A2)',
      ]);

      expect(parsed[2]).toEqual([
        completedSameDay.id,
        `#${completedSameDay.id.slice(0, 8).toUpperCase()}`,
        '\'@Completed, Co',
        '\'-100 Park Rd',
        '2026-12-10 10:00',
        '90',
        'HIGH',
        'COMPLETED',
        'Arjun Verma, Bhavna Rao',
        'Completed filter work',
      ]);

      expect(parsed[3]).toEqual([
        endOfDayJob.id,
        `#${endOfDayJob.id.slice(0, 8).toUpperCase()}`,
        'Late Night Customer',
        '\'\tTab Address',
        '2026-12-10 23:59',
        '30',
        'LOW',
        'UNASSIGNED',
        '',
        'Normal job',
      ]);

      // Default date omitted defaults to today in APP_TIMEZONE
      const dbNow = await getDbNow();
      const todayIst = formatDateInTimezone(dbNow, BUSINESS_TZ);
      const defaultDateRes = await request(server1)
        .get('/reports/daily-dispatch.csv')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(defaultDateRes.headers['content-disposition']).toBe(
        `attachment; filename="dispatch-${todayIst}.csv"`,
      );
    });
  });

  describe('E. Running-Late Alerts, Eligibility & Versioned Dismissal', () => {
    beforeEach(async () => {
      await resetJobTablesOnly();
    });

    it('enforces eligibility boundaries, ordering, pagination, and RBAC', async () => {
      await request(server1).get('/late-alerts').expect(401);
      await request(server1)
        .get('/late-alerts')
        .set('Authorization', `Bearer ${tech1Token}`)
        .expect(403);

      const dbNow = await getDbNow();

      // Just BEFORE scheduled-end boundary (ends 30 seconds in the future -> NOT late)
      await prisma.job.create({
        data: {
          customerName: 'Not Yet Late',
          siteAddress: '0 OnTime St',
          workDescription: 'Not late',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(dbNow.getTime() - 59 * 60_000 - 30_000),
          estimatedDurationMinutes: 60,
          status: JobStatus.ASSIGNED,
          createdById: dispatcherId,
        },
      });

      // Exact/just-past boundary across all 4 eligible statuses
      const unassignedLate = await prisma.job.create({
        data: {
          customerName: 'Late Unassigned',
          siteAddress: '1 Late St',
          workDescription: 'Unassigned overdue',
          priority: JobPriority.URGENT,
          scheduledStartAt: new Date(dbNow.getTime() - 120 * 60_000), // 60m overdue
          estimatedDurationMinutes: 60,
          status: JobStatus.UNASSIGNED,
          createdById: dispatcherId,
        },
      });

      const assignedLate = await prisma.job.create({
        data: {
          customerName: 'Late Assigned',
          siteAddress: '2 Late St',
          workDescription: 'Assigned overdue',
          priority: JobPriority.HIGH,
          scheduledStartAt: new Date(dbNow.getTime() - 90 * 60_000), // 30m overdue
          estimatedDurationMinutes: 60,
          status: JobStatus.ASSIGNED,
          createdById: dispatcherId,
          assignments: {
            create: [
              {
                technicianId: tech1Id,
                assignedById: dispatcherId,
                assignedAt: new Date(dbNow.getTime() - 2000),
              },
              {
                technicianId: tech2Id,
                assignedById: dispatcherId,
                assignedAt: new Date(dbNow.getTime() - 1000),
              },
            ],
          },
        },
      });

      const enRouteLate = await prisma.job.create({
        data: {
          customerName: 'Late En Route',
          siteAddress: '3 Late St',
          workDescription: 'En route overdue',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(dbNow.getTime() - 75 * 60_000), // 15m overdue
          estimatedDurationMinutes: 60,
          status: JobStatus.EN_ROUTE,
          createdById: dispatcherId,
          assignments: {
            create: [{ technicianId: tech1Id, assignedById: dispatcherId }],
          },
        },
      });

      const onSiteLate = await prisma.job.create({
        data: {
          customerName: 'Late On Site',
          siteAddress: '4 Late St',
          workDescription: 'On site overdue',
          priority: JobPriority.LOW,
          scheduledStartAt: new Date(dbNow.getTime() - 60 * 60_000 - 2_000), // ~2s overdue
          estimatedDurationMinutes: 60,
          status: JobStatus.ON_SITE,
          createdById: dispatcherId,
          assignments: {
            create: [{ technicianId: tech2Id, assignedById: dispatcherId }],
          },
        },
      });

      // Completed & Archived exclusions (even if past scheduledEndAt)
      await prisma.job.create({
        data: {
          customerName: 'Completed Past Window',
          siteAddress: '5 Done St',
          workDescription: 'Completed',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(dbNow.getTime() - 180 * 60_000),
          estimatedDurationMinutes: 30,
          status: JobStatus.COMPLETED,
          completionNote: 'Done',
          completedAt: dbNow,
          createdById: dispatcherId,
        },
      });

      await prisma.job.create({
        data: {
          customerName: 'Archived Past Window',
          siteAddress: '6 Archive St',
          workDescription: 'Archived',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(dbNow.getTime() - 180 * 60_000),
          estimatedDurationMinutes: 30,
          status: JobStatus.UNASSIGNED,
          archivedAt: dbNow,
          createdById: dispatcherId,
        },
      });

      // Exact boundary predicate check in PostgreSQL: clock.now_ts >= scheduledEndAt
      const exactBoundaryProbe = await prisma.$queryRaw<
        Array<{ atBoundary: boolean; beforeBoundary: boolean }>
      >`
        SELECT
          ('2026-12-01T10:00:00.000Z'::timestamptz >= ('2026-12-01T09:00:00.000Z'::timestamptz + (60 * INTERVAL '1 minute'))) AS "atBoundary",
          ('2026-12-01T09:59:59.999Z'::timestamptz >= ('2026-12-01T09:00:00.000Z'::timestamptz + (60 * INTERVAL '1 minute'))) AS "beforeBoundary"
      `;
      expect(exactBoundaryProbe[0]).toEqual({
        atBoundary: true,
        beforeBoundary: false,
      });

      // Most overdue first + bounded pagination
      const page1 = await request(server1)
        .get('/late-alerts?page=1&pageSize=2')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(page1.body.meta).toEqual({
        page: 1,
        pageSize: 2,
        total: 4,
        totalPages: 2,
      });
      expect(
        page1.body.data.map((item: { jobId: string }) => item.jobId),
      ).toEqual([unassignedLate.id, assignedLate.id]);
      expect(page1.body.data[1].assignedTechnicians).toEqual([
        { id: tech1Id, name: 'Arjun Verma' },
        { id: tech2Id, name: 'Bhavna Rao' },
      ]);
      expect(page1.body.data[0].isDismissed).toBe(false);
      expect(page1.body.data[0].overdueMinutes).toBeGreaterThanOrEqual(60);

      const page2 = await request(server1)
        .get('/late-alerts?page=2&pageSize=2')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(
        page2.body.data.map((item: { jobId: string }) => item.jobId),
      ).toEqual([enRouteLate.id, onSiteLate.id]);
    });

    it('handles versioned dismissal, repeated/concurrent dismissals, stale versions, schedule bumps, completion, and archival', async () => {
      const dbNow = await getDbNow();

      const lateJob = await prisma.job.create({
        data: {
          customerName: 'Versioned Alert Job',
          siteAddress: '10 Version Ave',
          workDescription: 'Late HVAC repair',
          priority: JobPriority.HIGH,
          scheduledStartAt: new Date(dbNow.getTime() - 90 * 60_000),
          estimatedDurationMinutes: 30,
          status: JobStatus.ON_SITE,
          scheduleVersion: 1,
          createdById: dispatcherId,
          assignments: {
            create: [{ technicianId: tech1Id, assignedById: dispatcherId }],
          },
        },
      });
      await prisma.partUsage.create({
        data: {
          jobId: lateJob.id,
          partName: 'Relay Switch',
          quantity: '1.00',
          recordedById: tech1Id,
        },
      });

      // Technician forbidden on dismiss
      await request(server1)
        .post(`/late-alerts/${lateJob.id}/dismiss`)
        .set('Authorization', `Bearer ${tech1Token}`)
        .send({ scheduleVersion: 1 })
        .expect(403);

      // Stale schedule version -> 409
      const staleRes = await request(server1)
        .post(`/late-alerts/${lateJob.id}/dismiss`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduleVersion: 2 })
        .expect(409);
      expect(staleRes.body.code).toBe('STALE_SCHEDULE_VERSION');

      // Concurrent dismissals for same (jobId, v1) across two instances
      const [c1, c2] = await Promise.all([
        request(server1)
          .post(`/late-alerts/${lateJob.id}/dismiss`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ scheduleVersion: 1 }),
        request(server2)
          .post(`/late-alerts/${lateJob.id}/dismiss`)
          .set('Authorization', `Bearer ${dispatcherTwoToken}`)
          .send({ scheduleVersion: 1 }),
      ]);
      expect(c1.status).toBe(200);
      expect(c2.status).toBe(200);

      const dismissCountV1 = await prisma.lateAlertDismissal.count({
        where: { jobId: lateJob.id, scheduleVersion: 1 },
      });
      expect(dismissCountV1).toBe(1);

      const originalDismissal = await prisma.lateAlertDismissal.findUniqueOrThrow({
        where: {
          jobId_scheduleVersion: { jobId: lateJob.id, scheduleVersion: 1 },
        },
      });

      // Repeated dismissal keeps original record intact
      const repeatRes = await request(server1)
        .post(`/late-alerts/${lateJob.id}/dismiss`)
        .set('Authorization', `Bearer ${dispatcherTwoToken}`)
        .send({ scheduleVersion: 1 })
        .expect(200);
      expect(repeatRes.body.alreadyDismissed).toBe(true);
      expect(repeatRes.body.dismissedBy.id).toBe(originalDismissal.dismissedById);

      // Active alerts list is now empty; includeDismissed=true shows v1 dismissed
      const activeList = await request(server1)
        .get('/late-alerts')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(activeList.body.meta.total).toBe(0);

      const withDismissed = await request(server1)
        .get('/late-alerts?includeDismissed=true')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(withDismissed.body.data).toHaveLength(1);
      expect(withDismissed.body.data[0].isDismissed).toBe(true);

      // Reschedule (still in the past -> bumps scheduleVersion 1 -> 2) -> alert REAPPEARS!
      const bumpedRes = await request(server1)
        .patch(`/jobs/${lateJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          scheduledStartAt: new Date(dbNow.getTime() - 80 * 60_000).toISOString(),
          estimatedDurationMinutes: 30,
        })
        .expect(200);
      expect(bumpedRes.body.scheduleVersion).toBe(2);

      const afterBumpList = await request(server1)
        .get('/late-alerts')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(afterBumpList.body.meta.total).toBe(1);
      expect(afterBumpList.body.data[0].scheduleVersion).toBe(2);
      expect(afterBumpList.body.data[0].isDismissed).toBe(false);

      // Dismiss v2 -> older v1 dismissal record remains intact!
      await request(server1)
        .post(`/late-alerts/${lateJob.id}/dismiss`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduleVersion: 2 })
        .expect(200);

      const allDismissals = await prisma.lateAlertDismissal.findMany({
        where: { jobId: lateJob.id },
        orderBy: { scheduleVersion: 'asc' },
      });
      expect(allDismissals.map((d) => d.scheduleVersion)).toEqual([1, 2]);

      // Bump v2 -> v3, then complete job -> alert disappears completely!
      const bumpedV3 = await request(server1)
        .patch(`/jobs/${lateJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          estimatedDurationMinutes: 25,
        })
        .expect(200);
      expect(bumpedV3.body.scheduleVersion).toBe(3);

      await request(server1)
        .patch(`/jobs/${lateJob.id}/status`)
        .set('Authorization', `Bearer ${tech1Token}`)
        .send({
          status: JobStatus.COMPLETED,
          completionNote: 'Finished late repair',
          expectedUpdatedAt: bumpedV3.body.updatedAt,
        })
        .expect(200);

      const afterComplete = await request(server1)
        .get('/late-alerts?includeDismissed=true')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);
      expect(afterComplete.body.meta.total).toBe(0);

      // Archive removal check: create another late job, dismiss v1, reschedule v2, archive -> disappears
      const archiveLate = await prisma.job.create({
        data: {
          customerName: 'Archive Late Job',
          siteAddress: '11 Archive Ave',
          workDescription: 'Archive test',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date(dbNow.getTime() - 60 * 60_000),
          estimatedDurationMinutes: 15,
          status: JobStatus.UNASSIGNED,
          createdById: dispatcherId,
        },
      });
      await request(server1)
        .post(`/late-alerts/${archiveLate.id}/dismiss`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduleVersion: 1 })
        .expect(200);

      await request(server1)
        .patch(`/jobs/${archiveLate.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ estimatedDurationMinutes: 20 })
        .expect(200);

      expect(
        (
          await request(server1)
            .get('/late-alerts')
            .set('Authorization', `Bearer ${dispatcherToken}`)
            .expect(200)
        ).body.meta.total,
      ).toBe(1);

      await request(server1)
        .post(`/jobs/${archiveLate.id}/archive`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .expect(200);

      expect(
        (
          await request(server1)
            .get('/late-alerts?includeDismissed=true')
            .set('Authorization', `Bearer ${dispatcherToken}`)
            .expect(200)
        ).body.meta.total,
      ).toBe(0);

      void JobEventType.JOB_CREATED;
    });
  });
});
