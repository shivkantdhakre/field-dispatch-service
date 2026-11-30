-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('DISPATCHER', 'TECHNICIAN');

-- CreateEnum
CREATE TYPE "JobPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('UNASSIGNED', 'ASSIGNED', 'EN_ROUTE', 'ON_SITE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "JobEventType" AS ENUM ('JOB_CREATED', 'JOB_UPDATED', 'JOB_ARCHIVED', 'JOB_RESTORED', 'TECHNICIAN_ASSIGNED', 'TECHNICIAN_UNASSIGNED', 'STATUS_CHANGED', 'PART_RECORDED', 'NOTE_ADDED', 'JOB_COMPLETED', 'SCHEDULE_CHANGED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_name" VARCHAR(200) NOT NULL,
    "site_address" VARCHAR(500) NOT NULL,
    "work_description" TEXT NOT NULL,
    "priority" "JobPriority" NOT NULL DEFAULT 'NORMAL',
    "scheduled_start_at" TIMESTAMPTZ(6) NOT NULL,
    "estimated_duration_minutes" INTEGER NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'UNASSIGNED',
    "completion_note" TEXT,
    "completed_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),
    "schedule_version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_id" UUID NOT NULL,
    "technician_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassigned_by_id" UUID,
    "unassigned_at" TIMESTAMPTZ(6),

    CONSTRAINT "job_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_usages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_id" UUID NOT NULL,
    "part_name" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "recorded_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "part_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "event_type" "JobEventType" NOT NULL,
    "previous_status" "JobStatus",
    "new_status" "JobStatus",
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "late_alert_dismissals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "job_id" UUID NOT NULL,
    "schedule_version" INTEGER NOT NULL,
    "dismissed_by_id" UUID NOT NULL,
    "dismissed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "late_alert_dismissals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_is_active_idx" ON "users"("role", "is_active");

-- CreateIndex
CREATE INDEX "jobs_archived_at_scheduled_start_at_idx" ON "jobs"("archived_at", "scheduled_start_at");

-- CreateIndex
CREATE INDEX "jobs_archived_at_status_scheduled_start_at_idx" ON "jobs"("archived_at", "status", "scheduled_start_at");

-- CreateIndex
CREATE INDEX "jobs_archived_at_priority_scheduled_start_at_idx" ON "jobs"("archived_at", "priority", "scheduled_start_at");

-- CreateIndex
CREATE INDEX "jobs_completed_at_idx" ON "jobs"("completed_at");

-- CreateIndex
CREATE INDEX "jobs_created_by_id_idx" ON "jobs"("created_by_id");

-- CreateIndex
CREATE INDEX "job_assignments_job_id_unassigned_at_idx" ON "job_assignments"("job_id", "unassigned_at");

-- CreateIndex
CREATE INDEX "job_assignments_technician_id_unassigned_at_idx" ON "job_assignments"("technician_id", "unassigned_at");

-- CreateIndex
CREATE INDEX "job_assignments_assigned_by_id_idx" ON "job_assignments"("assigned_by_id");

-- CreateIndex
CREATE INDEX "part_usages_job_id_created_at_idx" ON "part_usages"("job_id", "created_at");

-- CreateIndex
CREATE INDEX "part_usages_recorded_by_id_idx" ON "part_usages"("recorded_by_id");

