-- Archived categories stay on their transactions but can't be used for new ones
ALTER TABLE "Category" ADD COLUMN "archivedAt" TIMESTAMP(3);
