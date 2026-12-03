'use client';

import { useCallback, useEffect, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import { getUserInitials } from '@/lib/format';
import { getTechnicianProfileVisual } from '@/lib/technician-avatars';
import type {
  JobEventRecord,
  PaginatedJobEventsResponse,
} from '@/lib/types';

const PAGE_SIZE = 25;

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'message' in payload) {
    const raw = (payload as { message?: string | string[] }).message;
    if (Array.isArray(raw)) return raw.join(', ');
    if (typeof raw === 'string' && raw.trim()) return raw;
  }
  return fallback;
}

export function JobNotesPanel({
  jobId,
  businessTimezone,
  canAddNotes,
  refreshTrigger = 0,
  onNoteAdded,
}: {
  jobId: string;
  businessTimezone: string;
  canAddNotes: boolean;
  refreshTrigger?: number;
  onNoteAdded: () => void;
}) {
  const [notes, setNotes] = useState<JobEventRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadOlderError, setLoadOlderError] = useState<string | null>(null);

  const [noteInput, setNoteInput] = useState('');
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
          `/api/jobs/${jobId}/events?eventType=NOTE_ADDED&page=${targetPage}&pageSize=${PAGE_SIZE}`,
          { cache: 'no-store' },
        );
        const payload = (await res.json().catch(() => null)) as unknown;
        if (!res.ok) {
          const msg = extractErrorMessage(
            payload,
            'Unable to load notes for this job.',
          );
          if (mode === 'replace') setLoadError(msg);
          else setLoadOlderError(msg);
          return;
        }

        const data = payload as PaginatedJobEventsResponse;
        setNotes((prev) => {
          const combined =
            mode === 'replace' ? data.data : [...prev, ...data.data];
          const byId = new Map<string, JobEventRecord>();
          for (const item of combined) {
            byId.set(item.id, item);
          }
          return Array.from(byId.values()).sort(
            (a, b) => a.eventSequence - b.eventSequence,
          );
        });
        setTotal(data.meta.total);
        setPage(data.meta.page);
        setTotalPages(data.meta.totalPages);
      } catch {
        const msg = 'Network error while loading job notes.';
        if (mode === 'replace') setLoadError(msg);
        else setLoadOlderError(msg);
      } finally {
        setIsInitialLoading(false);
        setIsLoadingOlder(false);
      }
    },
    [jobId],
  );

  useEffect(() => {
    void loadPage(1, 'replace');
  }, [loadPage, refreshTrigger]);

  const handleAddNote = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || !canAddNotes) {
      return;
    }
    setSubmitError(null);

    const trimmed = noteInput.trim();
    if (!trimmed) {
      setSubmitError('Note text is required.');
      return;
    }
    if (trimmed.length > 4000) {
      setSubmitError('Note cannot exceed 4000 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`/api/jobs/${jobId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: trimmed }),
      });
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        setSubmitError(
          extractErrorMessage(payload, 'Unable to add job note.'),
        );
        return;
      }

      setNoteInput('');
      await loadPage(1, 'replace');
      onNoteAdded();
      toast.success('Field note added.');
    } catch {
      setSubmitError('Network error while adding note.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasOlder = page < totalPages;
  const displayedNotes = notes;

  return (
    <section
      aria-labelledby="job-notes-heading"
      className="fsd-surface p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="job-notes-heading"
            className="text-base font-bold text-[#0B1D3A]"
          >
            Job Notes ({total})
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Chronological field & dispatch log · Showing {notes.length} of{' '}
            {total}.
          </p>
        </div>

        {hasOlder ? (
          <Button
            variant="secondary"
            size="xs"
            disabled={isLoadingOlder}
            onClick={() => void loadPage(page + 1, 'append')}
          >
            {isLoadingOlder ? 'Loading…' : 'Load older notes'}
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
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-16 w-full rounded-xl" />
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
        ) : displayedNotes.length === 0 ? (
          <p className="rounded-lg bg-[#F5F8FD] px-4 py-6 text-center text-xs font-medium text-[#64748B]">
            No notes recorded on this job yet.
          </p>
        ) : (
          <div className="divide-y divide-[#E8EFFA]">
            {displayedNotes.map((note) => {
              const text =
                typeof note.metadata?.note === 'string'
                  ? note.metadata.note
                  : '';
              const visual = getTechnicianProfileVisual(note.actor.name);
              return (
                <article key={note.id} className="py-3.5 first:pt-1 last:pb-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar className="h-6 w-6">
                        {visual ? (
                          <AvatarImage
                            src={visual.avatarUrl}
                            alt={note.actor.name}
                          />
                        ) : null}
                        <AvatarFallback className="text-[11px]">
                          {getUserInitials(note.actor.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="overflow-wrap-anywhere font-semibold text-[#0B1D3A]">
                        {note.actor.name}
                      </span>
                    </div>
                    <span className="tabular-nums font-mono text-[11px] text-[#64748B]">
                      #{note.eventSequence} ·{' '}
                      {formatDateTimeInBusinessTz(
                        note.createdAt,
                        businessTimezone,
                      )}
                    </span>
                  </div>
                  <p className="overflow-wrap-anywhere mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-[#0B1D3A]/90">
                    {text}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {canAddNotes ? (
        <form
          onSubmit={handleAddNote}
          className="mt-5 space-y-3 border-t border-[#DCE6F5] pt-4"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="job-note-input"
              className="text-xs font-semibold text-[#475569]"
            >
              Add Note
            </label>
            <span className="tabular-nums font-mono text-[11px] text-[#64748B]">
              {noteInput.length}/4000
            </span>
          </div>
          <Textarea
            id="job-note-input"
            rows={3}
            maxLength={4000}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Add an immutable note for dispatch or field history…"
            disabled={isSubmitting}
          />
          {submitError ? (
            <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
              {submitError}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isSubmitting || !noteInput.trim()}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSubmitting ? 'Adding…' : 'Add Note'}</span>
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
