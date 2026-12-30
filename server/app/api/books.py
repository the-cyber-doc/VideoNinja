"""Books (PDF): the "book_mgmt" access. The file goes to tusd (kind "book"), with
its first page as a JPEG made by the browser (kind "image"); the submit queues both
for the encoder, which checks and publishes them (app/encoder/books.py).

Not in the catalogue snapshot: the Books page loads the list itself.
"""

import json
import logging
import sqlite3
import time
from datetime import tzinfo
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field

from .. import queries
from ..core import clock, db
from ..core.errors import ApiError
from ..core.validation import RULES, field
from ..domain import audit, copyrights, entitlements, search, segments
from ..domain.copyrights import CopyrightId
from ..domain.references import Reference
from ..domain.segments import TagIn
from ..queries.users import User
from .deps import require_access, user_zone

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["books"])
manager = require_access("book_mgmt")
# tusd answers the last chunk before its post-finish hook has marked the upload
# finished: a submit sent at once waits for it, this long at most (as for videos).
FINISH_WAIT_S = 5.0


class BookExistsOut(BaseModel):
    exists: bool  # a book (published, waiting or failed) is this file


class BookIn(BaseModel):
    upload: str = field("tus_id")  # the PDF's tus upload
    thumbnail_upload: str | None = field("tus_id", default=None)  # its first page (JPEG); None: none made
    original_filename: str = field("original_filename")
    pages: int | None = Field(default=None, ge=1, le=100_000)  # as the browser counted them
    reference: Reference
    tags: list[TagIn] = Field(default=[], max_length=50)
    copyright: CopyrightId  # a "copyright" row's id: required


class BookSubmittedOut(BaseModel):
    id: int


class BookOut(BaseModel):
    id: int
    original_filename: str
    status: Literal["queued", "published", "failed"]
    error: str | None
    pages: int | None
    reference: Reference
    uploaded_at: str  # e.g. "2026-10-23T12:13:38+02:00" (app/clock.py)
    uploaded_by: str | None  # the uploader's display name (never an ID); None: unknown
    has_thumbnail: bool
    has_text: bool  # its pages' text was sent (the search finds it); False: the viewer sends it
    tags: list[TagIn]
    copyright: str | None  # a "copyright" row's id (None: never stored since database version 7)
    # `me` may save its PDF (the original, the annotated copy): its download entitlements held
    downloadable: bool


class BookEditIn(BaseModel):
    reference: Reference
    tags: list[TagIn] = Field(default=[], max_length=50)
    copyright: CopyrightId


class BookTextIn(BaseModel):
    """A batch of pages' text, in order (nginx takes 1 MB per request): the first batch
    (first = 1) replaces what was sent before, the last one (last) completes it."""

    first: int = Field(ge=1, le=100_000)  # the number of pages[0]
    pages: list[Annotated[str, field("page_text", max_only=True)]] = Field(max_length=2000)  # "": no text
    last: bool


class UploadIn(BaseModel):
    upload: str = field("tus_id")  # a finished tus upload of the caller's (kind "image")


def _book_out(con: sqlite3.Connection, me: User, row: sqlite3.Row, tags: list[TagIn]) -> BookOut:
    return BookOut(
        **{**dict(row), "reference": Reference.model_validate(json.loads(row["reference"]))},
        tags=tags,
        downloadable=entitlements.can_download(con, me, row["id"]),
    )


def wait_finished(con: sqlite3.Connection, tus_ids: list[str]) -> None:
    """Until tusd's post-finish hook has marked each upload (outside a transaction:
    each read sees the hook's commit), or FINISH_WAIT_S."""
    end = time.monotonic() + FINISH_WAIT_S
    for tus_id in tus_ids:
        while (u := queries.uploads.upload(con, tus_id)) and u["state"] == "uploading" and time.monotonic() < end:
            time.sleep(0.1)


def own_finished(con: sqlite3.Connection, me: User, tus_id: str, kind: str) -> sqlite3.Row:
    upload = queries.uploads.upload(con, tus_id)
    if upload is None or upload["user"] != me.id or upload["state"] == "deleted" or upload["kind"] != kind:
        raise ApiError("upload.unknown")
    if upload["state"] != "finished":
        raise ApiError("upload.not_finished")
    return upload


@router.get("/books/exists")
def book_exists(
    sha256: str = Query(**RULES["sha256"]),
    _: User = Depends(manager),
    con: sqlite3.Connection = Depends(db.get_db),
) -> BookExistsOut:
    """True if a book (published, pending or failed) is this file: checked before uploading."""
    return BookExistsOut(exists=queries.books.book_known(con, sha256))


@router.post("/books", status_code=status.HTTP_201_CREATED)
def submit_book(
    body: BookIn,
    me: User = Depends(manager),
    con: sqlite3.Connection = Depends(db.get_db),
    zone: tzinfo = Depends(user_zone),
) -> BookSubmittedOut:
    """Queue a finished PDF upload (and its thumbnail's) for the encoder, with its reference and tags."""
    segments.check(con, body.tags, [])  # at once (and again inside the write: tags can change meanwhile)
    copyrights.check(con, body.copyright)
    wait_finished(con, [body.upload, *([body.thumbnail_upload] if body.thumbnail_upload else [])])
    with db.write(con):
        segments.check(con, body.tags, [])
        copyrights.check(con, body.copyright)
        upload = own_finished(con, me, body.upload, "book")
        if body.thumbnail_upload:
            own_finished(con, me, body.thumbnail_upload, "image")
        if queries.books.book_known(con, upload["original_sha256"]):
            raise ApiError("book.exists")
        book_id = queries.books.insert_book(
            con,
            upload["original_sha256"],
            body.original_filename,
            body.pages,
            body.reference.to_json(),
            me.id,
            clock.at(0, zone),
            body.upload,
            body.thumbnail_upload,
            body.copyright,
        )
        entitlements.entitle_book(con, book_id)  # who may read it, from its copyright
        for tag in body.tags:
            queries.books.insert_book_tag(con, book_id, tag.id, tag.value)
    audit.event("book.submitted", book_id=book_id, tus_id=body.upload)
    return BookSubmittedOut(id=book_id)


