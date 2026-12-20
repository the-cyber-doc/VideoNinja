-- Version 7 → 6: the copyrights (table, translations, columns) and the videos' URLs go.
-- Run by the app at startup (app/db.py: migrate), after a backup of the database.

BEGIN;

ALTER TABLE "video" DROP COLUMN "copyright";
ALTER TABLE "video" DROP COLUMN "url";
ALTER TABLE "book" DROP COLUMN "copyright";
DROP TABLE "copyright";
DELETE FROM "translation" WHERE "id" LIKE 'copyright.%';

UPDATE "config" SET "value" = '6' WHERE "name" = 'db_version';

COMMIT;
