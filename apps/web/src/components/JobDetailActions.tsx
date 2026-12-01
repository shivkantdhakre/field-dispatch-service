'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Archive, Pencil, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { ConfirmActionDialog } from '@/components/ui/ConfirmActionDialog';
import { notifyLateAlertsChanged } from '@/lib/alerts-events';
import type { JobRecord, UserRole } from '@/lib/types';

export function JobDetailActions({
  job,
  role,
  onJobUpdated,
}: {
  job: JobRecord;
  role: UserRole;
  onJobUpdated: (updatedJob: JobRecord) => void;
}) {
  const [isBusy, setIsBusy] = useState(false);
  const [confirmMode, setConfirmMode] = useState<'archive' | 'restore' | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (role !== 'DISPATCHER') {
    return null;
  }

  const isArchived = job.archivedAt !== null;

  const executeToggle = async (action: 'archive' | 'restore') => {
    setErrorMessage(null);
    setIsBusy(true);
    try {
      const response = await fetch(`/api/jobs/${job.id}/${action}`, {
        method: 'POST',
      });
      const payload = (await response.json().catch(() => null)) as
        | JobRecord
        | { message?: string | string[] }
        | null;

      if (!response.ok) {
        const msg =
          payload && 'message' in payload
            ? Array.isArray(payload.message)
              ? payload.message.join(', ')
              : payload.message
            : null;
        setErrorMessage(msg || `Unable to ${action} job.`);
        setConfirmMode(null);
        return;
      }

      onJobUpdated(payload as JobRecord);
      notifyLateAlertsChanged();
      setConfirmMode(null);
      toast.success(
        action === 'archive'
          ? 'Job archived and excluded from active queues.'
          : 'Job restored to active dispatch queue.',
      );
    } catch {
      setErrorMessage(`Network error while attempting to ${action} job.`);
      setConfirmMode(null);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        {!isArchived ? (
          <Link
            href={`/jobs/${job.id}/edit`}
            className="fsd-interactive-btn inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DCE2EA] bg-white px-3.5 text-xs font-semibold text-[#0F172A] hover:border-[#B8C4D4] hover:bg-[#F8FAFC]"
          >
            <Pencil className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
            <span>Edit Job</span>
          </Link>
        ) : null}

        {isArchived ? (
          <Button
            variant="successOutline"
            size="sm"
            disabled={isBusy}
            onClick={() => setConfirmMode('restore')}
            className="h-9"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBusy ? 'Restoring…' : 'Restore Job'}</span>
          </Button>
        ) : (
          <Button
            variant="warning"
            size="sm"
            disabled={isBusy}
            onClick={() => setConfirmMode('archive')}
            className="h-9"
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isBusy ? 'Archiving…' : 'Archive Job'}</span>
          </Button>
        )}
      </div>

      {errorMessage ? (
        <p role="alert" className="text-xs font-medium text-[#B91C1C]">
          {errorMessage}
        </p>
      ) : null}

      <ConfirmActionDialog
        open={confirmMode !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmMode(null);
        }}
        title={
          confirmMode === 'archive' ? 'Archive Service Job' : 'Restore Service Job'
        }
        description={
          confirmMode === 'archive'
            ? `Archiving "${job.customerName}" removes it from active dispatch queues, KPIs, and running-late alerts until restored.`
            : `Restoring "${job.customerName}" returns this job to the active dispatch queue and KPI counts.`
        }
        confirmLabel={
          confirmMode === 'archive' ? 'Confirm Archive' : 'Confirm Restore'
        }
        tone={confirmMode === 'archive' ? 'warning' : 'success'}
        isBusy={isBusy}
        onConfirm={() => {
          if (confirmMode) void executeToggle(confirmMode);
        }}
      />
    </div>
  );
}
