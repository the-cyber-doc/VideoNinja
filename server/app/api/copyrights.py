"""The copyrights a video or a book may fall under, in their order, named and explained in
the request's language (the upload, Videos and Books pages' select and its tip)."""

import sqlite3

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from .. import queries
from ..core import db, i18n
from ..domain import entitlements
from ..queries.users import User
from .deps import current_user

router = APIRouter(prefix="/api", tags=["copyrights"])


class Copyright(BaseModel):
    id: str  # what video.copyright / book.copyright store
    name: str  # in the request's language
    description: str  # what it covers, in the request's language
    # Whether the user would see what falls under it (their entitlements cover what it needs):
    # the upload and edit forms warn otherwise.
    entitled: bool


@router.get("/copyrights")
def list_copyrights(
    me: User = Depends(current_user),
    con: sqlite3.Connection = Depends(db.get_db),
    lang: str = Depends(i18n.language),
) -> list[Copyright]:
    """Every copyright, in its order (every user: the filters name them too)."""
    with db.read(con):
        return [
            Copyright(
                id=r["id"],
                name=i18n.pick(r, "name", lang, r["id"]),
                description=i18n.pick(r, "description", lang, ""),
                entitled=entitlements.allowed(me, entitlements.needed(con, {"copyright": r["id"]})),
            )
            for r in queries.copyrights.copyrights(con)
        ]
