import { createHash } from 'node:crypto';
import {
  JobEventType,
  JobPriority,
  JobStatus,
  Prisma,
} from '@prisma/client';
import {
  addCalendarDays,
  formatDateInTimezone,
  localDateTimeToUtc,
  localMidnightToUtc,
} from '../src/common/utils/timezone.util';
import { sanitizeEventMetadata } from '../src/events/event-metadata.sanitizer';
import {
  computeWindowEnd,
  doHalfOpenWindowsOverlap,
} from '../src/scheduling/scheduling.service';

export interface SeedActorRef {
  id: string;
  name: string;
}

export interface SeedAssignmentPlan {
  id: string;
  technicianId: string;
  technicianName: string;
  assignedById: string;
  assignedAt: Date;
  unassignedById: string | null;
  unassignedAt: Date | null;
}

export interface SeedPartUsagePlan {
  id: string;
  partName: string;
  quantity: string;
  recordedById: string;
  createdAt: Date;
}

export interface SeedJobEventPlan {
  id: string;
  eventSequence: number;
  actorId: string;
  eventType: JobEventType;
  previousStatus: JobStatus | null;
  newStatus: JobStatus | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface SeedDismissalPlan {
  id: string;
  scheduleVersion: number;
  dismissedById: string;
  dismissedAt: Date;
}

export interface SeedJobPlan {
  key: string;
  id: string;
  customerName: string;
  siteAddress: string;
  workDescription: string;
  priority: JobPriority;
  scheduledStartAt: Date;
  estimatedDurationMinutes: number;
  status: JobStatus;
  completionNote: string | null;
  completedAt: Date | null;
  archivedAt: Date | null;
  scheduleVersion: number;
  createdById: string;
  createdAt: Date;
  assignments: SeedAssignmentPlan[];
  partUsages: SeedPartUsagePlan[];
  events: SeedJobEventPlan[];
  dismissals: SeedDismissalPlan[];
}

export interface SeedDatasetPlan {
  timezone: string;
  generatedAt: Date;
  todayDate: string;
  jobs: SeedJobPlan[];
}

export function seedUuid(kind: string, key: string): string {
  const digest = createHash('sha256')
    .update(`fsd-session6-demo:${kind}:${key}`)
    .digest();

  const bytes = Uint8Array.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Buffer.from(bytes).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

function clampPast(candidate: Date, now: Date, minFloor?: Date): Date {
  let ms = Math.min(candidate.getTime(), now.getTime());
  if (minFloor && ms < minFloor.getTime()) {
    ms = minFloor.getTime();
  }
  return new Date(Math.min(ms, now.getTime()));
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

interface CompletedJobInput {
  key: string;
  customerName: string;
  siteAddress: string;
  workDescription: string;
  priority: JobPriority;
  scheduledStartAt: Date;
  durationMinutes: number;
  completedAt: Date;
  completionNote: string;
  technicians: SeedActorRef[];
  parts: Array<{ partName: string; quantity: string }>;
  note?: string;
}

function buildCompletedJobPlan(
  input: CompletedJobInput,
  dispatcher: SeedActorRef,
  now: Date,
): SeedJobPlan {
  const jobId = seedUuid('job', input.key);
  const leadTech = input.technicians[0];
  const createdAt = clampPast(
    addMinutes(input.scheduledStartAt, -180),
    now,
    addMinutes(input.completedAt, -240),
  );
  const assignedAt = clampPast(
    addMinutes(createdAt, 15),
    input.completedAt,
  );
  const enRouteAt = clampPast(
    addMinutes(input.scheduledStartAt, -15),
    input.completedAt,
    assignedAt,
  );
  const onSiteAt = clampPast(
    input.scheduledStartAt,
    input.completedAt,
    enRouteAt,
  );

  const events: SeedJobEventPlan[] = [];
  let seq = 0;
  const pushEvent = (
    suffix: string,
    actorId: string,
    eventType: JobEventType,
    metadata: Record<string, unknown>,
    at: Date,
    previousStatus: JobStatus | null = null,
    newStatus: JobStatus | null = null,
  ) => {
    seq += 1;
    events.push({
      id: seedUuid('event', `${input.key}:${seq}:${suffix}`),
      eventSequence: seq,
      actorId,
      eventType,
      previousStatus,
      newStatus,
      metadata,
      createdAt: at,
    });
  };

  pushEvent(
    'created',
    dispatcher.id,
    JobEventType.JOB_CREATED,
    {
      customerName: input.customerName,
      siteAddress: input.siteAddress,
      priority: input.priority,
      scheduledStartAt: input.scheduledStartAt.toISOString(),
      estimatedDurationMinutes: input.durationMinutes,
      scheduleVersion: 1,
    },
    createdAt,
    null,
    JobStatus.UNASSIGNED,
  );

  const assignments: SeedAssignmentPlan[] = input.technicians.map(
    (tech, index) => {
      const assignmentId = seedUuid(
        'assignment',
        `${input.key}:tech-${index + 1}`,
      );
      const techAssignedAt = clampPast(
        addMinutes(assignedAt, index),
        input.completedAt,
      );
      const statusChanged = index === 0;

      pushEvent(
        `assign-${index + 1}`,
        dispatcher.id,
        JobEventType.TECHNICIAN_ASSIGNED,
        {
          assignmentId,
          technicianId: tech.id,
          technicianName: tech.name,
          assignedAt: techAssignedAt.toISOString(),
          statusChanged,
        },
        techAssignedAt,
        statusChanged ? JobStatus.UNASSIGNED : null,
        statusChanged ? JobStatus.ASSIGNED : null,
      );

      return {
        id: assignmentId,
        technicianId: tech.id,
        technicianName: tech.name,
        assignedById: dispatcher.id,
        assignedAt: techAssignedAt,
        unassignedById: null,
        unassignedAt: null,
      };
    },
  );

  pushEvent(
    'en-route',
    leadTech.id,
    JobEventType.STATUS_CHANGED,
    {
      previousStatus: JobStatus.ASSIGNED,
      newStatus: JobStatus.EN_ROUTE,
    },
    enRouteAt,
    JobStatus.ASSIGNED,
    JobStatus.EN_ROUTE,
  );

  pushEvent(
    'on-site',
    leadTech.id,
    JobEventType.STATUS_CHANGED,
    {
      previousStatus: JobStatus.EN_ROUTE,
      newStatus: JobStatus.ON_SITE,
    },
    onSiteAt,
    JobStatus.EN_ROUTE,
    JobStatus.ON_SITE,
  );

  const partUsages: SeedPartUsagePlan[] = input.parts.map((part, index) => {
    const partId = seedUuid('part', `${input.key}:part-${index + 1}`);
    const recordedAt = clampPast(
      addMinutes(onSiteAt, 10 + index * 5),
      input.completedAt,
    );

    pushEvent(
      `part-${index + 1}`,
      leadTech.id,
      JobEventType.PART_RECORDED,
      {
        partUsageId: partId,
        partName: part.partName,
        quantity: part.quantity,
      },
      recordedAt,
    );

    return {
      id: partId,
      partName: part.partName,
      quantity: part.quantity,
      recordedById: leadTech.id,
      createdAt: recordedAt,
    };
  });

  if (input.note) {
    const noteAt = clampPast(addMinutes(onSiteAt, 25), input.completedAt);
    pushEvent(
      'note',
      leadTech.id,
      JobEventType.NOTE_ADDED,
      { note: input.note },
      noteAt,
    );
  }

  pushEvent(
    'completed',
    leadTech.id,
    JobEventType.JOB_COMPLETED,
    {
      completionNote: input.completionNote,
      completedAt: input.completedAt.toISOString(),
      partsCount: partUsages.length,
    },
    input.completedAt,
    JobStatus.ON_SITE,
    JobStatus.COMPLETED,
  );

  return {
    key: input.key,
    id: jobId,
    customerName: input.customerName,
    siteAddress: input.siteAddress,
    workDescription: input.workDescription,
    priority: input.priority,
    scheduledStartAt: input.scheduledStartAt,
    estimatedDurationMinutes: input.durationMinutes,
    status: JobStatus.COMPLETED,
    completionNote: input.completionNote,
    completedAt: input.completedAt,
    archivedAt: null,
    scheduleVersion: 1,
    createdById: dispatcher.id,
    createdAt,
    assignments,
    partUsages,
    events,
    dismissals: [],
  };
}

export function buildDemoDatasetPlan(params: {
  now: Date;
  timeZone: string;
  dispatcher: SeedActorRef;
  technicians: SeedActorRef[];
}): SeedDatasetPlan {
  const { now, timeZone, dispatcher, technicians } = params;
  if (technicians.length < 5) {
    throw new Error(
      `Demo dataset requires at least 5 active technicians, found ${technicians.length}`,
    );
  }

  const [techArjun, techPriya, techRohan, techAnanya, techVikram] = technicians;
  const todayDate = formatDateInTimezone(now, timeZone);
  const todayMidnight = localMidnightToUtc(todayDate, timeZone);
  const tomorrowDate = addCalendarDays(todayDate, 1);
  const tomorrowMidnight = localMidnightToUtc(tomorrowDate, timeZone);
  const dayPlus2Date = addCalendarDays(todayDate, 2);

  const dayTime = (offsetDays: number, hour: number, minute = 0): Date =>
    localDateTimeToUtc(
      addCalendarDays(todayDate, offsetDays),
      timeZone,
      hour,
      minute,
      0,
    );

  const jobs: SeedJobPlan[] = [];

  // ============================================================================
  // GROUP A: 12 Historical Completed Jobs across the preceding 14 local days
  // Deliberate zero-completion gaps on days -12, -10, -8, -5, -2.
  // ============================================================================
  jobs.push(
    buildCompletedJobPlan(
      {
        key: 'job-01-hist-completed-d13',
        customerName: 'Aarav Residency Society',
        siteAddress: '14 Residency Road, Bengaluru',
        workDescription: 'Basement booster pump pressure switch replacement',
        priority: JobPriority.NORMAL,
        scheduledStartAt: dayTime(-13, 9, 0),
        durationMinutes: 60,
        completedAt: dayTime(-13, 10, 5),
        completionNote: 'Replaced faulty pressure switch and tested cut-in/cut-out thresholds.',
        technicians: [techArjun],
        parts: [{ partName: 'Automatic Pressure Switch 40PSI', quantity: '1.00' }],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-02-hist-completed-d11a',
        customerName: 'Kaveri Diagnostics Lab',
        siteAddress: '205 MG Road, Pune',
        workDescription: 'Split AC drain line clearing and condenser coil chemical wash',
        priority: JobPriority.HIGH,
        scheduledStartAt: dayTime(-11, 10, 30),
        durationMinutes: 90,
        completedAt: dayTime(-11, 12, 0),
        completionNote: 'Flushed condensate line, washed outdoor condenser coil, verified 7C delta-T.',
        technicians: [techPriya],
        parts: [
          { partName: 'Coil Cleaner Concentrate (1L)', quantity: '1.50' },
          { partName: 'PVC Condensate Elbow 20mm', quantity: '2.00' },
        ],
        note: 'Lab cold-room adjacent unit prioritized during lunch lull.',
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-03-hist-completed-d11b',
        customerName: 'Nanda Bakery & Cafe',
        siteAddress: '48 Park Street, Kolkata',
        workDescription: 'Deck oven thermostat probe calibration and replacement',
        priority: JobPriority.NORMAL,
        scheduledStartAt: dayTime(-11, 14, 30),
        durationMinutes: 60,
        completedAt: dayTime(-11, 15, 25),
        completionNote: 'Installed Type-K thermocouple probe and verified 220C bake cycle stability.',
        technicians: [techRohan],
        parts: [{ partName: 'Type-K Oven Thermocouple Probe', quantity: '1.00' }],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-04-hist-completed-d9',
        customerName: 'Indira Dental Studio',
        siteAddress: '72 Banjara Hills Road 12, Hyderabad',
        workDescription: 'Medical-grade air compressor moisture trap servicing',
        priority: JobPriority.HIGH,
        scheduledStartAt: dayTime(-9, 11, 0),
        durationMinutes: 75,
        completedAt: dayTime(-9, 12, 10),
        completionNote: 'Swapped filter cartridge and replaced auto-drain bowl seal.',
        technicians: [techAnanya],
        parts: [{ partName: 'Micron Filter Element 5u', quantity: '1.00' }],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-05-hist-completed-d7',
        customerName: 'Lotus Heritage Boutique',
        siteAddress: '19 Colaba Causeway, Mumbai',
        workDescription: 'Ceiling cassette HVAC blower capacitor replacement',
        priority: JobPriority.LOW,
        scheduledStartAt: dayTime(-7, 9, 30),
        durationMinutes: 60,
        completedAt: dayTime(-7, 10, 25),
        completionNote: 'Replaced swollen run capacitor and confirmed quiet fan startup.',
        technicians: [techVikram],
        parts: [{ partName: 'Dual Run Capacitor 35+5uF', quantity: '1.00' }],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-06-hist-completed-d6a',
        customerName: 'Deccan Precision Machining',
        siteAddress: 'Plot 33 Peenya Industrial Area, Bengaluru',
        workDescription: 'Packaged rooftop chiller dual-circuit contactor overhaul',
        priority: JobPriority.URGENT,
        scheduledStartAt: dayTime(-6, 10, 0),
        durationMinutes: 120,
        completedAt: dayTime(-6, 11, 50),
        completionNote: 'Replaced pitted 3-pole contactors on both circuits and torqued busbar lugs.',
        technicians: [techArjun, techPriya],
        parts: [
          { partName: '3-Pole 40A HVAC Contactor', quantity: '2.00' },
          { partName: 'Heat-Resistant Ring Terminal Lug', quantity: '6.00' },
        ],
        note: 'Two-technician lockout/tagout procedure completed before testing.',
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-07-hist-completed-d6b',
        customerName: 'Saraswati Montessori',
        siteAddress: '88 Alipore Avenue, Kolkata',
        workDescription: 'Drinking water chiller solenoid inlet valve replacement',
        priority: JobPriority.NORMAL,
        scheduledStartAt: dayTime(-6, 15, 0),
        durationMinutes: 60,
        completedAt: dayTime(-6, 15, 55),
        completionNote: 'Installed brass solenoid valve and checked flow sensor cutoff.',
        technicians: [techRohan],
        parts: [{ partName: '24V Brass Solenoid Valve 1/2"', quantity: '1.00' }],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-08-hist-completed-d4',
        customerName: 'Malabar Spice Kitchen',
        siteAddress: '112 Anna Nagar East, Chennai',
        workDescription: 'Under-counter commercial dishwasher heating element swap',
        priority: JobPriority.HIGH,
        scheduledStartAt: dayTime(-4, 9, 0),
        durationMinutes: 90,
        completedAt: dayTime(-4, 10, 20),
        completionNote: 'Replaced scaled booster heater element and reset thermal cutout.',
        technicians: [techAnanya],
        parts: [
          { partName: '3kW Immersion Booster Element', quantity: '1.00' },
          { partName: 'EPDM Flange Gasket', quantity: '1.00' },
        ],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-09-hist-completed-d3a',
        customerName: 'Banyan Tree Apartments',
        siteAddress: '5B Koregaon Park, Pune',
        workDescription: 'Hot water solar recirculation pump mechanical seal repair',
        priority: JobPriority.NORMAL,
        scheduledStartAt: dayTime(-3, 11, 30),
        durationMinutes: 60,
        completedAt: dayTime(-3, 12, 30),
        completionNote: 'Fitted ceramic mechanical seal and bled rooftop air vent.',
        technicians: [techArjun],
        parts: [{ partName: '15mm Ceramic Mechanical Seal Kit', quantity: '1.00' }],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-10-hist-completed-d3b',
        customerName: 'Crescent Eye Hospital',
        siteAddress: '29 Salt Lake Sector V, Kolkata',
        workDescription: 'OT zone HEPA duct damper actuator replacement',
        priority: JobPriority.URGENT,
        scheduledStartAt: dayTime(-3, 14, 0),
        durationMinutes: 90,
        completedAt: dayTime(-3, 15, 20),
        completionNote: 'Replaced modulating damper actuator and confirmed positive pressure interlock.',
        technicians: [techPriya],
        parts: [
          { partName: 'Modulating Damper Actuator 24VAC', quantity: '1.00' },
          { partName: 'Shielded Control Cable (m)', quantity: '3.50' },
        ],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-11-hist-completed-d1a',
        customerName: 'Vindhya Textiles Office',
        siteAddress: '64 Nariman Point, Mumbai',
        workDescription: 'Server rack precision AC humidifier bottle changeout',
        priority: JobPriority.HIGH,
        scheduledStartAt: dayTime(-1, 10, 0),
        durationMinutes: 60,
        completedAt: dayTime(-1, 10, 55),
        completionNote: 'Replaced steam cylinder and flushed mineral sediment from drain pan.',
        technicians: [techRohan],
        parts: [{ partName: 'Electrode Steam Cylinder 5kg/h', quantity: '1.00' }],
      },
      dispatcher,
      now,
    ),
    buildCompletedJobPlan(
      {
        key: 'job-12-hist-completed-d1b',
        customerName: 'Surya Wellness Spa',
        siteAddress: '310 Jubilee Hills, Hyderabad',
        workDescription: 'Steam generator descaling and float level sensor replacement',
        priority: JobPriority.NORMAL,
        scheduledStartAt: dayTime(-1, 15, 30),
        durationMinutes: 60,
        completedAt: dayTime(-1, 16, 25),
        completionNote: 'Descaled tank, installed stainless float switch, verified steam cycle.',
        technicians: [techAnanya],
        parts: [{ partName: 'SS316 Water Level Float Probe', quantity: '1.00' }],
        note: 'Advised facility manager to schedule quarterly water softener recharge.',
      },
      dispatcher,
      now,
    ),
  );

  // ============================================================================
  // GROUP B: Today's Queue (8 jobs strictly starting within [todayMidnight, tomorrowMidnight))
  // ============================================================================
  const msSinceMidnight = now.getTime() - todayMidnight.getTime();
  const completedTodayAt =
    msSinceMidnight >= 90 * 60_000
      ? new Date(now.getTime() - 20 * 60_000)
      : new Date(
          Math.max(todayMidnight.getTime() + 1000, now.getTime() - 5_000),
        );
  const completedTodayStart = new Date(
    Math.max(
      todayMidnight.getTime() + 1000,
      completedTodayAt.getTime() - 45 * 60_000,
    ),
  );

  jobs.push(
    buildCompletedJobPlan(
      {
        key: 'job-13-today-completed',
        customerName: 'Shantiniketan Housing Block C',
        siteAddress: '12 Ballygunge Circular Road, Kolkata',
        workDescription: 'Main domestic water riser ball valve replacement',
        priority: JobPriority.HIGH,
        scheduledStartAt: completedTodayStart,
        durationMinutes: 45,
        completedAt: completedTodayAt,
        completionNote: 'Replaced leaking 1-inch brass ball valve and pressure-tested riser.',
        technicians: [techArjun],
        parts: [
          { partName: 'Full-Bore Brass Ball Valve 25mm', quantity: '1.00' },
          { partName: 'PTFE Thread Seal Tape', quantity: '2.00' },
        ],
      },
      dispatcher,
      now,
    ),
  );

  // job-14: Today ON_SITE (Arjun Nair), active and not late at any hour of today
  {
    const key = 'job-14-today-onsite';
    const jobId = seedUuid('job', key);
    const scheduledStartAt = new Date(
      Math.max(todayMidnight.getTime() + 60_000, now.getTime() - 20 * 60_000),
    );
    const createdAt = clampPast(addMinutes(scheduledStartAt, -180), now);
    const assignedAt = clampPast(addMinutes(createdAt, 10), now);
    const enRouteAt = clampPast(addMinutes(scheduledStartAt, -10), now, assignedAt);
    const onSiteAt = clampPast(scheduledStartAt, now, enRouteAt);
    const partAt = clampPast(addMinutes(onSiteAt, 8), now);
    const noteAt = clampPast(addMinutes(onSiteAt, 12), now);
    const assignmentId = seedUuid('assignment', `${key}:tech-1`);
    const partId = seedUuid('part', `${key}:part-1`);

    jobs.push({
      key,
      id: jobId,
      customerName: 'Ganga Cold Storage Pvt Ltd',
      siteAddress: 'Plot 8 Dankuni Logistics Park, Howrah',
      workDescription: 'Walk-in freezer evaporator fan motor and defrost heater check',
      priority: JobPriority.URGENT,
      scheduledStartAt,
      estimatedDurationMinutes: 90,
      status: JobStatus.ON_SITE,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt,
      assignments: [
        {
          id: assignmentId,
          technicianId: techArjun.id,
          technicianName: techArjun.name,
          assignedById: dispatcher.id,
          assignedAt,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [
        {
          id: partId,
          partName: 'Shaded-Pole Evaporator Fan Motor 25W',
          quantity: '1.00',
          recordedById: techArjun.id,
          createdAt: partAt,
        },
      ],
      events: [
        {
          id: seedUuid('event', `${key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: 'Ganga Cold Storage Pvt Ltd',
            siteAddress: 'Plot 8 Dankuni Logistics Park, Howrah',
            priority: JobPriority.URGENT,
            scheduledStartAt: scheduledStartAt.toISOString(),
            estimatedDurationMinutes: 90,
            scheduleVersion: 1,
          },
          createdAt,
        },
        {
          id: seedUuid('event', `${key}:2`),
          eventSequence: 2,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: JobStatus.UNASSIGNED,
          newStatus: JobStatus.ASSIGNED,
          metadata: {
            assignmentId,
            technicianId: techArjun.id,
            technicianName: techArjun.name,
            assignedAt: assignedAt.toISOString(),
            statusChanged: true,
          },
          createdAt: assignedAt,
        },
        {
          id: seedUuid('event', `${key}:3`),
          eventSequence: 3,
          actorId: techArjun.id,
          eventType: JobEventType.STATUS_CHANGED,
          previousStatus: JobStatus.ASSIGNED,
          newStatus: JobStatus.EN_ROUTE,
          metadata: {
            previousStatus: JobStatus.ASSIGNED,
            newStatus: JobStatus.EN_ROUTE,
          },
          createdAt: enRouteAt,
        },
        {
          id: seedUuid('event', `${key}:4`),
          eventSequence: 4,
          actorId: techArjun.id,
          eventType: JobEventType.STATUS_CHANGED,
          previousStatus: JobStatus.EN_ROUTE,
          newStatus: JobStatus.ON_SITE,
          metadata: {
            previousStatus: JobStatus.EN_ROUTE,
            newStatus: JobStatus.ON_SITE,
          },
          createdAt: onSiteAt,
        },
        {
          id: seedUuid('event', `${key}:5`),
          eventSequence: 5,
          actorId: techArjun.id,
          eventType: JobEventType.PART_RECORDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            partUsageId: partId,
            partName: 'Shaded-Pole Evaporator Fan Motor 25W',
            quantity: '1.00',
          },
          createdAt: partAt,
        },
        {
          id: seedUuid('event', `${key}:6`),
          eventSequence: 6,
          actorId: techArjun.id,
          eventType: JobEventType.NOTE_ADDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            note: 'Evaporator coil ice cleared; monitoring defrost termination thermostat.',
          },
          createdAt: noteAt,
        },
      ],
      dismissals: [],
    });
  }

  // job-15: Today EN_ROUTE (Priya Sharma), active and not late
  {
    const key = 'job-15-today-enroute';
    const jobId = seedUuid('job', key);
    const scheduledStartAt = new Date(
      Math.max(todayMidnight.getTime() + 120_000, now.getTime() - 10 * 60_000),
    );
    const createdAt = clampPast(addMinutes(scheduledStartAt, -150), now);
    const assignedAt = clampPast(addMinutes(createdAt, 15), now);
    const enRouteAt = clampPast(addMinutes(scheduledStartAt, -8), now, assignedAt);
    const noteAt = clampPast(addMinutes(enRouteAt, 2), now);
    const assignmentId = seedUuid('assignment', `${key}:tech-1`);

    jobs.push({
      key,
      id: jobId,
      customerName: 'Apex Diagnostic Imaging',
      siteAddress: '402 Camac Street, Kolkata',
      workDescription: 'MRI chiller glycol loop pressure drop diagnostics',
      priority: JobPriority.HIGH,
      scheduledStartAt,
      estimatedDurationMinutes: 75,
      status: JobStatus.EN_ROUTE,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt,
      assignments: [
        {
          id: assignmentId,
          technicianId: techPriya.id,
          technicianName: techPriya.name,
          assignedById: dispatcher.id,
          assignedAt,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [],
      events: [
        {
          id: seedUuid('event', `${key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: 'Apex Diagnostic Imaging',
            siteAddress: '402 Camac Street, Kolkata',
            priority: JobPriority.HIGH,
            scheduledStartAt: scheduledStartAt.toISOString(),
            estimatedDurationMinutes: 75,
            scheduleVersion: 1,
          },
          createdAt,
        },
        {
          id: seedUuid('event', `${key}:2`),
          eventSequence: 2,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: JobStatus.UNASSIGNED,
          newStatus: JobStatus.ASSIGNED,
          metadata: {
            assignmentId,
            technicianId: techPriya.id,
            technicianName: techPriya.name,
            assignedAt: assignedAt.toISOString(),
            statusChanged: true,
          },
          createdAt: assignedAt,
        },
        {
          id: seedUuid('event', `${key}:3`),
          eventSequence: 3,
          actorId: techPriya.id,
          eventType: JobEventType.STATUS_CHANGED,
          previousStatus: JobStatus.ASSIGNED,
          newStatus: JobStatus.EN_ROUTE,
          metadata: {
            previousStatus: JobStatus.ASSIGNED,
            newStatus: JobStatus.EN_ROUTE,
          },
          createdAt: enRouteAt,
        },
        {
          id: seedUuid('event', `${key}:4`),
          eventSequence: 4,
          actorId: dispatcher.id,
          eventType: JobEventType.NOTE_ADDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            note: 'Customer security gate notified; parking bay B2 reserved.',
          },
          createdAt: noteAt,
        },
      ],
      dismissals: [],
    });
  }

  // job-16: Today ASSIGNED multi-technician (Rohan Das + Ananya Iyer), non-late
  {
    const key = 'job-16-today-assigned-multitech';
    const jobId = seedUuid('job', key);
    const scheduledStartAt = new Date(
      Math.min(
        tomorrowMidnight.getTime() - 5 * 60_000,
        now.getTime() + 45 * 60_000,
      ),
    );
    const createdAt = clampPast(addMinutes(now, -240), now);
    const assigned1At = clampPast(addMinutes(createdAt, 20), now);
    const assigned2At = clampPast(addMinutes(createdAt, 22), now);
    const a1Id = seedUuid('assignment', `${key}:tech-1`);
    const a2Id = seedUuid('assignment', `${key}:tech-2`);

    jobs.push({
      key,
      id: jobId,
      customerName: 'Eastern Rail Catering Hub',
      siteAddress: 'Platform Annex 4, Howrah Station Road, Howrah',
      workDescription: 'Dual walk-in cold room condenser motor alignment and refrigerant trim',
      priority: JobPriority.HIGH,
      scheduledStartAt,
      estimatedDurationMinutes: 60,
      status: JobStatus.ASSIGNED,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt,
      assignments: [
        {
          id: a1Id,
          technicianId: techRohan.id,
          technicianName: techRohan.name,
          assignedById: dispatcher.id,
          assignedAt: assigned1At,
          unassignedById: null,
          unassignedAt: null,
        },
        {
          id: a2Id,
          technicianId: techAnanya.id,
          technicianName: techAnanya.name,
          assignedById: dispatcher.id,
          assignedAt: assigned2At,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [],
      events: [
        {
          id: seedUuid('event', `${key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: 'Eastern Rail Catering Hub',
            siteAddress: 'Platform Annex 4, Howrah Station Road, Howrah',
            priority: JobPriority.HIGH,
            scheduledStartAt: scheduledStartAt.toISOString(),
            estimatedDurationMinutes: 60,
            scheduleVersion: 1,
          },
          createdAt,
        },
        {
          id: seedUuid('event', `${key}:2`),
          eventSequence: 2,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: JobStatus.UNASSIGNED,
          newStatus: JobStatus.ASSIGNED,
          metadata: {
            assignmentId: a1Id,
            technicianId: techRohan.id,
            technicianName: techRohan.name,
            assignedAt: assigned1At.toISOString(),
            statusChanged: true,
          },
          createdAt: assigned1At,
        },
        {
          id: seedUuid('event', `${key}:3`),
          eventSequence: 3,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            assignmentId: a2Id,
            technicianId: techAnanya.id,
            technicianName: techAnanya.name,
            assignedAt: assigned2At.toISOString(),
            statusChanged: false,
          },
          createdAt: assigned2At,
        },
      ],
      dismissals: [],
    });
  }

  const makeUnassignedJob = (spec: {
    key: string;
    customerName: string;
    siteAddress: string;
    workDescription: string;
    priority: JobPriority;
    scheduledStartAt: Date;
    durationMinutes: number;
    createdAt: Date;
  }): SeedJobPlan => {
    const jobId = seedUuid('job', spec.key);
    return {
      key: spec.key,
      id: jobId,
      customerName: spec.customerName,
      siteAddress: spec.siteAddress,
      workDescription: spec.workDescription,
      priority: spec.priority,
      scheduledStartAt: spec.scheduledStartAt,
      estimatedDurationMinutes: spec.durationMinutes,
      status: JobStatus.UNASSIGNED,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt: spec.createdAt,
      assignments: [],
      partUsages: [],
      events: [
        {
          id: seedUuid('event', `${spec.key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: spec.customerName,
            siteAddress: spec.siteAddress,
            priority: spec.priority,
            scheduledStartAt: spec.scheduledStartAt.toISOString(),
            estimatedDurationMinutes: spec.durationMinutes,
            scheduleVersion: 1,
          },
          createdAt: spec.createdAt,
        },
      ],
      dismissals: [],
    };
  };

  // job-17..job-20: Today UNASSIGNED queue (4 non-late jobs ready for Bulk Dispatch & CSV export)
  jobs.push(
    makeUnassignedJob({
      key: 'job-17-today-unassigned-1',
      customerName: 'Bhowanipur Optical Clinic',
      siteAddress: '77 Ashutosh Mukherjee Road, Kolkata',
      workDescription: 'Split AC indoor blower wheel balancing and thermistor check',
      priority: JobPriority.HIGH,
      scheduledStartAt: new Date(
        Math.min(tomorrowMidnight.getTime() - 25 * 60_000, now.getTime() + 30 * 60_000),
      ),
      durationMinutes: 60,
      createdAt: clampPast(addMinutes(now, -200), now),
    }),
    makeUnassignedJob({
      key: 'job-18-today-unassigned-2',
      customerName: 'Tollygunge Bistro',
      siteAddress: '19 Prince Anwar Shah Road, Kolkata',
      workDescription: 'Undercounter ice maker water pump descaling and valve inspection',
      priority: JobPriority.NORMAL,
      scheduledStartAt: new Date(
        Math.min(tomorrowMidnight.getTime() - 20 * 60_000, now.getTime() + 60 * 60_000),
      ),
      durationMinutes: 45,
      createdAt: clampPast(addMinutes(now, -180), now),
    }),
    makeUnassignedJob({
      key: 'job-19-today-unassigned-3',
      customerName: 'Saha Blood Bank Center',
      siteAddress: '105 Bidhan Sarani, Kolkata',
      workDescription: 'Vaccine refrigerator backup compressor relay replacement',
      priority: JobPriority.URGENT,
      scheduledStartAt: new Date(
        Math.min(tomorrowMidnight.getTime() - 15 * 60_000, now.getTime() + 90 * 60_000),
      ),
      durationMinutes: 60,
      createdAt: clampPast(addMinutes(now, -160), now),
    }),
    makeUnassignedJob({
      key: 'job-20-today-unassigned-4-csv',
      customerName: 'Nandini Textile Mill',
      siteAddress: 'Gate 2, Budge Budge Trunk Road, Kolkata',
      // Leading hyphen exercises CSV formula-injection neutralization cleanly with realistic content
      workDescription: '- Inspect rooftop chiller vibration damper and balance exhaust fan',
      priority: JobPriority.NORMAL,
      scheduledStartAt: new Date(
        Math.min(tomorrowMidnight.getTime() - 10 * 60_000, now.getTime() + 120 * 60_000),
      ),
      durationMinutes: 60,
      createdAt: clampPast(addMinutes(now, -140), now),
    }),
  );

  // ============================================================================
  // GROUP C: Future Schedules across Day +1 and Day +2 (9 jobs: job-21..job-29)
  // ============================================================================
  const makeAssignedJob = (spec: {
    key: string;
    customerName: string;
    siteAddress: string;
    workDescription: string;
    priority: JobPriority;
    scheduledStartAt: Date;
    durationMinutes: number;
    technician: SeedActorRef;
    createdAt: Date;
    assignedAt: Date;
    note?: string;
  }): SeedJobPlan => {
    const jobId = seedUuid('job', spec.key);
    const assignmentId = seedUuid('assignment', `${spec.key}:tech-1`);
    const events: SeedJobEventPlan[] = [
      {
        id: seedUuid('event', `${spec.key}:1`),
        eventSequence: 1,
        actorId: dispatcher.id,
        eventType: JobEventType.JOB_CREATED,
        previousStatus: null,
        newStatus: JobStatus.UNASSIGNED,
        metadata: {
          customerName: spec.customerName,
          siteAddress: spec.siteAddress,
          priority: spec.priority,
          scheduledStartAt: spec.scheduledStartAt.toISOString(),
          estimatedDurationMinutes: spec.durationMinutes,
          scheduleVersion: 1,
        },
        createdAt: spec.createdAt,
      },
      {
        id: seedUuid('event', `${spec.key}:2`),
        eventSequence: 2,
        actorId: dispatcher.id,
        eventType: JobEventType.TECHNICIAN_ASSIGNED,
        previousStatus: JobStatus.UNASSIGNED,
        newStatus: JobStatus.ASSIGNED,
        metadata: {
          assignmentId,
          technicianId: spec.technician.id,
          technicianName: spec.technician.name,
          assignedAt: spec.assignedAt.toISOString(),
          statusChanged: true,
        },
        createdAt: spec.assignedAt,
      },
    ];

    if (spec.note) {
      events.push({
        id: seedUuid('event', `${spec.key}:3`),
        eventSequence: 3,
        actorId: dispatcher.id,
        eventType: JobEventType.NOTE_ADDED,
        previousStatus: null,
        newStatus: null,
        metadata: { note: spec.note },
        createdAt: clampPast(addMinutes(spec.assignedAt, 5), now),
      });
    }

    return {
      key: spec.key,
      id: jobId,
      customerName: spec.customerName,
      siteAddress: spec.siteAddress,
      workDescription: spec.workDescription,
      priority: spec.priority,
      scheduledStartAt: spec.scheduledStartAt,
      estimatedDurationMinutes: spec.durationMinutes,
      status: JobStatus.ASSIGNED,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt: spec.createdAt,
      assignments: [
        {
          id: assignmentId,
          technicianId: spec.technician.id,
          technicianName: spec.technician.name,
          assignedById: dispatcher.id,
          assignedAt: spec.assignedAt,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [],
      events,
      dismissals: [],
    };
  };

  jobs.push(
    // Arjun tomorrow 09:00-10:30 and back-to-back 10:30-11:30
    makeAssignedJob({
      key: 'job-21-future-d1-arjun-1',
      customerName: 'Tagore Cultural Auditorium',
      siteAddress: '18 Rabindra Sarani, Kolkata',
      workDescription: 'Main hall AHU belt tensioning and bearing lubrication',
      priority: JobPriority.NORMAL,
      scheduledStartAt: dayTime(1, 9, 0),
      durationMinutes: 90,
      technician: techArjun,
      createdAt: clampPast(addMinutes(now, -300), now),
      assignedAt: clampPast(addMinutes(now, -280), now),
    }),
    makeAssignedJob({
      key: 'job-22-future-d1-arjun-2-adjacent',
      customerName: 'Metro Pharmacy Warehouse',
      siteAddress: '92 Rashbehari Avenue, Kolkata',
      workDescription: 'Cold storage digital thermometer probe calibration',
      priority: JobPriority.HIGH,
      scheduledStartAt: dayTime(1, 10, 30),
      durationMinutes: 60,
      technician: techArjun,
      createdAt: clampPast(addMinutes(now, -260), now),
      assignedAt: clampPast(addMinutes(now, -240), now),
      note: 'Adjacent back-to-back slot after Tagore Cultural Auditorium.',
    }),
    makeAssignedJob({
      key: 'job-23-future-d1-priya',
      customerName: 'Presidency Bookstore & Press',
      siteAddress: '45 College Street, Kolkata',
      workDescription: 'Dehumidifier compressor pressure check and drain line trap service',
      priority: JobPriority.NORMAL,
      scheduledStartAt: dayTime(1, 9, 30),
      durationMinutes: 90,
      technician: techPriya,
      createdAt: clampPast(addMinutes(now, -250), now),
      assignedAt: clampPast(addMinutes(now, -230), now),
    }),
    makeAssignedJob({
      key: 'job-24-future-d1-rohan',
      customerName: 'Hooghly Riverfront Hotel',
      siteAddress: '2 Strand Road, Kolkata',
      workDescription: 'Kitchen exhaust hood make-up air blower VFD fault inspection',
      priority: JobPriority.HIGH,
      scheduledStartAt: dayTime(1, 11, 30),
      durationMinutes: 60,
      technician: techRohan,
      createdAt: clampPast(addMinutes(now, -220), now),
      assignedAt: clampPast(addMinutes(now, -200), now),
    }),
    makeAssignedJob({
      key: 'job-25-future-d1-ananya',
      customerName: 'Surya Kiran Apartments',
      siteAddress: '118 Lake Town Block A, Kolkata',
      workDescription: 'Overhead tank float valve replacement and pump starter inspection',
      priority: JobPriority.LOW,
      scheduledStartAt: dayTime(1, 14, 0),
      durationMinutes: 90,
      technician: techAnanya,
      createdAt: clampPast(addMinutes(now, -210), now),
      assignedAt: clampPast(addMinutes(now, -190), now),
    }),
    // Tomorrow unassigned jobs suitable for bulk-dispatch conflict demo
    makeUnassignedJob({
      key: 'job-26-future-d1-unassigned-conflict-probe',
      customerName: 'Bidhan Nagar Civic Center',
      siteAddress: 'FD-102 Salt Lake Sector III, Kolkata',
      workDescription: 'Auditorium ducted split AC thermostat wiring replacement',
      priority: JobPriority.HIGH,
      scheduledStartAt: dayTime(1, 9, 30),
      durationMinutes: 60,
      createdAt: clampPast(addMinutes(now, -150), now),
    }),
    makeUnassignedJob({
      key: 'job-27-future-d1-unassigned-2',
      customerName: 'Chitpur Heritage Printing',
      siteAddress: '61 Rabindra Sarani North, Kolkata',
      workDescription: 'Chiller circulation pump coupling alignment',
      priority: JobPriority.NORMAL,
      scheduledStartAt: dayTime(1, 11, 30),
      durationMinutes: 60,
      createdAt: clampPast(addMinutes(now, -130), now),
    }),
    makeAssignedJob({
      key: 'job-28-future-d2-priya',
      customerName: 'Rajarhat IT Annex',
      siteAddress: 'Action Area II, New Town, Kolkata',
      workDescription: 'Server room CRAC unit quarterly condenser cleaning',
      priority: JobPriority.NORMAL,
      scheduledStartAt: localDateTimeToUtc(dayPlus2Date, timeZone, 10, 0),
      durationMinutes: 90,
      technician: techPriya,
      createdAt: clampPast(addMinutes(now, -120), now),
      assignedAt: clampPast(addMinutes(now, -100), now),
    }),
    makeUnassignedJob({
      key: 'job-29-future-d2-unassigned',
      customerName: 'Alipore Zoological Clinic',
      siteAddress: '3 Belvedere Road, Kolkata',
      workDescription: 'Quarantine ward air handler damper seal replacement',
      priority: JobPriority.URGENT,
      scheduledStartAt: localDateTimeToUtc(dayPlus2Date, timeZone, 14, 0),
      durationMinutes: 60,
      createdAt: clampPast(addMinutes(now, -110), now),
    }),
  );

  // ============================================================================
  // GROUP D: Running-Late, Dismissed & Re-Alerting Jobs (5 jobs: job-30..job-34)
  // ============================================================================
  // job-30: Visible late alert #1 (ON_SITE overdue from Day -1)
  {
    const key = 'job-30-late-visible-onsite';
    const jobId = seedUuid('job', key);
    const scheduledStartAt = dayTime(-1, 13, 0);
    const createdAt = addMinutes(scheduledStartAt, -180);
    const assignedAt = addMinutes(createdAt, 15);
    const enRouteAt = addMinutes(scheduledStartAt, -10);
    const onSiteAt = addMinutes(scheduledStartAt, 15);
    const partAt = addMinutes(onSiteAt, 20);
    const noteAt = addMinutes(onSiteAt, 45);
    const assignmentId = seedUuid('assignment', `${key}:tech-1`);
    const partId = seedUuid('part', `${key}:part-1`);

    jobs.push({
      key,
      id: jobId,
      customerName: 'Kalyani Municipal Water Works',
      siteAddress: 'Pump House 3, Kalyani Main Road',
      workDescription: 'Main booster header flange gasket replacement under shutoff',
      priority: JobPriority.URGENT,
      scheduledStartAt,
      estimatedDurationMinutes: 60,
      status: JobStatus.ON_SITE,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt,
      assignments: [
        {
          id: assignmentId,
          technicianId: techPriya.id,
          technicianName: techPriya.name,
          assignedById: dispatcher.id,
          assignedAt,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [
        {
          id: partId,
          partName: 'EPDM 100mm Flange Gasket',
          quantity: '2.00',
          recordedById: techPriya.id,
          createdAt: partAt,
        },
      ],
      events: [
        {
          id: seedUuid('event', `${key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: 'Kalyani Municipal Water Works',
            siteAddress: 'Pump House 3, Kalyani Main Road',
            priority: JobPriority.URGENT,
            scheduledStartAt: scheduledStartAt.toISOString(),
            estimatedDurationMinutes: 60,
            scheduleVersion: 1,
          },
          createdAt,
        },
        {
          id: seedUuid('event', `${key}:2`),
          eventSequence: 2,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: JobStatus.UNASSIGNED,
          newStatus: JobStatus.ASSIGNED,
          metadata: {
            assignmentId,
            technicianId: techPriya.id,
            technicianName: techPriya.name,
            assignedAt: assignedAt.toISOString(),
            statusChanged: true,
          },
          createdAt: assignedAt,
        },
        {
          id: seedUuid('event', `${key}:3`),
          eventSequence: 3,
          actorId: techPriya.id,
          eventType: JobEventType.STATUS_CHANGED,
          previousStatus: JobStatus.ASSIGNED,
          newStatus: JobStatus.EN_ROUTE,
          metadata: {
            previousStatus: JobStatus.ASSIGNED,
            newStatus: JobStatus.EN_ROUTE,
          },
          createdAt: enRouteAt,
        },
        {
          id: seedUuid('event', `${key}:4`),
          eventSequence: 4,
          actorId: techPriya.id,
          eventType: JobEventType.STATUS_CHANGED,
          previousStatus: JobStatus.EN_ROUTE,
          newStatus: JobStatus.ON_SITE,
          metadata: {
            previousStatus: JobStatus.EN_ROUTE,
            newStatus: JobStatus.ON_SITE,
          },
          createdAt: onSiteAt,
        },
        {
          id: seedUuid('event', `${key}:5`),
          eventSequence: 5,
          actorId: techPriya.id,
          eventType: JobEventType.PART_RECORDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            partUsageId: partId,
            partName: 'EPDM 100mm Flange Gasket',
            quantity: '2.00',
          },
          createdAt: partAt,
        },
        {
          id: seedUuid('event', `${key}:6`),
          eventSequence: 6,
          actorId: techPriya.id,
          eventType: JobEventType.NOTE_ADDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            note: 'Awaiting upstream isolation valve clearance before pressure test.',
          },
          createdAt: noteAt,
        },
      ],
      dismissals: [],
    });
  }

  // job-31: Visible late alert #2 (EN_ROUTE overdue from Day -1)
  {
    const key = 'job-31-late-visible-enroute';
    const jobId = seedUuid('job', key);
    const scheduledStartAt = dayTime(-1, 17, 0);
    const createdAt = addMinutes(scheduledStartAt, -180);
    const assignedAt = addMinutes(createdAt, 20);
    const enRouteAt = addMinutes(scheduledStartAt, 5);
    const noteAt = addMinutes(scheduledStartAt, 30);
    const assignmentId = seedUuid('assignment', `${key}:tech-1`);

    jobs.push({
      key,
      id: jobId,
      customerName: 'Barasat Cold Chain Depot',
      siteAddress: 'NH-12 Milepost 18, North 24 Parganas',
      workDescription: 'Blast freezer defrost timer relay fault diagnosis',
      priority: JobPriority.HIGH,
      scheduledStartAt,
      estimatedDurationMinutes: 60,
      status: JobStatus.EN_ROUTE,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt,
      assignments: [
        {
          id: assignmentId,
          technicianId: techRohan.id,
          technicianName: techRohan.name,
          assignedById: dispatcher.id,
          assignedAt,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [],
      events: [
        {
          id: seedUuid('event', `${key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: 'Barasat Cold Chain Depot',
            siteAddress: 'NH-12 Milepost 18, North 24 Parganas',
            priority: JobPriority.HIGH,
            scheduledStartAt: scheduledStartAt.toISOString(),
            estimatedDurationMinutes: 60,
            scheduleVersion: 1,
          },
          createdAt,
        },
        {
          id: seedUuid('event', `${key}:2`),
          eventSequence: 2,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: JobStatus.UNASSIGNED,
          newStatus: JobStatus.ASSIGNED,
          metadata: {
            assignmentId,
            technicianId: techRohan.id,
            technicianName: techRohan.name,
            assignedAt: assignedAt.toISOString(),
            statusChanged: true,
          },
          createdAt: assignedAt,
        },
        {
          id: seedUuid('event', `${key}:3`),
          eventSequence: 3,
          actorId: techRohan.id,
          eventType: JobEventType.STATUS_CHANGED,
          previousStatus: JobStatus.ASSIGNED,
          newStatus: JobStatus.EN_ROUTE,
          metadata: {
            previousStatus: JobStatus.ASSIGNED,
            newStatus: JobStatus.EN_ROUTE,
          },
          createdAt: enRouteAt,
        },
        {
          id: seedUuid('event', `${key}:4`),
          eventSequence: 4,
          actorId: techRohan.id,
          eventType: JobEventType.NOTE_ADDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            note: 'Delayed on highway detour; carrying spare defrost timer module.',
          },
          createdAt: noteAt,
        },
      ],
      dismissals: [],
    });
  }

  // job-32: Visible late alert #3 — Re-alerting scenario!
  // Dismissed under scheduleVersion 1 (Day -2), then rescheduled to Day -1 (scheduleVersion 2),
  // which has also passed, so it reappears in active late alerts while retaining the v1 dismissal.
  {
    const key = 'job-32-late-realert-v2';
    const jobId = seedUuid('job', key);
    const originalStartAt = dayTime(-2, 10, 0);
    const rescheduledStartAt = dayTime(-1, 18, 30);
    const createdAt = addMinutes(originalStartAt, -180);
    const assignedAt = addMinutes(createdAt, 15);
    const dismissedV1At = addMinutes(originalStartAt, 90);
    const rescheduledAt = addMinutes(dismissedV1At, 45);
    const noteAt = addMinutes(rescheduledAt, 5);
    const assignmentId = seedUuid('assignment', `${key}:tech-1`);

    jobs.push({
      key,
      id: jobId,
      customerName: 'Durgapur Steel Township Club',
      siteAddress: 'Sector 2B Avenue, Durgapur',
      workDescription: 'Banquet hall packaged HVAC compressor overload trip inspection',
      priority: JobPriority.HIGH,
      scheduledStartAt: rescheduledStartAt,
      estimatedDurationMinutes: 60,
      status: JobStatus.ASSIGNED,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 2,
      createdById: dispatcher.id,
      createdAt,
      assignments: [
        {
          id: assignmentId,
          technicianId: techAnanya.id,
          technicianName: techAnanya.name,
          assignedById: dispatcher.id,
          assignedAt,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [],
      events: [
        {
          id: seedUuid('event', `${key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: 'Durgapur Steel Township Club',
            siteAddress: 'Sector 2B Avenue, Durgapur',
            priority: JobPriority.HIGH,
            scheduledStartAt: originalStartAt.toISOString(),
            estimatedDurationMinutes: 60,
            scheduleVersion: 1,
          },
          createdAt,
        },
        {
          id: seedUuid('event', `${key}:2`),
          eventSequence: 2,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: JobStatus.UNASSIGNED,
          newStatus: JobStatus.ASSIGNED,
          metadata: {
            assignmentId,
            technicianId: techAnanya.id,
            technicianName: techAnanya.name,
            assignedAt: assignedAt.toISOString(),
            statusChanged: true,
          },
          createdAt: assignedAt,
        },
        {
          id: seedUuid('event', `${key}:3`),
          eventSequence: 3,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_UPDATED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            changedFields: ['scheduledStartAt'],
            changes: {
              scheduledStartAt: {
                before: originalStartAt.toISOString(),
                after: rescheduledStartAt.toISOString(),
              },
            },
            scheduleChanged: true,
            previousScheduleVersion: 1,
            newScheduleVersion: 2,
          },
          createdAt: rescheduledAt,
        },
        {
          id: seedUuid('event', `${key}:4`),
          eventSequence: 4,
          actorId: dispatcher.id,
          eventType: JobEventType.NOTE_ADDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            note: 'Rescheduled after customer access window moved; alert v1 cleared prior to reschedule.',
          },
          createdAt: noteAt,
        },
      ],
      dismissals: [
        {
          id: seedUuid('dismissal', `${key}:v1`),
          scheduleVersion: 1,
          dismissedById: dispatcher.id,
          dismissedAt: dismissedV1At,
        },
      ],
    });
  }

  // job-33: Visible late alert #4 (UNASSIGNED overdue from Day -1)
  jobs.push(
    makeUnassignedJob({
      key: 'job-33-late-visible-unassigned',
      customerName: 'Siliguri Tea Auction House',
      siteAddress: 'Hill Cart Road, Siliguri',
      workDescription: 'Tasting room dehumidifier drainage pump failure',
      priority: JobPriority.URGENT,
      scheduledStartAt: dayTime(-1, 9, 0),
      durationMinutes: 60,
      createdAt: dayTime(-2, 16, 0),
    }),
  );

  // job-34: Dismissed late alert (suppressed for current scheduleVersion 1)
  {
    const key = 'job-34-late-dismissed-v1';
    const scheduledStartAt = dayTime(-2, 14, 0);
    const base = makeAssignedJob({
      key,
      customerName: 'Howrah Foundry Controls',
      siteAddress: '28 Bellilious Road, Howrah',
      workDescription: 'Control panel enclosure vortex cooler filter replacement',
      priority: JobPriority.NORMAL,
      scheduledStartAt,
      durationMinutes: 60,
      technician: techArjun,
      createdAt: addMinutes(scheduledStartAt, -180),
      assignedAt: addMinutes(scheduledStartAt, -150),
      note: 'Customer requested hold pending plant shutdown; late alert dismissed.',
    });
    base.dismissals.push({
      id: seedUuid('dismissal', `${key}:v1`),
      scheduleVersion: 1,
      dismissedById: dispatcher.id,
      dismissedAt: addMinutes(scheduledStartAt, 90),
    });
    jobs.push(base);
  }

  // ============================================================================
  // GROUP E: Archived Jobs & Reassignment History (3 jobs: job-35..job-37 -> 37 total)
  // ============================================================================
  // job-35: Archived UNASSIGNED job
  {
    const key = 'job-35-archived-unassigned';
    const scheduledStartAt = dayTime(-3, 16, 0);
    const createdAt = addMinutes(scheduledStartAt, -240);
    const archivedAt = addMinutes(scheduledStartAt, 65);
    const base = makeUnassignedJob({
      key,
      customerName: 'Behala Old Clinic (Cancelled)',
      siteAddress: '14 Diamond Harbour Road, Kolkata',
      workDescription: 'Window AC annual preventive maintenance (cancelled by tenant)',
      priority: JobPriority.LOW,
      scheduledStartAt,
      durationMinutes: 60,
      createdAt,
    });
    base.archivedAt = archivedAt;
    base.events.push({
      id: seedUuid('event', `${key}:2`),
      eventSequence: 2,
      actorId: dispatcher.id,
      eventType: JobEventType.JOB_ARCHIVED,
      previousStatus: null,
      newStatus: null,
      metadata: {
        archivedAt: archivedAt.toISOString(),
      },
      createdAt: archivedAt,
    });
    jobs.push(base);
  }

  // job-36: Archived COMPLETED job
  {
    const key = 'job-36-archived-completed';
    const scheduledStartAt = dayTime(-8, 10, 0);
    const completedAt = dayTime(-8, 10, 55);
    const archivedAt = dayTime(-4, 12, 0);
    const base = buildCompletedJobPlan(
      {
        key,
        customerName: 'Gariahat Silk Emporium',
        siteAddress: '51 Rashbehari Crossing, Kolkata',
        workDescription: 'Display lighting transformer & HVAC thermostat check',
        priority: JobPriority.NORMAL,
        scheduledStartAt,
        durationMinutes: 60,
        completedAt,
        completionNote: 'Replaced programmable thermostat and verified cooling setpoint.',
        technicians: [techRohan],
        parts: [{ partName: 'Digital Room Thermostat 24V', quantity: '1.00' }],
      },
      dispatcher,
      now,
    );
    base.archivedAt = archivedAt;
    base.events.push({
      id: seedUuid('event', `${key}:completed-archive`),
      eventSequence: base.events.length + 1,
      actorId: dispatcher.id,
      eventType: JobEventType.JOB_ARCHIVED,
      previousStatus: null,
      newStatus: null,
      metadata: {
        archivedAt: archivedAt.toISOString(),
      },
      createdAt: archivedAt,
    });
    jobs.push(base);
  }

  // job-37: Active ASSIGNED job on Day +2 demonstrating atomic reassignment + edit + note
  {
    const key = 'job-37-reassigned-future';
    const jobId = seedUuid('job', key);
    const scheduledStartAt = localDateTimeToUtc(dayPlus2Date, timeZone, 10, 0);
    const createdAt = clampPast(addMinutes(now, -400), now);
    const firstAssignedAt = clampPast(addMinutes(createdAt, 20), now);
    const reassignedAt = clampPast(addMinutes(firstAssignedAt, 45), now);
    const updatedAt = clampPast(addMinutes(reassignedAt, 15), now);
    const noteAt = clampPast(addMinutes(updatedAt, 10), now);

    const oldAssignmentId = seedUuid('assignment', `${key}:tech-old`);
    const newAssignmentId = seedUuid('assignment', `${key}:tech-new`);

    jobs.push({
      key,
      id: jobId,
      customerName: 'Serampore Heritage Library',
      siteAddress: '9 William Carey Sarani, Serampore',
      workDescription: 'Rare-books archive dehumidifier compressor vibration isolation',
      priority: JobPriority.HIGH,
      scheduledStartAt,
      estimatedDurationMinutes: 90,
      status: JobStatus.ASSIGNED,
      completionNote: null,
      completedAt: null,
      archivedAt: null,
      scheduleVersion: 1,
      createdById: dispatcher.id,
      createdAt,
      assignments: [
        {
          id: oldAssignmentId,
          technicianId: techRohan.id,
          technicianName: techRohan.name,
          assignedById: dispatcher.id,
          assignedAt: firstAssignedAt,
          unassignedById: dispatcher.id,
          unassignedAt: reassignedAt,
        },
        {
          id: newAssignmentId,
          technicianId: techArjun.id,
          technicianName: techArjun.name,
          assignedById: dispatcher.id,
          assignedAt: reassignedAt,
          unassignedById: null,
          unassignedAt: null,
        },
      ],
      partUsages: [],
      events: [
        {
          id: seedUuid('event', `${key}:1`),
          eventSequence: 1,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_CREATED,
          previousStatus: null,
          newStatus: JobStatus.UNASSIGNED,
          metadata: {
            customerName: 'Serampore Heritage Library',
            siteAddress: '9 William Carey Sarani, Serampore',
            priority: JobPriority.NORMAL,
            scheduledStartAt: scheduledStartAt.toISOString(),
            estimatedDurationMinutes: 90,
            scheduleVersion: 1,
          },
          createdAt,
        },
        {
          id: seedUuid('event', `${key}:2`),
          eventSequence: 2,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: JobStatus.UNASSIGNED,
          newStatus: JobStatus.ASSIGNED,
          metadata: {
            assignmentId: oldAssignmentId,
            technicianId: techRohan.id,
            technicianName: techRohan.name,
            assignedAt: firstAssignedAt.toISOString(),
            statusChanged: true,
          },
          createdAt: firstAssignedAt,
        },
        {
          id: seedUuid('event', `${key}:3`),
          eventSequence: 3,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_UNASSIGNED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            assignmentId: oldAssignmentId,
            technicianId: techRohan.id,
            technicianName: techRohan.name,
            unassignedAt: reassignedAt.toISOString(),
            reassignedToAssignmentId: newAssignmentId,
            reassignedToTechnicianId: techArjun.id,
            reassignedToTechnicianName: techArjun.name,
            reason: 'reassignment',
          },
          createdAt: reassignedAt,
        },
        {
          id: seedUuid('event', `${key}:4`),
          eventSequence: 4,
          actorId: dispatcher.id,
          eventType: JobEventType.TECHNICIAN_ASSIGNED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            assignmentId: newAssignmentId,
            technicianId: techArjun.id,
            technicianName: techArjun.name,
            assignedAt: reassignedAt.toISOString(),
            reassignedFromAssignmentId: oldAssignmentId,
            reassignedFromTechnicianId: techRohan.id,
            reassignedFromTechnicianName: techRohan.name,
            reason: 'reassignment',
          },
          createdAt: reassignedAt,
        },
        {
          id: seedUuid('event', `${key}:5`),
          eventSequence: 5,
          actorId: dispatcher.id,
          eventType: JobEventType.JOB_UPDATED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            changedFields: ['priority'],
            changes: {
              priority: {
                before: JobPriority.NORMAL,
                after: JobPriority.HIGH,
              },
            },
            scheduleChanged: false,
            previousScheduleVersion: 1,
            newScheduleVersion: 1,
          },
          createdAt: updatedAt,
        },
        {
          id: seedUuid('event', `${key}:6`),
          eventSequence: 6,
          actorId: dispatcher.id,
          eventType: JobEventType.NOTE_ADDED,
          previousStatus: null,
          newStatus: null,
          metadata: {
            note: 'Reassigned to Arjun Nair for precision humidity sensor calibration.',
          },
          createdAt: noteAt,
        },
      ],
      dismissals: [],
    });
  }

  const plan: SeedDatasetPlan = {
    timezone: timeZone,
    generatedAt: now,
    todayDate,
    jobs,
  };

  assertSeedDatasetIntegrity(plan);
  return plan;
}

export function assertSeedDatasetIntegrity(plan: SeedDatasetPlan): void {
  const seenJobIds = new Set<string>();
  const seenAssignmentIds = new Set<string>();
  const seenPartIds = new Set<string>();
  const seenEventIds = new Set<string>();
  const seenDismissalIds = new Set<string>();

  const activeWindowsByTech = new Map<
    string,
    Array<{ jobKey: string; start: Date; end: Date }>
  >();

  for (const job of plan.jobs) {
    if (seenJobIds.has(job.id)) {
      throw new Error(`Duplicate seeded job ID detected for ${job.key}`);
    }
    seenJobIds.add(job.id);

    if (job.estimatedDurationMinutes <= 0) {
      throw new Error(`Job ${job.key} must have positive duration`);
    }

    const activeAssignments = job.assignments.filter(
      (assignment) => assignment.unassignedAt === null,
    );

    if (job.status === JobStatus.UNASSIGNED && activeAssignments.length > 0) {
      throw new Error(
        `UNASSIGNED job ${job.key} must not have active technician assignments`,
      );
    }

    if (
      (job.status === JobStatus.ASSIGNED ||
        job.status === JobStatus.EN_ROUTE ||
        job.status === JobStatus.ON_SITE) &&
      activeAssignments.length === 0
    ) {
      throw new Error(
        `Active job ${job.key} (${job.status}) must have at least one active assignment`,
      );
    }

    if (job.status === JobStatus.COMPLETED) {
      if (!job.completionNote?.trim() || !job.completedAt) {
        throw new Error(
          `Completed job ${job.key} must have completionNote and completedAt`,
        );
      }
      if (job.partUsages.length < 1) {
        throw new Error(
          `Completed job ${job.key} must have at least one persisted part`,
        );
      }
    } else if (job.completionNote !== null || job.completedAt !== null) {
      throw new Error(
        `Non-completed job ${job.key} must have null completionNote and completedAt`,
      );
    }

    const seenActiveTechOnJob = new Set<string>();
    for (const assignment of job.assignments) {
      if (seenAssignmentIds.has(assignment.id)) {
        throw new Error(`Duplicate assignment ID on ${job.key}`);
      }
      seenAssignmentIds.add(assignment.id);

      if (
        (assignment.unassignedAt === null) !==
        (assignment.unassignedById === null)
      ) {
        throw new Error(
          `Assignment ${assignment.id} on ${job.key} has mismatched unassignment fields`,
        );
      }
      if (
        assignment.unassignedAt &&
        assignment.unassignedAt.getTime() < assignment.assignedAt.getTime()
      ) {
        throw new Error(
          `Assignment ${assignment.id} on ${job.key} has unassignedAt < assignedAt`,
        );
      }

      if (assignment.unassignedAt === null) {
        if (seenActiveTechOnJob.has(assignment.technicianId)) {
          throw new Error(
            `Duplicate active technician ${assignment.technicianId} on ${job.key}`,
          );
        }
        seenActiveTechOnJob.add(assignment.technicianId);

        if (job.archivedAt === null && job.status !== JobStatus.COMPLETED) {
          const end = computeWindowEnd(
            job.scheduledStartAt,
            job.estimatedDurationMinutes,
          );
          const list = activeWindowsByTech.get(assignment.technicianId) ?? [];
          for (const existing of list) {
            if (
              doHalfOpenWindowsOverlap(
                existing.start,
                existing.end,
                job.scheduledStartAt,
                end,
              )
            ) {
              throw new Error(
                `Overlapping active schedule for technician ${assignment.technicianId} between ${existing.jobKey} and ${job.key}`,
              );
            }
          }
          list.push({ jobKey: job.key, start: job.scheduledStartAt, end });
          activeWindowsByTech.set(assignment.technicianId, list);
        }
      }
    }

    for (const part of job.partUsages) {
      if (seenPartIds.has(part.id)) {
        throw new Error(`Duplicate part ID on ${job.key}`);
      }
      seenPartIds.add(part.id);
      if (Number(part.quantity) <= 0) {
        throw new Error(`Part ${part.id} on ${job.key} must have positive qty`);
      }
    }

    if (job.events.length === 0) {
      throw new Error(`Job ${job.key} must have at least one timeline event`);
    }
    job.events.forEach((event, index) => {
      if (seenEventIds.has(event.id)) {
        throw new Error(`Duplicate event ID on ${job.key}`);
      }
      seenEventIds.add(event.id);
      const expectedSeq = index + 1;
      if (event.eventSequence !== expectedSeq) {
        throw new Error(
          `Event sequence mismatch on ${job.key}: expected ${expectedSeq}, got ${event.eventSequence}`,
        );
      }
      const sanitized = sanitizeEventMetadata(
        event.eventType,
        event.metadata as Prisma.JsonValue,
      );
      if (JSON.stringify(sanitized) !== JSON.stringify(event.metadata)) {
        throw new Error(
          `Metadata on ${job.key} event #${expectedSeq} (${event.eventType}) does not match sanitizeEventMetadata allowlist`,
        );
      }
    });

    for (const dismissal of job.dismissals) {
      if (seenDismissalIds.has(dismissal.id)) {
        throw new Error(`Duplicate dismissal ID on ${job.key}`);
      }
      seenDismissalIds.add(dismissal.id);
      if (dismissal.scheduleVersion < 1) {
        throw new Error(`Dismissal version must be >= 1 on ${job.key}`);
      }
    }
  }
}
