BEGIN;

-- Add per-job monotonic event sequence counter and event sequence column
ALTER TABLE "jobs"
  ADD COLUMN "last_event_sequence" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_nonnegative_last_event_sequence"
  CHECK ("last_event_sequence" >= 0);

ALTER TABLE "job_events"
  ADD COLUMN "event_sequence" INTEGER;

-- Temporarily disable user append-only trigger for deterministic one-time historical backfill
ALTER TABLE "job_events" DISABLE TRIGGER "trg_job_events_append_only";

WITH ranked_events AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "job_id"
      ORDER BY "created_at" ASC, "id" ASC
    )::INTEGER AS "seq"
  FROM "job_events"
)
UPDATE "job_events" je
SET "event_sequence" = re."seq"
FROM ranked_events re
WHERE je."id" = re."id";

ALTER TABLE "job_events" ENABLE TRIGGER "trg_job_events_append_only";

-- Sync each job's last_event_sequence to its highest backfilled event sequence (0 when none)
UPDATE "jobs" j
SET "last_event_sequence" = COALESCE(
  (
    SELECT MAX(je."event_sequence")
    FROM "job_events" je
    WHERE je."job_id" = j."id"
  ),
  0
);

ALTER TABLE "job_events"
  ALTER COLUMN "event_sequence" SET NOT NULL;

ALTER TABLE "job_events"
  ADD CONSTRAINT "chk_job_events_positive_sequence"
  CHECK ("event_sequence" >= 1);

-- Enforce strict per-job event sequence uniqueness
CREATE UNIQUE INDEX "uq_job_events_job_sequence"
  ON "job_events"("job_id", "event_sequence");

COMMIT;
