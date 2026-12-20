"""Accesses (admin API, the "user_mgmt" access): groups of users, their members and the
entitlements each group gives (domain/entitlements.py). Users are in users.py.

What users hold is computed again after each change: those concerned at once, in the same
write (a user whose groups changed, a removed group's members); everybody in the background
after the matrix's save. It applies at their next request (then the catalogue's files follow).
"""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel

from .. import queries
from ..core import db, i18n
from ..core.errors import ApiError
from ..core.validation import field
from ..domain import audit, entitlements, snapshot
from ..queries.users import User
from .deps import require_access

router = APIRouter(prefix="/api/admin", tags=["accesses"])
admin = require_access("user_mgmt")


EntitlementId = Annotated[str, field("entitlement_id")]


class GroupOut(BaseModel):
    id: int
    name: str
    members: int


class GroupIn(BaseModel):
    name: str = field("group_name")


class EntitlementOut(BaseModel):
    id: str
    name: str


class UserGroupsIn(BaseModel):
    groups: list[int]


class GroupEntitlements(BaseModel):
    group: int
    entitlements: list[EntitlementId] = []


@router.get("/groups")
def list_groups(_: User = Depends(admin), con: sqlite3.Connection = Depends(db.get_db)) -> list[GroupOut]:
    """Every group by name, with its number of members."""
    return [GroupOut(**dict(r)) for r in queries.groups.groups(con)]


@router.post("/groups", status_code=status.HTTP_201_CREATED)
def create_group(body: GroupIn, _: User = Depends(admin), con: sqlite3.Connection = Depends(db.get_db)) -> GroupOut:
    """A new group, without members nor entitlements. Names are unique, case ignored."""
    with db.write(con):
        if queries.groups.name_taken(con, body.name):
            raise ApiError("group.exists")
        group_id = queries.groups.insert_group(con, body.name)
    audit.event("group.created", group_id=group_id, group_name=body.name)
    return GroupOut(id=group_id, name=body.name, members=0)


@router.delete("/groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(group_id: int, _: User = Depends(admin), con: sqlite3.Connection = Depends(db.get_db)) -> None:
    """The group, its memberships and its entitlements; its members' entitlements are computed again."""
    with db.write(con):
        name = queries.groups.group_name(con, group_id)
        if name is None:
            raise ApiError("group.unknown")
        members = queries.groups.members(con, group_id)
        queries.groups.delete_group(con, group_id)
        queries.entitlements.recompute_users(con, members)
    audit.event("group.deleted", group_id=group_id, group_name=name, members=len(members))
    snapshot.schedule()  # the catalogue files of the sets now held


@router.put("/users/{user_id}/groups", status_code=status.HTTP_204_NO_CONTENT)
def set_user_groups(
    user_id: int, body: UserGroupsIn, _: User = Depends(admin), con: sqlite3.Connection = Depends(db.get_db)
) -> None:
    """The groups the user is a member of (all of them: the others are left); their
    entitlements are computed again. One's own included: nobody is above the entitlements."""
    wanted = sorted(set(body.groups))
    with db.write(con):
        if not queries.users.user_exists(con, user_id):
            raise ApiError("user.unknown")
        if queries.groups.known_groups(con, wanted) != set(wanted):
            raise ApiError("group.unknown")
        before = queries.groups.groups_of(con, user_id)
        queries.groups.set_groups_of(con, user_id, wanted)
        queries.entitlements.recompute_users(con, [user_id])
    if before != wanted:
        audit.event("user.groups_changed", target_user_id=user_id, groups=wanted, previous_groups=before)
        snapshot.schedule()


@router.get("/entitlements")
def list_entitlements(
    _: User = Depends(admin),
    con: sqlite3.Connection = Depends(db.get_db),
    lang: str = Depends(i18n.language),
) -> list[EntitlementOut]:
    """Every entitlement in its order, named in the request's language."""
    return [
        EntitlementOut(id=r["id"], name=i18n.pick(r, "name", lang, r["id"]))
        for r in queries.entitlements.entitlements(con)
    ]


@router.get("/group-entitlements")
def get_matrix(_: User = Depends(admin), con: sqlite3.Connection = Depends(db.get_db)) -> list[GroupEntitlements]:
    """Which entitlements each group gives: every group, by ID."""
    with db.read(con):
        out = {r["id"]: GroupEntitlements(group=r["id"]) for r in queries.groups.groups(con)}
        for r in queries.groups.matrix(con):
            out[r["group"]].entitlements.append(r["entitlement"])
    return [out[k] for k in sorted(out)]


@router.put("/group-entitlements", status_code=status.HTTP_204_NO_CONTENT)
def save_matrix(
    body: list[GroupEntitlements], _: User = Depends(admin), con: sqlite3.Connection = Depends(db.get_db)
) -> None:
    """The whole matrix replaced (a group left out gives none); then everybody's entitlements
    are computed again, in the background."""
    pairs = sorted({(row.group, e) for row in body for e in row.entitlements})
    with db.write(con):
        groups = {g for g, _ in pairs}
        if queries.groups.known_groups(con, sorted(groups)) != groups:
            raise ApiError("group.unknown")
        unknown = sorted({e for _, e in pairs} - queries.groups.known_entitlements(con))
        if unknown:
            raise ApiError("entitlement.unknown", entitlement=unknown[0])
        before = [(r["group"], r["entitlement"]) for r in queries.groups.matrix(con)]
        queries.groups.set_matrix(con, pairs)
    if before != pairs:
        audit.event(
            "group.entitlements_changed",
            added=[f"{g}:{e}" for g, e in pairs if (g, e) not in before],
            removed=[f"{g}:{e}" for g, e in before if (g, e) not in pairs],
        )
        entitlements.recompute_later()
