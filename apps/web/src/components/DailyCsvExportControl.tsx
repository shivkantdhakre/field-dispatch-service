'use client';

import { useState } from 'react';
import { extractDateAndTimeInBusinessTz } from '@/lib/datetime';

interface DailyCsvExportControlProps {
  businessTimezone: string;
}

function parseFilenameFromDisposition(
  disposition: string | null,
  fallbackDate: string,
): string {
  if (disposition) {
    const match = disposition.match(/filename="?([^";\r\n]+)"?/i);
    if (match?.[1]) {
      return match[1];
    }
  }
  return `dispatch-${fallbackDate}.csv`;
}

export function DailyCsvExportControl({
  businessTimezone,
}: DailyCsvExportControlProps) {
  const [exportDate, setExportDate] = useState(() =>
    extractDateAndTimeInBusinessTz(new Date().toISOString(), businessTimezone)
      .date,
  );
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleExport() {
    if (isExporting) {
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(exportDate)) {
      setErrorMessage('Select a valid date in YYYY-MM-DD format.');
      return;
    }

    setErrorMessage(null);
    setIsExporting(true);

    try {
      const response = await fetch(
        `/api/reports/daily-dispatch.csv?date=${encodeURIComponent(exportDate)}`,
        {
          method: 'GET',
          cache: 'no-store',
        },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          message?: string | string[];
        } | null;
        const message = Array.isArray(body?.message)
          ? body.message.join(', ')
          : body?.message;
        throw new Error(message || 'Failed to export daily dispatch CSV');
      }

      const blob = await response.blob();
      const filename = parseFilenameFromDisposition(
        response.headers.get('content-disposition'),
        exportDate,
      );

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to download daily dispatch CSV',
      );
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <span>Dispatch date ({businessTimezone})</span>
          <input
            type="date"
            aria-label="Dispatch export date"
            value={exportDate}
            onChange={(event) => {
              setExportDate(event.target.value);
              setErrorMessage(null);
            }}
            disabled={isExporting}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600 disabled:opacity-60"
          />
        </label>
        <button
          type="button"
          onClick={() => void handleExport()}
          disabled={isExporting}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isExporting ? 'Exporting...' : 'Export CSV'}
        </button>
      </div>
      {errorMessage ? (
        <p role="alert" className="text-xs font-medium text-rose-700">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
