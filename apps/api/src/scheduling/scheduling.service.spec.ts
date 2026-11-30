import { ConfigService } from '@nestjs/config';
import type { AppEnvConfig } from '../common/config/env.config';
import {
  computeWindowEnd,
  doHalfOpenWindowsOverlap,
  normalizeSortedUuids,
  SchedulingService,
} from './scheduling.service';

describe('SchedulingService unit tests', () => {
  const mockConfigService = {
    get: (key: keyof AppEnvConfig) => {
      if (key === 'APP_TIMEZONE') {
        return 'Asia/Kolkata';
      }
      return undefined;
    },
  } as unknown as ConfigService<AppEnvConfig, true>;

  const schedulingService = new SchedulingService(mockConfigService);

  it('normalizes, deduplicates, and sorts UUIDs lexicographically', () => {
    const idA = '00000000-0000-4000-8000-00000000000A';
    const idB = '00000000-0000-4000-8000-000000000002';
    const idC = '00000000-0000-4000-8000-000000000001';

    expect(
      normalizeSortedUuids([
        ` ${idA} `,
        idB,
        idA.toLowerCase(),
        idC,
        '',
      ]),
    ).toEqual([
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-00000000000a',
    ]);
  });

  it('evaluates half-open [start, end) intervals accurately across all overlap boundaries', () => {
    const t = (iso: string) => new Date(iso);
    const exStart = t('2026-12-05T09:00:00+05:30');
    const exEnd = computeWindowEnd(exStart, 60); // 10:00+05:30

    // Partial overlap after
    expect(
      doHalfOpenWindowsOverlap(
        exStart,
        exEnd,
        t('2026-12-05T09:30:00+05:30'),
        t('2026-12-05T10:30:00+05:30'),
      ),
    ).toBe(true);

    // Same start
    expect(
      doHalfOpenWindowsOverlap(
        exStart,
        exEnd,
        t('2026-12-05T09:00:00+05:30'),
        t('2026-12-05T09:30:00+05:30'),
      ),
    ).toBe(true);

    // Partial overlap before
    expect(
      doHalfOpenWindowsOverlap(
        exStart,
        exEnd,
        t('2026-12-05T08:30:00+05:30'),
        t('2026-12-05T09:30:00+05:30'),
      ),
    ).toBe(true);

    // Contained inside wider existing window
    expect(
      doHalfOpenWindowsOverlap(
        t('2026-12-05T09:00:00+05:30'),
        t('2026-12-05T11:00:00+05:30'),
        t('2026-12-05T09:30:00+05:30'),
        t('2026-12-05T10:00:00+05:30'),
      ),
    ).toBe(true);

    // Adjacent after (10:00-11:00) -> allowed
    expect(
      doHalfOpenWindowsOverlap(
        exStart,
        exEnd,
        t('2026-12-05T10:00:00+05:30'),
        t('2026-12-05T11:00:00+05:30'),
      ),
    ).toBe(false);

    // Adjacent before (08:00-09:00) -> allowed
    expect(
      doHalfOpenWindowsOverlap(
        exStart,
        exEnd,
        t('2026-12-05T08:00:00+05:30'),
        t('2026-12-05T09:00:00+05:30'),
      ),
    ).toBe(false);

    // Same UTC instant represented in Z vs +05:30 -> conflict
    expect(
      doHalfOpenWindowsOverlap(
        exStart,
        exEnd,
        t('2026-12-05T03:30:00Z'),
        t('2026-12-05T04:30:00Z'),
      ),
    ).toBe(true);
  });

  it('builds structured 409 ConflictException without exposing sensitive data', () => {
    const conflict = schedulingService.buildConflictException([
      {
        technicianId: '11111111-1111-4111-8111-111111111111',
        technicianName: 'Arjun Nair',
        conflictingJobId: '22222222-2222-4222-8222-222222222222',
        conflictingCustomerName: 'Sharma HVAC',
        conflictingScheduledStartAt: new Date('2026-12-05T03:30:00.000Z'),
        conflictingDurationMinutes: 60,
      },
    ]);

    expect(conflict.getStatus()).toBe(409);
    const body = conflict.getResponse() as Record<string, unknown>;
    expect(body.code).toBe('SCHEDULING_CONFLICT');
    expect(String(body.message)).toContain('Arjun Nair');
    expect(String(body.message)).toContain('Sharma HVAC');
    expect(String(body.message)).toContain('#22222222');
    expect(String(body.message)).toContain('Asia/Kolkata');
    expect(Array.isArray(body.conflicts)).toBe(true);
    expect((body.conflict as Record<string, unknown>).conflictingScheduledEndAt).toBe(
      '2026-12-05T04:30:00.000Z',
    );
  });
});
