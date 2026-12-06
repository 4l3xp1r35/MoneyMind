-- Charging prices that change over time (with optional dual / off-peak rates),
-- and an optional real cost per charging session (e.g. public stations).
CREATE TABLE "vehicle_tariffs" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "validFrom" TEXT NOT NULL,
    "price" DECIMAL(10,4) NOT NULL,
    "dual" BOOLEAN NOT NULL DEFAULT false,
    "offPeakPrice" DECIMAL(10,4),
    "offPeakStart" INTEGER,
    "offPeakEnd" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "vehicle_tariffs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "vehicle_tariffs_vehicleId_validFrom_key" ON "vehicle_tariffs"("vehicleId", "validFrom");
ALTER TABLE "vehicle_tariffs" ADD CONSTRAINT "vehicle_tariffs_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The price each vehicle has today becomes its first tariff, valid since forever: no number changes
INSERT INTO "vehicle_tariffs" ("id", "vehicleId", "validFrom", "price")
SELECT 'vt' || substr(md5("id"), 1, 23), "id", '2000-01-01', "kwhPrice" FROM "vehicles" WHERE "kwhPrice" > 0;

ALTER TABLE "charging_sessions" ADD COLUMN "cost" DECIMAL(10,2);
