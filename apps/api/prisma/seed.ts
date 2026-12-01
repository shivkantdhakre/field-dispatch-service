import { isIP } from 'node:net';
import { Prisma, PrismaClient, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { computeWindowEnd } from '../src/scheduling/scheduling.service';
import {
  buildDemoDatasetPlan,
  type SeedActorRef,
  type SeedJobPlan,
} from './demo-dataset';

export interface SeedUserSpec {
  name: string;
  email: string;
  password: string;
  expectedRole: UserRole;
}

export type SeedUserOutcome = 'created' | 'unchanged' | 'skipped_inactive';

export interface SeedUserResult extends SeedActorRef {
  email: string;
  role: UserRole;
  isActive: boolean;
  outcome: SeedUserOutcome;
}

export interface ParsedSeedDatabaseTarget {
  host: string;
  databaseName: string;
}

export interface DemoSeedSummary {
  targetDatabase: string;
  timezone: string;
  userCount: number;
  usersCreated: number;
  usersUnchanged: number;
  usersSkippedInactive: number;
  jobsCreated: number;
  jobsUnchanged: number;
  assignmentsCreated: number;
  partsCreated: number;
  eventsCreated: number;
  dismissalsCreated: number;
  totalSeededJobsInPlan: number;
}

const PLACEHOLDER_PASSWORD_PATTERNS = [
  'change_me',
  'changeme',
  'replace_with',
  'your_secret',
  'your-secret',
  'default_secret',
  'supersecret',
];

function isProductionEnv(env: NodeJS.ProcessEnv): boolean {
  return (env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

function normalizeHost(rawHost: string): string {
  let host = rawHost.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  while (host.endsWith('.')) {
    host = host.slice(0, -1);
  }
  return host;
}

function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHost(host);
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized.startsWith('127.') ||
    normalized.startsWith('::ffff:127.') ||
    (isIP(normalized) === 6 && normalized === '0:0:0:0:0:0:0:1')
  );
}

export function parseSeedDatabaseUrl(rawUrl: string): ParsedSeedDatabaseTarget {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('DATABASE_URL must be set to verify the seed target database');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection string');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL must use postgresql:// or postgres://');
  }

  const host = normalizeHost(parsed.hostname);
  if (!host) {
    throw new Error('DATABASE_URL must specify a valid database host');
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  if (!databaseName || databaseName.includes('/')) {
    throw new Error('DATABASE_URL must specify a valid database name');
  }

  return { host, databaseName };
}

export function assertSeedAllowed(env: NodeJS.ProcessEnv = process.env): void {
  const isProd = isProductionEnv(env);
  const explicitAllow = (env.ALLOW_PRODUCTION_SEED || '').trim() === 'true';

  if (isProd && !explicitAllow) {
    throw new Error(
      'Refusing to run demo seed in production without ALLOW_PRODUCTION_SEED=true',
    );
  }

  const expectedTargetDb = env.SEED_TARGET_DATABASE?.trim() || '';
  const rawDbUrl = env.DATABASE_URL?.trim() || '';

  if (isProd) {
    if (!rawDbUrl) {
      throw new Error(
        'DATABASE_URL must be configured when seeding with NODE_ENV=production',
      );
    }

    if (!expectedTargetDb) {
      throw new Error(
        'Missing required SEED_TARGET_DATABASE confirmation when seeding with NODE_ENV=production',
      );
    }

    const target = parseSeedDatabaseUrl(rawDbUrl);

    if (target.databaseName.toLowerCase().endsWith('_test')) {
      throw new Error(
        `Refusing production seed against isolated _test database "${target.databaseName}"`,
      );
    }

    if (isLoopbackHost(target.host)) {
      throw new Error(
        `Refusing production seed against local loopback host "${target.host}"`,
      );
    }

    if (target.databaseName !== expectedTargetDb) {
      throw new Error(
        `Refusing production seed: configured database "${target.databaseName}" does not match SEED_TARGET_DATABASE "${expectedTargetDb}"`,
      );
    }
    return;
  }

  if (expectedTargetDb && rawDbUrl) {
    const target = parseSeedDatabaseUrl(rawDbUrl);
    if (target.databaseName !== expectedTargetDb) {
      throw new Error(
        `Refusing seed: configured database "${target.databaseName}" does not match SEED_TARGET_DATABASE "${expectedTargetDb}"`,
      );
    }
  }
}

