'use client';

import { useCallback, useEffect, useState } from 'react';
import { PackagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { NoPartsIllustration } from '@/components/illustrations/DispatchVisuals';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type {
  PaginatedPartUsagesResponse,
  PartUsageRecord,
} from '@/lib/types';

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

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const raw = (payload as { message?: string | string[] }).message;
    if (Array.isArray(raw)) return raw.join(', ');
    if (typeof raw === 'string' && raw.trim()) return raw;
  }
  return fallback;
}

export function JobPartsPanel({
  jobId,
  businessTimezone,
  canRecordParts,
  refreshTrigger = 0,
  onPartRecorded,
  onTotalChange,
}: {
  jobId: string;
  businessTimezone: string;
  canRecordParts: boolean;
  refreshTrigger?: number;
  onPartRecorded: () => void;
  onTotalChange?: (total: number) => void;
}) {
  const [parts, setParts] = useState<PartUsageRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadOlderError, setLoadOlderError] = useState<string | null>(null);

  const [partName, setPartName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (targetPage: number, mode: 'replace' | 'append') => {
      if (mode === 'replace') {
        setIsInitialLoading(true);
        setLoadError(null);
      } else {
        setIsLoadingOlder(true);
        setLoadOlderError(null);
      }

      try {
        const res = await fetch(
          `/api/jobs/${jobId}/parts?page=${targetPage}&pageSize=${PAGE_SIZE}`,
          { cache: 'no-store' },
        );
        const payload = (await res.json().catch(() => null)) as unknown;
        if (!res.ok) {
          const msg = extractErrorMessage(
            payload,
            'Unable to load parts recorded for this job.',
          );
          if (mode === 'replace') setLoadError(msg);
          else setLoadOlderError(msg);
          return;
        }

        const data = payload as PaginatedPartUsagesResponse;
        setParts((prev) => {
          const combined =
            mode === 'replace' ? data.data : [...prev, ...data.data];
          const byId = new Map<string, PartUsageRecord>();
          for (const item of combined) {
            byId.set(item.id, item);
          }
          return Array.from(byId.values()).sort(comparePartsChronological);
        });
        setTotal(data.meta.total);
        onTotalChange?.(data.meta.total);
        setPage(data.meta.page);
        setTotalPages(data.meta.totalPages);
      } catch {
        const msg = 'Network error while loading parts history.';
        if (mode === 'replace') setLoadError(msg);
        else setLoadOlderError(msg);
      } finally {
        setIsInitialLoading(false);
        setIsLoadingOlder(false);
      }
    },
    [jobId, onTotalChange],
  );

  useEffect(() => {
    void loadPage(1, 'replace');
  }, [loadPage, refreshTrigger]);

  const handleRecordPart = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || !canRecordParts) {
      return;
    }
    setSubmitError(null);

    const trimmedName = partName.trim();
    const trimmedQty = quantity.trim();
    if (!trimmedName) {
      setSubmitError('Part name is required.');
      return;
    }
    if (trimmedName.length > 200) {
      setSubmitError('Part name must be 200 characters or fewer.');
      return;
    }
    const qtyError = validateDecimalQuantityString(trimmedQty);
    if (qtyError) {
      setSubmitError(qtyError);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/jobs/${jobId}/parts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          partName: trimmedName,
          quantity: trimmedQty,
        }),
      });
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        setSubmitError(
          extractErrorMessage(payload, 'Unable to record part usage.'),
        );
        return;
      }

      setPartName('');
      setQuantity('');
      await loadPage(1, 'replace');
      onPartRecorded();
      toast.success(`Recorded ${trimmedName} (×${trimmedQty}).`);
    } catch {
      setSubmitError('Network error while recording part usage.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasOlder = page < totalPages;
  const displayedParts = parts;

  return (
    <section
      aria-labelledby="parts-used-heading"
      className="fsd-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="parts-used-heading"
            className="text-base font-bold text-[#0B1D3A]"
          >
            Parts Used ({total})
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Materials and replacement parts logged on this job · Showing{' '}
            {parts.length} of {total}.
          </p>
        </div>

        {hasOlder ? (
          <Button
            variant="secondary"
            size="xs"
            disabled={isLoadingOlder}
            onClick={() => void loadPage(page + 1, 'append')}
          >
            {isLoadingOlder ? 'Loading…' : 'Load older parts'}
          </Button>
        ) : null}
      </div>

      {loadOlderError ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
        >
          <span>{loadOlderError}</span>
          <Button
            variant="dangerOutline"
            size="xs"
            onClick={() => void loadPage(page + 1, 'append')}
            className="bg-white"
          >
            Retry
          </Button>
        </div>
      ) : null}

      <div className="mt-4">
        {isInitialLoading ? (
          <div className="space-y-2.5" aria-busy="true">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#B91C1C]"
          >
            <p className="font-medium">{loadError}</p>
            <Button
              variant="dangerOutline"
              size="xs"
              onClick={() => void loadPage(1, 'replace')}
              className="mt-2 bg-white"
            >
              Retry
            </Button>
          </div>
        ) : displayedParts.length === 0 ? (
          <div className="flex flex-col items-center rounded-lg bg-[#F5F8FD] p-6 text-center">
            <NoPartsIllustration />
            <p className="mt-2 text-xs font-semibold text-[#334155]">
              No parts recorded yet.
            </p>
            <p className="mt-1 max-w-md text-xs text-[#64748B]">
              At least one part used must be recorded before this job can be
              marked Completed.
            </p>
          </div>
        ) : (
          <div className="lg:overflow-hidden lg:rounded-lg lg:border lg:border-[#DCE6F5]">
            <table className="block w-full text-sm lg:table lg:divide-y lg:divide-[#E8EFFA]">
              <thead className="hidden bg-[#F5F8FD] text-left text-xs font-semibold text-[#64748B] lg:table-header-group">
                <tr>
                  <th className="px-4 py-2.5">Part Name</th>
                  <th className="px-4 py-2.5">Quantity</th>
                  <th className="px-4 py-2.5">Recorded By</th>
                  <th className="px-4 py-2.5">
                    Recorded At ({businessTimezone})
                  </th>
                </tr>
              </thead>
              <tbody className="block space-y-2 lg:table-row-group lg:space-y-0 lg:divide-y lg:divide-[#E8EFFA] lg:bg-white">
                {displayedParts.map((part) => (
                  <tr
                    key={part.id}
                    className="block rounded-lg border border-[#DCE6F5] bg-[#F5F8FD] p-3 lg:table-row lg:rounded-none lg:border-0 lg:bg-white lg:p-0"
                  >
                    <td className="overflow-wrap-anywhere block font-semibold text-[#0B1D3A] lg:table-cell lg:px-4 lg:py-2.5">
                      {part.partName}
                    </td>
                    <td className="tabular-nums mt-1 inline-block rounded border border-[#DCE6F5] bg-white px-2 py-0.5 font-mono text-xs font-semibold text-[#0B1D3A] lg:mt-0 lg:table-cell lg:rounded-none lg:border-0 lg:bg-transparent lg:px-4 lg:py-2.5">
                      {part.quantity}
                    </td>
                    <td className="overflow-wrap-anywhere mt-1 block text-xs text-[#475569] lg:mt-0 lg:table-cell lg:px-4 lg:py-2.5">
                      {part.recordedBy.name}
                    </td>
                    <td className="tabular-nums block text-xs text-[#64748B] lg:table-cell lg:px-4 lg:py-2.5">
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
        )}
      </div>

      {canRecordParts ? (
        <form
          onSubmit={handleRecordPart}
          className="mt-5 space-y-3 border-t border-[#DCE6F5] pt-4"
        >
          <p className="text-xs font-semibold text-[#475569]">
            Record Part Used
          </p>
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-6">
              <label
                htmlFor="part-name"
                className="block text-xs font-semibold text-[#334155]"
              >
                Part Name
              </label>
              <Input
                id="part-name"
                type="text"
                maxLength={200}
                value={partName}
                onChange={(e) => setPartName(e.target.value)}
                placeholder="e.g. Compressor Relay…"
                disabled={isSubmitting}
                className="mt-1"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="part-quantity"
                className="block text-xs font-semibold text-[#334155]"
              >
                Quantity
              </label>
              <Input
                id="part-quantity"
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="e.g. 2 or 1.5"
                disabled={isSubmitting}
                className="mt-1 font-mono"
              />
            </div>

            <div className="sm:col-span-3">
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={isSubmitting}
                className="w-full"
              >
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                <span>{isSubmitting ? 'Saving…' : 'Record Part'}</span>
              </Button>
            </div>
          </div>

          {submitError ? (
            <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
              {submitError}
            </p>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}
