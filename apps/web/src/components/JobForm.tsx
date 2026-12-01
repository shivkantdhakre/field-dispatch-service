'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import {
  buildIsoDateTimeInBusinessTz,
  extractDateAndTimeInBusinessTz,
} from '@/lib/datetime';
import type { ApiErrorBody, JobPriority, JobRecord } from '@/lib/types';
import { ConflictAlert } from './ConflictAlert';

interface JobFormProps {
  mode: 'create' | 'edit';
  businessTimezone: string;
  initialJob?: JobRecord;
}

const PRIORITIES: JobPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

export function JobForm({
  mode,
  businessTimezone,
  initialJob,
}: JobFormProps) {
  const router = useRouter();

  const initialDateTime = initialJob
    ? extractDateAndTimeInBusinessTz(
        initialJob.scheduledStartAt,
        businessTimezone,
      )
    : { date: '', time: '09:00' };

  const [customerName, setCustomerName] = useState(
    initialJob?.customerName ?? '',
  );
  const [siteAddress, setSiteAddress] = useState(
    initialJob?.siteAddress ?? '',
  );
  const [description, setDescription] = useState(
    initialJob?.description ?? '',
  );
  const [priority, setPriority] = useState<JobPriority>(
    initialJob?.priority ?? 'NORMAL',
  );
  const [scheduledDate, setScheduledDate] = useState(initialDateTime.date);
  const [startTime, setStartTime] = useState(initialDateTime.time);
  const [estimatedDurationMinutes, setEstimatedDurationMinutes] = useState(
    initialJob ? String(initialJob.estimatedDurationMinutes) : '60',
  );

  const isCompletedEdit =
    mode === 'edit' && initialJob?.status === 'COMPLETED';

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<ApiErrorBody | string | null>(
    null,
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorState(null);

    if (!customerName.trim()) {
      setErrorState('Customer name is required.');
      return;
    }
    if (!siteAddress.trim()) {
      setErrorState('Site address is required.');
      return;
    }
    if (!description.trim()) {
      setErrorState('Work description is required.');
      return;
    }
    if (!isCompletedEdit && (!scheduledDate || !startTime)) {
      setErrorState('Scheduled date and start time are required.');
      return;
    }

    const duration = Number(estimatedDurationMinutes);
    if (
      !isCompletedEdit &&
      (!Number.isInteger(duration) || duration < 1 || duration > 1440)
    ) {
      setErrorState(
        'Estimated duration must be a whole number between 1 and 1440 minutes.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint =
        mode === 'create' ? '/api/jobs' : `/api/jobs/${initialJob?.id}`;
      const method = mode === 'create' ? 'POST' : 'PATCH';

      const payload: Record<string, unknown> = {
        customerName: customerName.trim(),
        siteAddress: siteAddress.trim(),
        description: description.trim(),
        priority,
      };

      if (!isCompletedEdit) {
        payload.scheduledStartAt = buildIsoDateTimeInBusinessTz(
          scheduledDate,
          startTime,
          businessTimezone,
        );
        payload.estimatedDurationMinutes = duration;
      }

      if (mode === 'edit' && initialJob?.updatedAt) {
        payload.expectedUpdatedAt = initialJob.updatedAt;
      }

      const response = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        if (body && (body.conflicts?.length || body.conflict)) {
          setErrorState(body);
          return;
        }
        const msg = Array.isArray(body?.message)
          ? body.message.join(', ')
          : body?.message;
        setErrorState(msg || 'Unable to save job.');
        return;
      }

      const saved = (await response.json()) as JobRecord;
      notifyLateAlertsChanged();
      router.push(`/jobs/${saved.id}`);
      router.refresh();
    } catch {
      setErrorState('Network error while saving job.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      noValidate
    >
      {errorState ? (
        <ConflictAlert
          error={errorState}
          businessTimezone={businessTimezone}
        />
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="customerName"
            className="block text-sm font-medium text-slate-700"
          >
            Customer name
          </label>
          <input
            id="customerName"
            name="customerName"
            type="text"
            required
            maxLength={200}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            disabled={isSubmitting}
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
          />
        </div>

        <div>
          <label
            htmlFor="priority"
            className="block text-sm font-medium text-slate-700"
          >
            Priority
          </label>
          <select
            id="priority"
            name="priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as JobPriority)}
            disabled={isSubmitting}
            className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
          >
            {PRIORITIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label
          htmlFor="siteAddress"
          className="block text-sm font-medium text-slate-700"
        >
          Site address
        </label>
        <input
          id="siteAddress"
          name="siteAddress"
          type="text"
          required
          maxLength={500}
          value={siteAddress}
          onChange={(e) => setSiteAddress(e.target.value)}
          disabled={isSubmitting}
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
        />
      </div>

      <div>
        <label
          htmlFor="description"
          className="block text-sm font-medium text-slate-700"
        >
          Work description
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          required
          maxLength={4000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={isSubmitting}
          className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-3">
        <div>
          <label
            htmlFor="scheduledDate"
            className="block text-sm font-medium text-slate-700"
          >
            Scheduled date
          </label>
          <input
            id="scheduledDate"
            name="scheduledDate"
            type="date"
            required
            value={scheduledDate}
            onChange={(e) => setScheduledDate(e.target.value)}
            disabled={isSubmitting || isCompletedEdit}
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20 disabled:bg-slate-100 disabled:text-slate-500"
          />
        </div>

        <div>
          <label
            htmlFor="startTime"
            className="block text-sm font-medium text-slate-700"
          >
            Start time ({businessTimezone})
          </label>
          <input
            id="startTime"
            name="startTime"
            type="time"
            required
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            disabled={isSubmitting || isCompletedEdit}
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20 disabled:bg-slate-100 disabled:text-slate-500"
          />
        </div>

        <div>
          <label
            htmlFor="estimatedDurationMinutes"
            className="block text-sm font-medium text-slate-700"
          >
            Estimated duration (minutes)
          </label>
          <input
            id="estimatedDurationMinutes"
            name="estimatedDurationMinutes"
            type="number"
            min={1}
            max={1440}
            required
            value={estimatedDurationMinutes}
            onChange={(e) => setEstimatedDurationMinutes(e.target.value)}
            disabled={isSubmitting || isCompletedEdit}
            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20 disabled:bg-slate-100 disabled:text-slate-500"
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
        <Link
          href={mode === 'edit' && initialJob ? `/jobs/${initialJob.id}` : '/jobs'}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting
            ? 'Saving...'
            : mode === 'create'
              ? 'Create Job'
              : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}
