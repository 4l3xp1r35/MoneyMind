-- F08: remember how each transaction got its category, so rules applied retroactively
-- never overwrite a category the user chose by hand (existing rows count as manual).
DO $$ BEGIN CREATE TYPE "CategorySource" AS ENUM ('MANUAL', 'RULE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "categorySource" "CategorySource" NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "categoryRuleId" TEXT;

CREATE INDEX IF NOT EXISTS "Transaction_categoryRuleId_idx" ON "Transaction"("categoryRuleId");

DO $$ BEGIN
  ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_categoryRuleId_fkey" FOREIGN KEY ("categoryRuleId") REFERENCES "category_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
