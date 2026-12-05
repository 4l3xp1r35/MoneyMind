-- Categories are no longer tied to income OR expense: a category can be INCOME, EXPENSE or BOTH.
-- Pairs with the same name in both directions (e.g. "Outros" income + "Outros" expense) are merged
-- into one BOTH category; transactions, rules and budgets are moved to the survivor.

-- 1. Allow BOTH on categories (reuse the existing "Flow" enum: INCOME | EXPENSE | BOTH)
ALTER TABLE "Category" ALTER COLUMN "direction" TYPE "Flow" USING ("direction"::text::"Flow");

-- 2. Pick one survivor per (user, name) — case/space-insensitive, prefer the expense one, then the oldest
CREATE TEMP TABLE "_cat_merge" AS
SELECT c."id" AS "oldId", s."id" AS "newId"
FROM "Category" c
JOIN LATERAL (
  SELECT c2."id" FROM "Category" c2
  WHERE c2."userId" = c."userId" AND lower(btrim(c2."name")) = lower(btrim(c."name"))
  ORDER BY (c2."direction" = 'EXPENSE') DESC, c2."createdAt" ASC, c2."id" ASC
  LIMIT 1
) s ON TRUE
WHERE s."id" <> c."id";

-- 3. Survivors that absorbed a category of another direction become BOTH
UPDATE "Category" n SET "direction" = 'BOTH'
WHERE n."id" IN (
  SELECT m."newId" FROM "_cat_merge" m
  JOIN "Category" o ON o."id" = m."oldId"
  JOIN "Category" n2 ON n2."id" = m."newId"
  WHERE o."direction" <> n2."direction"
);

-- 4. Move transactions and rules
UPDATE "Transaction" t SET "categoryId" = m."newId" FROM "_cat_merge" m WHERE t."categoryId" = m."oldId";
UPDATE "category_rules" r SET "categoryId" = m."newId" FROM "_cat_merge" m WHERE r."categoryId" = m."oldId";

-- 5. Budgets: if the survivor already has a budget for that month, keep the survivor's; move the rest
DELETE FROM "Budget" b USING "_cat_merge" m
WHERE b."categoryId" = m."oldId"
  AND EXISTS (SELECT 1 FROM "Budget" b2 WHERE b2."userId" = b."userId" AND b2."categoryId" = m."newId" AND b2."month" = b."month");
-- two merged categories may both have budgeted the same month: keep one
DELETE FROM "Budget" b USING "_cat_merge" m, "Budget" b2, "_cat_merge" m2
WHERE b."categoryId" = m."oldId" AND b2."categoryId" = m2."oldId" AND m2."newId" = m."newId"
  AND b2."userId" = b."userId" AND b2."month" = b."month" AND b2."id" < b."id";
UPDATE "Budget" b SET "categoryId" = m."newId" FROM "_cat_merge" m WHERE b."categoryId" = m."oldId";

-- 6. Remove the merged duplicates
DELETE FROM "Category" c USING "_cat_merge" m WHERE c."id" = m."oldId";
DROP TABLE "_cat_merge";

-- 7. One category per name and user
DROP INDEX IF EXISTS "Category_userId_name_direction_key";
CREATE UNIQUE INDEX IF NOT EXISTS "Category_userId_name_key" ON "Category"("userId", "name");
