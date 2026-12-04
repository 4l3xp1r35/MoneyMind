-- AlterTable: rules that turn matching import rows into transfers with another account
ALTER TABLE "category_rules" ADD COLUMN IF NOT EXISTS "transferWalletId" TEXT;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "category_rules" ADD CONSTRAINT "category_rules_transferWalletId_fkey" FOREIGN KEY ("transferWalletId") REFERENCES "wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
