-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "VehicleEnergy" AS ENUM ('ELECTRIC', 'GASOLINE', 'DIESEL', 'LPG', 'HYBRID');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AlterTable (existing vehicles were created for charging, so they're electric)
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "energy" "VehicleEnergy" NOT NULL DEFAULT 'ELECTRIC';

-- CreateTable
CREATE TABLE IF NOT EXISTS "fuel_entries" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "liters" DECIMAL(10,3) NOT NULL,
    "totalCost" DECIMAL(19,4) NOT NULL,
    "odometerKm" INTEGER,
    "station" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "transactionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fuel_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "odometer_readings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "km" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "odometer_readings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "fuel_entries_transactionId_key" ON "fuel_entries"("transactionId");
CREATE INDEX IF NOT EXISTS "fuel_entries_vehicleId_date_idx" ON "fuel_entries"("vehicleId", "date");
CREATE INDEX IF NOT EXISTS "fuel_entries_userId_idx" ON "fuel_entries"("userId");
CREATE INDEX IF NOT EXISTS "odometer_readings_vehicleId_date_idx" ON "odometer_readings"("vehicleId", "date");
CREATE INDEX IF NOT EXISTS "odometer_readings_userId_idx" ON "odometer_readings"("userId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "fuel_entries" ADD CONSTRAINT "fuel_entries_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "odometer_readings" ADD CONSTRAINT "odometer_readings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "odometer_readings" ADD CONSTRAINT "odometer_readings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
