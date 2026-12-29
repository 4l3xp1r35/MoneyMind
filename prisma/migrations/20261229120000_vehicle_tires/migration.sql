-- Last tyre change of a vehicle: odometer value and (optional) day.
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "tiresKm" INTEGER;
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "tiresDate" TEXT;
