"""Copyrights: a video or a book names one of the "copyright" rows (no foreign key: checked here)."""

import sqlite3
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import AfterValidator, BeforeValidator
from pydantic_core import PydanticCustomError

from .. import queries
from ..core.errors import ApiError
from ..core.validation import field


def check(con: sqlite3.Connection, copyright_id: str) -> None:
    """422 copyright.unknown unless it is one of the table's (inside the caller's write)."""
    if not queries.copyrights.known(con, copyright_id):
        raise ApiError("copyright.unknown", copyright=copyright_id)


def _blank_none(value: object) -> object:
    return None if isinstance(value, str) and not value.strip() else value


def _web_address(value: str) -> str:
    """An http(s) address with a host (the pattern alone lets "http://" + anything through)."""
    try:
        host = urlsplit(value).hostname
    except ValueError:  # e.g. a bad IPv6 address
        host = None
    if not host:
        raise PydanticCustomError("url", "Not a web address (http or https)")
    return value


CopyrightId = Annotated[str, field("copyright_id")]
# The content's source (YouTube, Vimeo, Onmitsukage…): optional, blank = none.
SourceUrl = Annotated[
    Annotated[str, field("video_url"), AfterValidator(_web_address)] | None, BeforeValidator(_blank_none)
]