export async function verifySeedDatabaseIdentity(
  prisma: PrismaClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<ParsedSeedDatabaseTarget> {
  const rawDbUrl = env.DATABASE_URL?.trim() || '';
  const urlTarget = rawDbUrl ? parseSeedDatabaseUrl(rawDbUrl) : null;
  const expectedTargetDb = env.SEED_TARGET_DATABASE?.trim() || '';

  const rows = await prisma.$queryRaw<Array<{ currentDatabase: string }>>`
    SELECT current_database() AS "currentDatabase"
  `;
  const liveDbName = rows[0]?.currentDatabase?.trim() || '';

  if (!liveDbName) {
    throw new Error('Unable to verify live PostgreSQL database name prior to seeding');
  }

  if (urlTarget && liveDbName !== urlTarget.databaseName) {
    throw new Error(
      `Connected database "${liveDbName}" does not match DATABASE_URL database "${urlTarget.databaseName}"`,
    );
  }

  if (expectedTargetDb && liveDbName !== expectedTargetDb) {
    throw new Error(
      `Connected database "${liveDbName}" does not match SEED_TARGET_DATABASE "${expectedTargetDb}"`,
    );
  }

  const hostLabel = urlTarget ? urlTarget.host : 'connected-client';
  const envLabel = (env.NODE_ENV || 'development').trim() || 'development';
  console.log(
    `Demo seed target database verified: database="${liveDbName}" host="${hostLabel}" env="${envLabel}"`,
  );

  return {
    host: hostLabel,
    databaseName: liveDbName,
  };
}

export function readRequiredSeedEnv(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required seed environment variable: ${name}`);
  }
  return value;
}

export function normalizeSeedEmail(email: string): string {
  return email.trim().toLowerCase();
}

function assertNonPlaceholderSeedPassword(
  password: string,
  label: string,
  env: NodeJS.ProcessEnv,
): void {
  if (!password.trim()) {
    throw new Error(`${label} password must not be empty`);
  }

  if (isProductionEnv(env)) {
    const lower = password.toLowerCase();
    if (PLACEHOLDER_PASSWORD_PATTERNS.some((pattern) => lower.includes(pattern))) {
      throw new Error(
        `Refusing production seed with placeholder password for ${label}`,
      );
    }
    if (password.length < 12) {
      throw new Error(
        `Production seed password for ${label} must be at least 12 characters long`,
      );
    }
  }
}

export function parseAdditionalTechniciansEnv(
  env: NodeJS.ProcessEnv = process.env,
): SeedUserSpec[] {
  const raw = readRequiredSeedEnv('SEED_ADDITIONAL_TECHNICIANS', env);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      'SEED_ADDITIONAL_TECHNICIANS must be valid JSON array of { name, email, password } objects',
    );
  }

  if (!Array.isArray(parsed) || parsed.length < 4) {
    throw new Error(
      'SEED_ADDITIONAL_TECHNICIANS must contain at least 4 technician entries (so at least 5 total technicians are provisioned)',
    );
  }

  return parsed.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(
        `SEED_ADDITIONAL_TECHNICIANS[${index}] must be an object with name, email, and password`,
      );
    }
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const email = typeof rec.email === 'string' ? rec.email.trim() : '';
    const password = typeof rec.password === 'string' ? rec.password : '';

    if (!name) {
      throw new Error(`SEED_ADDITIONAL_TECHNICIANS[${index}].name is required`);
    }
    if (!email) {
      throw new Error(`SEED_ADDITIONAL_TECHNICIANS[${index}].email is required`);
    }
    assertNonPlaceholderSeedPassword(
      password,
      `SEED_ADDITIONAL_TECHNICIANS[${index}]`,
      env,
    );

    return {
      name,
      email,
      password,
      expectedRole: UserRole.TECHNICIAN,
    };
  });
}

function resolveSeedTimezone(env: NodeJS.ProcessEnv): string {
  const raw = env.APP_TIMEZONE?.trim() || '';
  if (isProductionEnv(env) && !raw) {
    throw new Error('APP_TIMEZONE must be explicitly configured when seeding production');
  }
  const timeZone = raw || 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
  } catch {
    throw new Error(`APP_TIMEZONE "${timeZone}" is not a valid IANA time zone`);
  }
  return timeZone;
}

export async function seedDemoUserWithRecord(
  prisma: PrismaClient,
  spec: SeedUserSpec,
): Promise<SeedUserResult> {
  const email = normalizeSeedEmail(spec.email);
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });

  if (existing && existing.role !== spec.expectedRole) {
    throw new Error(
      `Role conflict while seeding "${email}": existing user has role ${existing.role}, expected ${spec.expectedRole}`,
    );
  }

  if (existing && !existing.isActive) {
    console.warn(
      `Skipped inactive account "${email}" (${spec.expectedRole}): explicit manual reactivation is required`,
    );
    return {
      id: existing.id,
      name: existing.name,
      email: existing.email,
      role: existing.role,
      isActive: false,
      outcome: 'skipped_inactive',
    };
  }

  if (existing) {
    return {
      id: existing.id,
      name: existing.name,
      email: existing.email,
      role: existing.role,
      isActive: true,
      outcome: 'unchanged',
    };
  }

  const passwordHash = await argon2.hash(spec.password, {
    type: argon2.argon2id,
  });

  const created = await prisma.user.create({
    data: {
      name: spec.name,
      email,
      passwordHash,
      role: spec.expectedRole,
      isActive: true,
    },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });

  return {
    id: created.id,
    name: created.name,
    email: created.email,
    role: created.role,
    isActive: created.isActive,
    outcome: 'created',
  };
}

export async function seedDemoUser(
  prisma: PrismaClient,
  spec: SeedUserSpec,
): Promise<SeedUserOutcome> {
  const result = await seedDemoUserWithRecord(prisma, spec);
  return result.outcome;
}

export async function seedDemoAccounts(
  prisma: PrismaClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{
  dispatcher: SeedUserOutcome;
  technician: SeedUserOutcome;
}> {
  assertSeedAllowed(env);

  const dispatcherSpec: SeedUserSpec = {
    name: env.SEED_DISPATCHER_NAME?.trim() || 'Field Operations Dispatcher',
    email: readRequiredSeedEnv('SEED_DISPATCHER_EMAIL', env),
    password: readRequiredSeedEnv('SEED_DISPATCHER_PASSWORD', env),
    expectedRole: UserRole.DISPATCHER,
  };

  const technicianSpec: SeedUserSpec = {
    name: env.SEED_TECHNICIAN_NAME?.trim() || 'Arjun Nair',
    email: readRequiredSeedEnv('SEED_TECHNICIAN_EMAIL', env),
    password: readRequiredSeedEnv('SEED_TECHNICIAN_PASSWORD', env),
    expectedRole: UserRole.TECHNICIAN,
  };

  if (
    normalizeSeedEmail(dispatcherSpec.email) ===
    normalizeSeedEmail(technicianSpec.email)
  ) {
    throw new Error(
      'SEED_DISPATCHER_EMAIL and SEED_TECHNICIAN_EMAIL must be distinct email addresses',
    );
  }

  const dispatcher = await seedDemoUser(prisma, dispatcherSpec);
  const technician = await seedDemoUser(prisma, technicianSpec);

  console.log(
    `Demo account summary: ${normalizeSeedEmail(dispatcherSpec.email)} (${UserRole.DISPATCHER}: ${dispatcher}), ${normalizeSeedEmail(technicianSpec.email)} (${UserRole.TECHNICIAN}: ${technician})`,
  );

  return { dispatcher, technician };
}

async function assertNoExternalScheduleConflictForJob(
  tx: Prisma.TransactionClient,
  jobPlan: SeedJobPlan,
): Promise<void> {
  if (jobPlan.archivedAt !== null || jobPlan.status === 'COMPLETED') {
    return;
  }

  const activeTechIds = jobPlan.assignments
    .filter((assignment) => assignment.unassignedAt === null)
    .map((assignment) => assignment.technicianId);

  if (activeTechIds.length === 0) {
    return;
  }

  const candidateStartIso = jobPlan.scheduledStartAt.toISOString();
  const candidateEndIso = computeWindowEnd(
    jobPlan.scheduledStartAt,
    jobPlan.estimatedDurationMinutes,
  ).toISOString();

  const conflicts = await tx.$queryRaw<
    Array<{ id: string; customerName: string; technicianName: string }>
  >`
    SELECT
      j."id" AS "id",
      j."customer_name" AS "customerName",
      u."name" AS "technicianName"
    FROM "job_assignments" ja
    INNER JOIN "jobs" j ON j."id" = ja."job_id"
    INNER JOIN "users" u ON u."id" = ja."technician_id"
    WHERE ja."technician_id" = ANY(${activeTechIds}::uuid[])
      AND ja."unassigned_at" IS NULL
      AND j."id" <> ${jobPlan.id}::uuid
      AND j."archived_at" IS NULL
      AND j."status" <> 'COMPLETED'::"JobStatus"
      AND j."scheduled_start_at" < ${candidateEndIso}::timestamptz
      AND (
        j."scheduled_start_at" + (j."estimated_duration_minutes" * INTERVAL '1 minute')
      ) > ${candidateStartIso}::timestamptz
    LIMIT 1
  `;

  if (conflicts.length > 0) {
    const first = conflicts[0];
    throw new Error(
      `Cannot seed job "${jobPlan.key}": technician "${first.technicianName}" has conflicting active job "${first.customerName}" (${first.id})`,
    );
  }
}

async function insertSeedJobAtomically(
  prisma: PrismaClient,
  jobPlan: SeedJobPlan,
): Promise<{
  created: boolean;
  assignmentsCreated: number;
  partsCreated: number;
  eventsCreated: number;
  dismissalsCreated: number;
}> {
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.job.findUnique({
        where: { id: jobPlan.id },
        select: { id: true },
      });

      if (existing) {
        return {
          created: false,
          assignmentsCreated: 0,
          partsCreated: 0,
          eventsCreated: 0,
          dismissalsCreated: 0,
        };
      }

      await assertNoExternalScheduleConflictForJob(tx, jobPlan);

      await tx.job.create({
        data: {
          id: jobPlan.id,
          customerName: jobPlan.customerName,
          siteAddress: jobPlan.siteAddress,
          workDescription: jobPlan.workDescription,
          priority: jobPlan.priority,
          scheduledStartAt: jobPlan.scheduledStartAt,
          estimatedDurationMinutes: jobPlan.estimatedDurationMinutes,
          status: jobPlan.status,
          completionNote: jobPlan.completionNote,
          completedAt: jobPlan.completedAt,
          archivedAt: jobPlan.archivedAt,
          scheduleVersion: jobPlan.scheduleVersion,
          lastEventSequence: 0,
          createdById: jobPlan.createdById,
          createdAt: jobPlan.createdAt,
        },
      });

      for (const assignment of jobPlan.assignments) {
        await tx.jobAssignment.create({
          data: {
            id: assignment.id,
            jobId: jobPlan.id,
            technicianId: assignment.technicianId,
            assignedById: assignment.assignedById,
            assignedAt: assignment.assignedAt,
            unassignedById: assignment.unassignedById,
            unassignedAt: assignment.unassignedAt,
          },
        });
      }

      for (const part of jobPlan.partUsages) {
        await tx.partUsage.create({
          data: {
            id: part.id,
            jobId: jobPlan.id,
            partName: part.partName,
            quantity: new Prisma.Decimal(part.quantity),
            recordedById: part.recordedById,
            createdAt: part.createdAt,
          },
        });
      }

      for (const event of jobPlan.events) {
        const allocatedRows = await tx.$queryRaw<
          Array<{ lastEventSequence: number }>
        >`
          UPDATE "jobs"
          SET "last_event_sequence" = "last_event_sequence" + 1
          WHERE "id" = ${jobPlan.id}::uuid
          RETURNING "last_event_sequence" AS "lastEventSequence"
        `;
        const allocated = allocatedRows[0]?.lastEventSequence;
        if (allocated !== event.eventSequence) {
          throw new Error(
            `Unexpected eventSequence allocation on ${jobPlan.key}: expected ${event.eventSequence}, got ${String(allocated)}`,
          );
        }

        await tx.jobEvent.create({
          data: {
            id: event.id,
            jobId: jobPlan.id,
            eventSequence: allocated,
            actorId: event.actorId,
            eventType: event.eventType,
            previousStatus: event.previousStatus,
            newStatus: event.newStatus,
            metadata: event.metadata as Prisma.InputJsonValue,
            createdAt: event.createdAt,
          },
        });
      }

      let dismissalsCreated = 0;
      for (const dismissal of jobPlan.dismissals) {
        const inserted = await tx.$queryRaw<Array<{ id: string }>>`
          INSERT INTO "late_alert_dismissals" (
            "id",
            "job_id",
            "schedule_version",
            "dismissed_by_id",
            "dismissed_at"
          )
          VALUES (
            ${dismissal.id}::uuid,
            ${jobPlan.id}::uuid,
            ${dismissal.scheduleVersion},
            ${dismissal.dismissedById}::uuid,
            ${dismissal.dismissedAt}
          )
          ON CONFLICT ("job_id", "schedule_version") DO NOTHING
          RETURNING "id"
        `;
        if (inserted.length > 0) {
          dismissalsCreated += 1;
        }
      }

      return {
        created: true,
        assignmentsCreated: jobPlan.assignments.length,
        partsCreated: jobPlan.partUsages.length,
        eventsCreated: jobPlan.events.length,
        dismissalsCreated,
      };
    },
    { timeout: 15_000 },
  );
}

export async function seedDemoDataset(
  prisma: PrismaClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<DemoSeedSummary> {
  assertSeedAllowed(env);
  const targetDb = await verifySeedDatabaseIdentity(prisma, env);
  const timeZone = resolveSeedTimezone(env);

  const dispatcherPassword = readRequiredSeedEnv('SEED_DISPATCHER_PASSWORD', env);
  assertNonPlaceholderSeedPassword(
    dispatcherPassword,
    'SEED_DISPATCHER_PASSWORD',
    env,
  );
  const dispatcherSpec: SeedUserSpec = {
    name: env.SEED_DISPATCHER_NAME?.trim() || 'Meera Deshmukh',
    email: readRequiredSeedEnv('SEED_DISPATCHER_EMAIL', env),
    password: dispatcherPassword,
    expectedRole: UserRole.DISPATCHER,
  };

  const primaryTechPassword = readRequiredSeedEnv('SEED_TECHNICIAN_PASSWORD', env);
  assertNonPlaceholderSeedPassword(
    primaryTechPassword,
    'SEED_TECHNICIAN_PASSWORD',
    env,
  );
  const primaryTechSpec: SeedUserSpec = {
    name: env.SEED_TECHNICIAN_NAME?.trim() || 'Arjun Nair',
    email: readRequiredSeedEnv('SEED_TECHNICIAN_EMAIL', env),
    password: primaryTechPassword,
    expectedRole: UserRole.TECHNICIAN,
  };

  const additionalTechSpecs = parseAdditionalTechniciansEnv(env);
  const allUserSpecs = [dispatcherSpec, primaryTechSpec, ...additionalTechSpecs];

  const seenEmails = new Set<string>();
  for (const spec of allUserSpecs) {
    const normalized = normalizeSeedEmail(spec.email);
    if (seenEmails.has(normalized)) {
      throw new Error(
        `Duplicate demo user email configured: "${normalized}". Every dispatcher and technician account must have a unique email.`,
      );
    }
    seenEmails.add(normalized);
  }

  const userResults: SeedUserResult[] = [];
  for (const spec of allUserSpecs) {
    userResults.push(await seedDemoUserWithRecord(prisma, spec));
  }

  const dispatcherResult = userResults[0];
  const techResults = userResults.slice(1);
  const inactiveTechIds = new Set(
    techResults.filter((tech) => !tech.isActive).map((tech) => tech.id),
  );

  let usersCreated = 0;
  let usersUnchanged = 0;
  let usersSkippedInactive = 0;
  for (const res of userResults) {
    if (res.outcome === 'created') usersCreated += 1;
    else if (res.outcome === 'unchanged') usersUnchanged += 1;
    else usersSkippedInactive += 1;
  }

  const clockRows = await prisma.$queryRaw<Array<{ now: Date }>>`
    SELECT clock_timestamp() AS "now"
  `;
  const dbNow = clockRows[0]?.now ?? new Date();

  const plan = buildDemoDatasetPlan({
    now: dbNow,
    timeZone,
    dispatcher: { id: dispatcherResult.id, name: dispatcherResult.name },
    technicians: techResults.map((tech) => ({
      id: tech.id,
      name: tech.name,
    })),
  });

  const existingJobRows = await prisma.job.findMany({
    where: { id: { in: plan.jobs.map((job) => job.id) } },
    select: { id: true },
  });
  const existingJobIds = new Set(existingJobRows.map((row) => row.id));
  const missingJobs = plan.jobs.filter((job) => !existingJobIds.has(job.id));

  if (missingJobs.length > 0 && !dispatcherResult.isActive) {
    throw new Error(
      `Cannot seed missing operational jobs while dispatcher account "${dispatcherResult.email}" is inactive`,
    );
  }

  for (const missingJob of missingJobs) {
    const usesInactiveTech = missingJob.assignments.some(
      (assignment) =>
        assignment.unassignedAt === null &&
        inactiveTechIds.has(assignment.technicianId),
    );
    if (usesInactiveTech) {
      throw new Error(
        `Cannot seed missing job "${missingJob.key}" while an assigned demo technician account is inactive`,
      );
    }
  }

  let jobsCreated = 0;
  let jobsUnchanged = 0;
  let assignmentsCreated = 0;
  let partsCreated = 0;
  let eventsCreated = 0;
  let dismissalsCreated = 0;

  for (const jobPlan of plan.jobs) {
    if (existingJobIds.has(jobPlan.id)) {
      jobsUnchanged += 1;
      continue;
    }
    const res = await insertSeedJobAtomically(prisma, jobPlan);
    if (res.created) {
      jobsCreated += 1;
      assignmentsCreated += res.assignmentsCreated;
      partsCreated += res.partsCreated;
      eventsCreated += res.eventsCreated;
      dismissalsCreated += res.dismissalsCreated;
    } else {
      jobsUnchanged += 1;
    }
  }

  const summary: DemoSeedSummary = {
    targetDatabase: targetDb.databaseName,
    timezone: timeZone,
    userCount: userResults.length,
    usersCreated,
    usersUnchanged,
    usersSkippedInactive,
    jobsCreated,
    jobsUnchanged,
    assignmentsCreated,
    partsCreated,
    eventsCreated,
    dismissalsCreated,
    totalSeededJobsInPlan: plan.jobs.length,
  };

  console.log(
    `Demo seed completed on database="${summary.targetDatabase}" (${summary.timezone}): ` +
      `users=${summary.userCount} (created=${summary.usersCreated}, unchanged=${summary.usersUnchanged}, skipped_inactive=${summary.usersSkippedInactive}), ` +
      `jobs_created=${summary.jobsCreated}, jobs_unchanged=${summary.jobsUnchanged}, ` +
      `assignments_created=${summary.assignmentsCreated}, parts_created=${summary.partsCreated}, ` +
      `events_created=${summary.eventsCreated}, dismissals_created=${summary.dismissalsCreated}`,
  );

  return summary;
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedDemoDataset(prisma, process.env);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Seed failed';
    console.error(message);
    process.exit(1);
  });
}
