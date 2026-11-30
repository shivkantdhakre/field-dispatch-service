import { PrismaClient, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';

interface SeedUserSpec {
  name: string;
  email: string;
  password: string;
  expectedRole: UserRole;
}

function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required seed environment variable: ${name}`);
  }
  return value;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function seedDemoUser(
  prisma: PrismaClient,
  spec: SeedUserSpec,
): Promise<'created' | 'updated'> {
  const email = normalizeEmail(spec.email);
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });

  if (existing && existing.role !== spec.expectedRole) {
    throw new Error(
      `Role conflict while seeding "${email}": existing user has role ${existing.role}, expected ${spec.expectedRole}`,
    );
  }

  const passwordHash = await argon2.hash(spec.password, {
    type: argon2.argon2id,
  });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        name: spec.name,
        passwordHash,
        isActive: true,
      },
    });
    return 'updated';
  }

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

async function main(): Promise<void> {
  const dispatcherSpec: SeedUserSpec = {
    name: 'Field Operations Dispatcher',
    email: readRequiredEnv('SEED_DISPATCHER_EMAIL'),
    password: readRequiredEnv('SEED_DISPATCHER_PASSWORD'),
    expectedRole: UserRole.DISPATCHER,
  };

  const technicianSpec: SeedUserSpec = {
    name: 'Field Service Technician',
    email: readRequiredEnv('SEED_TECHNICIAN_EMAIL'),
    password: readRequiredEnv('SEED_TECHNICIAN_PASSWORD'),
    expectedRole: UserRole.TECHNICIAN,
  };

  if (
    normalizeEmail(dispatcherSpec.email) ===
    normalizeEmail(technicianSpec.email)
  ) {
    throw new Error(
      'SEED_DISPATCHER_EMAIL and SEED_TECHNICIAN_EMAIL must be distinct email addresses',
    );
  }

  const prisma = new PrismaClient();
  try {
    const dispOutcome = await seedDemoUser(prisma, dispatcherSpec);
    const techOutcome = await seedDemoUser(prisma, technicianSpec);
    console.log(
      `Seeded demo users: ${normalizeEmail(dispatcherSpec.email)} (${UserRole.DISPATCHER}: ${dispOutcome}), ${normalizeEmail(technicianSpec.email)} (${UserRole.TECHNICIAN}: ${techOutcome})`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Seed failed';
  console.error(message);
  process.exit(1);
});
