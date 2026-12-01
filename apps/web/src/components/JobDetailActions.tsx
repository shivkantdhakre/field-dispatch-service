'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import type { JobRecord, UserRole } from '@/lib/types';

export function JobDetailActions({
  job,
  role,
  onJobUpdated,
}: {
  job: JobRecord;
  role: UserRole;
  onJobUpdated?: (updatedJob: JobRecord) => void;
}) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (role !== 'DISPATCHER') {
    return null;
  }

  const isArchived = job.archivedAt !== null;
  const canEdit = !isArchived;

  async function handleAction(action: 'archive' | 'restore') {
    setErrorMessage(null);
    setIsBusy(true);
    try {
      const response = await fetch(`/api/jobs/${job.id}/${action}`, {
        method: 'POST',
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(body?.message || `Failed to ${action} job`);
      }
      const updated = (await response.json().catch(() => null)) as JobRecord | null;
      notifyLateAlertsChanged();
      if (updated && onJobUpdated) {
        onJobUpdated(updated);
      } else {
        router.refresh();
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : `Failed to ${action} job`,
      );
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit ? (
          <Link
            href={`/jobs/${job.id}/edit`}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Edit Job
          </Link>
        ) : null}
        {!isArchived ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleAction('archive')}
            className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            {isBusy ? 'Archiving...' : 'Archive Job'}
          </button>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void handleAction('restore')}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
          >
            {isBusy ? 'Restoring...' : 'Restore Job'}
          </button>
        )}
      </div>
      {errorMessage ? (
        <p role="alert" className="text-xs font-medium text-rose-700">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
