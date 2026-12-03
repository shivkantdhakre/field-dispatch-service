'use client';

import { useState } from 'react';
import { Calendar, Download, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { extractDateAndTimeInBusinessTz } from '@/lib/datetime';
import { cn } from '@/lib/utils';

export function DailyCsvExportControl({
  defaultDate,
  businessTimezone,
  compact = false,
}: {
  defaultDate?: string;
  businessTimezone: string;
  compact?: boolean;
}) {
  const [date, setDate] = useState(
    () =>
      defaultDate ||
      extractDateAndTimeInBusinessTz(new Date().toISOString(), businessTimezone)
        .date,
  );
  const [isDownloading, setIsDownloading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleExport = async () => {
    setErrorMessage(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorMessage('Select a valid date (YYYY-MM-DD) to export.');
      return;
    }

    setIsDownloading(true);
    try {
      const response = await fetch(
        `/api/reports/daily-dispatch.csv?date=${encodeURIComponent(date)}`,
        {
          method: 'GET',
          cache: 'no-store',
        },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { message?: string | string[] }
          | null;
        const msg = Array.isArray(body?.message)
          ? body.message.join(', ')
          : body?.message;
        setErrorMessage(msg || 'Failed to export daily dispatch sheet.');
        return;
      }

      const blob = await response.blob();
      const contentDisposition = response.headers.get('content-disposition');
      const match = contentDisposition?.match(/filename="?([^";\r\n]+)"?/i);
      const filename = match?.[1] || `dispatch-${date}.csv`;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      toast.success(`Exported ${filename}`);
    } catch {
      setErrorMessage('Unable to download daily dispatch CSV.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      className={cn(
        'fsd-surface px-4 py-3 sm:px-5',
        compact ? 'bg-[#F5F8FD]' : 'bg-white',
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#DCE6F5] bg-[#EFF6FF] text-[#1D4ED8]">
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0B1D3A] sm:text-sm">
              Daily Dispatch Sheet (CSV)
            </p>
            <p className="truncate text-xs text-[#64748B]">
              Active jobs scheduled for date in {businessTimezone}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <label
            htmlFor={`dispatch-export-date-${compact ? 'c' : 'f'}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569]"
          >
            <Calendar className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
            <span>Date</span>
          </label>
          <input
            id={`dispatch-export-date-${compact ? 'c' : 'f'}`}
            type="date"
            aria-label="Dispatch export date"
            value={date}
            disabled={isDownloading}
            onChange={(event) => {
              setDate(event.target.value);
              setErrorMessage(null);
            }}
            className="h-8.5 rounded-xl border border-[#DCE6F5] bg-white px-2.5 text-xs font-medium text-[#0B1D3A] focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 focus-visible:outline-none disabled:opacity-60 sm:text-sm"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={isDownloading}
            onClick={() => void handleExport()}
            className="h-8.5"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isDownloading ? 'Exporting…' : 'Export CSV'}</span>
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <p role="alert" className="mt-2 text-xs font-medium text-[#B91C1C]">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
