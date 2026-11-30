-- Add covering index for job_assignments.unassigned_by_id foreign key
CREATE INDEX "job_assignments_unassigned_by_id_idx"
  ON "job_assignments"("unassigned_by_id");

-- Enforce symmetry on non-completed jobs: completed_at and completion_note must be NULL unless status = 'COMPLETED'
ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_noncompleted_clears_completion"
  CHECK (
    ("status" = 'COMPLETED')
    OR ("completed_at" IS NULL AND "completion_note" IS NULL)
  );

-- Enforce that job_events.metadata is always a JSON object (not scalar/array/null)
ALTER TABLE "job_events"
  ADD CONSTRAINT "chk_job_events_metadata_is_object"
  CHECK (jsonb_typeof("metadata") = 'object');
