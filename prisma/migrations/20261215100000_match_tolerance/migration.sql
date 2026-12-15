-- Per-user tolerances for reconciling recurring transactions with the real ones (null = app defaults)
ALTER TABLE "users" ADD COLUMN "matchTolerance" JSONB;
