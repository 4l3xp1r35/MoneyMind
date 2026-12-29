-- History of tyre changes. vehicles.tiresKm / tiresDate (last change only) are kept but no longer used.
CREATE TABLE IF NOT EXISTS "tire_changes" (
  "id" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "km" INTEGER NOT NULL,
  "date" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tire_changes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tire_changes_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "tire_changes_vehicleId_km_key" ON "tire_changes"("vehicleId", "km");

-- Carry over the changes already recorded
INSERT INTO "tire_changes" ("id", "vehicleId", "km", "date")
SELECT 'tire_' || "id", "id", "tiresKm", "tiresDate" FROM "vehicles" WHERE "tiresKm" IS NOT NULL
ON CONFLICT DO NOTHING;
