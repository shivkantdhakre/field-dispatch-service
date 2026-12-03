'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Info, Save } from 'lucide-react';
import { toast } from 'sonner';
import {
  ConflictAlert,
  extractConflictDetails,
} from '@/components/ConflictAlert';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import {
  buildIsoDateTimeInBusinessTz,
  extractDateAndTimeInBusinessTz,
} from '@/lib/datetime';
import type {
  JobPriority,
  JobRecord,
  ScheduleConflictDetail,
} from '@/lib/types';

export function JobForm({
  mode,
  businessTimezone,
  initialJob,
  defaultDate,
  defaultTime,
}: {
  mode: 'create' | 'edit';
  businessTimezone: string;
  initialJob?: JobRecord;
  defaultDate?: string;
  defaultTime?: string;
}) {
  const router = useRouter();
  const initialSchedule = initialJob
    ? extractDateAndTimeInBusinessTz(
        initialJob.scheduledStartAt,
        businessTimezone,
      )
    : {
        date: defaultDate ?? '',
        time: defaultTime ?? '09:00',
      };

  const [customerName, setCustomerName] = useState(
    initialJob?.customerName ?? '',
  );
  const [siteAddress, setSiteAddress] = useState(
    initialJob?.siteAddress ?? '',
  );
  const [workDescription, setWorkDescription] = useState(
    initialJob?.description ?? '',
  );
  const [priority, setPriority] = useState<JobPriority>(
    initialJob?.priority ?? 'NORMAL',
  );
  const [scheduledDate, setScheduledDate] = useState(initialSchedule.date);
  const [startTime, setStartTime] = useState(initialSchedule.time);
  const [estimatedDurationMinutes, setEstimatedDurationMinutes] = useState(
    String(initialJob?.estimatedDurationMinutes ?? 60),
  );
  const [errorData, setErrorData] = useState<{
    message: string;
    conflicts: ScheduleConflictDetail[];
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isCompletedEdit =
    mode === 'edit' && initialJob?.status === 'COMPLETED';

  const isDirty =
    mode === 'create'
      ? Boolean(
          customerName.trim() ||
            siteAddress.trim() ||
            workDescription.trim() ||
            scheduledDate,
        )
      : customerName !== (initialJob?.customerName ?? '') ||
        siteAddress !== (initialJob?.siteAddress ?? '') ||
        workDescription !== (initialJob?.description ?? '') ||
        priority !== (initialJob?.priority ?? 'NORMAL') ||
        scheduledDate !== initialSchedule.date ||
        startTime !== initialSchedule.time ||
        estimatedDurationMinutes !==
          String(initialJob?.estimatedDurationMinutes ?? 60);

  useEffect(() => {
    if (!isDirty || isSubmitting) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [isDirty, isSubmitting]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setErrorData(null);

    const setValidationError = (message: string) =>
      setErrorData({ message, conflicts: [] });

    const trimmedCustomer = customerName.trim();
    const trimmedAddress = siteAddress.trim();
    const trimmedDescription = workDescription.trim();

    if (!trimmedCustomer || !trimmedAddress || !trimmedDescription) {
      setValidationError(
        'Customer name, site address, and work description are required.',
      );
      return;
    }

    let scheduledStartAtIso: string | undefined;
    let durationNum: number | undefined;

    if (!isCompletedEdit) {
      if (!scheduledDate || !startTime) {
        setValidationError('Scheduled date and start time are required.');
        return;
      }

      try {
        scheduledStartAtIso = buildIsoDateTimeInBusinessTz(
          scheduledDate,
          startTime,
          businessTimezone,
        );
      } catch (err) {
        setValidationError(
          err instanceof Error
            ? err.message
            : 'Invalid scheduled date or time.',
        );
        return;
      }

      durationNum = Number(estimatedDurationMinutes.trim());
      if (
        !estimatedDurationMinutes.trim() ||
        !Number.isInteger(durationNum) ||
        durationNum < 1 ||
        durationNum > 1440
      ) {
        setValidationError(
          'Estimated duration must be a whole integer between 1 and 1440 minutes.',
        );
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const endpoint =
        mode === 'create' ? '/api/jobs' : `/api/jobs/${initialJob?.id}`;
      const method = mode === 'create' ? 'POST' : 'PATCH';

      const payloadBody = isCompletedEdit
        ? {
            customerName: trimmedCustomer,
            siteAddress: trimmedAddress,
            description: trimmedDescription,
            priority,
            expectedUpdatedAt: initialJob?.updatedAt,
          }
        : {
            customerName: trimmedCustomer,
            siteAddress: trimmedAddress,
            description: trimmedDescription,
            priority,
            scheduledStartAt: scheduledStartAtIso,
            estimatedDurationMinutes: durationNum,
            ...(mode === 'edit' && initialJob
              ? { expectedUpdatedAt: initialJob.updatedAt }
              : {}),
          };

      const response = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      });

      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        const parsed = extractConflictDetails(payload);
        setErrorData({
          message:
            parsed.message ||
            (mode === 'create'
              ? 'Unable to create service job.'
              : 'Unable to update service job.'),
          conflicts: parsed.conflicts,
        });
        return;
      }

      const saved = payload as JobRecord;
      notifyLateAlertsChanged();
      toast.success(
        mode === 'create' ? 'Service job created.' : 'Service job updated.',
      );
      router.push(`/jobs/${saved.id}`);
      router.refresh();
    } catch {
      setErrorData({
        message: 'Network error while saving service job.',
        conflicts: [],
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="fsd-surface space-y-6 p-6 sm:p-7">
      {isCompletedEdit ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-sm text-[#1E40AF]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            This job is completed. Schedule window and duration are locked,
            while descriptive customer, address, work notes, and priority
            fields can still be corrected.
          </span>
        </div>
      ) : null}

      {errorData ? (
        <ConflictAlert
          title={
            errorData.conflicts.length > 0
              ? 'Scheduling Conflict'
              : mode === 'create'
                ? 'Unable to Create Job'
                : 'Unable to Update Job'
          }
          errorData={errorData}
          businessTimezone={businessTimezone}
        />
      ) : null}

      <div className="space-y-4">
        <h2 className="text-sm font-bold text-[#0B1D3A]">
          Customer & Job Scope
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="customer-name"
              className="block text-xs font-semibold text-[#334155]"
            >
              Customer name
            </label>
            <Input
              id="customer-name"
              name="customerName"
              type="text"
              required
              maxLength={200}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Sharma HVAC Clinic…"
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="priority"
              className="block text-xs font-semibold text-[#334155]"
            >
              Priority
            </label>
            <Select
              id="priority"
              name="priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as JobPriority)}
              wrapperClassName="mt-1.5"
            >
              <option value="LOW">LOW</option>
              <option value="NORMAL">NORMAL</option>
              <option value="HIGH">HIGH</option>
              <option value="URGENT">URGENT</option>
            </Select>
          </div>
        </div>

        <div>
          <label
            htmlFor="site-address"
            className="block text-xs font-semibold text-[#334155]"
          >
            Site address
          </label>
          <Input
            id="site-address"
            name="siteAddress"
            type="text"
            required
            maxLength={500}
            value={siteAddress}
            onChange={(e) => setSiteAddress(e.target.value)}
            placeholder="Street, suite/floor, city…"
            className="mt-1.5"
          />
        </div>

        <div>
          <label
            htmlFor="work-description"
            className="block text-xs font-semibold text-[#334155]"
          >
            Work description
          </label>
          <Textarea
            id="work-description"
            name="workDescription"
            required
            rows={4}
            maxLength={4000}
            value={workDescription}
            onChange={(e) => setWorkDescription(e.target.value)}
            placeholder="Describe issue symptoms, equipment, or required servicing…"
            className="mt-1.5"
          />
        </div>
      </div>

      <div className="space-y-4 border-t border-[#DCE6F5] pt-5">
        <h2 className="text-sm font-bold text-[#0B1D3A]">Schedule Window</h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="scheduled-date"
              className="block text-xs font-semibold text-[#334155]"
            >
              Scheduled date
            </label>
            <Input
              id="scheduled-date"
              name="scheduledDate"
              type="date"
              required={!isCompletedEdit}
              disabled={isCompletedEdit}
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="start-time"
              className="block text-xs font-semibold text-[#334155]"
            >
              Start time ({businessTimezone})
            </label>
            <Input
              id="start-time"
              name="startTime"
              type="time"
              required={!isCompletedEdit}
              disabled={isCompletedEdit}
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="estimated-duration"
              className="block text-xs font-semibold text-[#334155]"
            >
              Estimated duration (minutes)
            </label>
            <Input
              id="estimated-duration"
              name="estimatedDurationMinutes"
              type="number"
              min={1}
              max={1440}
              step={1}
              required={!isCompletedEdit}
              disabled={isCompletedEdit}
              value={estimatedDurationMinutes}
              onChange={(e) => setEstimatedDurationMinutes(e.target.value)}
              className="mt-1.5 tabular-nums font-mono"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2.5 border-t border-[#E8EFFA] pt-5">
        <Button
          asChild
          variant="outline"
          size="md"
          className={
            isSubmitting ? 'pointer-events-none opacity-50' : undefined
          }
        >
          <Link
            href={
              mode === 'edit' && initialJob ? `/jobs/${initialJob.id}` : '/jobs'
            }
          >
            Cancel
          </Link>
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={isSubmitting}
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          <span>
            {isSubmitting
              ? mode === 'create'
                ? 'Creating…'
                : 'Saving…'
              : mode === 'create'
                ? 'Create Job'
                : 'Save Changes'}
          </span>
        </Button>
      </div>
    </form>
  );
}
