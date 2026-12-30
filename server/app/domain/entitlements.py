"""Entitlements: who may watch which videos, read which books and download which books.

An entitlement's rule (JSON, "entitlement.rule") names the videos and books that need it: an
object whose every key is a property (queries.entitlements.PROPERTIES, e.g. "copyright") and
whose value lists the values that match, e.g. {"copyright": ["kanninkan"]}. A video or a book
needs every entitlement whose rule matches it; one that no rule matches needs none, and nobody
sees it (safe by default). A user holds the entitlements of their groups and sees what needs
only those. Nobody is above that: admins and managers included.

Each entitlement has an action: "read" (seeing, above) or "download" (saving a book's PDF, the
original or the annotated copy: it needs the book's read entitlements AND every download
entitlement whose rule matches it; none matches: nobody downloads it). The viewer still gets the
PDF to show it: a download entitlement keeps the save away, not the bytes.

Computed tables (never edited by hand), so that each request reads them in its own query:
- video_entitlement / book_entitlement: at every upload and edit (inside that write), and all
  of them at startup (a rule may have changed with a migration);
- user_has_entitlement: after a change of groups, members or the matrix, in the background
  (`recompute_later`); the catalogue is then rebuilt (one file per set of entitlements held).
"""

import json
import logging
import sqlite3
import threading
from collections.abc import Collection, Mapping
from typing import Literal

from .. import queries
from ..core import db
from ..queries.users import User
from . import snapshot

log = logging.getLogger(__name__)

_threads: list[threading.Thread] = []
_threads_lock = threading.Lock()


def matches(rule: object, properties: Mapping[str, object]) -> bool:
    """Whether every key of the rule fits the properties (a malformed rule never matches)."""
    if not isinstance(rule, dict):
        return False
    return all(isinstance(values, list) and properties.get(key) in values for key, values in rule.items())


Action = Literal["read", "download"]


def needed(con: sqlite3.Connection, properties: Mapping[str, object], action: Action = "read") -> list[str]:
    """The entitlements of this action whose rule matches these properties, in their order."""
    return [
        r["id"]
        for r in queries.entitlements.entitlements(con)
        if r["action"] == action and matches(json.loads(r["rule"]), properties)
    ]


def allowed(user: User, needs: Collection[str]) -> bool:
    """Whether the user may see what needs these entitlements (needing none: nobody may)."""
    return bool(needs) and set(needs) <= user.entitlements


def can_watch(con: sqlite3.Connection, user: User, video_id: int) -> bool:
    return allowed(user, queries.entitlements.video_needs(con, video_id))


def can_read(con: sqlite3.Connection, user: User, book_id: int) -> bool:
    return allowed(user, queries.entitlements.book_needs(con, book_id))


def can_download(con: sqlite3.Connection, user: User, book_id: int) -> bool:
    """Whether the user may save the book's PDF: they may read it and hold its download entitlements."""
    row = queries.entitlements.book_properties(con, book_id)
    if row is None or not can_read(con, user, book_id):
        return False
    needs = needed(con, dict(row), "download")
    return bool(needs) and set(needs) <= user.downloads


def held(user: User) -> list[str]:
    """The user's entitlements for the queries' filters (queries.entitlements.visible)."""
    return sorted(user.entitlements)


def entitle_video(con: sqlite3.Connection, video_id: int) -> None:
    """What the video needs, from its properties (inside the caller's write)."""
    row = queries.entitlements.video_properties(con, video_id)
    queries.entitlements.set_video(con, video_id, needed(con, dict(row)) if row else [])


def entitle_book(con: sqlite3.Connection, book_id: int) -> None:
    row = queries.entitlements.book_properties(con, book_id)
    queries.entitlements.set_book(con, book_id, needed(con, dict(row)) if row else [])


def recompute_all(con: sqlite3.Connection) -> None:
    """Every video's, book's and user's (inside the caller's write): at startup."""
    for video_id in queries.entitlements.video_ids(con):
        entitle_video(con, video_id)
    for book_id in queries.entitlements.book_ids(con):
        entitle_book(con, book_id)
    queries.entitlements.recompute_users(con, None)


def _recompute(user_ids: list[int] | None) -> None:
    try:
        with db.transaction() as con:
            queries.entitlements.recompute_users(con, user_ids)
        log.info("Entitlements recomputed for %s", "every user" if user_ids is None else f"users {user_ids}")
        snapshot.schedule()  # the catalogue files of the sets now held
    except Exception:
        log.exception("Entitlements: recomputation failed")


def recompute_later(user_ids: list[int] | None = None) -> None:
    """In the background, after the caller's write: what those users hold (None: everybody)."""
    thread = threading.Thread(target=_recompute, args=(user_ids,), name="entitlements", daemon=True)
    with _threads_lock:
        _threads[:] = [t for t in _threads if t.is_alive()]
        _threads.append(thread)
    thread.start()


def flush() -> None:
    """Wait for the recomputations under way (shutdown, tests)."""
    with _threads_lock:
        threads = list(_threads)
    for thread in threads:
        thread.join()
