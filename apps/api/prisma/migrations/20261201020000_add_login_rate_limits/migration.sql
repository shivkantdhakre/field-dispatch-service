-- CreateTable
CREATE TABLE "login_rate_limits" (
    "key_hash" VARCHAR(64) NOT NULL,
    "window_started_at" TIMESTAMPTZ(6) NOT NULL,
    "attempt_count" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "login_rate_limits_pkey" PRIMARY KEY ("key_hash")
);

-- CreateIndex
CREATE INDEX "login_rate_limits_expires_at_idx" ON "login_rate_limits"("expires_at");

-- Integrity constraints on rate limit counters and windows
ALTER TABLE "login_rate_limits"
  ADD CONSTRAINT "chk_login_rate_limits_positive_count"
  CHECK ("attempt_count" >= 1);

ALTER TABLE "login_rate_limits"
  ADD CONSTRAINT "chk_login_rate_limits_window_order"
  CHECK ("expires_at" > "window_started_at");
