-- Version 6 → 7: videos and books fall under a copyright (the "copyright" table: its rows and
-- their translations; existing content is the Kanninkan's), videos get their source's URL.
-- Entitlements (one per copyright) and groups (senpai, kohai, guest: no members) decide who
-- may watch or read them; what each video and book needs is computed here once.
-- Run by the app at startup (app/db.py: migrate), after a backup of the database.

BEGIN;

CREATE TABLE "copyright" (
	"id" VARCHAR NOT NULL UNIQUE,
	"name" VARCHAR NOT NULL,
	"description" VARCHAR NOT NULL,
	"position" INTEGER NOT NULL,
	PRIMARY KEY("id"),
	FOREIGN KEY ("name") REFERENCES "translation"("id")
	ON UPDATE NO ACTION ON DELETE NO ACTION,
	FOREIGN KEY ("description") REFERENCES "translation"("id")
	ON UPDATE NO ACTION ON DELETE NO ACTION
);

INSERT INTO "translation" ("id", "en", "fr") VALUES
	('copyright.none.name', 'No copyright', 'Sans droit d’auteur'),
	('copyright.none.description', 'Any publicly available content regardless of its origin.',
		'Tout contenu accessible publiquement, quelle que soit son origine.'),
	('copyright.kanninkan.name', 'Kanninkan', 'Kanninkan'),
	('copyright.kanninkan.description',
		'All content produced by the Kanninkan, including recordings of Kacem’s seminar we organized.',
		'Tout le contenu produit par le Kanninkan, y compris les enregistrements des stages de Kacem que nous avons organisés.'),
	('copyright.kacem_zoughari.name', 'Kacem Zoughari', 'Kacem Zoughari'),
	('copyright.kacem_zoughari.description', 'All books written by Kacem as well as Onmitsukage.',
		'Tous les livres écrits par Kacem ainsi qu’Onmitsukage.'),
	('copyright.standard.name', 'Standard', 'Standard'),
	('copyright.standard.description', 'All other copyrighted content.', 'Tout autre contenu protégé par le droit d’auteur.');

INSERT INTO "copyright" ("id", "name", "description", "position") VALUES
	('none', 'copyright.none.name', 'copyright.none.description', 1),
	('kanninkan', 'copyright.kanninkan.name', 'copyright.kanninkan.description', 2),
	('kacem_zoughari', 'copyright.kacem_zoughari.name', 'copyright.kacem_zoughari.description', 3),
	('standard', 'copyright.standard.name', 'copyright.standard.description', 4);

-- No foreign key (as in db_v7.sql): the way back drops the columns.
ALTER TABLE "video" ADD COLUMN "copyright" TEXT;
ALTER TABLE "video" ADD COLUMN "url" TEXT;
ALTER TABLE "book" ADD COLUMN "copyright" TEXT;
UPDATE "video" SET "copyright" = 'kanninkan';
UPDATE "book" SET "copyright" = 'kanninkan';

-- Who may watch or read what, and download which books. An entitlement's "rule" (JSON) names
-- the videos and books that need it: every key must fit, e.g. {"copyright": ["kanninkan"]} = the
-- copyright is one of those (app/domain/entitlements.py). Its "action": "read" = seeing a video
-- or a book (it needs every read entitlement whose rule matches it; none matches: nobody sees
-- it), "download" = saving a book's PDF (it also needs every download entitlement whose rule
-- matches it; none: nobody downloads it). A user holds those of their groups.
CREATE TABLE IF NOT EXISTS "entitlement" (
	"id" VARCHAR NOT NULL UNIQUE,
	"name" VARCHAR NOT NULL,
	"rule" TEXT NOT NULL CHECK (json_valid("rule")),
	"action" VARCHAR NOT NULL DEFAULT 'read' CHECK ("action" IN ('read', 'download')),
	"position" INTEGER NOT NULL,
	PRIMARY KEY("id"),
	FOREIGN KEY ("name") REFERENCES "translation"("id")
	ON UPDATE NO ACTION ON DELETE NO ACTION
);

-- Groups of users, named by the admins (Accesses page): a name, not translated.
CREATE TABLE IF NOT EXISTS "group" (
	"id" INTEGER PRIMARY KEY AUTOINCREMENT,
	"name" VARCHAR NOT NULL UNIQUE COLLATE NOCASE
);