@router.get("/books")
def list_books(me: User = Depends(manager), con: sqlite3.Connection = Depends(db.get_db)) -> list[BookOut]:
    """Every book (queued, failed, published) `me` may read, with its reference and tags, newest
    upload first."""
    with db.read(con):  # the books and their tags from the same moment
        tags: dict[int, list[TagIn]] = {}
        for r in queries.books.book_tags(con):
            tags.setdefault(r["book"], []).append(TagIn(id=r["tag"], value=r["value"]))
        return [_book_out(con, me, r, tags.get(r["id"], [])) for r in queries.books.books(con, entitlements.held(me))]


@router.get("/books/{book_id}")
def get_book(book_id: int, me: User = Depends(manager), con: sqlite3.Connection = Depends(db.get_db)) -> BookOut:
    """One book (any status) `me` may read, as the list has it."""
    with db.read(con):
        if not entitlements.can_read(con, me, book_id):
            raise ApiError("book.unknown")
        return _listed(con, me, book_id)


def _listed(con: sqlite3.Connection, me: User, book_id: int) -> BookOut:
    """A book known to exist (its reader checked, or just edited)."""
    row = queries.books.listed_book(con, book_id)
    assert row is not None  # nosec B101
    tags = [TagIn(id=t["tag"], value=t["value"]) for t in queries.books.tags_of(con, book_id)]
    return _book_out(con, me, row, tags)


@router.put("/books/{book_id}")
def edit_book(
    book_id: int, body: BookEditIn, me: User = Depends(manager), con: sqlite3.Connection = Depends(db.get_db)
) -> BookOut:
    """A book's copyright, reference and tags, by any book manager (the library is shared)."""
    segments.check(con, body.tags, [])
    copyrights.check(con, body.copyright)
    with db.write(con):
        segments.check(con, body.tags, [])
        copyrights.check(con, body.copyright)
        if queries.books.book(con, book_id) is None or not entitlements.can_read(con, me, book_id):
            raise ApiError("book.unknown")
        queries.books.set_reference(con, book_id, body.reference.to_json(), body.copyright)
        entitlements.entitle_book(con, book_id)  # its copyright may have changed
        queries.books.clear_book_tags(con, book_id)
        for tag in body.tags:
            queries.books.insert_book_tag(con, book_id, tag.id, tag.value)
    audit.event("book.edited", book_id=book_id)
    with db.read(con):  # as saved, even when its new copyright is out of the editor's reach
        return _listed(con, me, book_id)


@router.put("/books/{book_id}/thumbnail", status_code=status.HTTP_204_NO_CONTENT)
def replace_thumbnail(
    book_id: int, body: UploadIn, me: User = Depends(manager), con: sqlite3.Connection = Depends(db.get_db)
) -> None:
    """A new first-page picture for a published book (the viewer makes one when it has none);
    the encoder publishes it."""
    wait_finished(con, [body.upload])
    with db.write(con):
        book = queries.books.book(con, book_id)
        if book is None or book["status"] != "published" or not entitlements.can_read(con, me, book_id):
            raise ApiError("book.unknown")
        own_finished(con, me, body.upload, "image")
        replaced = queries.books.set_thumbnail_upload(con, book_id, body.upload)
        if replaced:
            queries.uploads.set_upload_state(con, replaced, "deleted")


@router.put("/books/{book_id}/text", status_code=status.HTTP_204_NO_CONTENT)
def put_text(
    book_id: int, body: BookTextIn, me: User = Depends(manager), con: sqlite3.Connection = Depends(db.get_db)
) -> None:
    """The text of the book's pages, extracted by the browser (the server has no PDF parser):
    at the upload, else by the viewer once (has_text false). Any book manager."""
    pages = [(body.first + i, search.clean(text)) for i, text in enumerate(body.pages)]
    with db.write(con):
        book = queries.books.book(con, book_id)
        if book is None or book["status"] == "failed" or not entitlements.can_read(con, me, book_id):
            raise ApiError("book.unknown")
        if book["pages"] and body.first + len(body.pages) - 1 > book["pages"]:
            raise ApiError("book.text_pages", pages=book["pages"])
        if body.first == 1:
            queries.search.clear_pages(con, book_id)
        queries.search.insert_pages(con, book_id, [(page, text) for page, text in pages if text])
        if body.last:
            count = queries.search.finish_pages(con, book_id)
            log.info("Book %d: text of %d page(s) kept", book_id, count)


@router.delete("/books/{book_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_book(book_id: int, me: User = Depends(manager), con: sqlite3.Connection = Depends(db.get_db)) -> None:
    """Drop a book that is not published yet (queued or failed): by its uploader or an admin
    (user_mgmt). The encoder deletes its uploads."""
    with db.write(con):
        book = queries.books.book(con, book_id)
        if book is None or (book["uploaded_by"] != me.id and "user_mgmt" not in me.access):
            raise ApiError("book.unknown")
        if book["status"] == "published":
            raise ApiError("book.not_deletable")
        queries.books.delete_book(con, book_id)
        for tus_id in (book["upload"], book["thumbnail_upload"]):
            if tus_id:
                queries.uploads.set_upload_state(con, tus_id, "deleted")
    audit.event("book.deleted", book_id=book_id)
