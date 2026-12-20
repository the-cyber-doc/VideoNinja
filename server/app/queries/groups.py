"""Groups of users (named by the admins), their members and their entitlements."""

import sqlite3

from .rows import inserted


def groups(con: sqlite3.Connection) -> list[sqlite3.Row]:
    """Every group, by name (case ignored), with its member count."""
    return con.execute(
        'SELECT g."id", g."name", (SELECT count(*) FROM "user_has_group" m WHERE m."group" = g."id") AS "members"'
        ' FROM "group" g ORDER BY g."name" COLLATE NOCASE, g."id"'
    ).fetchall()


def name_taken(con: sqlite3.Connection, name: str) -> bool:
    """Case ignored (the column's collation)."""
    return con.execute('SELECT 1 FROM "group" WHERE "name" = ?', (name,)).fetchone() is not None


def insert_group(con: sqlite3.Connection, name: str) -> int:
    return inserted(con.execute('INSERT INTO "group" ("name") VALUES (?)', (name,)))


def group_name(con: sqlite3.Connection, group_id: int) -> str | None:
    row = con.execute('SELECT "name" FROM "group" WHERE "id" = ?', (group_id,)).fetchone()
    return str(row[0]) if row else None


def members(con: sqlite3.Connection, group_id: int) -> list[int]:
    query = 'SELECT "user" FROM "user_has_group" WHERE "group" = ? ORDER BY "user"'
    return [r[0] for r in con.execute(query, (group_id,))]


def delete_group(con: sqlite3.Connection, group_id: int) -> None:
    """Its memberships and entitlements go with it (cascades)."""
    con.execute('DELETE FROM "group" WHERE "id" = ?', (group_id,))


def known_groups(con: sqlite3.Connection, group_ids: list[int]) -> set[int]:
    ids = "[" + ",".join(str(int(i)) for i in group_ids) + "]"
    query = 'SELECT "id" FROM "group" WHERE "id" IN (SELECT "value" FROM json_each(?))'
    return {r[0] for r in con.execute(query, (ids,))}


def groups_of(con: sqlite3.Connection, user_id: int) -> list[int]:
    query = 'SELECT "group" FROM "user_has_group" WHERE "user" = ? ORDER BY "group"'
    return [r[0] for r in con.execute(query, (user_id,))]


def set_groups_of(con: sqlite3.Connection, user_id: int, group_ids: list[int]) -> None:
    con.execute('DELETE FROM "user_has_group" WHERE "user" = ?', (user_id,))
    con.executemany('INSERT INTO "user_has_group" ("user", "group") VALUES (?, ?)', [(user_id, g) for g in group_ids])


def matrix(con: sqlite3.Connection) -> list[sqlite3.Row]:
    """Which group has which entitlement: (group, entitlement) pairs."""
    return con.execute(
        'SELECT "group", "entitlement" FROM "group_has_entitlement" ORDER BY "group", "entitlement"'
    ).fetchall()


def set_matrix(con: sqlite3.Connection, pairs: list[tuple[int, str]]) -> None:
    """The whole matrix replaced."""
    con.execute('DELETE FROM "group_has_entitlement"')
    con.executemany('INSERT INTO "group_has_entitlement" ("group", "entitlement") VALUES (?, ?)', pairs)


def known_entitlements(con: sqlite3.Connection) -> set[str]:
    return {r[0] for r in con.execute('SELECT "id" FROM "entitlement"')}
