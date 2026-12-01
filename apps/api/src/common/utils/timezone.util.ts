import { BadRequestException } from '@nestjs/common';

const CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

export interface ZonedDateTimeParts extends CalendarDateParts {
  hour: number;
  minute: number;
  second: number;
}

/**
 * Parses and strictly validates a YYYY-MM-DD calendar date (rejecting impossible
 * dates such as 2026-02-29 or 2026-04-31).
 */
export function parseCalendarDateParts(
  rawDate: string,
  fieldName = 'date',
): CalendarDateParts {
  const trimmed = rawDate.trim();
  if (!CALENDAR_DATE_PATTERN.test(trimmed)) {
    throw new BadRequestException(
      `${fieldName} must be a valid calendar date in YYYY-MM-DD format`,
    );
  }

  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(probe.getTime()) ||
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    throw new BadRequestException(
      `${fieldName} "${trimmed}" is not a valid calendar date`,
    );
  }

  return { year, month, day };
}

export function isValidCalendarDate(rawDate: string): boolean {
  try {
    parseCalendarDateParts(rawDate);
    return true;
  } catch {
    return false;
  }
}

export function formatCalendarDateParts(parts: CalendarDateParts): string {
  const year = String(parts.year).padStart(4, '0');
  const month = String(parts.month).padStart(2, '0');
  const day = String(parts.day).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addCalendarDays(
  dateStr: string,
  deltaDays: number,
  fieldName = 'date',
): string {
  const { year, month, day } = parseCalendarDateParts(dateStr, fieldName);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatCalendarDateParts({
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  });
}

export function getZonedDateTimeParts(
  instant: Date,
  timeZone: string,
): ZonedDateTimeParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);

  const readNum = (type: Intl.DateTimeFormatPartTypes): number => {
    const raw = parts.find((part) => part.type === type)?.value ?? '0';
    return Number(raw);
  };

  return {
    year: readNum('year'),
    month: readNum('month'),
    day: readNum('day'),
    hour: readNum('hour'),
    minute: readNum('minute'),
    second: readNum('second'),
  };
}

function getTimezoneOffsetMs(instant: Date, timeZone: string): number {
  const zoned = getZonedDateTimeParts(instant, timeZone);
  const zonedAsUtcMs = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second,
  );
  return zonedAsUtcMs - instant.getTime();
}

/**
 * Converts a business-local calendar date (YYYY-MM-DD) and wall-clock time
 * in the configured IANA timezone into its exact UTC Date instant.
 */
export function localDateTimeToUtc(
  dateStr: string,
  timeZone: string,
  hour: number,
  minute: number,
  second = 0,
  fieldName = 'date',
): Date {
  if (
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour > 23 ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute > 59 ||
    !Number.isInteger(second) ||
    second < 0 ||
    second > 59
  ) {
    throw new BadRequestException(
      `${fieldName} time components must be valid integer hour/minute/second values`,
    );
  }

  const { year, month, day } = parseCalendarDateParts(dateStr, fieldName);
  const targetLocalAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);

  const firstOffsetMs = getTimezoneOffsetMs(
    new Date(targetLocalAsUtcMs),
    timeZone,
  );
  let candidateMs = targetLocalAsUtcMs - firstOffsetMs;

  const secondOffsetMs = getTimezoneOffsetMs(new Date(candidateMs), timeZone);
  if (secondOffsetMs !== firstOffsetMs) {
    candidateMs = targetLocalAsUtcMs - secondOffsetMs;
  }

  return new Date(candidateMs);
}

/**
 * Converts a business-local calendar date (YYYY-MM-DD) at 00:00:00.000 in the
 * configured IANA timezone into its exact UTC Date instant.
 */
export function localMidnightToUtc(
  dateStr: string,
  timeZone: string,
  fieldName = 'date',
): Date {
  return localDateTimeToUtc(dateStr, timeZone, 0, 0, 0, fieldName);
}

/**
 * Builds a half-open UTC interval [startUtc, endExclusiveUtc) covering
 * inclusive business-local calendar dates [fromDateStr, toDateStr].
 */
export function getLocalDateRangeUtc(
  fromDateStr: string,
  toDateStr: string,
  timeZone: string,
): { startUtc: Date; endExclusiveUtc: Date } {
  parseCalendarDateParts(fromDateStr, 'scheduledDateFrom');
  parseCalendarDateParts(toDateStr, 'scheduledDateTo');

  if (fromDateStr > toDateStr) {
    throw new BadRequestException(
      'scheduledDateFrom cannot be later than scheduledDateTo',
    );
  }

  const startUtc = localMidnightToUtc(
    fromDateStr,
    timeZone,
    'scheduledDateFrom',
  );
  const nextLocalDate = addCalendarDays(toDateStr, 1, 'scheduledDateTo');
  const endExclusiveUtc = localMidnightToUtc(
    nextLocalDate,
    timeZone,
    'scheduledDateTo',
  );

  return { startUtc, endExclusiveUtc };
}

export function formatDateInTimezone(instant: Date, timeZone: string): string {
  const zoned = getZonedDateTimeParts(instant, timeZone);
  return formatCalendarDateParts(zoned);
}

export function formatDateTimeInTimezoneForCsv(
  instant: Date,
  timeZone: string,
): string {
  const zoned = getZonedDateTimeParts(instant, timeZone);
  const datePart = formatCalendarDateParts(zoned);
  const hour = String(zoned.hour).padStart(2, '0');
  const minute = String(zoned.minute).padStart(2, '0');
  return `${datePart} ${hour}:${minute}`;
}
