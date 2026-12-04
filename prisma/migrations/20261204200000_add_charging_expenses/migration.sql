-- CreateTable
CREATE TABLE IF NOT EXISTS "charging_expenses" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "energyKwh" DECIMAL(12,3) NOT NULL,
    "amount" DECIMAL(19,4) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "charging_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "charging_expenses_transactionId_key" ON "charging_expenses"("transactionId");
CREATE INDEX IF NOT EXISTS "charging_expenses_userId_idx" ON "charging_expenses"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "charging_expenses_vehicleId_month_key" ON "charging_expenses"("vehicleId", "month");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "charging_expenses" ADD CONSTRAINT "charging_expenses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "charging_expenses" ADD CONSTRAINT "charging_expenses_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "charging_expenses" ADD CONSTRAINT "charging_expenses_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