-- CreateIndex
CREATE INDEX "job_events_job_id_created_at_id_idx" ON "job_events"("job_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "job_events_actor_id_created_at_idx" ON "job_events"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "job_events_event_type_created_at_idx" ON "job_events"("event_type", "created_at");

-- CreateIndex
CREATE INDEX "late_alert_dismissals_dismissed_by_id_idx" ON "late_alert_dismissals"("dismissed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "late_alert_dismissals_job_id_schedule_version_key" ON "late_alert_dismissals"("job_id", "schedule_version");

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_assignments" ADD CONSTRAINT "job_assignments_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_assignments" ADD CONSTRAINT "job_assignments_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_assignments" ADD CONSTRAINT "job_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_assignments" ADD CONSTRAINT "job_assignments_unassigned_by_id_fkey" FOREIGN KEY ("unassigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_usages" ADD CONSTRAINT "part_usages_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_usages" ADD CONSTRAINT "part_usages_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_events" ADD CONSTRAINT "job_events_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_events" ADD CONSTRAINT "job_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "late_alert_dismissals" ADD CONSTRAINT "late_alert_dismissals_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "late_alert_dismissals" ADD CONSTRAINT "late_alert_dismissals_dismissed_by_id_fkey" FOREIGN KEY ("dismissed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- Custom PostgreSQL Constraints, Partial Indexes & Append-Only Enforcement
-- ============================================================================

-- Users: non-empty name and normalized lowercase email
ALTER TABLE "users"
  ADD CONSTRAINT "chk_users_name_nonempty"
  CHECK (char_length(btrim("name")) > 0);

ALTER TABLE "users"
  ADD CONSTRAINT "chk_users_email_normalized"
  CHECK ("email" = lower(btrim("email")) AND char_length("email") > 0);

-- Jobs: non-empty core text fields, positive duration/version, completion invariant
ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_customer_name_nonempty"
  CHECK (char_length(btrim("customer_name")) > 0);

ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_site_address_nonempty"
  CHECK (char_length(btrim("site_address")) > 0);

ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_work_description_nonempty"
  CHECK (char_length(btrim("work_description")) > 0);

ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_positive_duration"
  CHECK ("estimated_duration_minutes" > 0);

ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_positive_schedule_version"
  CHECK ("schedule_version" >= 1);

ALTER TABLE "jobs"
  ADD CONSTRAINT "chk_jobs_completion_consistency"
  CHECK (
    ("status" <> 'COMPLETED')
    OR (
      "completion_note" IS NOT NULL
      AND char_length(btrim("completion_note")) > 0
      AND "completed_at" IS NOT NULL
    )
  );

-- Job Assignments: enforce at most one active assignment per (job_id, technician_id),
-- speed up active technician schedule lookups, and enforce unassignment field pairing
CREATE UNIQUE INDEX "uq_job_assignments_active_job_technician"
  ON "job_assignments" ("job_id", "technician_id")
  WHERE "unassigned_at" IS NULL;

CREATE INDEX "idx_job_assignments_active_technician"
  ON "job_assignments" ("technician_id", "job_id")
  WHERE "unassigned_at" IS NULL;

ALTER TABLE "job_assignments"
  ADD CONSTRAINT "chk_job_assignments_unassigned_pair"
  CHECK (
    ("unassigned_at" IS NULL AND "unassigned_by_id" IS NULL)
    OR ("unassigned_at" IS NOT NULL AND "unassigned_by_id" IS NOT NULL)
  );

ALTER TABLE "job_assignments"
  ADD CONSTRAINT "chk_job_assignments_chronology"
  CHECK ("unassigned_at" IS NULL OR "unassigned_at" >= "assigned_at");

-- Part Usages: non-empty part name and strictly positive quantity
ALTER TABLE "part_usages"
  ADD CONSTRAINT "chk_part_usages_part_name_nonempty"
  CHECK (char_length(btrim("part_name")) > 0);

ALTER TABLE "part_usages"
  ADD CONSTRAINT "chk_part_usages_positive_quantity"
  CHECK ("quantity" > 0);

-- Late Alert Dismissals: schedule_version >= 1
ALTER TABLE "late_alert_dismissals"
  ADD CONSTRAINT "chk_late_alert_dismissals_positive_version"
  CHECK ("schedule_version" >= 1);

-- Job Events: enforce append-only immutability at the database level
CREATE OR REPLACE FUNCTION "prevent_job_events_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'job_events is append-only; % operations are prohibited', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_job_events_append_only"
  BEFORE UPDATE OR DELETE ON "job_events"
  FOR EACH ROW
  EXECUTE FUNCTION "prevent_job_events_mutation"();
