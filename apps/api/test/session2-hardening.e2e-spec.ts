import { createHmac } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JobEventType, JobPriority, JobStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { App } from 'supertest/types';
import { LoginRateLimitService } from '../src/auth/login-rate-limit.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  queryAndVerifyLiveTestDatabaseIdentity,
  resolveSafeTestDatabaseUrl,
  truncateAllTables,
} from './helpers/test-db';

describe('Session 2.1 Hardening: CORS, Concurrency, Completed Edits & Shared Rate Limiting (e2e)', () => {
  let app1: INestApplication;
  let app2: INestApplication;
  let server1: App;
  let server2: App;
  let prisma: PrismaService;
  let rateLimitService: LoginRateLimitService;

  const dispatcherEmail = 'hardening.disp@dispatch.local';
  const dispatcherPassword = 'HardeningDispPassword!123';
  const secondEmail = 'hardening.tech@dispatch.local';
  const secondPassword = 'HardeningTechPassword!123';

  let dispatcherId: string;
  let dispatcherToken: string;

  function signBffClientIp(clientIp: string, secret: string): Record<string, string> {
    const timestamp = String(Date.now());
    const signature = createHmac('sha256', secret)
      .update(`${timestamp}:${clientIp}`)
      .digest('hex');
    return {
      'x-bff-client-ip': clientIp,
      'x-bff-timestamp': timestamp,
      'x-bff-signature': signature,
    };
  }

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    app1 = await createTestApp();
    app2 = await createTestApp();
    server1 = app1.getHttpServer() as App;
    server2 = app2.getHttpServer() as App;
    prisma = app1.get(PrismaService);
    rateLimitService = app1.get(LoginRateLimitService);

    await truncateAllTables(prisma);

    const [dispHash, techHash] = await Promise.all([
      argon2.hash(dispatcherPassword, { type: argon2.argon2id }),
      argon2.hash(secondPassword, { type: argon2.argon2id }),
    ]);

    const disp = await prisma.user.create({
      data: {
        name: 'Hardening Dispatcher',
        email: dispatcherEmail,
        passwordHash: dispHash,
        role: UserRole.DISPATCHER,
        isActive: true,
      },
    });

    await prisma.user.create({
      data: {
        name: 'Hardening Technician',
        email: secondEmail,
        passwordHash: techHash,
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });

    dispatcherId = disp.id;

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

  describe('1. Backend CORS Removal & Direct API Protection', () => {
    it('does not emit permissive Access-Control-Allow-Origin headers for frontend origins', async () => {
      const origin = process.env.APP_ORIGIN || 'http://localhost:3000';

      const optionsRes = await request(server1)
        .options('/auth/login')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST');

      expect(optionsRes.headers['access-control-allow-origin']).toBeUndefined();

      const getHealth = await request(server1)
        .get('/health')
        .set('Origin', origin)
        .expect(200);
      expect(getHealth.headers['access-control-allow-origin']).toBeUndefined();
      expect(getHealth.headers['x-powered-by']).toBeUndefined();

      // Protected API still enforces JWT independently of CORS
      await request(server1).get('/jobs').set('Origin', origin).expect(401);
    });
  });

  describe('2. Concurrent Job Mutations (PostgreSQL Row-Level Locking)', () => {
    it('serializes two simultaneous schedule updates without losing scheduleVersion increments', async () => {
      const createRes = await request(server1)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          customerName: 'Concurrent Schedule Customer',
          siteAddress: '100 Lock Lane',
          description: 'Panel replacement',
          priority: JobPriority.NORMAL,
          scheduledStartAt: '2026-12-10T09:00:00+05:30',
          estimatedDurationMinutes: 60,
        })
        .expect(201);

      const jobId = createRes.body.id as string;

      const [resA, resB] = await Promise.all([
        request(server1)
          .patch(`/jobs/${jobId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ scheduledStartAt: '2026-12-10T11:30:00+05:30' }),
        request(server2)
          .patch(`/jobs/${jobId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({ estimatedDurationMinutes: 120 }),
      ]);

      expect(resA.status).toBe(200);
      expect(resB.status).toBe(200);

      const persisted = await prisma.job.findUniqueOrThrow({
        where: { id: jobId },
      });
      expect(persisted.scheduleVersion).toBe(3);
      expect(persisted.estimatedDurationMinutes).toBe(120);
      expect(persisted.scheduledStartAt.toISOString()).toBe(
        new Date('2026-12-10T11:30:00+05:30').toISOString(),
      );

      const updateEvents = await prisma.jobEvent.findMany({
        where: { jobId, eventType: JobEventType.JOB_UPDATED },
      });
      expect(updateEvents).toHaveLength(2);
    });

    it('detects stale concurrent customer-detail updates via expectedUpdatedAt and returns 409', async () => {
      const createRes = await request(server1)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          customerName: 'Initial Customer',
          siteAddress: '200 Lock Lane',
          description: 'Duct check',
          priority: JobPriority.LOW,
          scheduledStartAt: '2026-12-11T10:00:00+05:30',
          estimatedDurationMinutes: 45,
        })
        .expect(201);

      const jobId = createRes.body.id as string;
      const initialUpdatedAt = createRes.body.updatedAt as string;

      const [r1, r2] = await Promise.all([
        request(server1)
          .patch(`/jobs/${jobId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({
            customerName: 'Edit One',
            expectedUpdatedAt: initialUpdatedAt,
          }),
        request(server2)
          .patch(`/jobs/${jobId}`)
          .set('Authorization', `Bearer ${dispatcherToken}`)
          .send({
            customerName: 'Edit Two',
            expectedUpdatedAt: initialUpdatedAt,
          }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const winnerName = r1.status === 200 ? 'Edit One' : 'Edit Two';
      const persisted = await prisma.job.findUniqueOrThrow({
        where: { id: jobId },
      });
      expect(persisted.customerName).toBe(winnerName);

      const updateEvents = await prisma.jobEvent.findMany({
        where: { jobId, eventType: JobEventType.JOB_UPDATED },
      });
      expect(updateEvents).toHaveLength(1);
    });

    it('prevents duplicate events on concurrent archive, concurrent restore, and archive racing with restore', async () => {
      const createRes = await request(server1)
        .post('/jobs')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          customerName: 'Archive Race Customer',
          siteAddress: '300 Lock Lane',
          description: 'Compressor check',
          priority: JobPriority.HIGH,
          scheduledStartAt: '2026-12-12T10:00:00+05:30',
          estimatedDurationMinutes: 60,
        })
        .expect(201);

      const jobId = createRes.body.id as string;

      // Two simultaneous archive operations -> exactly one 200 and one 409
      const [arch1, arch2] = await Promise.all([
        request(server1)
          .post(`/jobs/${jobId}/archive`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
        request(server2)
          .post(`/jobs/${jobId}/archive`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
      ]);
      expect([arch1.status, arch2.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      expect(
        await prisma.jobEvent.count({
          where: { jobId, eventType: JobEventType.JOB_ARCHIVED },
        }),
      ).toBe(1);

      // Two simultaneous restore operations -> exactly one 200 and one 409
      const [rest1, rest2] = await Promise.all([
        request(server1)
          .post(`/jobs/${jobId}/restore`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
        request(server2)
          .post(`/jobs/${jobId}/restore`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
      ]);
      expect([rest1.status, rest2.status].sort((a, b) => a - b)).toEqual([
        200, 409,
      ]);
      expect(
        await prisma.jobEvent.count({
          where: { jobId, eventType: JobEventType.JOB_RESTORED },
        }),
      ).toBe(1);

      // Archive racing with restore starting from active state ->
      // either archive runs first (200) and restore runs second (200),
      // or restore runs first (409) and archive runs second (200).
      const [raceArch, raceRest] = await Promise.all([
        request(server1)
          .post(`/jobs/${jobId}/archive`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
        request(server2)
          .post(`/jobs/${jobId}/restore`)
          .set('Authorization', `Bearer ${dispatcherToken}`),
      ]);

      expect(raceArch.status).toBe(200);
      expect([200, 409]).toContain(raceRest.status);

      const finalJob = await prisma.job.findUniqueOrThrow({
        where: { id: jobId },
      });
      const events = await prisma.jobEvent.findMany({
        where: { jobId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const lastEvent = events[events.length - 1];

      if (raceRest.status === 200) {
        expect(finalJob.archivedAt).toBeNull();
        expect(lastEvent.eventType).toBe(JobEventType.JOB_RESTORED);
      } else {
        expect(finalJob.archivedAt).not.toBeNull();
        expect(lastEvent.eventType).toBe(JobEventType.JOB_ARCHIVED);
      }
    });
  });

  describe('3. Completed Job Editing Policy', () => {
    it('allows descriptive corrections on completed jobs while protecting schedule and execution fields', async () => {
      const completedAt = new Date('2026-12-01T10:30:00.000Z');
      const completedJob = await prisma.job.create({
        data: {
          customerName: 'Old Completed Name',
          siteAddress: 'Old Completed Address',
          workDescription: 'Old Completed Desc',
          priority: JobPriority.NORMAL,
          scheduledStartAt: new Date('2026-12-01T08:00:00.000Z'),
          estimatedDurationMinutes: 60,
          status: JobStatus.COMPLETED,
          completionNote: 'Replaced capacitor and tested.',
          completedAt,
          scheduleVersion: 1,
          createdById: dispatcherId,
        },
      });

      // Permitted descriptive edits succeed
      const editRes = await request(server1)
        .patch(`/jobs/${completedJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          customerName: 'Corrected Completed Name',
          siteAddress: 'Corrected Completed Address',
          description: 'Corrected Completed Desc',
          priority: JobPriority.HIGH,
        })
        .expect(200);

      expect(editRes.body.customerName).toBe('Corrected Completed Name');
      expect(editRes.body.status).toBe(JobStatus.COMPLETED);
      expect(editRes.body.completionNote).toBe(
        'Replaced capacitor and tested.',
      );
      expect(editRes.body.completedAt).toBe(completedAt.toISOString());
      expect(editRes.body.scheduleVersion).toBe(1);

      // Schedule changes are rejected on completed jobs (409)
      await request(server1)
        .patch(`/jobs/${completedJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ scheduledStartAt: '2026-12-02T09:00:00+05:30' })
        .expect(409);

      await request(server1)
        .patch(`/jobs/${completedJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ estimatedDurationMinutes: 90 })
        .expect(409);

      // Execution fields remain rejected by DTO whitelist (400)
      await request(server1)
        .patch(`/jobs/${completedJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ status: JobStatus.ON_SITE })
        .expect(400);

      await request(server1)
        .patch(`/jobs/${completedJob.id}`)
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({ completionNote: 'Tampered completion' })
        .expect(400);

      // Verify immutable JOB_UPDATED event recorded
      const events = await prisma.jobEvent.findMany({
        where: { jobId: completedJob.id, eventType: JobEventType.JOB_UPDATED },
      });
      expect(events).toHaveLength(1);
    });
  });

  describe('4. Shared PostgreSQL Login Rate Limiter & Anti-Spoofing', () => {
    beforeEach(async () => {
      await prisma.loginRateLimit.deleteMany();
    });

    it('enforces shared 5/min limit across two independent NestJS app instances and prevents X-Forwarded-For spoofing', async () => {
      // 3 attempts via app1 with forged X-Forwarded-For values, 2 via app2 with different forged headers ->
      // all hit the real TCP socket IP bucket and 6th returns 429!
      for (let i = 1; i <= 3; i++) {
        await request(server1)
          .post('/auth/login')
          .set('X-Forwarded-For', `203.0.113.${i}`)
          .send({ email: `user${i}@dispatch.local`, password: 'WrongPassword!' })
          .expect(401);
      }

      for (let i = 4; i <= 5; i++) {
        await request(server2)
          .post('/auth/login')
          .set('X-Forwarded-For', `203.0.113.${i}`)
          .set('X-BFF-Client-IP', `198.51.100.${i}`)
          .set('X-BFF-Signature', 'forged-signature')
          .send({ email: `user${i}@dispatch.local`, password: 'WrongPassword!' })
          .expect(401);
      }

      const blocked = await request(server2)
        .post('/auth/login')
        .set('X-Forwarded-For', '203.0.113.99')
        .send({ email: 'user6@dispatch.local', password: 'WrongPassword!' })
        .expect(429);

      expect(blocked.headers['retry-after']).toBeDefined();
    });

    it('separates distinct signed BFF client IPs while restricting repeated attacks against the same account across IPs', async () => {
      const bffSecret = process.env.BFF_CLIENT_IP_SECRET;
      if (!bffSecret) {
        throw new Error('BFF_CLIENT_IP_SECRET must be set for signed BFF test');
      }

      // 3 distinct signed client IPs each targeting a distinct email should all succeed (no shared BFF bucket)
      for (let i = 1; i <= 3; i++) {
        const headers = signBffClientIp(`10.10.0.${i}`, bffSecret);
        await request(server1)
          .post('/auth/login')
          .set(headers)
          .send({ email: dispatcherEmail, password: dispatcherPassword })
          .expect(200);
      }

      // 2 more from 10.10.0.4 and 10.10.0.5 targeting the SAME dispatcherEmail (total 5 against acct:dispatcherEmail)
      await request(server1)
        .post('/auth/login')
        .set(signBffClientIp('10.10.0.4', bffSecret))
        .send({ email: dispatcherEmail, password: dispatcherPassword })
        .expect(200);

      await request(server2)
        .post('/auth/login')
        .set(signBffClientIp('10.10.0.5', bffSecret))
        .send({ email: dispatcherEmail, password: dispatcherPassword })
        .expect(200);

      // 6th attempt targeting dispatcherEmail from yet another signed IP 10.10.0.6 -> blocked by account bucket (429)!
      await request(server2)
        .post('/auth/login')
        .set(signBffClientIp('10.10.0.6', bffSecret))
        .send({ email: dispatcherEmail, password: dispatcherPassword })
        .expect(429);

      // Meanwhile, a different account (secondEmail) from 10.10.0.7 is NOT blocked!
      await request(server1)
        .post('/auth/login')
        .set(signBffClientIp('10.10.0.7', bffSecret))
        .send({ email: secondEmail, password: secondPassword })
        .expect(200);
    });

    it('resets counters after window expiration and prunes expired rows during cleanup', async () => {
      const pastWindow = new Date(Date.now() - 120_000);
      for (let i = 1; i <= 5; i++) {
        await rateLimitService.consume('ip:10.99.0.1', 5, 60_000, pastWindow);
      }

      // Expired window resets cleanly to attempt 1
      const freshAttempt = await rateLimitService.consume(
        'ip:10.99.0.1',
        5,
        60_000,
        new Date(),
      );
      expect(freshAttempt.allowed).toBe(true);
      expect(freshAttempt.attemptCount).toBe(1);

      // Insert an already-expired entry and verify cleanupExpired deletes it
      await prisma.loginRateLimit.create({
        data: {
          keyHash: rateLimitService.hashKey('ip:expired-entry'),
          windowStartedAt: new Date(Date.now() - 180_000),
          attemptCount: 3,
          expiresAt: new Date(Date.now() - 60_000),
        },
      });

      const deletedCount = await rateLimitService.cleanupExpired(new Date());
      expect(deletedCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('5. Trusted Proxy, Rate-Limit Key Separation & Least-Privilege Live DB Identity', () => {
    beforeEach(async () => {
      await prisma.loginRateLimit.deleteMany();
    });

    it('uses LOGIN_RATE_LIMIT_HMAC_SECRET separately from JWT_ACCESS_SECRET and BFF_CLIENT_IP_SECRET', () => {
      const rateLimitSecret = process.env.LOGIN_RATE_LIMIT_HMAC_SECRET;
      const jwtSecret = process.env.JWT_ACCESS_SECRET;
      const bffSecret = process.env.BFF_CLIENT_IP_SECRET;

      if (!rateLimitSecret || !jwtSecret || !bffSecret) {
        throw new Error('Test .env must define all three distinct secrets');
      }

      const rawKey = 'ip:203.0.113.25';
      const serviceHash = rateLimitService.hashKey(rawKey);
      const expectedDedicatedHash = createHmac('sha256', rateLimitSecret)
        .update(rawKey)
        .digest('hex');
      const jwtHash = createHmac('sha256', jwtSecret).update(rawKey).digest('hex');
      const bffHash = createHmac('sha256', bffSecret).update(rawKey).digest('hex');

      expect(serviceHash).toBe(expectedDedicatedHash);
      expect(serviceHash).not.toBe(jwtHash);
      expect(serviceHash).not.toBe(bffHash);
    });

    it('rejects expired timestamps, invalid client IP syntax, and forged signatures on BFF headers', async () => {
      const bffSecret = process.env.BFF_CLIENT_IP_SECRET;
      if (!bffSecret) {
        throw new Error('BFF_CLIENT_IP_SECRET must be set');
      }

      // 1. Expired timestamp + invalid syntax EVEN WITH valid HMAC fall back to socket IP
      const expiredTs = String(Date.now() - 120_000);
      const expiredSig = createHmac('sha256', bffSecret)
        .update(`${expiredTs}:10.20.0.1`)
        .digest('hex');

      const badIpTs = String(Date.now());
      const badIpSig = createHmac('sha256', bffSecret)
        .update(`${badIpTs}:not-a-valid-ip`)
        .digest('hex');

      // Exhaust the 5-attempt direct socket IP bucket across expired / invalid / forged attempts
      await request(server1)
        .post('/auth/login')
        .set({
          'x-bff-client-ip': '10.20.0.1',
          'x-bff-timestamp': expiredTs,
          'x-bff-signature': expiredSig,
        })
        .send({ email: 'u1@test.local', password: 'WrongPassword!' })
        .expect(401);

      await request(server1)
        .post('/auth/login')
        .set({
          'x-bff-client-ip': 'not-a-valid-ip',
          'x-bff-timestamp': badIpTs,
          'x-bff-signature': badIpSig,
        })
        .send({ email: 'u2@test.local', password: 'WrongPassword!' })
        .expect(401);

      for (let i = 3; i <= 5; i++) {
        await request(server1)
          .post('/auth/login')
          .set('x-forwarded-for', `192.0.2.${i}`)
          .send({ email: `u${i}@test.local`, password: 'WrongPassword!' })
          .expect(401);
      }

      await request(server1)
        .post('/auth/login')
        .send({ email: 'u6@test.local', password: 'WrongPassword!' })
        .expect(429);

      // Meanwhile a validly signed BFF header still uses its verified IP and ignores X-Forwarded-For
      const validSignedHeaders = signBffClientIp('10.20.0.99', bffSecret);
      await request(server1)
        .post('/auth/login')
        .set({
          ...validSignedHeaders,
          'x-forwarded-for': '203.0.113.250',
        })
        .send({ email: secondEmail, password: secondPassword })
        .expect(200);
    });

    it('honors configured TRUST_PROXY_HOPS right-to-left without trusting arbitrary prepended IPs', async () => {
      const proxyApp = await createTestApp({ trustProxyHops: 1 });
      try {
        const proxyServer = proxyApp.getHttpServer() as App;

        // With TRUST_PROXY_HOPS=1, X-Forwarded-For: <spoofed-left>, <proxy-appended-right>
        // resolves to the right-most hop (198.51.100.42), NOT 9.9.9.9.
        for (let i = 1; i <= 5; i++) {
          await request(proxyServer)
            .post('/auth/login')
            .set('X-Forwarded-For', `9.9.9.${i}, 198.51.100.42`)
            .send({ email: `proxy${i}@test.local`, password: 'WrongPassword!' })
            .expect(401);
        }

        // 6th attempt from 198.51.100.42 is throttled (429) even with different left IP
        await request(proxyServer)
          .post('/auth/login')
          .set('X-Forwarded-For', '8.8.8.8, 198.51.100.42')
          .send({ email: 'proxy6@test.local', password: 'WrongPassword!' })
          .expect(429);

        // Different real right-most IP (198.51.100.43) with same spoofed left IP (9.9.9.1) succeeds (401 auth failure, not 429)
        await request(proxyServer)
          .post('/auth/login')
          .set('X-Forwarded-For', '9.9.9.1, 198.51.100.43')
          .send({ email: 'proxy7@test.local', password: 'WrongPassword!' })
          .expect(401);
      } finally {
        await proxyApp.close();
      }
    });

    it('honors configured TRUST_PROXY_CIDRS including ::ffff:-mapped loopback socket addresses', async () => {
      const cidrApp = await createTestApp({
        trustProxyCidrs: ['127.0.0.1', '::1'],
      });
      try {
        const cidrServer = cidrApp.getHttpServer() as App;

        for (let i = 1; i <= 5; i++) {
          await request(cidrServer)
            .post('/auth/login')
            .set('X-Forwarded-For', '198.51.100.88')
            .send({ email: `cidr${i}@test.local`, password: 'WrongPassword!' })
            .expect(401);
        }

        await request(cidrServer)
          .post('/auth/login')
          .set('X-Forwarded-For', '198.51.100.88')
          .send({ email: 'cidr6@test.local', password: 'WrongPassword!' })
          .expect(429);

        await request(cidrServer)
          .post('/auth/login')
          .set('X-Forwarded-For', '198.51.100.89')
          .send({ email: 'cidr7@test.local', password: 'WrongPassword!' })
          .expect(401);
      } finally {
        await cidrApp.close();
      }
    });

    it('verifies live connected PostgreSQL test role is non-superuser and isolated from development DB', async () => {
      const target = resolveSafeTestDatabaseUrl();
      const identity = await queryAndVerifyLiveTestDatabaseIdentity(
        prisma,
        target,
      );

      expect(identity.currentDatabase).toBe(target.databaseName);
      expect(identity.currentDatabase.endsWith('_test')).toBe(true);
      expect(identity.isSuperuser).toBe(false);
      expect(identity.canCreateDb).toBe(false);
      expect(identity.canCreateRole).toBe(false);
      expect(identity.isInRecovery).toBe(false);
    });
  });
});
