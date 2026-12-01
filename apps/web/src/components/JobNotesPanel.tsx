'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateTimeInBusinessTz } from '@/lib/datetime';
import type {
  ApiErrorBody,
  JobEventRecord,
  JobRecord,
  PaginatedJobEventsResponse,
  UserRole,
} from '@/lib/types';
import { extractErrorMessage } from './ConflictAlert';

interface JobNotesPanelProps {
  job: JobRecord;
  role: UserRole;
  currentUserId: string;
  businessTimezone: string;
  refreshTrigger: number;
  onNoteAdded: () => void;
}

export function JobNotesPanel({
  job,
  role,
  currentUserId,
  businessTimezone,
  refreshTrigger,
  onNoteAdded,
}: JobNotesPanelProps) {
  const [notes, setNotes] = useState<JobEventRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [noteInput, setNoteInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isArchived = job.archivedAt !== null;
  const isAssignedTech =
    role === 'TECHNICIAN' &&
    job.assignedTechnicians.some((tech) => tech.id === currentUserId);
  const canAddNote = !isArchived && (role === 'DISPATCHER' || isAssignedTech);

  const loadNotes = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(
        `/api/jobs/${job.id}/events?eventType=NOTE_ADDED&page=1&pageSize=100`,
        { cache: 'no-store' },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
        throw new Error(extractErrorMessage(body, 'Failed to load job notes.'));
      }
      const payload = (await response.json()) as PaginatedJobEventsResponse;
      setNotes(payload.data);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load job notes.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [job.id]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes, refreshTrigger]);

  const chronologicalNotes = useMemo(
    () => [...notes].sort((a, b) => a.eventSequence - b.eventSequence),
    [notes],
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !canAddNote) {
      return;
    }

    const trimmed = noteInput.trim();
    if (!trimmed) {
      setSubmitError('Note text is required.');
      return;
    }
    if (trimmed.length > 4000) {
      setSubmitError('Note must be 4000 characters or fewer.');
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch(`/api/jobs/${job.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: trimmed }),
      });

      const body = (await response.json().catch(() => null)) as
        | JobEventRecord
        | ApiErrorBody
        | null;

      if (!response.ok) {
        setSubmitError(
          extractErrorMessage(
            body as ApiErrorBody | null,
            'Failed to add job note.',
          ),
        );
        return;
      }

      const createdNote = body as JobEventRecord;
      setNoteInput('');
      setNotes((prev) =>
        prev.some((n) => n.id === createdNote.id)
          ? prev
          : [...prev, createdNote],
      );
      onNoteAdded();
    } catch {
      setSubmitError('Network error while saving note.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="notes-heading"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="notes-heading"
            className="text-sm font-semibold uppercase tracking-wider text-slate-500"
          >
            Job Notes ({chronologicalNotes.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Immutable chronological field and dispatch notes.
          </p>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Loading notes...</p>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadNotes()}
            className="rounded-md border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      ) : chronologicalNotes.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm text-slate-600">
          No notes have been added to this job yet.
        </div>
      ) : (
        <div className="space-y-3">
          {chronologicalNotes.map((entry) => {
            const rawNote = entry.metadata?.note;
            const noteText = typeof rawNote === 'string' ? rawNote : '';
            return (
              <article
                key={entry.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-slate-800">
                    {entry.actor.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400">
                      #{entry.eventSequence}
                    </span>
                    <span>
                      {formatDateTimeInBusinessTz(
                        entry.createdAt,
                        businessTimezone,
                      )}
                    </span>
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
                  {noteText}
                </p>
              </article>
            );
          })}
        </div>
      )}

      {canAddNote ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 border-t border-slate-100 pt-4"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="job-note-input"
              className="text-xs font-semibold uppercase tracking-wider text-slate-500"
            >
              Add Note
            </label>
            <span className="text-xs text-slate-400">
              {noteInput.length}/4000
            </span>
          </div>

          {submitError ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {submitError}
            </p>
          ) : null}

          <textarea
            id="job-note-input"
            rows={3}
            maxLength={4000}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            disabled={isSubmitting}
            placeholder="Add an immutable note for dispatch or field history..."
            className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
          />

          <button
            type="submit"
            disabled={isSubmitting || !noteInput.trim()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? 'Saving...' : 'Add Note'}
          </button>
        </form>
      ) : null}
    </section>
  );
}
