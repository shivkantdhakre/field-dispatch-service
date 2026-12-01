import { JobEventType, JobPriority, JobStatus } from '@prisma/client';
import { sanitizeEventMetadata } from './event-metadata.sanitizer';

describe('sanitizeEventMetadata', () => {
  it('returns empty object for non-object JSON values', () => {
    expect(sanitizeEventMetadata(JobEventType.NOTE_ADDED, null)).toEqual({});
    expect(sanitizeEventMetadata(JobEventType.NOTE_ADDED, ['a'])).toEqual({});
    expect(sanitizeEventMetadata(JobEventType.NOTE_ADDED, 'raw')).toEqual({});
    expect(sanitizeEventMetadata(JobEventType.NOTE_ADDED, 42)).toEqual({});
  });

  it('sanitizes JOB_CREATED and strips unexpected fields or invalid types', () => {
    const clean = sanitizeEventMetadata(JobEventType.JOB_CREATED, {
      customerName: 'Acme HVAC',
      siteAddress: '10 Main St',
      priority: JobPriority.HIGH,
      scheduledStartAt: '2026-12-20T03:30:00.000Z',
      estimatedDurationMinutes: 60,
      scheduleVersion: 1,
      passwordHash: 'secret-hash',
      internalFlag: true,
      nestedSecret: { apiKey: '123' },
    });

    expect(clean).toEqual({
      customerName: 'Acme HVAC',
      siteAddress: '10 Main St',
      priority: JobPriority.HIGH,
      scheduledStartAt: '2026-12-20T03:30:00.000Z',
      estimatedDurationMinutes: 60,
      scheduleVersion: 1,
    });

    expect(
      sanitizeEventMetadata(JobEventType.JOB_CREATED, {
        customerName: 123,
        priority: 'NOT_A_PRIORITY',
        estimatedDurationMinutes: 60.5,
        scheduleVersion: '1',
      }),
    ).toEqual({});
  });

  it('sanitizes JOB_UPDATED including nested changes and excludes unknown or malformed nested entries', () => {
    const clean = sanitizeEventMetadata(JobEventType.JOB_UPDATED, {
      changedFields: ['customerName', 'priority', 'passwordHash', 99],
      changes: {
        customerName: {
          before: 'Old Name',
          after: 'New Name',
          injectedNestedSecret: 'leak',
        },
        priority: {
          before: JobPriority.NORMAL,
          after: 'BOGUS_PRIORITY',
        },
        estimatedDurationMinutes: {
          before: 60,
          after: 90,
        },
        description: {
          before: { nestedObject: 'must-strip' },
          after: 'Valid description',
        },
        passwordHash: {
          before: 'hash1',
          after: 'hash2',
        },
      },
      scheduleChanged: true,
      previousScheduleVersion: 1,
      newScheduleVersion: 2,
      token: 'jwt-secret',
    });

    expect(clean).toEqual({
      changedFields: ['customerName', 'priority'],
      changes: {
        customerName: {
          before: 'Old Name',
          after: 'New Name',
        },
        priority: {
          before: JobPriority.NORMAL,
        },
        estimatedDurationMinutes: {
          before: 60,
          after: 90,
        },
        description: {
          after: 'Valid description',
        },
      },
      scheduleChanged: true,
      previousScheduleVersion: 1,
      newScheduleVersion: 2,
    });
  });

  it('sanitizes assignment, status, part, note, archive, restore, and completion events', () => {
    expect(
      sanitizeEventMetadata(JobEventType.TECHNICIAN_ASSIGNED, {
        assignmentId: 'a1',
        technicianId: 't1',
        technicianName: 'Arjun Nair',
        assignedAt: '2026-12-20T04:00:00.000Z',
        reassignedFromAssignmentId: 'a0',
        reassignedFromTechnicianId: 't0',
        reassignedFromTechnicianName: 'Priya Sharma',
        reason: 'reassignment',
        technicianEmail: 'arjun@secret.local',
      }),
    ).toEqual({
      assignmentId: 'a1',
      technicianId: 't1',
      technicianName: 'Arjun Nair',
      assignedAt: '2026-12-20T04:00:00.000Z',
      reassignedFromAssignmentId: 'a0',
      reassignedFromTechnicianId: 't0',
      reassignedFromTechnicianName: 'Priya Sharma',
      reason: 'reassignment',
    });

    expect(
      sanitizeEventMetadata(JobEventType.TECHNICIAN_UNASSIGNED, {
        assignmentId: 'a1',
        technicianId: 't1',
        technicianName: 'Arjun Nair',
        unassignedAt: '2026-12-20T04:00:00.000Z',
        remainingTechnicianCount: 0,
        statusChanged: true,
        reason: 'not-reassignment',
        internalSecret: { key: 'val' },
      }),
    ).toEqual({
      assignmentId: 'a1',
      technicianId: 't1',
      technicianName: 'Arjun Nair',
      unassignedAt: '2026-12-20T04:00:00.000Z',
      remainingTechnicianCount: 0,
      statusChanged: true,
    });

    expect(
      sanitizeEventMetadata(JobEventType.STATUS_CHANGED, {
        previousStatus: JobStatus.ASSIGNED,
        newStatus: JobStatus.EN_ROUTE,
        actorEmail: 'leak@dispatch.local',
      }),
    ).toEqual({
      previousStatus: JobStatus.ASSIGNED,
      newStatus: JobStatus.EN_ROUTE,
    });

    expect(
      sanitizeEventMetadata(JobEventType.PART_RECORDED, {
        partUsageId: 'p1',
        partName: 'Relay',
        quantity: '2.50',
        unitCost: 999,
      }),
    ).toEqual({
      partUsageId: 'p1',
      partName: 'Relay',
      quantity: '2.50',
    });

    expect(
      sanitizeEventMetadata(JobEventType.NOTE_ADDED, {
        note: 'Verified pressure',
        secret: 'do-not-expose',
        nested: { token: 'abc' },
      }),
    ).toEqual({
      note: 'Verified pressure',
    });

    expect(
      sanitizeEventMetadata(JobEventType.JOB_COMPLETED, {
        completionNote: 'Replaced relay',
        completedAt: '2026-12-20T05:00:00.000Z',
        partsCount: 2,
        internalAudit: { userIp: '10.0.0.1' },
      }),
    ).toEqual({
      completionNote: 'Replaced relay',
      completedAt: '2026-12-20T05:00:00.000Z',
      partsCount: 2,
    });

    expect(
      sanitizeEventMetadata(JobEventType.JOB_ARCHIVED, {
        archivedAt: '2026-12-20T06:00:00.000Z',
        extra: 'strip',
      }),
    ).toEqual({ archivedAt: '2026-12-20T06:00:00.000Z' });

    expect(
      sanitizeEventMetadata(JobEventType.JOB_RESTORED, {
        previousArchivedAt: '2026-12-20T06:00:00.000Z',
        extra: 'strip',
      }),
    ).toEqual({ previousArchivedAt: '2026-12-20T06:00:00.000Z' });
  });
});
