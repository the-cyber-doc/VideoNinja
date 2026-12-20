-- Version 7 → 6: the copyrights (table, translations, columns), the videos' URLs, and the
-- entitlements and groups (memberships included) go.
-- Run by the app at startup (app/db.py: migrate), after a backup of the database.

BEGIN;

DROP TABLE "book_entitlement";
DROP TABLE "video_entitlement";
DROP TABLE "user_has_entitlement";
DROP TABLE "group_has_entitlement";
DROP TABLE "user_has_group";
DROP TABLE "group";
DROP TABLE "entitlement";
DELETE FROM "translation" WHERE "id" LIKE 'entitlement.%';
UPDATE "translation" SET "en" = 'User Management', "fr" = 'Gestion des utilisateurs' WHERE "id" = 'access.user_mgmt.name';
DELETE FROM "sqlite_sequence" WHERE "name" = 'group';

ALTER TABLE "video" DROP COLUMN "copyright";
ALTER TABLE "video" DROP COLUMN "url";
ALTER TABLE "book" DROP COLUMN "copyright";
DROP TABLE "copyright";
DELETE FROM "translation" WHERE "id" LIKE 'copyright.%';

UPDATE "config" SET "value" = '6' WHERE "name" = 'db_version';

COMMIT;