CREATE TABLE IF NOT EXISTS "user_has_group" (
	"user" INTEGER NOT NULL,
	"group" INTEGER NOT NULL,
	PRIMARY KEY("user", "group"),
	FOREIGN KEY ("user") REFERENCES "user"("id")
	ON UPDATE NO ACTION ON DELETE CASCADE,
	FOREIGN KEY ("group") REFERENCES "group"("id")
	ON UPDATE NO ACTION ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "user_has_group_group" ON "user_has_group" ("group");

CREATE TABLE IF NOT EXISTS "group_has_entitlement" (
	"group" INTEGER NOT NULL,
	"entitlement" VARCHAR NOT NULL,
	PRIMARY KEY("group", "entitlement"),
	FOREIGN KEY ("group") REFERENCES "group"("id")
	ON UPDATE NO ACTION ON DELETE CASCADE,
	FOREIGN KEY ("entitlement") REFERENCES "entitlement"("id")
	ON UPDATE NO ACTION ON DELETE NO ACTION
);

-- Computed (app/domain/entitlements.py), never edited by hand: what each user holds through
-- their groups (read with the session: one query per request), and what each video and book
-- needs (from the rules, at every upload and edit).
CREATE TABLE IF NOT EXISTS "user_has_entitlement" (
	"user" INTEGER NOT NULL,
	"entitlement" VARCHAR NOT NULL,
	PRIMARY KEY("user", "entitlement"),
	FOREIGN KEY ("user") REFERENCES "user"("id")
	ON UPDATE NO ACTION ON DELETE CASCADE,
	FOREIGN KEY ("entitlement") REFERENCES "entitlement"("id")
	ON UPDATE NO ACTION ON DELETE NO ACTION
);

CREATE TABLE IF NOT EXISTS "video_entitlement" (
	"video" INTEGER NOT NULL,
	"entitlement" VARCHAR NOT NULL,
	PRIMARY KEY("video", "entitlement"),
	FOREIGN KEY ("video") REFERENCES "video"("id")
	ON UPDATE NO ACTION ON DELETE CASCADE,
	FOREIGN KEY ("entitlement") REFERENCES "entitlement"("id")
	ON UPDATE NO ACTION ON DELETE NO ACTION
);

CREATE TABLE IF NOT EXISTS "book_entitlement" (
	"book" INTEGER NOT NULL,
	"entitlement" VARCHAR NOT NULL,
	PRIMARY KEY("book", "entitlement"),
	FOREIGN KEY ("book") REFERENCES "book"("id")
	ON UPDATE NO ACTION ON DELETE CASCADE,
	FOREIGN KEY ("entitlement") REFERENCES "entitlement"("id")
	ON UPDATE NO ACTION ON DELETE NO ACTION
);

-- Entitlements: per copyright, one to read (named after it) and one to download its books (the
-- matrix's columns on the Accesses page).
INSERT INTO "translation" ("id", "en", "fr") VALUES
	('entitlement.none.name', 'No copyright', 'Sans droit d’auteur'),
	('entitlement.kanninkan.name', 'Kanninkan', 'Kanninkan'),
	('entitlement.kacem_zoughari.name', 'Kacem Zoughari', 'Kacem Zoughari'),
	('entitlement.standard.name', 'Standard', 'Standard'),
	('entitlement.download_none.name', 'Download: No copyright', 'Téléchargement : Sans droit d’auteur'),
	('entitlement.download_kanninkan.name', 'Download: Kanninkan', 'Téléchargement : Kanninkan'),
	('entitlement.download_kacem_zoughari.name', 'Download: Kacem Zoughari', 'Téléchargement : Kacem Zoughari'),
	('entitlement.download_standard.name', 'Download: Standard', 'Téléchargement : Standard');

INSERT INTO "entitlement" ("id", "name", "rule", "action", "position") VALUES
	('none', 'entitlement.none.name', '{"copyright":["none"]}', 'read', 1),
	('kanninkan', 'entitlement.kanninkan.name', '{"copyright":["kanninkan"]}', 'read', 2),
	('kacem_zoughari', 'entitlement.kacem_zoughari.name', '{"copyright":["kacem_zoughari"]}', 'read', 3),
	('standard', 'entitlement.standard.name', '{"copyright":["standard"]}', 'read', 4),
	('download_none', 'entitlement.download_none.name', '{"copyright":["none"]}', 'download', 5),
	('download_kanninkan', 'entitlement.download_kanninkan.name', '{"copyright":["kanninkan"]}', 'download', 6),
	('download_kacem_zoughari', 'entitlement.download_kacem_zoughari.name', '{"copyright":["kacem_zoughari"]}', 'download', 7),
	('download_standard', 'entitlement.download_standard.name', '{"copyright":["standard"]}', 'download', 8);

-- Groups, without members: an admin puts the users in them (Accesses page).
-- User Management is now the Accesses page (users, groups, entitlements).
UPDATE "translation" SET "en" = 'Accesses', "fr" = 'Accès' WHERE "id" = 'access.user_mgmt.name';
INSERT INTO "group" ("name") VALUES ('senpai'), ('kohai'), ('guest');
INSERT INTO "group_has_entitlement" ("group", "entitlement")
	SELECT g."id", e."id" FROM "group" g JOIN "entitlement" e
	WHERE g."name" = 'senpai' OR (g."name" IN ('kohai', 'guest') AND e."id" IN ('none', 'kanninkan'));
-- (senpai: every entitlement, the downloads included; kohai and guest: reading only.)

-- What each video and book needs to be seen: the read entitlements whose rule matches it (the seeded rules
-- test the copyright only; app/domain/entitlements.py computes the same afterwards).
INSERT INTO "video_entitlement" ("video", "entitlement")
	SELECT v."id", e."id" FROM "video" v JOIN "entitlement" e
	WHERE e."action" = 'read' AND v."copyright" IN (SELECT "value" FROM json_each(e."rule", '$.copyright'));
INSERT INTO "book_entitlement" ("book", "entitlement")
	SELECT b."id", e."id" FROM "book" b JOIN "entitlement" e
	WHERE e."action" = 'read' AND b."copyright" IN (SELECT "value" FROM json_each(e."rule", '$.copyright'));

UPDATE "config" SET "value" = '7' WHERE "name" = 'db_version';

COMMIT;
