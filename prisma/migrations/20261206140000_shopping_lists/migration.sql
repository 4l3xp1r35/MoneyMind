-- Shopping: named lists that hold the items. Each former "store" becomes a list;
-- items without a store go to a list called "Compras".
CREATE TABLE "shopping_lists" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT '🛒',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "shopping_lists_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "shopping_lists_userId_name_key" ON "shopping_lists"("userId", "name");
ALTER TABLE "shopping_lists" ADD CONSTRAINT "shopping_lists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "shopping_items" ADD COLUMN "listId" TEXT;

INSERT INTO "shopping_lists" ("id", "userId", "name", "updatedAt")
SELECT 'sl' || substr(md5(s."userId" || ':' || s.n), 1, 23), s."userId", s.n, CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "userId", COALESCE(NULLIF(btrim("store"), ''), 'Compras') AS n FROM "shopping_items") s;

UPDATE "shopping_items" i SET "listId" = l."id"
FROM "shopping_lists" l
WHERE l."userId" = i."userId" AND l."name" = COALESCE(NULLIF(btrim(i."store"), ''), 'Compras');

ALTER TABLE "shopping_items" ALTER COLUMN "listId" SET NOT NULL;
ALTER TABLE "shopping_items" ADD CONSTRAINT "shopping_items_listId_fkey" FOREIGN KEY ("listId") REFERENCES "shopping_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "shopping_items_listId_bought_idx" ON "shopping_items"("listId", "bought");

DROP INDEX IF EXISTS "shopping_items_userId_store_idx";
ALTER TABLE "shopping_items" DROP COLUMN "store";
