export const DEFAULT_BUSINESS_TIMEZONE = 'Asia/Kolkata';

export function formatDateTimeInBusinessTz(
  isoString: string,
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatScheduledWindow(
  isoStart: string,
  durationMinutes: number,
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
): string {
  const start = new Date(isoStart);
  if (Number.isNaN(start.getTime())) {
    return isoStart;
  }
  const end = new Date(start.getTime() + durationMinutes * 60_000);

  const dateStr = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(start);

  const timeFormatter = new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  return `${dateStr}, ${timeFormatter.format(start)} – ${timeFormatter.format(end)}`;
}

export function extractDateAndTimeInBusinessTz(
  isoString: string,
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
): { date: string; time: string } {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return { date: '', time: '' };
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  return {
    date: `${lookup('year')}-${lookup('month')}-${lookup('day')}`,
    time: `${lookup('hour')}:${lookup('minute')}`,
  };
}

/**
 * Converts a YYYY-MM-DD date and HH:mm time in the target IANA business timezone
 * into an ISO-8601 timestamp with exact numeric UTC offset (e.g. +05:30).
 */
export function buildIsoDateTimeInBusinessTz(
  dateStr: string,
  timeStr: string,
  timeZone = DEFAULT_BUSINESS_TIMEZONE,
): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);

  // Use a UTC candidate instant to determine the target timezone's offset at that date/time.
  const approxUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const tzParts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(approxUtc);

  const getNum = (t: Intl.DateTimeFormatPartTypes) =>
    Number(tzParts.find((p) => p.type === t)?.value ?? '0');

  const tzAsUtcMs = Date.UTC(
    getNum('year'),
    getNum('month') - 1,
    getNum('day'),
    getNum('hour'),
    getNum('minute'),
    getNum('second'),
  );
  const offsetMinutes = Math.round((tzAsUtcMs - approxUtc.getTime()) / 60_000);

  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMins = Math.abs(offsetMinutes);
  const offHours = String(Math.floor(absMins / 60)).padStart(2, '0');
  const offMins = String(absMins % 60).padStart(2, '0');

  return `${dateStr}T${timeStr}:00${sign}${offHours}:${offMins}`;
}
