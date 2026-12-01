import { JobEventType, JobPriority, JobStatus, Prisma } from '@prisma/client';

type JobChangeField =
  | 'customerName'
  | 'siteAddress'
  | 'description'
  | 'priority'
  | 'scheduledStartAt'
  | 'estimatedDurationMinutes';

const JOB_CHANGE_FIELD_KINDS: Record<
  JobChangeField,
  'string' | 'priority' | 'integer'
> = {
  customerName: 'string',
  siteAddress: 'string',
  description: 'string',
  priority: 'priority',
  scheduledStartAt: 'string',
  estimatedDurationMinutes: 'integer',
};

const ALLOWED_JOB_CHANGE_FIELDS = new Set<string>(
  Object.keys(JOB_CHANGE_FIELD_KINDS),
);
const ALLOWED_PRIORITIES = new Set<string>(Object.values(JobPriority));
const ALLOWED_STATUSES = new Set<string>(Object.values(JobStatus));
const DECIMAL_QUANTITY_PATTERN = /^\d+(?:\.\d{1,2})?$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function readOwn(obj: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function assignIfString(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  key: string,
): void {
  const value = readOwn(source, key);
  if (typeof value === 'string') {
    target[key] = value;
  }
}

function assignIfBoolean(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  key: string,
): void {
  const value = readOwn(source, key);
  if (typeof value === 'boolean') {
    target[key] = value;
  }
}

function assignIfInteger(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  key: string,
): void {
  const value = readOwn(source, key);
  if (typeof value === 'number' && Number.isInteger(value)) {
    target[key] = value;
  }
}

function assignIfEnum(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  key: string,
  allowed: Set<string>,
): void {
  const value = readOwn(source, key);
  if (typeof value === 'string' && allowed.has(value)) {
    target[key] = value;
  }
}

function validateChangeValue(
  kind: 'string' | 'priority' | 'integer',
  value: unknown,
): string | number | undefined {
  switch (kind) {
    case 'string':
      return typeof value === 'string' ? value : undefined;
    case 'priority':
      return typeof value === 'string' && ALLOWED_PRIORITIES.has(value)
        ? value
        : undefined;
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
        ? value
        : undefined;
  }
}

function sanitizeJobChanges(
  rawChanges: unknown,
): Record<string, { before?: string | number; after?: string | number }> | undefined {
  if (!isPlainObject(rawChanges)) {
    return undefined;
  }

  const sanitized: Record<
    string,
    { before?: string | number; after?: string | number }
  > = {};

  for (const fieldKey of ALLOWED_JOB_CHANGE_FIELDS) {
    const entry = readOwn(rawChanges, fieldKey);
    if (!isPlainObject(entry)) {
      continue;
    }

    const expectedKind = JOB_CHANGE_FIELD_KINDS[fieldKey as JobChangeField];
    const cleanBefore = validateChangeValue(
      expectedKind,
      readOwn(entry, 'before'),
    );
    const cleanAfter = validateChangeValue(
      expectedKind,
      readOwn(entry, 'after'),
    );

    if (cleanBefore === undefined && cleanAfter === undefined) {
      continue;
    }

    const cleanEntry: { before?: string | number; after?: string | number } = {};
    if (cleanBefore !== undefined) {
      cleanEntry.before = cleanBefore;
    }
    if (cleanAfter !== undefined) {
      cleanEntry.after = cleanAfter;
    }
    sanitized[fieldKey] = cleanEntry;
  }

  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

/**
 * Sanitizes persisted JSONB job_events.metadata through a strict per-event-type
 * allowlist with nested value validation so raw Prisma metadata or unexpected
 * internal/secret properties are never exposed in API responses.
 */
export function sanitizeEventMetadata(
  eventType: JobEventType,
  raw: Prisma.JsonValue,
): Record<string, unknown> {
  if (!isPlainObject(raw)) {
    return {};
  }

  const out: Record<string, unknown> = {};

  switch (eventType) {
    case JobEventType.JOB_CREATED:
      assignIfString(out, raw, 'customerName');
      assignIfString(out, raw, 'siteAddress');
      assignIfEnum(out, raw, 'priority', ALLOWED_PRIORITIES);
      assignIfString(out, raw, 'scheduledStartAt');
      assignIfInteger(out, raw, 'estimatedDurationMinutes');
      assignIfInteger(out, raw, 'scheduleVersion');
      return out;

    case JobEventType.JOB_UPDATED: {
      const rawChangedFields = readOwn(raw, 'changedFields');
      if (Array.isArray(rawChangedFields)) {
        const cleanFields = rawChangedFields.filter(
          (item): item is string =>
            typeof item === 'string' && ALLOWED_JOB_CHANGE_FIELDS.has(item),
        );
        if (cleanFields.length > 0) {
          out.changedFields = cleanFields;
        }
      }

      const cleanChanges = sanitizeJobChanges(readOwn(raw, 'changes'));
      if (cleanChanges) {
        out.changes = cleanChanges;
      }

      assignIfBoolean(out, raw, 'scheduleChanged');
      assignIfInteger(out, raw, 'previousScheduleVersion');
      assignIfInteger(out, raw, 'newScheduleVersion');
      return out;
    }

    case JobEventType.JOB_ARCHIVED:
      assignIfString(out, raw, 'archivedAt');
      return out;

    case JobEventType.JOB_RESTORED:
      assignIfString(out, raw, 'previousArchivedAt');
      return out;

    case JobEventType.TECHNICIAN_ASSIGNED:
      assignIfString(out, raw, 'assignmentId');
      assignIfString(out, raw, 'technicianId');
      assignIfString(out, raw, 'technicianName');
      assignIfString(out, raw, 'assignedAt');
      assignIfBoolean(out, raw, 'statusChanged');
      assignIfString(out, raw, 'reassignedFromAssignmentId');
      assignIfString(out, raw, 'reassignedFromTechnicianId');
      assignIfString(out, raw, 'reassignedFromTechnicianName');
      if (readOwn(raw, 'reason') === 'reassignment') {
        out.reason = 'reassignment';
      }
      return out;

    case JobEventType.TECHNICIAN_UNASSIGNED:
      assignIfString(out, raw, 'assignmentId');
      assignIfString(out, raw, 'technicianId');
      assignIfString(out, raw, 'technicianName');
      assignIfString(out, raw, 'unassignedAt');
      assignIfInteger(out, raw, 'remainingTechnicianCount');
      assignIfBoolean(out, raw, 'statusChanged');
      assignIfString(out, raw, 'reassignedToAssignmentId');
      assignIfString(out, raw, 'reassignedToTechnicianId');
      assignIfString(out, raw, 'reassignedToTechnicianName');
      if (readOwn(raw, 'reason') === 'reassignment') {
        out.reason = 'reassignment';
      }
      return out;

    case JobEventType.STATUS_CHANGED:
      assignIfEnum(out, raw, 'previousStatus', ALLOWED_STATUSES);
      assignIfEnum(out, raw, 'newStatus', ALLOWED_STATUSES);
      return out;

    case JobEventType.PART_RECORDED: {
      assignIfString(out, raw, 'partUsageId');
      assignIfString(out, raw, 'partName');
      const qty = readOwn(raw, 'quantity');
      if (typeof qty === 'string' && DECIMAL_QUANTITY_PATTERN.test(qty)) {
        out.quantity = qty;
      }
      return out;
    }

    case JobEventType.NOTE_ADDED:
      assignIfString(out, raw, 'note');
      return out;

    case JobEventType.JOB_COMPLETED:
      assignIfString(out, raw, 'completionNote');
      assignIfString(out, raw, 'completedAt');
      assignIfInteger(out, raw, 'partsCount');
      return out;

    case JobEventType.SCHEDULE_CHANGED:
      assignIfString(out, raw, 'scheduledStartAt');
      assignIfInteger(out, raw, 'estimatedDurationMinutes');
      assignIfInteger(out, raw, 'previousScheduleVersion');
      assignIfInteger(out, raw, 'newScheduleVersion');
      return out;

    default:
      return out;
  }
}
