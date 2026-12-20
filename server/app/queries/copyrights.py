"""Copyrights: under which one a video or a book falls (video.copyright, book.copyright)."""

import sqlite3


def copyrights(con: sqlite3.Connection) -> list[sqlite3.Row]:
    """Every copyright in its order, its name and description in each language ("name_en"…)."""
    return con.execute(
        'SELECT c."id", n."en" AS "name_en", n."fr" AS "name_fr", d."en" AS "description_en",'
        ' d."fr" AS "description_fr" FROM "copyright" c JOIN "translation" n ON n."id" = c."name"'
        ' JOIN "translation" d ON d."id" = c."description" ORDER BY c."position"'
    ).fetchall()


def known(con: sqlite3.Connection, copyright_id: str) -> bool:
    return con.execute('SELECT 1 FROM "copyright" WHERE "id" = ?', (copyright_id,)).fetchone() is not None
