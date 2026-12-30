"""Entitlements: their rules, what each user holds (through their groups), what each video and
book needs (domain/entitlements.py computes both), and the condition that hides the others."""

import json
import sqlite3

from .rows import one

# A video's or a book's properties the rules may test (rules name them as keys).
PROPERTIES = ("copyright",)
_COLUMNS = ", ".join(f'"{p}"' for p in PROPERTIES)


# SQL conditions, for the queries of the other modules: the video (alias v) or the book (alias b)
# needs at least one entitlement and the user holds every one it needs. One `?` parameter: the
# user's entitlements as a JSON array. Plain literals (the same condition twice), nothing built.
WATCHABLE = (
    '(EXISTS (SELECT 1 FROM "video_entitlement" n WHERE n."video" = v."id")'
    ' AND NOT EXISTS (SELECT 1 FROM "video_entitlement" n WHERE n."video" = v."id"'
    ' AND n."entitlement" NOT IN (SELECT "value" FROM json_each(?))))'
)
READABLE = (
    '(EXISTS (SELECT 1 FROM "book_entitlement" n WHERE n."book" = b."id")'
    ' AND NOT EXISTS (SELECT 1 FROM "book_entitlement" n WHERE n."book" = b."id"'
    ' AND n."entitlement" NOT IN (SELECT "value" FROM json_each(?))))'
)


def entitlements(con: sqlite3.Connection) -> list[sqlite3.Row]:
    """Every entitlement in its order, its name in each language ("name_en"…), its rule (JSON)
    and its action ("read" or "download")."""
    return con.execute(
        'SELECT e."id", e."rule", e."action", n."en" AS "name_en", n."fr" AS "name_fr" FROM "entitlement" e'
        ' JOIN "translation" n ON n."id" = e."name" ORDER BY e."position"'
    ).fetchall()


def video_properties(con: sqlite3.Connection, video_id: int) -> sqlite3.Row | None:
    return one(
        con.execute(
            f'SELECT {_COLUMNS} FROM "video" WHERE "id" = ?',  # constant columns  # nosec B608
            (video_id,),
        )
    )


def book_properties(con: sqlite3.Connection, book_id: int) -> sqlite3.Row | None:
    return one(
        con.execute(
            f'SELECT {_COLUMNS} FROM "book" WHERE "id" = ?',  # constant columns  # nosec B608
            (book_id,),
        )
    )


def video_ids(con: sqlite3.Connection) -> list[int]:
    return [r[0] for r in con.execute('SELECT "id" FROM "video" ORDER BY "id"')]


def book_ids(con: sqlite3.Connection) -> list[int]:
    return [r[0] for r in con.execute('SELECT "id" FROM "book" ORDER BY "id"')]


def set_video(con: sqlite3.Connection, video_id: int, needed: list[str]) -> None:
    con.execute('DELETE FROM "video_entitlement" WHERE "video" = ?', (video_id,))
    con.executemany(
        'INSERT INTO "video_entitlement" ("video", "entitlement") VALUES (?, ?)', [(video_id, e) for e in needed]
    )


def set_book(con: sqlite3.Connection, book_id: int, needed: list[str]) -> None:
    con.execute('DELETE FROM "book_entitlement" WHERE "book" = ?', (book_id,))
    con.executemany(
        'INSERT INTO "book_entitlement" ("book", "entitlement") VALUES (?, ?)', [(book_id, e) for e in needed]
    )


def video_needs(con: sqlite3.Connection, video_id: int) -> list[str]:
    query = 'SELECT "entitlement" FROM "video_entitlement" WHERE "video" = ? ORDER BY "entitlement"'
    return [r[0] for r in con.execute(query, (video_id,))]


def book_needs(con: sqlite3.Connection, book_id: int) -> list[str]:
    query = 'SELECT "entitlement" FROM "book_entitlement" WHERE "book" = ? ORDER BY "entitlement"'
    return [r[0] for r in con.execute(query, (book_id,))]


# What users hold, from their groups: everybody's, or only those of the users in the JSON array given.
_HELD = (
    'INSERT INTO "user_has_entitlement" ("user", "entitlement")'
    ' SELECT DISTINCT m."user", g."entitlement" FROM "user_has_group" m'
    ' JOIN "group_has_entitlement" g ON g."group" = m."group"'
)
_HELD_BY = (
    'INSERT INTO "user_has_entitlement" ("user", "entitlement")'
    ' SELECT DISTINCT m."user", g."entitlement" FROM "user_has_group" m'
    ' JOIN "group_has_entitlement" g ON g."group" = m."group"'
    ' WHERE m."user" IN (SELECT "value" FROM json_each(?))'
)


def recompute_users(con: sqlite3.Connection, user_ids: list[int] | None) -> None:
    """What the users hold, from their groups: those given, or everybody (None)."""
    if user_ids is None:
        con.execute('DELETE FROM "user_has_entitlement"')
        con.execute(_HELD)
        return
    ids = "[" + ",".join(str(int(i)) for i in user_ids) + "]"
    con.execute('DELETE FROM "user_has_entitlement" WHERE "user" IN (SELECT "value" FROM json_each(?))', (ids,))
    con.execute(_HELD_BY, (ids,))


def held_sets(con: sqlite3.Connection) -> list[list[str]]:
    """The distinct sets of read entitlements users hold (each sorted), the empty one included
    (downloads change no catalogue)."""
    rows = con.execute(
        'SELECT DISTINCT (SELECT json_group_array("entitlement") FROM (SELECT h."entitlement"'
        ' FROM "user_has_entitlement" h JOIN "entitlement" e ON e."id" = h."entitlement" AND e."action" = \'read\''
        ' WHERE h."user" = u."id" ORDER BY h."entitlement")) FROM "user" u'
    ).fetchall()
    sets = {tuple(json.loads(r[0])) for r in rows} | {()}
    return [list(s) for s in sorted(sets)]
