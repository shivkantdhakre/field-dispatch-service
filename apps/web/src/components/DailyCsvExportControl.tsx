'use client';

import { useState } from 'react';
import { Calendar, Download, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export function DailyCsvExportControl({
  defaultDate,
  businessTimezone,
  compact = false,
}: {
  defaultDate: string;
  businessTimezone: string;
  compact?: boolean;
}) {
  const [date, setDate] = useState(defaultDate);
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
      const match = contentDisposition?.match(/filename="([^"]+)"/i);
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
        'fsd-surface p-4 sm:px-5',
        compact ? 'bg-[#F8FAFC]' : 'bg-white',
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE2EA] bg-[#F8FAFC] text-[#1D4ED8]">
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0F172A]">
              Daily Dispatch Sheet (CSV)
            </p>
            <p className="text-xs text-[#64748B]">
              Download active scheduled jobs for a local calendar date in{' '}
              {businessTimezone}.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
          <label
            htmlFor={`dispatch-export-date-${compact ? 'c' : 'f'}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569]"
          >
            <Calendar className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
            <span>Date</span>
          </label>
          <input
            id={`dispatch-export-date-${compact ? 'c' : 'f'}`}
            type="date"
            aria-label="Dispatch export date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="h-9 rounded-lg border border-[#DCE2EA] bg-white px-2.5 text-sm font-medium text-[#0F172A] focus:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 focus:outline-none"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={isDownloading}
            onClick={() => void handleExport()}
            className="h-9"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isDownloading ? 'Exporting…' : 'Export CSV'}</span>
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-2.5 text-xs font-medium text-[#B91C1C]"
        >
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
