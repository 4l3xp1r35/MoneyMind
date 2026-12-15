-- Part of a transaction's amount that counts toward its debt (null = the full amount)
ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "debtAmount" DECIMAL(19,4);
