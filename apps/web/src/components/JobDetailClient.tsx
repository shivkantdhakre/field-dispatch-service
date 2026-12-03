'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArrowLeft,
  CalendarClock,
  Clock,
  MapPin,
  Users,
} from 'lucide-react';
import { AssignmentModal } from '@/components/AssignmentModal';
import {
  PriorityBadge,
  StatusBadge,
  shortJobRef,
} from '@/components/JobBadges';
import { JobDetailActions } from '@/components/JobDetailActions';
import { JobLifecyclePanel } from '@/components/JobLifecyclePanel';
import { JobNotesPanel } from '@/components/JobNotesPanel';
import { JobPartsPanel } from '@/components/JobPartsPanel';
import { JobTimelinePanel } from '@/components/JobTimelinePanel';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { formatDateTimeInBusinessTz, formatScheduledWindow } from '@/lib/datetime';
import { getUserInitials } from '@/lib/format';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import type { JobRecord, UserRole } from '@/lib/types';

export function JobDetailClient({
  initialJob,
  role,
  currentUserId,
  businessTimezone,
}: {
  initialJob: JobRecord;
  role: UserRole;
  currentUserId: string;
  businessTimezone: string;
}) {
  const router = useRouter();
  const [job, setJob] = useState<JobRecord>(initialJob);
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [timelineRefreshSignal, setTimelineRefreshSignal] = useState(0);
  const [partsRefreshTrigger, setPartsRefreshTrigger] = useState(0);
  const [notesRefreshTrigger, setNotesRefreshTrigger] = useState(0);
  const [partsCount, setPartsCount] = useState(0);

  const isDispatcher = role === 'DISPATCHER';
  const isTechnician = role === 'TECHNICIAN';
  const isArchived = job.archivedAt !== null;
  const isCompleted = job.status === 'COMPLETED';
  const canManageAssignments = isDispatcher && !isArchived && !isCompleted;
  const isAssignedTech =
    isTechnician && job.assignedTechnicians.some((t) => t.id === currentUserId);
  const canRecordParts = isAssignedTech && !isArchived && !isCompleted;
  const canAddNotes = !isArchived && (isDispatcher || isAssignedTech);

  const triggerTimelineRefresh = () => {
    setTimelineRefreshSignal((prev) => prev + 1);
  };

  const handleJobUpdated = (updatedJob: JobRecord) => {
    setJob(updatedJob);
    triggerTimelineRefresh();
    router.refresh();
  };

  const handleRefreshJob = async () => {
    const response = await fetch(`/api/jobs/${job.id}`, { cache: 'no-store' });
    if (response.ok) {
      const latest = (await response.json()) as JobRecord;
      setJob(latest);
      triggerTimelineRefresh();
      setPartsRefreshTrigger((prev) => prev + 1);
      setNotesRefreshTrigger((prev) => prev + 1);
      router.refresh();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <div className="fsd-surface p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                title={job.id}
                className="font-mono rounded-lg border border-[#DCE6F5] bg-[#F5F8FD] px-2 py-0.5 text-xs font-semibold text-[#334155]"
              >
                {shortJobRef(job.id)}
              </span>
              <PriorityBadge priority={job.priority} />
              <StatusBadge status={job.status} />
              <span className="font-mono rounded-lg border border-[#DCE6F5] bg-white px-2 py-0.5 text-xs font-medium text-[#64748B]">
                v{job.scheduleVersion}
              </span>
              {isArchived ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FEF9C3] px-2 py-0.5 text-xs font-semibold text-[#854D0E]">
                  <Archive className="h-3 w-3" aria-hidden="true" />
                  Archived
                </span>
              ) : null}
            </div>

            <h1 className="font-display text-2xl font-extrabold tracking-tight text-balance text-[#0B1D3A] sm:text-3xl">
              {job.customerName}
            </h1>

            <p className="flex items-start gap-1.5 text-sm text-[#475569]">
              <MapPin
                className="mt-0.5 h-4 w-4 shrink-0 text-[#64748B]"
                aria-hidden="true"
              />
              <span>{job.siteAddress}</span>
            </p>
          </div>

          <JobDetailActions
            job={job}
            role={role}
            onJobUpdated={handleJobUpdated}
          />
        </div>
      </div>

      {/* Full-Width Lifecycle Stepper */}
      <JobLifecyclePanel
        job={job}
        businessTimezone={businessTimezone}
        currentUserId={currentUserId}
        isTechnician={isTechnician}
        partsCount={partsCount}
        onJobUpdated={handleJobUpdated}
        onRefreshJob={handleRefreshJob}
        onLifecycleSuccess={triggerTimelineRefresh}
      />

      {/* Primary Two-Column Operational Split */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          <section
            aria-labelledby="work-details-heading"
            className="fsd-surface p-5 sm:p-6"
          >
            <h2
              id="work-details-heading"
              className="font-display text-lg font-extrabold text-[#0B1D3A]"
            >
              Work Details
            </h2>
            <p className="overflow-wrap-anywhere mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-[#334155]">
              {job.description}
            </p>

            <dl className="mt-5 grid gap-4 border-t border-[#E8EFFA] pt-4 sm:grid-cols-2">
              <div>
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
                  <CalendarClock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                  <span>Scheduled Window ({businessTimezone})</span>
                </dt>
                <dd className="tabular-nums mt-1 text-sm font-semibold text-[#0B1D3A]">
                  {formatScheduledWindow(
                    job.scheduledStartAt,
                    job.estimatedDurationMinutes,
                    businessTimezone,
                  )}
                </dd>
              </div>
              <div>
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-[#64748B]">
                  <Clock className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                  <span>Estimated Duration</span>
                </dt>
                <dd className="tabular-nums mt-1 text-sm font-semibold text-[#0B1D3A]">
                  {job.estimatedDurationMinutes} minutes
                </dd>
              </div>
            </dl>
          </section>

          <JobPartsPanel
            jobId={job.id}
            businessTimezone={businessTimezone}
            canRecordParts={canRecordParts}
            refreshTrigger={partsRefreshTrigger}
            onPartRecorded={triggerTimelineRefresh}
            onTotalChange={setPartsCount}
          />

          <JobNotesPanel
            jobId={job.id}
            businessTimezone={businessTimezone}
            canAddNotes={canAddNotes}
            refreshTrigger={notesRefreshTrigger}
            onNoteAdded={triggerTimelineRefresh}
          />
        </div>

        <div className="space-y-6 xl:col-span-5">
          <section
            aria-labelledby="assignments-meta-heading"
            className="fsd-surface p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users
                  className="h-4 w-4 text-[#1D4ED8]"
                  aria-hidden="true"
                />
                <h2
                  id="assignments-meta-heading"
                  className="font-display text-lg font-extrabold text-[#0B1D3A]"
                >
                  Assigned Technicians ({job.assignedTechnicians.length})
                </h2>
              </div>

              {canManageAssignments ? (
                <Button
                  variant="subtle"
                  size="xs"
                  onClick={() => setShowAssignmentModal(true)}
                >
                  Manage
                </Button>
              ) : null}
            </div>

            <div className="mt-3.5">
              {job.assignedTechnicians.length === 0 ? (
                <p className="rounded-xl bg-[#F5F8FD] px-4 py-3 text-xs font-medium text-[#64748B]">
                  No technicians currently assigned.
                </p>
              ) : (
                <ul className="divide-y divide-[#E8EFFA]">
                  {job.assignedTechnicians.map((tech) => {
                    const isSelf = tech.id === currentUserId;
                    const visual = getTechnicianProfileVisual(tech.name);
                    return (
                      <li
                        key={tech.assignmentId || tech.id}
                        className="flex items-center justify-between gap-2 py-2.5 text-sm first:pt-1 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar className="h-8 w-8 shrink-0">
                            {visual ? (
                              <AvatarImage
                                src={visual.avatarUrl}
                                alt={tech.name}
                              />
                            ) : null}
                            <AvatarFallback className="text-[11px]">
                              {getUserInitials(tech.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="overflow-wrap-anywhere font-semibold text-[#0B1D3A]">
                                {tech.name}
                              </span>
                              {isSelf ? <Badge variant="sky">You</Badge> : null}
                            </div>
                            {tech.assignedAt ? (
                              <p className="tabular-nums mt-0.5 text-xs text-[#64748B]">
                                Assigned{' '}
                                {formatDateTimeInBusinessTz(
                                  tech.assignedAt,
                                  businessTimezone,
                                )}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <dl className="mt-5 space-y-2 border-t border-[#E8EFFA] pt-4 text-xs text-[#475569]">
              <div className="flex justify-between gap-2">
                <dt>Created by</dt>
                <dd className="font-semibold text-[#0B1D3A]">
                  {job.createdBy.name}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Schedule version</dt>
                <dd className="font-mono font-semibold text-[#0B1D3A]">
                  v{job.scheduleVersion}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Created</dt>
                <dd className="tabular-nums text-[#0B1D3A]">
                  {formatDateTimeInBusinessTz(job.createdAt, businessTimezone)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>Updated</dt>
                <dd className="tabular-nums text-[#0B1D3A]">
                  {formatDateTimeInBusinessTz(job.updatedAt, businessTimezone)}
                </dd>
              </div>
              {job.archivedAt ? (
                <div className="flex justify-between gap-2">
                  <dt>Archived</dt>
                  <dd className="tabular-nums text-[#0B1D3A]">
                    {formatDateTimeInBusinessTz(job.archivedAt, businessTimezone)}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          <JobTimelinePanel
            jobId={job.id}
            businessTimezone={businessTimezone}
            refreshSignal={timelineRefreshSignal}
          />
        </div>
      </div>

      <div>
        <Link
          href={isDispatcher ? '/jobs' : '/my-jobs'}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D4ED8] hover:text-[#1E40AF] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{isDispatcher ? 'Back to jobs' : 'Back to My Jobs'}</span>
        </Link>
      </div>

      {showAssignmentModal && canManageAssignments ? (
        <AssignmentModal
          job={job}
          businessTimezone={businessTimezone}
          onClose={() => setShowAssignmentModal(false)}
          onJobUpdated={handleJobUpdated}
        />
      ) : null}
    </div>
  );
}
