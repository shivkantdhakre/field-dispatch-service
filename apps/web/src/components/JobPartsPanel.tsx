'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type {
  ApiErrorBody,
  JobRecord,
  PaginatedPartUsagesResponse,
  PartUsageRecord,
  UserRole,
} from '@/lib/types';
import { extractErrorMessage } from './ConflictAlert';

const PAGE_SIZE = 25;
const DECIMAL_10_2_CLIENT_PATTERN = /^\d{1,10}(?:\.\d{1,2})?$/;

function validateDecimalQuantityString(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'Quantity is required.';
  }
  if (!DECIMAL_10_2_CLIENT_PATTERN.test(trimmed)) {
    return 'Quantity must be a positive decimal with up to 2 fractional digits (e.g. 2 or 1.50).';
  }
  const [intPart, fracPart = ''] = trimmed.split('.');
  const isAllZero =
    /^0+$/.test(intPart) && (fracPart === '' || /^0+$/.test(fracPart));
  if (isAllZero) {
    return 'Quantity must be greater than 0.';
  }
  if (intPart.replace(/^0+/, '').length > 8) {
    return 'Quantity cannot exceed 99999999.99.';
  }
  return null;
}

function comparePartsChronological(
  a: PartUsageRecord,
  b: PartUsageRecord,
): number {
  const timeDiff =
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  if (timeDiff !== 0) {
    return timeDiff;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

interface JobPartsPanelProps {
  job: JobRecord;
  role: UserRole;
  currentUserId: string;
  businessTimezone: string;
  refreshTrigger: number;
  onPartsTotalChange: (total: number) => void;
  onPartRecorded: () => void;
}

export function JobPartsPanel({
  job,
  role,
  currentUserId,
  businessTimezone,
  refreshTrigger,
  onPartsTotalChange,
  onPartRecorded,
}: JobPartsPanelProps) {
  const [parts, setParts] = useState<PartUsageRecord[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const [partName, setPartName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isArchived = job.archivedAt !== null;
  const isAssignedTech =
    role === 'TECHNICIAN' &&
    job.assignedTechnicians.some((tech) => tech.id === currentUserId);
  const canRecordParts =
    isAssignedTech &&
    !isArchived &&
    (job.status === 'ASSIGNED' ||
      job.status === 'EN_ROUTE' ||
      job.status === 'ON_SITE');

  const fetchPartsPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) {
        setIsLoadingMore(true);
        setLoadMoreError(null);
      } else {
        setIsLoading(true);
        setLoadError(null);
        setLoadMoreError(null);
      }

      try {
        const response = await fetch(
          `/api/jobs/${job.id}/parts?page=${targetPage}&pageSize=${PAGE_SIZE}`,
          { cache: 'no-store' },
        );
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
          throw new Error(
            extractErrorMessage(body, 'Failed to load recorded parts.'),
          );
        }

        const payload = (await response.json()) as PaginatedPartUsagesResponse;
        setPage(payload.meta.page);
        setTotal(payload.meta.total);
        setTotalPages(payload.meta.totalPages);
        onPartsTotalChange(payload.meta.total);

        setParts((prev) => {
          const combined = append ? [...prev, ...payload.data] : payload.data;
          const byId = new Map<string, PartUsageRecord>();
          for (const item of combined) {
            byId.set(item.id, item);
          }
          return Array.from(byId.values()).sort(comparePartsChronological);
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to load recorded parts.';
        if (append) {
          setLoadMoreError(message);
        } else {
          setLoadError(message);
        }
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [job.id, onPartsTotalChange],
  );

  useEffect(() => {
    void fetchPartsPage(1, false);
  }, [fetchPartsPage, refreshTrigger]);

  const chronologicalParts = useMemo(
    () => [...parts].sort(comparePartsChronological),
    [parts],
  );

  const hasMore = page < totalPages;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !canRecordParts) {
      return;
    }

    const trimmedName = partName.trim();
    if (!trimmedName) {
      setSubmitError('Part name is required.');
      return;
    }
    if (trimmedName.length > 200) {
      setSubmitError('Part name must be 200 characters or fewer.');
      return;
    }

    const trimmedQty = quantity.trim();
    const qtyError = validateDecimalQuantityString(trimmedQty);
    if (qtyError) {
      setSubmitError(qtyError);
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch(`/api/jobs/${job.id}/parts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partName: trimmedName,
          quantity: trimmedQty,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | PartUsageRecord
        | ApiErrorBody
        | null;

      if (!response.ok) {
        setSubmitError(
          extractErrorMessage(
            body as ApiErrorBody | null,
            'Failed to record part usage.',
          ),
        );
        return;
      }

      setPartName('');
      setQuantity('');
      await fetchPartsPage(1, false);
      onPartRecorded();
    } catch {
      setSubmitError('Network error while recording part.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="parts-heading"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="parts-heading"
            className="text-sm font-semibold uppercase tracking-wider text-slate-500"
          >
            Parts Used ({total})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Materials and replacement parts recorded on this service job
            {total > 0
              ? ` · Showing ${chronologicalParts.length} of ${total}`
              : ''}
            .
          </p>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Loading recorded parts...</p>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void fetchPartsPage(1, false)}
            className="rounded-md border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      ) : chronologicalParts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm text-slate-600">
          No parts recorded yet. At least one part used must be recorded before
          this job can be marked Completed.
        </div>
      ) : (
        <div className="space-y-3">
          {hasMore ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => void fetchPartsPage(page + 1, true)}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {isLoadingMore ? 'Loading older parts...' : 'Load older parts'}
              </button>
              {loadMoreError ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  <span>{loadMoreError}</span>
                  <button
                    type="button"
                    onClick={() => void fetchPartsPage(page + 1, true)}
                    className="rounded border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-800 hover:bg-rose-100"
                  >
                    Retry
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Part Name</th>
                  <th className="px-4 py-2.5">Quantity</th>
                  <th className="px-4 py-2.5">Recorded By</th>
                  <th className="px-4 py-2.5">
                    Recorded At ({businessTimezone})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {chronologicalParts.map((part) => (
                  <tr key={part.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {part.partName}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-700">
                      {part.quantity}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-700">
                      {part.recordedBy.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                      {formatDateTimeInBusinessTz(
                        part.createdAt,
                        businessTimezone,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {canRecordParts ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 border-t border-slate-100 pt-4"
        >
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Record Part Used
          </h3>

          {submitError ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {submitError}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-[1fr_140px_auto] sm:items-end">
            <div>
              <label
                htmlFor="part-name"
                className="block text-xs font-medium text-slate-700"
              >
                Part Name
              </label>
              <input
                id="part-name"
                type="text"
                maxLength={200}
                value={partName}
                onChange={(e) => setPartName(e.target.value)}
                disabled={isSubmitting}
                placeholder="e.g. Compressor Relay"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="part-quantity"
                className="block text-xs font-medium text-slate-700"
              >
                Quantity
              </label>
              <input
                id="part-quantity"
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                disabled={isSubmitting}
                placeholder="e.g. 2 or 1.50"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? 'Recording...' : 'Record Part'}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
