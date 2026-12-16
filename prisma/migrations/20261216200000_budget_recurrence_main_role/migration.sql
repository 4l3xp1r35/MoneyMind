-- F10: recurring budgets (repeat until changed) and category roles for the Main Account's leftover.
DO $$ BEGIN CREATE TYPE "BudgetUnit" AS ENUM ('DAY', 'WEEK', 'MONTH', 'YEAR'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "MainAccountRole" AS ENUM ('TAX', 'FIXED', 'SAVINGS'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "intervalCount" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "intervalUnit" "BudgetUnit" NOT NULL DEFAULT 'MONTH';
ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "oneOff" BOOLEAN NOT NULL DEFAULT false;

-- Budgets set before this change were per month only: keep them that way
UPDATE "Budget" SET "oneOff" = true;

ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "mainRole" "MainAccountRole";
