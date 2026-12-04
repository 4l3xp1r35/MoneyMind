-- Refuels linked from existing transactions have no liters until the user fills them in
ALTER TABLE "fuel_entries" ALTER COLUMN "liters" DROP NOT NULL;
