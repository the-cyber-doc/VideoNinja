-- Version 6 → 7: videos and books fall under a copyright (the "copyright" table: its rows and
-- their translations; existing content is the Kanninkan's), videos get their source's URL.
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

UPDATE "config" SET "value" = '7' WHERE "name" = 'db_version';

COMMIT;
