-- Shopping list: store / list each item belongs to
ALTER TABLE "shopping_items" ADD COLUMN IF NOT EXISTS "store" TEXT;
CREATE INDEX IF NOT EXISTS "shopping_items_userId_store_idx" ON "shopping_items"("userId", "store");
