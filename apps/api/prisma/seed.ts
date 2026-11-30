import { PrismaClient, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';

export interface SeedUserSpec {
  name: string;
  email: string;
  password: string;
  expectedRole: UserRole;
}

export type SeedUserOutcome = 'created' | 'unchanged' | 'skipped_inactive';

export function assertSeedAllowed(env: NodeJS.ProcessEnv = process.env): void {
  const isProd = (env.NODE_ENV || '').trim().toLowerCase() === 'production';
  const explicitAllow = (env.ALLOW_PRODUCTION_SEED || '').trim() === 'true';

  if (isProd && !explicitAllow) {
    throw new Error(
      'Refusing to run demo seed in production without ALLOW_PRODUCTION_SEED=true',
    );
  }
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

export async function seedDemoUser(
  prisma: PrismaClient,
  spec: SeedUserSpec,
): Promise<SeedUserOutcome> {
  const email = normalizeSeedEmail(spec.email);
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true, isActive: true },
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
    return 'skipped_inactive';
  }

  if (existing) {
    return 'unchanged';
  }

  const passwordHash = await argon2.hash(spec.password, {
    type: argon2.argon2id,
  });

  await prisma.user.create({
    data: {
      name: spec.name,
      email,
      passwordHash,
      role: spec.expectedRole,
      isActive: true,
    },
  });

  return 'created';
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
    name: 'Field Operations Dispatcher',
    email: readRequiredSeedEnv('SEED_DISPATCHER_EMAIL', env),
    password: readRequiredSeedEnv('SEED_DISPATCHER_PASSWORD', env),
    expectedRole: UserRole.DISPATCHER,
  };

  const technicianSpec: SeedUserSpec = {
    name: 'Field Service Technician',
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
    `Demo seed summary: ${normalizeSeedEmail(dispatcherSpec.email)} (${UserRole.DISPATCHER}: ${dispatcher}), ${normalizeSeedEmail(technicianSpec.email)} (${UserRole.TECHNICIAN}: ${technician})`,
  );

  return { dispatcher, technician };
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await seedDemoAccounts(prisma, process.env);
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
