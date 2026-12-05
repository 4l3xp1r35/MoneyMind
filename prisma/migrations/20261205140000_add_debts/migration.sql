-- CreateEnum
DO $$ BEGIN CREATE TYPE "DebtKind" AS ENUM ('I_OWE', 'OWED_TO_ME'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "DebtRole" AS ENUM ('INCREASE', 'DECREASE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "debts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "DebtKind" NOT NULL,
    "initialAmount" DECIMAL(19,4) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "debts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "debts_userId_idx" ON "debts"("userId");

-- AlterTable: link transactions to a debt
ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "debtId" TEXT;
ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "debtRole" "DebtRole";
CREATE INDEX IF NOT EXISTS "Transaction_debtId_idx" ON "Transaction"("debtId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "debts" ADD CONSTRAINT "debts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_debtId_fkey" FOREIGN KEY ("debtId") REFERENCES "debts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
