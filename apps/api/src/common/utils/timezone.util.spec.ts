import { BadRequestException } from '@nestjs/common';
import {
  addCalendarDays,
  formatDateInTimezone,
  formatDateTimeInTimezoneForCsv,
  getLocalDateRangeUtc,
  isValidCalendarDate,
  localDateTimeToUtc,
  localMidnightToUtc,
  parseCalendarDateParts,
} from './timezone.util';

describe('Business Timezone Calendar Utilities', () => {
  it('validates calendar dates strictly and rejects impossible dates', () => {
    expect(parseCalendarDateParts('2026-12-01')).toEqual({
      year: 2026,
      month: 12,
      day: 1,
    });
    expect(isValidCalendarDate('2024-02-29')).toBe(true); // leap year
    expect(isValidCalendarDate('2026-02-29')).toBe(false); // non-leap year
    expect(isValidCalendarDate('2026-04-31')).toBe(false);
    expect(isValidCalendarDate('2026-13-01')).toBe(false);
    expect(isValidCalendarDate('2026-00-10')).toBe(false);
    expect(isValidCalendarDate('2026/12/01')).toBe(false);

    expect(() => parseCalendarDateParts('2026-02-30', 'date')).toThrow(
      BadRequestException,
    );
  });

  it('converts Asia/Kolkata local calendar dates to exact half-open UTC boundaries', () => {
    const startUtc = localMidnightToUtc('2026-12-01', 'Asia/Kolkata');
    expect(startUtc.toISOString()).toBe('2026-11-30T18:30:00.000Z');

    const { startUtc: rangeStart, endExclusiveUtc } = getLocalDateRangeUtc(
      '2026-12-01',
      '2026-12-01',
      'Asia/Kolkata',
    );
    expect(rangeStart.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(endExclusiveUtc.toISOString()).toBe('2026-12-01T18:30:00.000Z');

    // UTC instant 2026-11-30T20:00:00Z is 2026-12-01 01:30 in Asia/Kolkata
    expect(
      formatDateInTimezone(new Date('2026-11-30T20:00:00Z'), 'Asia/Kolkata'),
    ).toBe('2026-12-01');
    expect(
      formatDateTimeInTimezoneForCsv(
        new Date('2026-11-30T20:05:00Z'),
        'Asia/Kolkata',
      ),
    ).toBe('2026-12-01 01:35');
  });

  it('handles DST transitions accurately when converting local midnight to UTC', () => {
    // America/New_York springs forward on 2026-03-08 (EST -05:00 -> EDT -04:00)
    const { startUtc, endExclusiveUtc } = getLocalDateRangeUtc(
      '2026-03-08',
      '2026-03-08',
      'America/New_York',
    );
    expect(startUtc.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(endExclusiveUtc.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(
      (endExclusiveUtc.getTime() - startUtc.getTime()) / 3_600_000,
    ).toBe(23);
  });

  it('rejects reversed date ranges and shifts calendar days across month/year boundaries', () => {
    expect(() =>
      getLocalDateRangeUtc('2026-12-05', '2026-12-04', 'Asia/Kolkata'),
    ).toThrow(BadRequestException);

    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addCalendarDays('2026-12-01', -13)).toBe('2026-11-18');
  });

  it('converts local wall-clock times accurately across Asia/Kolkata and DST zones', () => {
    expect(
      localDateTimeToUtc('2026-12-01', 'Asia/Kolkata', 9, 30).toISOString(),
    ).toBe('2026-12-01T04:00:00.000Z');
    expect(
      localDateTimeToUtc('2026-03-08', 'America/New_York', 10, 15).toISOString(),
    ).toBe('2026-03-08T14:15:00.000Z');
    expect(() =>
      localDateTimeToUtc('2026-12-01', 'Asia/Kolkata', 24, 0),
    ).toThrow(BadRequestException);
  });
});
