import { UserRole } from '@prisma/client';
import { seedDemoAccounts } from '../prisma/seed';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp } from './helpers/create-test-app';
import {
  prepareIsolatedTestDatabase,
  truncateAllTables,
} from './helpers/test-db';

describe('Demo Seed Account Safety (e2e)', () => {
  let prisma: PrismaService;
  let cleanupApp: { close: () => Promise<void> };

  const baseSeedEnv: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    SEED_DISPATCHER_EMAIL: 'seed.disp@dispatch.local',
    SEED_DISPATCHER_PASSWORD: 'SeedDispPassword!987',
    SEED_TECHNICIAN_EMAIL: 'seed.tech@dispatch.local',
    SEED_TECHNICIAN_PASSWORD: 'SeedTechPassword!654',
  };

  beforeAll(async () => {
    await prepareIsolatedTestDatabase();
    const app = await createTestApp();
    cleanupApp = app;
    prisma = app.get(PrismaService);
    await truncateAllTables(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await truncateAllTables(prisma);
    }
    if (cleanupApp) {
      await cleanupApp.close();
    }
  });

  beforeEach(async () => {
    await truncateAllTables(prisma);
  });

  it('blocks seeding in production by default', async () => {
    await expect(
      seedDemoAccounts(prisma, {
        ...baseSeedEnv,
        NODE_ENV: 'production',
      }),
    ).rejects.toThrow(/ALLOW_PRODUCTION_SEED=true/i);
  });

  it('creates missing demo users with Argon2id hashes, stays idempotent without rotating passwords or printing credentials, and skips inactive users', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    try {
      const firstRun = await seedDemoAccounts(prisma, baseSeedEnv);
      expect(firstRun).toEqual({
        dispatcher: 'created',
        technician: 'created',
      });

      const createdTech = await prisma.user.findUniqueOrThrow({
        where: { email: 'seed.tech@dispatch.local' },
      });
      expect(createdTech.passwordHash.startsWith('$argon2id$')).toBe(true);

      // Simulate deliberate admin rename / password state + deactivation
      await prisma.user.update({
        where: { id: createdTech.id },
        data: { name: 'Custom Disabled Tech', isActive: false },
      });

      const secondRun = await seedDemoAccounts(prisma, baseSeedEnv);
      expect(secondRun).toEqual({
        dispatcher: 'unchanged',
        technician: 'skipped_inactive',
      });

      const techAfter = await prisma.user.findUniqueOrThrow({
        where: { id: createdTech.id },
      });
      expect(techAfter.isActive).toBe(false);
      expect(techAfter.name).toBe('Custom Disabled Tech');
      expect(techAfter.passwordHash).toBe(createdTech.passwordHash);
      expect(await prisma.user.count()).toBe(2);

      const allOutput = [
        ...logSpy.mock.calls.flat(),
        ...warnSpy.mock.calls.flat(),
      ].join('\n');
      expect(allOutput).not.toContain(baseSeedEnv.SEED_DISPATCHER_PASSWORD);
      expect(allOutput).not.toContain(baseSeedEnv.SEED_TECHNICIAN_PASSWORD);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('rejects existing role conflict instead of mutating user role', async () => {
    await prisma.user.create({
      data: {
        name: 'Conflict User',
        email: 'seed.disp@dispatch.local',
        passwordHash: 'placeholder',
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
    });

    await expect(seedDemoAccounts(prisma, baseSeedEnv)).rejects.toThrow(
      /Role conflict/i,
    );
  });
});
